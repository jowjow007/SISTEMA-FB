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
