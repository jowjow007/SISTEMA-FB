# -*- coding: utf-8 -*-
"""Plano de migração do Drive (1. FONSECA & BRAGA) para a aba "Arquivos dos clientes" (R2).

Só LÊ o Drive, o mapa conferido e o backup do Astrea. Gera um .json que a página
tools/arquivos/migrar.html usa para enviar os arquivos (o envio é feito no navegador,
com o login do administrador, pelas mesmas regras da aba).

uso:
  python -I plano-migracao-drive.py <raiz_drive> <backup_astrea.zip> <mapa_conferido.xlsx> <saida.json> --pastas "COPPA" "COND. - SMART TOWER"
  python -I plano-migracao-drive.py <raiz_drive> <backup_astrea.zip> <mapa_conferido.xlsx> <saida.json> --prontas

--prontas = todas as pastas "Casou" (sem nome repetido) + "Parecido" marcadas "ok" na coluna CORREÇÃO.
--sem "PASTA" ... (opcional) = tira essas pastas (ex.: as do piloto, já enviadas).
--margem N (opcional) = caracteres a mais no caminho do computador que vai enviar (Drive em outra pasta/idioma):
  arquivos que passariam do limite lá também vão para a cópia curta.
--curtos <pasta> (opcional, depois das pastas) = o navegador não lê caminhos com 260+ caracteres nem nomes que
  começam com "." ou terminam em "." ou espaço. Esses arquivos são COPIADOS para <pasta> com nome curto e vão para
  um segundo plano (<saida>-CAMINHOS LONGOS.json), que guarda o caminho original (campo "o") para a observação e
  para não enviar duas vezes. O Drive não é alterado.
"""
import csv, io, json, os, re, sys, time, zipfile, unicodedata, collections, shutil, hashlib
import openpyxl

args = sys.argv[1:]
CURTOS = None
if '--curtos' in args:
    i = args.index('--curtos'); CURTOS = os.path.abspath(args[i + 1]); del args[i:i + 2]
SEM = set()
if '--sem' in args:
    i = args.index('--sem'); j = i + 1
    while j < len(args) and not args[j].startswith('--'): SEM.add(args[j]); j += 1
    del args[i:j]
MARGEM = 0
if '--margem' in args:
    i = args.index('--margem'); MARGEM = int(args[i + 1]); del args[i:i + 2]
if len(args) < 5:
    sys.exit(__doc__)
RAIZ, ZIP, MAPA, SAIDA = args[:4]
modo = args[4]
escolhidas = args[5:] if modo == '--pastas' else None
NAO_LEVAR = {'MARIA EDUARDA ALVES FERNANDES', 'PAULO DIEGO MELO PEREIRA'}  # clientes diferentes do sugerido (06/12/2026)
TROCAR_CODIGO = {'COND. - SMART TOWER': '6398541135806464'}   # SMART TOWER VIVAMUS JARDIM HOLANDA, e não SMARTTOWER (decidido 06/12/2026)

def norm(s):
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'\(.*?\)', ' ', s)
    s = re.sub(r'[^a-z0-9 ]+', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()
def dig(s): return re.sub(r'\D', '', str(s or ''))
CNJ_RE = re.compile(r'\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}')
LIXO = re.compile(r'^(~\$|desktop\.ini$|thumbs\.db$|\.ds_store$|\.~lock)|\.(lnk|tmp|url)$', re.I)
GOOGLE = re.compile(r'\.(gdoc|gsheet|gslides|gform|gdraw|gmap|gsite|gjam|gdrive|glink|gnote)$', re.I)   # .gdrive = atalho do Drive (texto "AVISO: NÃO EDITE..."), não é o arquivo
MODELO_PROC = re.compile(r'(AREA|MODALIDADE).*(AUTOR X R|PARTE 1 X PARTE 2)', re.I)
LIMITE = 5 * 1024 ** 3
MAX_CAMINHO = 254   # o Chrome no Windows falha a partir de 260 (06/12/2026: 368 erros, todos >= 260)
def nome_proibido(parte): return parte.startswith('.') or parte.endswith(('.', ' '))
def ext_estranha(nome):   # arquivo sem extensão mas com ponto no meio: "(COND. X) JULGAMENTO ... - Recording" -> o Chrome recusa (06/12/2026)
    e = os.path.splitext(nome)[1]
    return bool(e) and (' ' in e or len(e) > 11)
def longo(abs_path, partes): return len(abs_path) + MARGEM > MAX_CAMINHO or any(nome_proibido(x) for x in partes) or ext_estranha(partes[-1])
def ext_pelo_conteudo(caminho):   # para a cópia de um arquivo sem extensão abrir no portal (vídeo/áudio/pdf/imagem)
    try:
        with open(longo_win(caminho), 'rb') as fp: c = fp.read(16)
    except OSError: return ''
    if c[4:8] == b'ftyp': return '.m4a' if c[8:11] == b'M4A' else '.mp4'
    for assin, e in ((b'%PDF', '.pdf'), (b'\xff\xd8\xff', '.jpg'), (b'\x89PNG', '.png'), (b'\x1aE\xdf\xa3', '.webm'), (b'OggS', '.ogg'), (b'ID3', '.mp3')):
        if c.startswith(assin): return e
    return ''
def longo_win(p): return '\\\\?\\' + os.path.abspath(p) if os.name == 'nt' and not p.startswith('\\\\') else p

# ---------- Astrea
z = zipfile.ZipFile(ZIP)
def ler(nome): return list(csv.DictReader(io.StringIO(z.read(nome).decode('utf-8-sig'))))
contatos = {c['Código']: c for c in ler('Contatos.csv')}
processos = ler('Processos.csv')
proc_do_cli = collections.defaultdict(list)
for p in processos:
    for cod in re.split(r'[;,]\s*', p['Clientes'] or ''):
        if cod.strip(): proc_do_cli[cod.strip()].append(p)

proc_por_cnj = collections.defaultdict(list)
for p in processos:
    d = dig(p['Número do processo'])
    if len(d) == 20: proc_por_cnj[d].append(p)
def info(p, cod):
    clis = [c.strip() for c in re.split(r'[;,]\s*', p['Clientes'] or '') if c.strip()]
    r = {'cnj': dig(p['Número do processo']), 'titulo': p['Titulo'][:200], 'codigo': p['Código']}
    if cod not in clis: r['outro'] = True   # processo de outro cliente do Astrea (ex.: empresa do mesmo grupo)
    return r
def eh_pasta_processos(parte):
    n = norm(parte)
    return n in ('processos', 'procs', 'proc') or n.startswith('processos ')
def norm_tudo(s):   # como norm, mas sem jogar fora o que está entre parênteses ("(COND. X x DMAE)" é o que identifica)
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]+', ' ', s)).strip()
PARADAS = set('direito civil civel acao dir processo trabalhista notificacao extrajudicial cobranca execucao modalidade contrato parte '
              'natureza autor cond condominio criminal apto bloco torre ltda arquivado'.split())
def casar_titulo(sub, procs, nome_cli=''):
    """palavras da pasta (fora as genéricas e as do nome do cliente) no título do processo; só vale com 2+ palavras e um único melhor"""
    do_cli = set(norm_tudo(nome_cli).split())
    pal = [w for w in norm_tudo(sub).split() if len(w) >= 4 and w not in PARADAS and w not in do_cli]
    notas = sorted(((sum(1 for w in pal if re.search(r'\b' + w + r'\b', norm_tudo(p['Titulo']))), i) for i, p in enumerate(procs)), reverse=True)
    if not notas or notas[0][0] < 2 or (len(notas) > 1 and notas[1][0] == notas[0][0]): return None
    return procs[notas[0][1]]
def processo_do_caminho(partes, cod, procs, nome_cli=''):
    """1) nº CNJ em qualquer nível (do mais fundo para o mais raso): processo do cliente, senão de qualquer cliente;
       2) pasta logo abaixo de PROCESSOS/PROCS: pelo título."""
    meus = {dig(p['Número do processo']): p for p in procs}
    for parte in reversed(partes):
        for m in CNJ_RE.finditer(parte):
            d = dig(m.group())
            if d in meus: return info(meus[d], cod)
            if proc_por_cnj.get(d): return info(proc_por_cnj[d][0], cod)
    for i, parte in enumerate(partes[:-1]):
        if eh_pasta_processos(parte) and not eh_pasta_processos(partes[i + 1]) and not MODELO_PROC.search(partes[i + 1]):
            # 2 níveis abaixo primeiro (PROCS/PERFIL DISTRIBUICAO/TRABALHISTA - VANDERLAN X PERFIL), depois 1 nível (PROCS/(COND. X x DMAE) ...)
            for sub in partes[i + 1:i + 3][::-1]:
                if MODELO_PROC.search(sub): continue
                p = casar_titulo(sub, procs, nome_cli)
                if p: return info(p, cod)
    return None

# ---------- categorias
SUB = [('pessoais', 'documentos pessoais'), ('representacao', 'documentos de representa'), ('financeiro', 'financeiro'), ('processos', 'processos')]
def cat_sub(nome):
    n = norm(nome)
    for cat, chave in SUB:
        if chave in n: return cat
    return ''
PALAVRAS = [  # ordem importa: a primeira que casar vence
    ('protocolados', r'\bprotocol'),
    ('decisoes', r'\b(decis|sentenc|despach|intimac|acordao|citac|mandado)'),
    ('representacao', r'\b(procurac|substabelec|declarac|hipossufic|termo de ciencia)'),
    ('peticoes', r'\b(petic|inicial|contestac|recurso|manifestac|impugnac|embargo|apelac|agravo|contrarraz|replica|memoria|notificac|minuta)'),
    ('pessoais', r'\b(rg|cpf|cnh|identidade|comprovante de (endereco|residencia)|certidao de (nascimento|casamento)|ctps|titulo de eleitor|cartao cnpj|contrato social)\b'),
    ('financeiro', r'\b(cpsa|contrato de (prestacao de servicos|honorarios)|honorario|boleto|recibo|nota fiscal|nf|comprovante de pagamento|pix|asaas|fatura|extrato)'),
]
def cat_palavras(texto, padrao):
    n = norm(texto)
    for cat, rx in PALAVRAS:
        if re.search(rx, n): return cat
    return padrao

def categoria(partes, nome):
    """partes = subpastas dentro da pasta do cliente (sem o nome do arquivo)"""
    topo = cat_sub(partes[0]) if partes else ''
    if topo in ('pessoais', 'representacao', 'financeiro'): return topo
    em_processo = topo == 'processos' or any(eh_pasta_processos(p) or CNJ_RE.search(p) for p in partes)
    return cat_palavras(' '.join(partes[1:] if topo == 'processos' else partes) + ' ' + nome, 'provas' if em_processo else 'outros')

# ---------- mapa conferido
wb = openpyxl.load_workbook(MAPA, read_only=True)
ws = wb['Pastas']
cab = [str(c or '') for c in next(ws.iter_rows(max_row=1, values_only=True))]
I = {k: i for i, k in enumerate(cab)}
ICOR = len(cab) - 1
linhas = {r[0]: r for r in ws.iter_rows(min_row=2, values_only=True) if r[0]}
def pronta(r):
    s, c = r[I['Situação']] or '', str(r[ICOR] or '').strip().lower()
    if r[0] in NAO_LEVAR: return False
    return (s.startswith('Casou') and 'repetido' not in s) or (s.startswith('Parecido') and c == 'ok')
if escolhidas is None:
    escolhidas = sorted(n for n, r in linhas.items() if pronta(r))
escolhidas = [n for n in escolhidas if n not in SEM]
faltam = [n for n in escolhidas if n not in linhas]
if faltam: sys.exit('Pastas que não estão no mapa: ' + ', '.join(faltam))
nao = [n for n in escolhidas if not pronta(linhas[n])]
if nao: sys.exit('Pastas ainda não confirmadas no mapa: ' + ', '.join(nao))

# ---------- Drive
t0 = time.time()
plano = {'versao': 1, 'gerado': time.strftime('%Y-%m-%dT%H:%M:%S'), 'raiz': os.path.basename(os.path.normpath(RAIZ)), 'pastas': []}
plano_l = {'versao': 1, 'gerado': plano['gerado'], 'raiz': os.path.basename(CURTOS) if CURTOS else '', 'pastas': []}
tot_arq = tot_b = n_longos = b_longos = 0
for nome in escolhidas:
    r = linhas[nome]
    cod = TROCAR_CODIGO.get(nome) or str(r[I['Código Astrea']] or '').strip()
    ct = contatos.get(cod)
    if not ct: sys.exit('Código do Astrea não encontrado no backup: %s (%s)' % (cod, nome))
    procs = proc_do_cli.get(cod, [])
    cache_proc = {}
    pasta = {'pasta': nome, 'astrea': {'codigo': cod, 'nome': ct['Nome'], 'doc': dig(ct['CPF'])}, 'arquivos': [], 'google': [], 'grandes': [], 'lixo': 0}
    pasta_l = dict(pasta, arquivos=[], google=[], grandes=[], lixo=0)
    sub_l = 'P%03d' % (len(plano['pastas']) + 1)
    base = os.path.join(RAIZ, nome)
    base_abs = os.path.abspath(base)
    for raiz, dirs, files in os.walk(longo_win(base_abs)):   # \?\ = entra também em caminho longo e em pasta terminada em espaço
        dirs.sort(); files.sort()
        rel = os.path.relpath(raiz, longo_win(base_abs))
        partes = [] if rel == '.' else rel.split(os.sep)
        chave = tuple(partes)
        if chave not in cache_proc: cache_proc[chave] = processo_do_caminho(partes, cod, procs, ct['Nome'] + ' ' + nome)
        proc = cache_proc[chave]
        for f in files:
            caminho = '/'.join([nome] + partes + [f])
            if LIXO.search(f): pasta['lixo'] += 1; continue
            if GOOGLE.search(f): pasta['google'].append(caminho); continue
            try: st = os.stat(os.path.join(raiz, f))
            except OSError: continue
            if st.st_size == 0: pasta['lixo'] += 1; continue
            if st.st_size > LIMITE: pasta['grandes'].append([caminho, st.st_size]); continue
            item = {'c': caminho, 't': st.st_size, 'm': int(st.st_mtime), 'cat': categoria(partes, f)}
            if proc: item['p'] = proc
            if CURTOS and longo(os.path.join(base_abs, *partes, f), [nome] + partes + [f]):
                # cópia com nome curto: <curtos>/P001/<hash8>-<nome até 60>
                base_f, ext = os.path.splitext(f)
                if ext_estranha(f): base_f, ext = f, ext_pelo_conteudo(os.path.join(raiz, f))
                base_n = re.sub(r'[^\w ()-]+', '_', base_f).strip(' ._')[:60] or 'arquivo'   # sem pontos no nome da cópia
                curto = '%s/%s-%s%s' % (sub_l, hashlib.sha1(caminho.encode('utf-8')).hexdigest()[:8], base_n, ext)
                destino = os.path.join(CURTOS, *curto.split('/'))
                os.makedirs(os.path.dirname(destino), exist_ok=True)
                if not (os.path.exists(destino) and os.path.getsize(destino) == st.st_size):
                    shutil.copy2(longo_win(os.path.join(raiz, f)), destino)
                item['o'] = caminho; item['c'] = curto
                pasta_l['arquivos'].append(item); n_longos += 1; b_longos += st.st_size
                continue
            pasta['arquivos'].append(item)
            tot_arq += 1; tot_b += st.st_size
    plano['pastas'].append(pasta)
    if pasta_l['arquivos']: plano_l['pastas'].append(pasta_l)
    print('%-45s %6d arquivos %8.2f GB  google %d  processos ligados %d' % (nome[:45], len(pasta['arquivos']), sum(a['t'] for a in pasta['arquivos']) / 1e9,
          len(pasta['google']), sum(1 for v in cache_proc.values() if v)), flush=True)

with open(SAIDA, 'w', encoding='utf-8') as fp:
    json.dump(plano, fp, ensure_ascii=False, separators=(',', ':'))
if plano_l['pastas']:
    saida_l = re.sub(r'(\.json)?$', ' - CAMINHOS LONGOS.json', SAIDA, count=1)
    with open(saida_l, 'w', encoding='utf-8') as fp:
        json.dump(plano_l, fp, ensure_ascii=False, separators=(',', ':'))
    print('caminhos longos: %d arquivos, %.2f GB copiados para %s -> %s' % (n_longos, b_longos / 1e9, CURTOS, saida_l))
print('ok: %d pastas, %d arquivos, %.2f GB, %ds -> %s' % (len(plano['pastas']), tot_arq, tot_b / 1e9, time.time() - t0, SAIDA))
