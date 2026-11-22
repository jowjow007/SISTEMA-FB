# Relatório de validação — portal novo, identidade Windows 11 / acrílico (22/11/2026)

Ramo local `test/novo-windows` (worktree `C:\Users\jowjo\portal-fb-layout3`), gerado em `C:\Users\jowjo\portal-fb-revisao\novo` por
`python montar_novo.py --publicar C:/Users/jowjo/portal-fb-revisao`. **Não publicado.** Portal atual (`/`) sem mudança.

## Implementado
- Tokens dos dois temas em `assets/glass/tokens.css`:
  - escuro: valores finais do CSS integral;
  - claro: tokens normativos da seção 8;
  - fonte Segoe UI Variable / Segoe UI, sem fontes baixadas;
  - DM Sans e Plus Jakarta removidas.
- Casca (`assets/glass/glass.css` e `glass.js`):
  - fundo abstrato com as três dobras (estáticas, sem cliques) e janela acrílica de raio 11;
  - moldura de 24/16/8 px conforme a largura;
  - barra de identificação de 45 px com a marca oficial de 21 px (base #edf0f4);
  - lateral de 180/200/216 px, com itens de 37 px de altura mínima e raio 5, e indicador de 3×16;
  - rótulos "Favoritos" e "Workspace";
  - categorias com ícone e chevron de 14 px, abrindo e fechando (estado salvo);
  - rodapé com estado real, mini indicadores, perfil e dados do escritório (globo estático).
- Barra de ferramentas:
  - busca real do portal (mesmos eventos) com 255 px;
  - botão Assistente, mostrado só a quem tem a aba Assistente IA.
- Cabeçalho de página:
  - caminho e H1 de 25 px;
  - estrela de 32×32 junto ao título (44 px em toque), com aria-pressed e os rótulos "Adicionar/Remover dos favoritos";
  - descrição curta.
- Visão geral, só com dados reais e sem perder blocos:
  - indicadores, Na sua agenda (tarefas e atividades de hoje) e Ferramentas (atalhos permitidos);
  - comunicado mais recente;
  - gráfico 7/15/30 com filtros Todas/Minhas/Prazo fatal e o resumo;
  - tabela de situação, e-mails respondidos (%), 4 avisos recentes, saúde do escritório e rodapé;
  - mostra "–" quando a fonte falhou e marca "base desatualizada".
- Assistente flutuante:
  - painel de 277 px e raio 9 com a ferramenta Assistente IA real (iframe), sem respostas simuladas;
  - minimizar, fechar e Esc;
  - fechado na primeira visita, com estado salvo por usuário;
  - em telas de 1200 px ou mais reserva a área à direita, para não cobrir o conteúdo.
- Ferramentas (todas, via `assets/ds-teste.css`):
  - cards de raio 7 com blur 15;
  - botões e campos de raio 5 (campos com min-height 38);
  - abas internas com indicador inferior vinho de 2 px;
  - tabelas com cabeçalho de 12 px e corpo de 13 px;
  - janelas sólidas de raio 10 e menus de raio 8;
  - estados de sucesso, aviso, erro e informação nos tokens do prompt;
  - título repetido escondido dentro do portal;
  - documentos oficiais (prévia e impressão) intocados.
- Documentos: grade de cards (Modelos | Histórico) que abre o formulário real. Favoritos e links continuam abrindo direto no modelo.
- Favoritos:
  - estado vazio "Adicione ferramentas aos favoritos pela estrela.";
  - reordenar por botões acessíveis ("Mover para cima/baixo" na janela da estrela).

## Testado (emulador do Firebase, contas e dados fictícios; nenhum pedido à produção)
- **Estrelinha e confirmação:** 20/20.
  - Inclui: gravar e remover no perfil, item interno, lista de favoritos, tema claro, menu recolhido e celular.
- **Barra lateral, focado:** 8/8.
  - Inclui: favoritos gravados e lidos em outra sessão, Sessões de Julgamento, endereço #condominios/sessoes e nenhum erro de script.
- **Barra lateral, completo:** 47/49.
  - Inclui: categorias e ordem, sub-abas só nas páginas, Documentos com modelos, Cobranças em Gestão, voltar/avançar, recarregar, busca de destino interno, menu recolhido, celular e membro com acesso parcial.
  - As 2 falhas são a saturação do servidor de teste (HTTP/1.1, 6 conexões) com várias ferramentas abertas.
  - O teste focado cobre exatamente esses dois pontos e passou.
- **Cópias dos testes ajustadas para as mudanças intencionais:**
  - card de Documentos no lugar do botão antigo;
  - botão de recolher no topo;
  - textos "Remover dos favoritos?" e de favoritos vazios.
- **Capturas** (pasta abaixo): os dois temas, em 1024 e 1440 no computador e em 375 no celular.
  - Telas: Visão geral, Documentos, Gerar Notificação, Notificações prontas, Minhas Anotações, Agenda, Conferência de E-mails, Gestão › Colaboradores, Administração e o Assistente aberto.

## Falhou / limitações reais
- **Conferência de E-mails:** sem dados nas capturas, porque o emulador saturou. Na varredura direta da ferramenta ela carrega.
- **Assistente nas capturas:** aparece em branco porque o teste bloqueia as ferramentas que não usa. Na versão local o painel carrega a ferramenta real.
- **Login real em 127.0.0.1:4173:** não verificado por mim (sem credenciais).
  - Na última tentativa do usuário o Firebase respondeu "e-mail ou senha incorretos".
  - O endereço não foi bloqueado, a credencial é que não conferiu.
- **Menu abaixo de 860 px:** vira gaveta (comportamento do portal atual). O prompt pede, entre 601 e 899 px, lateral recolhível de 56 px; ficou como diferença documentada.
- **Tipografia:** as ferramentas usam base de 14 px, sem a escala de 9–11 px da referência, para leitura prolongada (seção 9 permite).
- **Raios:** raios e estilos internos próprios de algumas ferramentas que não usam as classes comuns podem destoar. A varredura nos dois temas não mostrou nenhum ilegível depois das correções (vermelho chapado em Gestão › Colaboradores corrigido).
- **Calculadoras › Histórico:** não existe no código; não foi criado.
- **Botão "Suporte" da referência:** não há canal cadastrado; não foi criado.

## Não verificável aqui (sem efeitos reais)
- Envio de e-mail, aprovação de notificação, votos, pagamentos e holerites.
- Comandos para computadores, migração de segurança e upload/geração de documentos em produção.
- Isolamento entre condomínios para síndico/conselheiro: só há o teste de membro com acesso parcial; não houve teste com perfil de síndico nesta rodada.

---

# Ajustes da revisão do Codex (22/11/2026, PROMPT-AJUSTES-CLAUDE.txt)

A instância conferida pelo Codex era a **demonstração** (`http://127.0.0.1:4174/novo/`, emulador, conta fictícia). As duas portas servem a **mesma pasta** (`C:\Users\jowjo\portal-fb-revisao`): 4173 com login real, 4174 com o emulador. As correções estão nas duas. Nada foi publicado.

| # | Item | Situação | Evidência |
|---|------|----------|-----------|
| 3 | Exceção na pesquisa (`painelBusca` → `appendChild` de `null`) | **Corrigido** | A causa: o painel de resultados procurava `#topbar .search-box`, mas a casca nova move a caixa para a barra de ferramentas. Agora ele se prende à caixa que contém o campo (`els.globalSearch.closest('.search-box')`); continua um painel só por lugar e um ouvinte só. Teste: com e sem acento, maiúsculas, limpar, sem resultado, Enter, Esc, troca de rota e depois de recarregar, sem nenhuma exceção. O destino interno Procuração continua resolvido. |
| 4 | Assistente cobre o conteúdo / dois cabeçalhos | **Corrigido** | A partir de 1024 px vira uma coluna lateral (277 px, raio 9) e o conteúdo recua. Nada fica coberto em Visão geral, formulário (Procuração) e tabela (Agenda). Abaixo de 1024 px é uma janela modal: portal inerte, fundo escurecido, foco no Fechar, Esc ou clique fora fecham e o foco volta ao botão. No celular é uma folha presa ao rodapé (altura em dvh, acompanha o teclado). Na variante `?painel=1` há um cabeçalho só, o do painel: "Nova conversa" fica nele como ícone com nome acessível e chama a mesma ação da ferramenta. Saíram os emojis: entram sparkles e escudo Lucide. O aviso de dados sigilosos fica compacto. Continuam a pesquisa na internet (agora um interruptor com teclado), o histórico, o envio e os erros. O rascunho sobrevive a navegar, minimizar, fechar e reabrir. Nenhuma mensagem foi enviada. |
| 5 | Enquadramento das páginas internas | **Corrigido** | **Administração:** sem o segundo título; começa em Usuários/Abas. **Agenda:** sem "Agenda TESTE" e com uma descrição só (a da seção); o selo TESTE continua visível. **Notificações:** sem a segunda introdução; o título da aba fica só para leitor de tela. **Compras:** sem a faixa de opção única "Controle de Compras" e sem moldura de cartão em volta do módulo; abas Lista de compras/Compras recebidas no topo. **Alinhamento:** caminho, título, abas e conteúdo na mesma linha (25 px; medido em 222 px nas quatro páginas e em Documentos). **Recorte branco no claro:** o quadro declarava `color-scheme: normal`; com o sistema em escuro e o portal em claro o navegador pintava o fundo do quadro de branco. Agora herda o esquema da casca, conferido com sistema escuro + portal claro em Documentos e Agenda. |
| 6 | Acrílico em condições normais | **Verificado** | A regra que deu `#2b242a`/`backdrop-filter:none` é `@media (prefers-reduced-transparency:reduce)` em `glass.css`. Isso é o comportamento pedido, e a captura do Codex estava nessa condição. **A (permitida):** `linear-gradient(135deg,#231e2287,#30292d9e 55%,…)`, `blur(38px) saturate(1.3)`, borda `#d7ced236`, iguais ao prompt. **B (reduzida):** superfície sólida, sem filtro. **C (sem backdrop-filter):** simulado desligando a propriedade, porque o fallback por `@supports` não pode ser forçado no Chromium. Capturas `modo-A/B/C-*`. A preferência do sistema não foi alterada. |
| 7 | Favoritos acessíveis | **Corrigido** | Estrela e item viraram botões irmãos (`.vg-linha`), sem botão aninhado. Nomes: "Abrir Procuração — Documentos" e "Remover Procuração dos favoritos" / "Adicionar … aos favoritos", com `aria-pressed`. A estrela não navega e o texto não remove. Esc devolve o foco à estrela. Alvo de 32 px no computador e 44 px no toque; o nome completo fica no `title`/nome acessível (Notificações prontas). Persistência, ordem, chaves e checagem de permissão sem mudança. |
| 8 | Abas internas com semântica | **Corrigido** | `assets/glass/abas.js` (casca e todas as ferramentas): Agenda (Agenda/Clientes/…), Compras (Lista/Recebidas, e as demais `.inner-nav` da Gestão), abas do grupo de Condomínios (Compor/Prontas/Padrão/Nomenclatura), Administração (Usuários/Abas) e Senhas viram `tablist/tab/tabpanel`. Ficam com `aria-selected`, `aria-controls`, só a ativa no Tab, setas/Home/End e o foco mantido quando a ferramenta redesenha. A troca continua sendo o clique da própria ferramenta. Os filtros Pendentes/Aprovadas/Rejeitadas são filtros, não abas: ganharam `aria-pressed`. Visual: 8px 12px, 34 px, raio 5, destaque inferior vinho de 2 px; quebram linha até 600 px. |
| 9 | Estado vazio das Notificações prontas | **Corrigido** | A causa: admin sem condomínio atribuído caía num ramo que não mostrava nada, e erro de consulta virava lista vazia. Agora há estados distintos. **Carregando:** `aria-busy`. **Sem condomínio atribuído:** mensagem específica. **Nenhum resultado:** "Nenhuma notificação encontrada para os condomínios e filtros deste acesso", com orientação. **Erro:** mensagem com o código e "Tentar novamente". "Atribuir aprovadores" continua só para admin, como botão simples (sem a caixa vazia). O estado de erro foi conferido no código, não provocado no teste (não forcei falha de consulta). |
| 10 | Celular e hierarquia das ações | **Corrigido** | Botões do topo (menu/início/atualizar) e globo da gaveta no padrão discreto: raio 5, linha 1 px, ícone 18 px, alvo 44 px. Achado de passagem: o efeito de "pressionar" trocava o `translateY(-50%)` desses botões e o toque se perdia; corrigido. Gatilho da gaveta com `aria-expanded`/`aria-controls` e "Fechar menu" quando aberta; foco preso, Esc fecha e o foco volta ao gatilho. Compras: Imprimir aprovada/rejeitada contornados com ícone printer Lucide (impressão real intacta). A Gestão volta à hierarquia própria: só `.btn.primary` em vinho. Barra da Agenda em teste: ações contornadas, superfície sólida (o texto da página não aparece por baixo). |

**Testes (emulador, contas e dados fictícios; nenhum pedido à produção):**
- **Conferência dos ajustes:** 45/45.
- **Capturas e modos de transparência:** 8/8.
- **Estrela:** 20/20 (cópia do teste adaptada à estrela como botão irmão).
- **Barra lateral, focado:** 8/8.
- **Barra lateral, completo:** 46/49 em duas rodadas e 47/49 na terceira.
  - As 2 falhas de sempre vêm da saturação do servidor de teste ("client is offline").
  - A terceira ("favoritos continuam depois de recarregar") é tempo. Na mesma rodada, com leitura logo antes da checagem, os 4 favoritos estavam lá; o focado cobre gravar e reler em outra sessão.
- A suíte funcional do portal atual (117) não foi rodada: nada do portal atual mudou.

**Limites que continuam:**
- Não testados:
  - 320 px, tablet 768 em todas as páginas (só o assistente) e zoom de 200%;
  - leitor de tela real;
  - contraste medido em todos os fundos compostos.
- Isolamento de síndico/conselheiro e favoritos de duas contas reais: não testados nesta rodada.
- Login real na 4173: não verificado por mim.
- Uploads, PDF, cálculos e integrações: não exercitados.
- Os 36 módulos não foram todos reabertos; a camada comum vale para todos, mas a conferência foi das páginas citadas.
