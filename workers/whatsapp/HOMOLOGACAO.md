# Fonseca Braga SAC — roteiro de ativação em ambiente isolado

O aplicativo Meta já existe; o número de teste foi disponibilizado, mas o primeiro envio falhou com 130497 (restrição por país), e a empresa está em verificação. Não ativar o número de atendimento da Digisac. Esta branch não é implantação. Não copie segredos, exportações ou dados reais para o repositório.

## 1. Provisionamento (somente depois de autorização para criar recursos)
- Criar projeto Firebase exclusivo de teste; habilitar Email/Password e Firestore. Usar `firebase.test.rules` EXCLUSIVAMENTE nesse projeto. Criar dois usuários fictícios com senhas fortes: atendente e revisor. No Firestore, via console administrativo, criar `users/<uid>` para cada um: `acesso: "ativo"`, `role: "membro"` (ou "admin" para administrador), `tabs: ["fb-whatsapp"]`. Nunca permitir que usuários alterem esse documento. Não reutilizar o Firebase de produção.
- Criar Worker `portal-fb-whatsapp-dev`, banco D1 `fb-whatsapp-dev`, filas `fb-wa-in-dev` e `fb-wa-in-dlq-dev` no Cloudflare, separados dos existentes.
- Copiar `wrangler.example.toml` para configuração local privada e substituir apenas placeholders. Usar domínio HTTPS de homologação em PORTAL_ORIGIN (sem barra final). Aplicar 0001 e 0002 ao D1 de teste e conferir tabelas. Não aplicar ao banco existente.
- Configurar os segredos do Worker pelo painel Cloudflare > Variables and Secrets (tipo Secret), não pelo Git: META_APP_SECRET, META_VERIFY_TOKEN (random longo criado pelo operador), META_ACCESS_TOKEN (novo token de teste). Configurar META_PHONE_NUMBER_ID do TESTE, TEST_RECIPIENTS com números autorizados como apresentados no webhook (somente dígitos, separados por vírgula), META_API_VERSION conforme painel Meta; STAGE=homologacao; manter META_SEND_ENABLED=false e AI_DRAFT_ENABLED=false. Se houver divergência entre número exibido e ID WhatsApp no Brasil, usar os identificadores efetivamente verificados no próprio webhook. Não cadastrar o telefone da Digisac.
- Implantar o Worker apenas nesse ambiente, conferir /health. Hospedar arquivos de tools/whatsapp em host isolado (não usar main nem portal atual). Copiar config.example.js para config.js, inserir origem HTTPS do Worker e configuração pública do Firebase de teste. O login real é em homologacao.html; index.html permanece demonstração.
- Inserir permissões D1 com UIDs do Firebase de TESTE (via administração privada):
  `INSERT INTO wa_access(uid,role,active) VALUES ('UID_ADMIN','admin',1),('UID_ATENDENTE','agent',1),('UID_REVISOR','reviewer',1);`
  UIDs devem existir e perfil admin só pode ser concedido a administrador Firebase. Não confiar na interface para permissões. Em homologação, admin vê a entrada sem cliente. Depois de primeira entrada do contato de teste, admin deve vincular manualmente a um cliente fictício (não por nome/número inferido). Exemplo parametrizado:
  `UPDATE wa_contacts SET client_id='cliente-ficticio' WHERE id='ID_CONTATO_DE_TESTE';`
  `INSERT INTO wa_client_access(uid,client_id) VALUES ('UID_ATENDENTE','cliente-ficticio'),('UID_REVISOR','cliente-ficticio');`
  A equipe só vê clientes expressamente permitidos (ou contato ainda sem cliente já atribuído). Departamento não concede acesso por si só. Não usar essas rotinas administrativas manuais com dados reais.

## 2. Webhook Meta
- No app Fonseca Braga SAC, em Conectar no WhatsApp > configuração/webhooks, informar Callback URL `https://<WORKER-TESTE>/webhook/meta` e o mesmo verify token do Worker. Assinar campo messages e confirmar que o app está inscrito na conta de mensagens de teste. Usar apenas destinatários de teste.
- O código checa HMAC SHA-256 no corpo original, filtra número e lista de teste antes de gravar eventos, registra antes do ACK e processa via Queue. Confirmar IDs aceitos/de-duplicados no D1. Testar resposta do celular, receber webhook e abrir a conversa. Os eventos armazenados ainda precisam de política automática de expiração antes da produção.

## 3. Envio
- Só depois de resolver 130497 e validar recepção, trocar META_SEND_ENABLED para true no Worker de homologação. A Meta manda inicialmente sua mensagem modelo pelo painel; responder do celular para abrir a janela de 24h.
- Entrar como atendente, assumir a conversa, escrever a resposta e clicar em Enviar (desde 26/12/2026 não há aprovação por segunda pessoa: decisão do escritório para não travar a operação). A IA não chama a Meta; sugestões só entram no texto quando a pessoa clica em "Usar no texto". O backend checa atribuição (ou admin), conversa aberta, entrada real recente, janela de 24 h e allowlist; reserva um outbox por pedido de envio e não repete automaticamente.
- O estado Aceita pela API não garante entrega; acompanhar webhook sent/delivered/read/failed. Exemplo 130497 aparece como falha com código. Timeout ou resposta não confirmada = incerto, exige investigação manual. Se uma execução for interrompida entre reserva e resultado, o estado pode permanecer pendente/sending: não reenviar; reconciliar primeiro. Modelos fora da janela, mídia de saída e automação de envio não estão ativos.

## 4. IA / RAG inicial
- Somente dados sintéticos/autorizados em homologação. Inserir fontes fictícias em wa_knowledge como pending, e validar administrativamente apenas depois de revisão. Institutional só pode conter informações gerais sem sigilo de clientes; client requer client_id. Por exemplo:
  `INSERT INTO wa_knowledge VALUES ('kb-test-1',NULL,'institutional','Texto fictício: nossa recepção encaminha a consulta ao advogado responsável.','fonte-ficticia','validated');`
- AI_DRAFT_ENABLED=true habilita somente o rascunho local de texto fixo com referências recuperadas. Nesta versão, nenhum texto é transmitido a serviço de IA externo. Integração com API de modelo exige autorização expressa sobre dados, destinatário, finalidade, retenção e segurança, seguida de implementação e teste.
- Busca lexical inicial (até 500 fontes validadas elegíveis, cinco resultados), filtro SQL por cliente e estado ANTES de usar texto. Nenhum texto é transmitido a um modelo. Sem geração externa, embeddings ou busca vetorial ainda. Rascunho local salvo como draft, com IDs das fontes recuperadas e contexto; nova mensagem invalida rascunho ou aprovação anterior. Revisão humana obrigatória; fontes recuperadas não provam que cada alegação do texto está correta.
- Antes de produção: melhorar recuperação, testar ataques de prompt injection/vazamento, configurar orçamento e rate limits de aplicação, revisar isolamento (incluindo associação/revogação), tratamento de mídias e retenção, validar autorização jurídica da base, implementar carga histórica controlada e Google Drive, interfaces para vincular cliente e aprovar conhecimento, acesso granular, modelos Meta, monitoramento e plano de contingência.

## Testes
`node --test tests/whatsapp/*.test.mjs` (Node 24); `python tests/whatsapp/import_test.py`; `python tests/whatsapp/history_test.py`. Testes locais usam SQLite em memória, HTTP simulado e dados fictícios; não provam integração efetiva com Cloudflare/Firebase/Meta. Realizar testes de integração e navegador antes de habilitar qualquer envio.

## 5. Laboratório OpenAI com conteúdo sintético
O [laboratório separado](AI-LAB.md) implementa chamadas à Responses API somente com exemplos fixos fictícios. Aplicar também a migração 0003 no banco exclusivamente de homologação. A integração com conversas reais permanece local; o laboratório não lê histórico ou contatos, nem insere respostas na fila de envio. Ambos os flags de IA ficam desligados por padrão. Ver roteiro específico antes de habilitar o laboratório.

## 6. Ativação controlada de envio após desbloqueio Meta (26/12/2026)

A conta de teste foi liberada segundo consulta enviada pelo administrador, e a mensagem hello_world foi recebida no seu celular. Isso ainda não prova recebimento pelo Worker. O diagnóstico no menu Operações > Diagnóstico WhatsApp consulta o estado real quando houver credencial e conta registros recebidos/entregues apenas para o número de teste.

Para ativar o envio manual, cadastrar `META_ACCESS_TOKEN` **como segredo do ambiente GitHub Actions de homologação**, nunca no repositório ou chat. Usar token do app Fonseca Braga SAC com whatsapp_business_messaging e whatsapp_business_management, restrito aos ativos de teste. O deploy verifica a identidade de cada ativo no health_status e a inscrição do app na WABA antes de transferir o segredo ao Worker e habilitar envio. Sem token, permanece desligado. Token temporário expira; se a verificação falhar, renovar a credencial. O deploy não envia mensagens. Reexecutar o workflow FB SAC - homologacao no ramo feature/fb-whatsapp-ai após cadastrar o segredo.

Responder ao hello_world usando somente o celular autorizado, texto fictício. O envio exige entrada recente com identificador Meta, janela aberta, atendimento assumido (ou admin) e clique explícito em Enviar. Nenhuma liberação de produção, ativação automática de campanhas, chamadas SIP, IA externa em conversas ou publicação do app está incluída.
