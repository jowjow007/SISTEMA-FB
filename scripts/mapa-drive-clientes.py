# -*- coding: utf-8 -*-
"""Mapa das pastas do Drive (1. FONSECA & BRAGA) x clientes e processos do Astrea (backup total).
Só LÊ o Drive e o zip. Gera uma planilha .xlsx para conferência.
uso: python -I mapa_drive.py <raiz_drive> <backup.zip> <saida.xlsx>"""
import csv, io, os, re, sys, zipfile, unicodedata, difflib, collections, time
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

RAIZ, ZIP, SAIDA = sys.argv[1], sys.argv[2], sys.argv[3]

SUFIXOS = r'\b(ltda|me|epp|eireli|s\.?a|s/a|cia|limitada|ss|sociedade simples|microempresa|mei)\b'
def norm(s):
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'\(.*?\)', ' ', s)
    s = re.sub(r'[^a-z0-9 ]+', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()
def norm_emp(s):
    n = norm(s)
    n = re.sub(r'\bcnpj\b.*$', ' ', n)
    n = re.sub(r'\b(condominos|condominio|condominium|residencial|edificio|cond|do|da|de)\b', ' ', n)
    return re.sub(r'\s+', ' ', re.sub(SUFIXOS, ' ', n)).strip()
def dig(s): return re.sub(r'\D', '', str(s or ''))
CNJ_RE = re.compile(r'\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}')

# ---------------- Astrea
z = zipfile.ZipFile(ZIP)
def ler(nome): return list(csv.DictReader(io.StringIO(z.read(nome).decode('utf-8-sig'))))
todos_contatos = ler('Contatos.csv')
contatos = [c for c in todos_contatos if c['Classificação'] != 'Usuário']
usuarios = set(norm_emp(c['Nome']) for c in todos_contatos if c['Classificação'] == 'Usuário')
processos = ler('Processos.csv')
por_nome = collections.defaultdict(list)
for c in contatos:
    por_nome[norm_emp(c['Nome'])].append(c)
nomes_idx = list(por_nome.keys())
proc_do_cli = collections.defaultdict(list)
for p in processos:
    for cod in re.split(r'[;,]\s*', p['Clientes'] or ''):
        if cod.strip(): proc_do_cli[cod.strip()].append(p)

def melhor_contato(lista):
    # prefere quem é "Cliente" e quem tem mais processos
    return sorted(lista, key=lambda c: (c['Classificação'] != 'Cliente', -len(proc_do_cli.get(c['Código'], []))))[0]

NAO_CLIENTE = re.compile(r'^(FILMES|LIVROS|TREINAMENTO|KODAK|ACESSO PARA CLIENTES|TABELA|MODELO|BACKUP|FOTOS|VIDEOS|MUSICA|PROGRAMAS|INSTALADORES|DOWNLOADS)|ESTAGI', re.I)
def casar_cliente(pasta):
    if NAO_CLIENTE.search(pasta): return 'Não parece cliente (verificar)', None, '', []
    if norm_emp(pasta) in usuarios or norm_emp(pasta.split(' - ')[0]) in usuarios: return 'Pasta de colaborador (verificar)', None, '', []
    r = casar_cliente1(pasta)
    if r[0] == 'Sem cadastro' and ' - ' in pasta:
        # "NOME - COMPLEMENTO": tenta cada parte
        for parte in sorted(pasta.split(' - '), key=len, reverse=True):
            if len(norm_emp(parte).split()) >= 1 and len(norm_emp(parte)) >= 4:
                r2 = casar_cliente1(parte)
                if r2[0] != 'Sem cadastro': return ('Parecido (confirmar)',) + r2[1:]
    if r[0] == 'Sem cadastro':
        # todas as palavras da pasta (2+, com 3+ letras) dentro de um único cadastro
        pal = [w for w in norm_emp(pasta).split() if len(w) >= 3]
        if len(pal) >= 2:
            c = [k for k in nomes_idx if all(w in k.split() for w in pal)]
            if len(c) == 1: return 'Parecido (confirmar)', melhor_contato(por_nome[c[0]]), 'palavras', por_nome[c[0]]
        elif len(pal) == 1 and len(pal[0]) >= 4:
            c = [k for k in nomes_idx if k.split()[:1] == pal]
            if len(c) == 1: return 'Parecido (confirmar)', melhor_contato(por_nome[c[0]]), 'palavra', por_nome[c[0]]
    return r

def casar_cliente1(pasta):
    n = norm_emp(pasta)
    if not n: return 'Sem cadastro', None, '', []
    if n in por_nome:
        l = por_nome[n]
        return ('Casou' if len(l) == 1 else 'Casou (nome repetido no Astrea)'), melhor_contato(l), '100%', l
    cands = difflib.get_close_matches(n, nomes_idx, n=3, cutoff=0.86)
    # nome da pasta contido no cadastro (ou vice-versa) com pelo menos 2 palavras
    if not cands and len(n.split()) >= 2:
        cont = [k for k in nomes_idx if (n in k or k in n) and len(k.split()) >= 2]
        if len(cont) == 1: cands = cont
    if cands:
        k = cands[0]
        r = difflib.SequenceMatcher(None, n, k).ratio()
        return 'Parecido (confirmar)', melhor_contato(por_nome[k]), '%d%%' % round(r * 100), por_nome[k]
    return 'Sem cadastro', None, '', []

def casar_processo(sub, procs):
    """pasta de processo -> processo do Astrea: pelo nº CNJ; senão pela parte contrária/título"""
    m = CNJ_RE.search(sub)
    if m:
        d = dig(m.group())
        for p in procs:
            if dig(p['Número do processo']) == d: return p, 'nº CNJ'
        for p in processos:
            if dig(p['Número do processo']) == d: return p, 'nº CNJ (outro cliente!)'
    ns = norm(sub)
    pal = [w for w in ns.split() if len(w) >= 4 and w not in ('direito', 'civil', 'acao', 'dir', 'processo', 'trabalhista', 'notificacao',
                                                               'extrajudicial', 'cobranca', 'execucao', 'modalidade', 'contrato', 'parte', 'natureza', 'autor')]
    melhor, nota = None, 0
    for p in procs:
        tp = norm(p['Titulo'])
        s = sum(1 for w in pal if w in tp)
        if s > nota: melhor, nota = p, s
    if melhor and nota >= 2: return melhor, 'título (%d palavras)' % nota
    return None, ''

CAT_SUB = [('pessoais', 'DOCUMENTOS PESSOAIS'), ('representacao', 'DOCUMENTOS DE REPRESENTA'), ('financeiro', 'FINANCEIRO'), ('processos', 'PROCESSOS')]
def categoria_sub(nome):
    n = norm(nome).upper()
    for cat, chave in CAT_SUB:
        if norm(chave).upper() in n: return cat
    return 'outros'

LIXO = re.compile(r'^(~\$|desktop\.ini$|thumbs\.db$|\.ds_store$)|\.(lnk|tmp)$', re.I)
GOOGLE = re.compile(r'\.(gdoc|gsheet|gslides|gform|gdraw|gmap|gsite|gjam)$', re.I)
MODELO_PROC = re.compile(r'(AREA|MODALIDADE).*(AUTOR X R|PARTE 1 X PARTE 2)', re.I)
INTERNAS = re.compile(r'^(F&B|BOOT|OUTROS|PESQUISA|POP\b|01 - PETI|MODELO|PADR|TESTE)', re.I)

# ---------------- Drive
t0 = time.time()
linhas, linhas_proc = [], []
pastas = sorted([d for d in os.scandir(RAIZ) if d.is_dir()], key=lambda d: d.name.upper())
for i, d in enumerate(pastas):
    tot = n = n_google = n_lixo = 0
    por_cat = collections.Counter(); bytes_cat = collections.Counter()
    subs_proc = []
    ultima = 0
    for raiz, dirs, files in os.walk(d.path):
        rel = os.path.relpath(raiz, d.path)
        primeiro = rel.split(os.sep)[0] if rel != '.' else ''
        cat = categoria_sub(primeiro) if primeiro else 'geral'
        if cat == 'processos' and rel.count(os.sep) == 0 and rel != '.':
            subs_proc.extend(dirs)
        for f in files:
            if LIXO.search(f): n_lixo += 1; continue
            try: st = os.stat(os.path.join(raiz, f))
            except OSError: continue
            n += 1; tot += st.st_size; ultima = max(ultima, st.st_mtime)
            if GOOGLE.search(f): n_google += 1
            por_cat[cat] += 1; bytes_cat[cat] += st.st_size
    situacao, cont, conf, todos = casar_cliente(d.name)
    if INTERNAS.search(d.name): situacao = 'Pasta do escritório? (verificar)'
    procs = proc_do_cli.get(cont['Código'], []) if cont else []
    reais = [s for s in subs_proc if not MODELO_PROC.search(s)]
    casados = 0
    for s in subs_proc:
        if MODELO_PROC.search(s):
            linhas_proc.append([d.name, s, 'Pasta-modelo não renomeada', '', '', '']); continue
        p, como = casar_processo(s, procs)
        if p: casados += 1
        linhas_proc.append([d.name, s, ('Casou: ' + como) if p else ('Sem processo no Astrea' if procs else 'Cliente sem processos'),
                            p['Titulo'][:120] if p else '', p['Número do processo'] if p else '', ('Prc' if p and p['Tipo'] == 'Processo' else 'Cas') + ' pasta ' + p['Pasta'] if p and p['Pasta'] else ''])
    linhas.append([d.name, situacao, cont['Nome'] if cont else '', conf, cont['Classificação'] if cont else '',
                   len(todos) if len(todos) > 1 else '', cont['Código'] if cont else '', len(procs),
                   n, round(tot / 1e9, 3), n_google, n_lixo, len(reais), casados,
                   por_cat['pessoais'], por_cat['representacao'], por_cat['financeiro'], por_cat['processos'], por_cat['geral'] + por_cat['outros'],
                   time.strftime('%d/%m/%Y', time.localtime(ultima)) if ultima else ''])
    if (i + 1) % 100 == 0: print(i + 1, 'pastas', round(time.time() - t0), 's', flush=True)

soltos = [f for f in os.scandir(RAIZ) if f.is_file()]
por_cod = collections.defaultdict(list)
for l in linhas:
    if l[6]: por_cod[l[6]].append(l[0])
for l in linhas:
    outras = [x for x in por_cod.get(l[6], []) if x != l[0]] if l[6] else []
    l.append('; '.join(outras))


# ---------------- planilha
wb = Workbook()
res = wb.active; res.title = 'Resumo'
cont_sit = collections.Counter(l[1] for l in linhas)
gb = lambda f: round(sum(l[9] for l in linhas if f(l)), 1)
res.append(['Mapa das pastas do Drive × clientes do Astrea/portal'])
res.append(['Gerado em', time.strftime('%d/%m/%Y %H:%M'), 'Só leitura: nada foi movido nem enviado.'])
res.append([])
res.append(['Situação', 'Pastas', 'GB', 'Arquivos'])
for s, q in cont_sit.most_common():
    res.append([s, q, gb(lambda l: l[1] == s), sum(l[8] for l in linhas if l[1] == s)])
res.append(['TOTAL', len(linhas), gb(lambda l: True), sum(l[8] for l in linhas)])
res.append([])
res.append(['Arquivos soltos na raiz de 1. FONSECA & BRAGA', len(soltos), round(sum(f.stat().st_size for f in soltos) / 1e9, 3)])
res.append(['Documentos/planilhas do Google (viram .docx/.xlsx)', sum(l[10] for l in linhas)])
res.append(['Lixo que fica de fora (~$, desktop.ini, .lnk…)', sum(l[11] for l in linhas)])
cp = collections.Counter(l[2].split(':')[0] for l in linhas_proc)
res.append([])
res.append(['Subpastas de PROCESSOS', len(linhas_proc)])
for s, q in cp.most_common(): res.append(['  ' + s, q])
res.append([])
res.append(['Como ler: "Casou" = nome da pasta igual ao cadastro; "Parecido" = provável, confirme na coluna; "Sem cadastro" = criar o cliente ou indicar qual é; "Pasta do escritório?" = não parece cliente.'])
res.column_dimensions['A'].width = 62
for c in 'BCD': res.column_dimensions[c].width = 14
res['A1'].font = Font(bold=True, size=13)

def aba(nome, cab, dados, larguras):
    ws = wb.create_sheet(nome)
    ws.append(cab)
    for l in dados: ws.append(l)
    for j, w in enumerate(larguras, 1): ws.column_dimensions[get_column_letter(j)].width = w
    for c in ws[1]:
        c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor='5C1A16'); c.alignment = Alignment(wrap_text=True, vertical='top')
    ws.freeze_panes = 'B2'; ws.auto_filter.ref = ws.dimensions
    return ws

cab = ['Pasta no Drive', 'Situação', 'Cliente no Astrea/portal', 'Semelhança', 'Classificação', 'Nomes iguais no Astrea', 'Código Astrea',
       'Processos/casos no Astrea', 'Arquivos', 'GB', 'Docs Google', 'Lixo (fica fora)', 'Pastas de processo', 'Pastas de processo ligadas',
       'Doc. pessoais', 'Representação', 'Financeiro', 'Em PROCESSOS', 'Outros/soltos', 'Última alteração', 'Outras pastas do Drive no mesmo cliente', 'CORREÇÃO (escreva aqui o cliente certo, "criar" ou "fora")']
ws = aba('Pastas', cab, [l + [''] for l in linhas], [44, 26, 40, 11, 12, 10, 18, 11, 9, 8, 9, 9, 10, 10, 9, 9, 9, 9, 9, 12, 34, 40])
cores = {'Casou': 'E3F2E6', 'Parecido': 'FFF4D6', 'Sem cadastro': 'FBE3E1', 'Pasta do': 'E6ECF5'}
for row in ws.iter_rows(min_row=2):
    for k, cor in cores.items():
        if str(row[1].value).startswith(k):
            for c in row[:2]: c.fill = PatternFill('solid', fgColor=cor)
aba('Processos', ['Pasta do cliente', 'Subpasta em PROCESSOS', 'Ligação', 'Processo/caso no Astrea', 'Nº do processo', 'Pasta no Astrea', 'CORREÇÃO'],
    [l + [''] for l in linhas_proc], [40, 60, 26, 60, 26, 16, 30])
aba('Soltos na raiz', ['Arquivo', 'MB'], [[f.name, round(f.stat().st_size / 1e6, 2)] for f in sorted(soltos, key=lambda f: f.name)], [80, 10])
wb.save(SAIDA)
print('ok', len(linhas), 'pastas', round(time.time() - t0), 's', SAIDA)
print(cont_sit.most_common())
