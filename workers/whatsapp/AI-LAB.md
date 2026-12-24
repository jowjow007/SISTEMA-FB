# Laboratório multi-IA — Fonseca Braga SAC

Ambiente separado da central de conversas. Não conectar histórico Digisac, exportações do celular, mensagens Meta, Google Drive ou quaisquer dados reais a este endpoint. A base de conversas nunca é consultada; D1 guarda somente o contador agregado de tentativas. A recuperação usa um catálogo fixo sintético com isolamento por cliente. Não há entrada livre; a saída é apenas uma prévia de avaliação, nunca uma mensagem, aprovação ou fila de envio.

## Provedores
Inspirado no registro de provedores do [Rito](https://github.com/matheusmongarde/rito/blob/46060192406c740ebd2e2896054c84594e681712/api/src/ia.js), com implementação própria para o Worker:
- OpenAI: Responses API; `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_SYNTHETIC_LAB_ENABLED`.
- Claude: Messages API oficial; `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_SYNTHETIC_LAB_ENABLED`.
- Gemini: GenerateContent API oficial; `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_SYNTHETIC_LAB_ENABLED`.
- Sem IA: texto-modelo local, sem chamada externa nem consumo de quota.
- Ollama: catálogo exibe opção indisponível. Requer servidor de inferência próprio e canal autenticado e privado a definir; localhost do escritório não é acessível diretamente pelo Cloudflare Worker. Não expor porta pública de Ollama. Avaliar modelo e recursos antes de implementar conector.

Não implementar os modos experimentais do Rito de reaproveitamento de sessão de assinaturas pessoais. A seleção é manual: o laboratório usa só o provedor escolhido, sem repetição, fallback ou envio a vários provedores simultaneamente.

## Configuração de teste
1. Criar projetos de API separados para os provedores escolhidos; configurar limites/alertas de gasto e chaves exclusivas. A assinatura dos aplicativos de chat não equivale ao consumo de API.
2. No ambiente isolado aplicar a migração `0003_ai_lab.sql` em `fb-whatsapp-dev`, após as anteriores. Não aplicar à produção.
3. Cadastrar chaves como Secrets no Worker de homologação, nunca no GitHub, navegador ou prints.
4. Escolher modelo disponível em cada projeto, compatível com seu endpoint e limite de 600 tokens de saída; configurar a variável *_MODEL. Manter STAGE=homologacao. Ativar somente os flags dos provedores autorizados. Todos os flags externos começam false.
5. Acessar tools/whatsapp/homologacao.html no host de teste com administrador Firebase/D1. Abrir Laboratório de IA, escolher provedor e um dos casos sintéticos, gerar resposta e avaliar fontes e uso. Repetir com outro provedor para comparação. Não depende da liberação da Meta.

## Segurança e limites
- GET/POST /api/ai-lab: origem autorizada, autenticação Firebase e papel admin. POST aceita apenas caseId de lista fechada e provider opcional da lista fechada (omissão mantém OpenAI).
- Cota atômica de 20 tentativas externas/dia UTC compartilhada entre provedores, inclusive falhas. Não é teto financeiro; além dela configurar limites nas contas dos provedores.
- Timeout de 20 segundos, sem redirecionamentos, ferramentas, URLs personalizadas, reenvios ou persistência da resposta. Credenciais separadas, nunca retornadas à interface.
- OpenAI usa store:false; isso não garante retenção zero. As políticas de tratamento de dados dos demais provedores também devem ser avaliadas antes de qualquer uso real. O conteúdo admissível aqui é integralmente fictício.
- Desligar flag ou revogar a chave para interromper o respectivo provedor. Sem IA permanece apenas como comparação local.
- O futuro roteamento por tarefa e o uso de conversas reais exigem outra etapa, avaliação de confidencialidade, segregação e autorização.

## Referências
- https://platform.openai.com/docs/api-reference/responses
- https://platform.claude.com/docs/en/api/messages/create
- https://ai.google.dev/api/generate-content
- https://docs.ollama.com/quickstart

Testes: node --test tests/whatsapp/*.test.mjs. As APIs são simuladas; nenhum teste pago ou implantação foi realizado.
