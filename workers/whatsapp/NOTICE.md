# Atribuição e referência
O adaptador de mensagens e o fluxo de setores/assunção humana foram adaptados conceitualmente de Rito (https://github.com/matheusmongarde/rito), commit 46060192406c740ebd2e2896054c84594e681712, arquivos api/src/wa-provedores.js, api/src/webhook-whatsapp.js e api/src/atendimento.js. A implementação usa Web Crypto e D1 no lugar de Node/PostgreSQL.

A tela de atendimento (tools/whatsapp/homologacao.*) reproduz o visual e o fluxo da caixa de WhatsApp do Rito (painel/src/pages/WhatsApp.tsx, AtendimentoWhatsapp.tsx, NumerosWhatsapp.tsx e estilos do painel, mesmo commit): puxar a conversa, assinatura com o nome de quem responde, setores, respostas rápidas com atalho e simulador de cliente. Foi reescrita em HTML/JS sem React; a marca e o nome "Rito" não são usados.

Atendimento pela Z-API (31/12/2026, workers/whatsapp/zapi.js): a leitura dos avisos da Z-API (ReceivedCallback, MessageStatusCallback, conectar/desconectar) segue o adaptador de Z-API do Rito (mesmo commit acima, api/src/wa-provedores.js e api/src/webhook-whatsapp.js, licença MIT reproduzida abaixo) e a documentação pública da Z-API (https://developer.z-api.io). Ideias de funcionamento, sem código copiado, tiradas do DeskcommCRM (https://github.com/melgarafael/DeskcommCRM, licença MIT): receber também as mensagens "enviadas por mim" sem duplicar, status de entrega que só avança e deixar de fora grupos, canais e status.

Terceiros incluídos na tela:
- Inter Tight (https://github.com/rsms/inter) e Bricolage Grotesque (https://github.com/ateliertriay/bricolage): SIL Open Font License 1.1, texto completo em tools/whatsapp/FONTES-OFL.txt.
- Ícones Lucide (https://lucide.dev), desenhos copiados em SVG: licença ISC, Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT); all other copyright (c) for Lucide are held by Lucide Contributors 2022.

MIT License

Copyright (c) 2026 Matheus Bueno Mongarde e contribuidores do Rito

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
