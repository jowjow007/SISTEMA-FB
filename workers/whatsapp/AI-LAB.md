# Laboratório de IA — Fonseca Braga SAC

Escopo autorizado: desenvolvimento e testes exclusivamente com dados fictícios.
O laboratório é separado da central de conversas e está desabilitado por padrão. Não conectar histórico Digisac, exportações do celular, mensagens Meta, Google Drive ou quaisquer dados reais a este endpoint. Não usa a base D1 de conversas; o único acesso a D1 é o contador agregado de tentativas. A recuperação usa um catálogo fixo de exemplos sintéticos no próprio código e filtra as fontes fictícias por cliente antes da chamada. Não há campo de entrada livre. A resposta é exibida apenas para avaliação, nunca inserida em conversa, rascunho aprovado ou fila WhatsApp.

## Ativação posterior, somente em homologação
1. Criar um projeto de API OpenAI de teste, com acesso restrito, chave exclusiva de serviço e limites/alertas de gasto. A assinatura ChatGPT não inclui automaticamente o consumo da API.
2. No ambiente já isolado, aplicar a migração adicional `0003_ai_lab.sql` no banco `fb-whatsapp-dev`, depois das duas migrações anteriores. Não aplicar a produção.
3. No Worker de teste, cadastrar `OPENAI_API_KEY` como **Secret**. Não colocar chave no arquivo de configuração, no navegador, no GitHub ou em prints.
4. Configurar `OPENAI_MODEL` com um modelo disponível no projeto, compatível com Responses API e geração de texto. Manter `STAGE=homologacao`. Só então ativar `OPENAI_SYNTHETIC_LAB_ENABLED=true`. Não é necessário liberar a Meta antes de testar o laboratório. Os flags de envio Meta e de rascunho local continuam independentes.
5. Acessar `tools/whatsapp/homologacao.html` no host de teste com usuário administrador Firebase/D1. Clicar em Laboratório de IA, selecionar um dos três cenários e clicar em Gerar resposta de teste. Conferir texto, fontes recuperadas e tokens informados pela API.

## Limites e segurança
- Endpoint `GET/POST /api/ai-lab`, com origem autorizada, autenticação Firebase, acesso D1 e papel admin. POST aceita somente um objeto JSON com `caseId` de uma lista fechada.
- 20 tentativas por dia UTC por banco de homologação, inclusive falhas. Reserva atômica antes da requisição, sem repetição automática. Limite de 600 tokens de saída por chamada; não é limite financeiro em reais ou dólares. Definir limite de gastos no projeto OpenAI.
- Usa Responses API em `https://api.openai.com/v1/responses` com `store:false`, sem ferramentas, sem envio de metadados de usuários e sem redirecionamentos HTTP. O parâmetro não garante retenção zero pelo provedor; neste laboratório o conteúdo é inteiramente sintético.
- O resultado não é persistido; contador de tentativas não contém identificador pessoal, texto ou chave. Erros do provedor são tratados sem mostrar o payload bruto.
- Desligar `OPENAI_SYNTHETIC_LAB_ENABLED` ou revogar a chave para desativar as chamadas. Não existe modo de enviar texto real neste endpoint.
- A adoção de IA nas conversas reais continua pendente de autorização específica e revisão de isolamento, finalidade, tratamento de dados, retenção e segurança. Não basta alterar um flag para conectá-las.

Documentação oficial:
- https://developers.openai.com/api/docs/guides/text
- https://developers.openai.com/api/docs/guides/your-data
- https://developers.openai.com/api/docs/guides/production-best-practices

Testes locais: `node --test tests/whatsapp/ai-lab.test.mjs`. A API é simulada no teste; nenhuma chamada paga ou implantação foi realizada.
