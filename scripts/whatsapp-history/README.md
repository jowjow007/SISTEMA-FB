# Importar histórico do aparelho — preparação privada

Não é uma ferramenta para baixar ou descriptografar o backup Google. Primeiro exporte o histórico com uma ferramenta autorizada pelo escritório, localmente e sem alterar o número, desinstalar o WhatsApp ou trocar de provedor. Guarde a exportação original em armazenamento restrito e criptografado. Não envie chaves, senhas, bancos ou conversas ao GitHub.

## Formatos

- TXT, uma conversa por arquivo, com data dia/mês/ano e relógio de 24 horas, nos padrões Android e iOS testados. A identificação do participante é provisória; todas as direções são desconhecidas. Conteúdo multiline é preservado.
- CSV UTF-8 canônico (separador vírgula, ponto e vírgula ou tabulação). Para exportações de terceiros e Excel, será necessário confirmar e adaptar os cabeçalhos reais. Colunas obrigatórias: `chat_id,sent_at,sender,direction,body`. Opcionais: `media_ref,message_id`. Data ISO 8601 com fuso. Direção: in, out, unknown ou system.
- Os relatórios administrativos Digisac são processados pelo importador separado. Não constituem mensagens.
- ZIP, backup criptografado, XLSX, bancos proprietários, anexos binários e formatos de data diferentes não são interpretados diretamente. Não copie os dados para a pasta do projeto.

## Segunda-feira: roteiro local

Na raiz do projeto, em ambiente controlado:

    python scripts/whatsapp-history/importar.py /caminho/privado/exportacoes

Prévia sem gravar banco; saída contém contagens agregadas, não nomes ou mensagens.
Para criar um banco SQLite novo fora do Git:

    python scripts/whatsapp-history/importar.py /caminho/privado/exportacoes --private-db /caminho/privado/historico.sqlite

Não sobrescreve arquivos existentes; mantém permissão 0600 em sistemas POSIX. Use disco criptografado e ACL apropriada (especialmente Windows). O banco não é criptografado pelo script. Falha de análise reverte as inserções do lote; um arquivo de banco vazio pode permanecer. A deduplicação é por SHA-256 de arquivo idêntico, não por texto de mensagem. Exportações diferentes que se sobrepõem precisam de reconciliação antes de entrar no Portal; IDs de origem são preservados quando fornecidos.
 
## Antes de habilitar o Portal

1. Validar amostra, datas, quantidade, participantes, origem, cobertura e referências a anexos. Não inferir direção de mensagens, números de telefone ou cliente pelo nome.
2. Reconciliar sobreposições e associar cada conversa ao cliente por conferência humana, usando o CSV Digisac como referência administrativa quando aplicável.
3. Baixar e conferir os anexos em armazenamento privado; o importador só preserva referências explícitas do CSV, e marcadores textuais no TXT.
4. Implementar/conferir carga autenticada para ambiente separado, permissões por cliente e auditoria. O SQLite é somente staging; nenhum dado entra automaticamente em D1, Firebase, RAG ou WhatsApp.
5. Indexar apenas conteúdo autorizado, com isolamento por cliente e aprovação humana de conhecimento reutilizável; não enviar mensagens automaticamente.
6. Homologar com dados fictícios e número de teste antes de qualquer operação real.

O formato que vier do aparelho determinará se precisamos de um adaptador adicional. Nenhuma conexão ao telefone, Google ou Digisac é feita pelo importador.

Testes: `python tests/whatsapp/history_test.py`.
