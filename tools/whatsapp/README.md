# FB WhatsApp AI — primeira entrega (homologação)

Novo módulo independente, em branch de desenvolvimento. Nenhuma configuração em produção é alterada. Não há conexão real, envio externo, credenciais ou dados de clientes neste repositório. Interface original do Portal FB; integração e fluxo de atendimento inspirados pelo Rito (licença MIT, veja workers/whatsapp/NOTICE.md).

## Demonstração local
Na raiz do projeto: `python -m http.server 8080`, depois abrir `http://localhost:8080/tools/whatsapp/`.
O navegador usa apenas dados sintéticos em memória. É possível pesquisar, filtrar, assumir/soltar, transferir, finalizar, simular mensagem, registrar nota privada, usar resposta rápida e testar a aprovação de uma sugestão fictícia. Para aprovar, troque de Atendente para Advogado revisor. Não é autenticação real.

## Pipeline histórico
`python scripts/digisac-importer/importar.py "/caminho/privado/chamados.csv"` (só relatório agregado).
Opcional: `--private-jsonl /caminho/privado/chamados.jsonl` cria arquivo novo, privado, fora de qualquer repositório Git. Nunca versionar exportações ou usar dados reais no simulador. O CSV de relatório de chamados é metadata administrativa + alguns resumos, **não transcrições de mensagens**. Solicitar exportação adicional das mensagens com datas, autores, anexos e IDs. Não marcar resumos como conhecimento validado por padrão. O JSONL é artefato de staging; ainda não há carga no D1 em produção.

## Backend de teste (ainda não implantado)
`workers/whatsapp/` contém Worker, configuração de exemplo, migração D1, autenticação Firebase (JWT assinado + cadastro ativo + acesso específico D1) e rotas iniciais. O administrador precisa criar o acesso D1 por UID em ambiente de teste; clientes externos ficam excluídos. O webhook Meta exige assinatura HMAC com App Secret e o ID do número configurado. Eventos são registrados no banco antes do ACK e encaminhados à Queue, com deduplicação por ID. A rota de envio está **desativada** deliberadamente; não conectar número de produção. IDs de mídia são preservados, mas o download para R2, verificação de malware, o fluxo de modelos aprovados e envio real ainda precisam de implementação.

Antes de publicar: provisionar Firebase de teste, D1, Queue/DLQ, segredos no Cloudflare, instalar ferramentas de teste, executar migrações somente no ambiente de teste. Separar permissões por cliente antes de disponibilizar dados reais. Não usar links públicos. Autorização explícita antes de mudar menus, regras, Workers, main ou Meta. Não há página publicada, nem mudança de DNS.

## Testes locais
- `node --test tests/whatsapp/core.test.mjs` (Node 24+, SQLite em memória).
- `python tests/whatsapp/import_test.py` (Python 3.12+, dados fictícios).
- Abrir o simulador local e verificar filtros, transferência, nota, aprovação independente e chegada de nova mensagem.

## Próximas etapas
1. Integrar interface ao Firebase e API de teste; autorização granular por cliente, departamento e ações. Testar revogação e isolamento com emulador.
2. Recebimento/armazenamento de mídias, outbox com estados de incerteza, deduplicação e reconciliação. Templates Meta e janela de 24 h. Testar número separado.
3. Importação privada e conferência dos dados (contatos, chamados, históricos integrais, anexos). Relacionar cliente por confirmação humana. Não inferir mensagens de resumos.
4. RAG privado com filtros antes/depois da pesquisa, fontes, aprovação por advogado, limites e testes de vazamento. Inicialmente apenas sugestões.
5. Google Drive com acesso restrito. Migração do número somente após validar titularidade WABA, grupos, backup e contingência.

## Histórico do aparelho (alternativa ao backup Digisac)
Veja [o roteiro de staging privado](../../scripts/whatsapp-history/README.md). O importador local adicional reconhece TXT Android/iOS em formato dia/mês e CSV canônico, oferece prévia de contagens sem armazenar dados, cria SQLite privado opcional e coloca todas as conversas em revisão, sem ativar RAG. Não interpreta backups Google criptografados diretamente. A carga no backend, associação segura por cliente e validação do formato efetivamente recebido continuam pendentes.

## Segunda entrega — interface conectada e envio de teste
A página [homologacao.html](homologacao.html) usa login Firebase e API do Worker quando configurada. O [roteiro de ativação](../../workers/whatsapp/HOMOLOGACAO.md) descreve recursos separados, permissões, webhook, envio com aprovação e recuperação lexical inicial e rascunho local (sem envio a IA externa). Os flags de envio e IA ficam desativados por padrão; não houve implantação. O texto anterior sobre envio desativado descreve a primeira entrega, não o novo caminho opt-in exclusivo de teste.

## Laboratório OpenAI (dados fictícios)
O administrador de homologação pode acessar um laboratório separado na interface conectada. Três cenários fixos exemplificam recuperação de fontes e geração de texto pela Responses API quando configurada. Não há entrada livre, acesso ao histórico nem envio ao WhatsApp. Consulte [o roteiro de ativação](../../workers/whatsapp/AI-LAB.md). Testes locais simulam a API; não houve chamada real ou implantação.

## Central Secretária FB — evolução do SAC
A interface autenticada tem a marca oficial FB, busca de mensagens, etiquetas, prioridade, ficha e retorno, respostas rápidas, indicadores por departamento e triagem local sem IA externa. Os novos dados são armazenados nas tabelas aditivas wa_sac_* apenas no D1 de homologação, criadas idempotentemente na primeira chamada autenticada. A visibilidade usa o mesmo filtro por cliente da caixa de atendimento. O envio real e a IA de conversas continuam desativados. Não há conexão com outros números, download de anexos, gateway não oficial, campanhas ou agenda real. Os módulos jurídicos e financeiros existentes do Portal FB não são duplicados.

## Operações de homologação
O menu Operações oferece assistente em cenários fixos, planejamento de campanhas com segmentos fictícios e revisão independente, modelos de mensagem internos, canais lógicos de teste e status das integrações. Anexos lista referências com avaliação administrativa e prévia local de imagem/áudio (PDF: metadados); não há download Meta, upload, antivírus, transcrição nem armazenamento de arquivos. Não há envio de campanha, conexão de números extras, agendamento real ou chamada externa. As tabelas wa_ops_* são aditivas e exclusivas do D1 de homologação; não aplicam alterações a módulos existentes.

### Google Drive e Agenda (homologação)

No centro de Operações, o administrador encontra **Google Drive e Agenda**. Configure um cliente OAuth Web no projeto de teste, habilite as APIs Google Drive e Google Calendar e autorize a origem HTTPS `https://portal-fb-sac-dev.pages.dev`. Informe somente o Client ID público; a autenticação usa Google Identity Services no navegador, com `drive.file` e `calendar.app.created`. Use uma conta Google exclusiva de teste.

Após consentimento, crie a pasta e a agenda secundária pelo portal. Os recursos são marcados e conferidos antes de cada operação. É possível criar um arquivo textual fictício e um evento fictício de 30 minutos sem convidados ou notificações, e consultar até 50 itens criados pelo aplicativo. Nenhum arquivo existente ou calendário principal é importado. O token de acesso fica em memória, é descartado ao sair do menu ou encerrar a sessão, e expira; não há sincronização de fundo ou refresh token. D1 armazena apenas identificadores por administrador, nunca tokens Google. Uma nova autorização pode ser necessária ao reabrir a integração. Sem consentimento real, os testes automatizados usam respostas simuladas, não comprovam chamadas reais ao Google.
