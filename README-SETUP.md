# Portal Fonseca e Braga — guia de configuração

Site estático (funciona no GitHub Pages, igual ao painel-tv e ao painel-recepção),
com login de verdade via **Firebase Authentication** e controle de quais abas cada
pessoa vê, guardado no **Firestore**. Não precisa manter servidor nenhum — tudo
roda no navegador, o Firebase (gratuito no plano Spark) cuida das senhas.

## Versão

O número de versão aparece ao lado de "Portal Fonseca e Braga" no topo do sistema
(`<span class="version-tag">vN</span>`, dentro de `index.html`). **Convenção: toda
vez que qualquer coisa for alterada no sistema — o portal principal ou qualquer
ferramenta em `tools/*` — incremente esse número em 1 antes de publicar.** Isso
vale para qualquer conversa/sessão que mexer neste repositório, não só a que criou
o portal, para que o número reflita o estado real do sistema como um todo (não é
por arquivo, é uma versão única para tudo).

## 1. Criar o projeto no Firebase

1. Acesse https://console.firebase.google.com e clique em **"Adicionar projeto"**.
2. Dê um nome (ex: `portal-fonseca-braga`) e conclua a criação (pode desativar o
   Google Analytics, não é necessário).
3. No painel do projeto, clique no ícone **`</>`** ("Web") para registrar um app
   da Web. Dê um apelido (ex: `portal-web`) e **não** marque Firebase Hosting
   (vamos usar o GitHub Pages, como os outros painéis).
4. Copie o objeto `firebaseConfig` mostrado na tela e cole em
   [`firebase-config.js`](firebase-config.js) deste projeto, substituindo os
   valores `COLE_AQUI...`.

## 2. Ativar login por e-mail/senha

1. No menu lateral, vá em **Build > Authentication > Sign-in method**.
2. Clique em **E-mail/senha** e ative a primeira opção (deixe "Link de e-mail"
   desativado).

## 3. Criar o banco de dados (Firestore)

1. No menu lateral, vá em **Build > Firestore Database > Criar banco de dados**.
2. Escolha o modo de produção e a região mais próxima (ex: `southamerica-east1`
   — São Paulo).
3. Depois de criado, vá na aba **Regras** e cole:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() { return request.auth != null; }
    // Revisão de segurança (01/11/2026, OWASP ASVS 4.0.3 V4 — controle de acesso).
    // Estar logado NÃO basta: o acesso depende do campo users/{uid}.acesso == 'ativo', que só o admin grava
    // (aprovação explícita em Administração › Usuários). Autocadastro entra como 'pendente'; "Revogar" grava
    // 'bloqueado'; "Excluir" apaga o cadastro e cria acessosRevogados/{uid}, que impede o autocadastro de novo.
    // As abas sozinhas não liberam dados (ver isAtivo). mustChangePassword é só aviso de tela (a própria
    // pessoa consegue zerá-lo), por isso não entra em nenhuma decisão de acesso.
    function temCadastro() {
      return isSignedIn() && exists(/databases/$(database)/documents/users/$(request.auth.uid));
    }
    function meuCadastro() {
      return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
    }
    // Além da aprovação explícita, exige ao menos uma aba (ou ser admin). Abas e papel só o admin grava, também nas
    // regras antigas; já o campo "acesso" a própria pessoa podia gravar antes desta versão ser publicada. Assim, um
    // autocadastro (sem abas) que tenha se marcado como "ativo" antes da publicação continua sem acesso.
    function isAtivo() {
      return temCadastro() && meuCadastro().get('acesso', '') == 'ativo'
        && meuCadastro().get('role', '') in ['admin', 'gestor', 'membro', 'cliente']
        && (meuCadastro().get('role', '') == 'admin' || meuCadastro().get('tabs', []).size() > 0);
    }
    function isEquipe() {
      return isAtivo() && meuCadastro().role in ['admin', 'gestor', 'membro'];
    }
    function isAdmin() {
      return isAtivo() && meuCadastro().role == 'admin';
    }
    function isGestor() {
      return isAtivo() && meuCadastro().role == 'gestor';
    }
    function acessoRevogado() {
      return exists(/databases/$(database)/documents/acessosRevogados/$(request.auth.uid));
    }
    // Robô (Agenda Astrea no PC do escritório): só pela UID, com robos/{uid} criado pelo admin.
    // E-mail não serve: qualquer pessoa pode criar no Auth uma conta com um e-mail ainda não usado.
    function isRobo() {
      return isSignedIn() && exists(/databases/$(database)/documents/robos/$(request.auth.uid));
    }
    match /users/{userId} {
      // a própria pessoa lê o próprio cadastro mesmo pendente/bloqueada (é o que mostra a tela de "aguardando")
      allow read: if isSignedIn() && (request.auth.uid == userId || isAdmin());
      // admin cria contas (Administração › Usuários). O autocadastro entra 'pendente', sem abas, como membro,
      // só com os campos do formulário — e não é aceito para quem foi excluído (acessosRevogados).
      allow create: if isAdmin() || (
                      isSignedIn() && request.auth.uid == userId
                      && !acessoRevogado()
                      && request.resource.data.role == 'membro'
                      && request.resource.data.tabs.size() == 0
                      && request.resource.data.get('acesso', 'pendente') == 'pendente'
                      && request.resource.data.get('patrimonioVerTudo', false) == false
                      && request.resource.data.get('deptoAtual', '') == ''
                      && request.resource.data.keys().hasOnly(['email', 'displayName', 'role', 'tabs', 'acesso', 'cpf', 'rg', 'oab',
                           'estadoCivil', 'nacionalidade', 'telefone', 'endereco', 'dataIngresso', 'pixTipo', 'pixChave',
                           'banco', 'agencia', 'conta', 'deptoAtual', 'patrimonioVerTudo', 'createdAt'])
                    );
      // a própria pessoa (ativa) só altera dados pessoais/bancários; papel, acesso, abas, remuneração, cargo,
      // permissões e visão do patrimônio são do admin. A data de entrada só pode ser preenchida enquanto vazia.
      allow update: if isAdmin() || (
                      isAtivo() && request.auth.uid == userId
                      && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['cpf', 'rg', 'oab', 'estadoCivil',
                           'nacionalidade', 'telefone', 'endereco', 'emailAlternativo', 'dataIngresso', 'mustChangePassword',
                           'pixTipo', 'pixChave', 'banco', 'agencia', 'conta', 'dadosBancariosEm', 'sugestoesNotificadas'])
                      && (!('dataIngresso' in request.resource.data.diff(resource.data).affectedKeys())
                          || resource.data.get('dataIngresso', '') == '')
                      && request.resource.data.get('mustChangePassword', false) == false
                    );
      allow delete: if isAdmin();
    }
    // Contas excluídas: impede recriar o próprio cadastro com uma sessão que ainda esteja aberta.
    match /acessosRevogados/{uid} {
      allow read, write: if isAdmin();
    }
    // Registro das ações de segurança do admin (migração de acesso, patrimônio, robôs): só cria e lê.
    match /auditoriaSeguranca/{docId} {
      allow read: if isAdmin();
      allow create: if isAdmin() && request.resource.data.porUid == request.auth.uid
                    && request.resource.data.em == request.time;
      allow update, delete: if false;
    }
    // Dados que antes ficavam no HTML público (painel de Números, clientes de Condomínios e relatórios em PDF).
    match /dadosPrivados/{chave} {
      allow read: if isEquipe();
      allow write: if isAdmin();
    }
    match /arquivosPrivados/{arquivoId} {
      allow read: if isEquipe();
      allow write: if isAdmin();
      match /partes/{n} {
        allow read: if isEquipe();
        allow write: if isAdmin();
      }
    }
    match /tabs/{tabId} {
      allow read: if isSignedIn();   // catálogo de abas (rótulos/URLs), necessário para montar o menu
      allow write: if isAdmin();
    }
    match /perfis/{uid} {
      allow read: if isAtivo() || (isSignedIn() && request.auth.uid == uid);
      // o autocadastro grava o próprio perfil (foto/nascimento) antes da aprovação; quem foi excluído não recria
      allow create: if (isSignedIn() && request.auth.uid == uid && !acessoRevogado()) || isAdmin();
      allow update, delete: if isAtivo() && (request.auth.uid == uid || isAdmin());
    }
    match /sugestoes/{sugestaoId} {
      allow read: if isAtivo();
      allow create: if isAtivo()
                    && request.resource.data.autorUid == request.auth.uid
                    && request.resource.data.status == 'aberta'
                    && request.resource.data.texto is string
                    && request.resource.data.texto.size() > 0
                    && request.resource.data.texto.size() <= 2000
                    && request.resource.data.autorNome is string
                    && request.resource.data.autorNome.size() > 0
                    && request.resource.data.autorNome.size() <= 120
                    && request.resource.data.autorNome.matches('.+ .+')
                    && request.resource.data.motivoExclusao == null;
      allow update: if isAdmin()
                    && resource.data.status == 'aberta'
                    && request.resource.data.texto == resource.data.texto
                    && request.resource.data.autorUid == resource.data.autorUid
                    && request.resource.data.autorNome == resource.data.autorNome
                    && request.resource.data.criadoEm == resource.data.criadoEm
                    && request.resource.data.status in ['implantada', 'excluida']
                    && request.resource.data.decididoPor is string
                    && request.resource.data.decididoEm == request.time
                    && (request.resource.data.status == 'implantada'
                        ? request.resource.data.motivoExclusao == null
                        : (request.resource.data.motivoExclusao is string && request.resource.data.motivoExclusao.size() > 0));
      // Admin pode editar/remover observação em sugestão já implantada
      allow update: if isAdmin()
                    && resource.data.status == 'implantada'
                    && request.resource.data.texto == resource.data.texto
                    && request.resource.data.autorUid == resource.data.autorUid
                    && request.resource.data.status == 'implantada';
      allow delete: if isAdmin();
    }
    match /conversas/{conversaId} {
      allow read: if isAtivo() && request.auth.uid in resource.data.participantes;
      allow create: if isAtivo()
                    && request.auth.uid in request.resource.data.participantes
                    && request.resource.data.participantes.size() >= 2
                    && request.resource.data.criadoPor == request.auth.uid;
      allow update: if isAtivo()
                    && request.auth.uid in resource.data.participantes
                    && request.auth.uid in request.resource.data.participantes;
      allow delete: if false;

      match /mensagens/{mensagemId} {
        allow read: if isAtivo()
                    && request.auth.uid in get(/databases/$(database)/documents/conversas/$(conversaId)).data.participantes;
        allow create: if isAtivo()
                      && request.auth.uid in get(/databases/$(database)/documents/conversas/$(conversaId)).data.participantes
                      && request.resource.data.autorUid == request.auth.uid;
        allow update: if isAtivo()
                      && request.auth.uid in get(/databases/$(database)/documents/conversas/$(conversaId)).data.participantes
                      && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['lidaPor','reacoes']);
        allow delete: if false;
      }
    }
    match /chatPrefs/{uid}/{document=**} {
      allow read, write: if isAtivo() && request.auth.uid == uid;
    }
    match /pendGrupos/{grupoId} {
      allow read, delete: if isAtivo() && resource.data.ownerUid == request.auth.uid;
      allow create: if isAtivo()
                    && request.resource.data.ownerUid == request.auth.uid
                    && request.resource.data.nome is string
                    && request.resource.data.nome.size() > 0
                    && request.resource.data.nome.size() <= 80
                    && request.resource.data.emoji is string;
      allow update: if isAtivo()
                    && resource.data.ownerUid == request.auth.uid
                    && request.resource.data.ownerUid == request.auth.uid;
    }
    match /pendTarefas/{tarefaId} {
      allow read, delete: if isAtivo() && resource.data.ownerUid == request.auth.uid;
      allow create: if isAtivo()
                    && request.resource.data.ownerUid == request.auth.uid
                    && request.resource.data.texto is string
                    && request.resource.data.texto.size() > 0
                    && request.resource.data.texto.size() <= 2000
                    && request.resource.data.grupoId is string
                    && request.resource.data.concluida == false;
      allow update: if isAtivo()
                    && resource.data.ownerUid == request.auth.uid
                    && request.resource.data.ownerUid == request.auth.uid;
    }
    match /tarefasEnviadas/{envioId} {
      allow read: if isAtivo() &&
                    (resource.data.remetenteUid == request.auth.uid || resource.data.destinatarioUid == request.auth.uid);
      allow create: if isAtivo() && (isAdmin() || isGestor())
                    && request.resource.data.remetenteUid == request.auth.uid
                    && request.resource.data.destinatarioUid is string
                    && request.resource.data.destinatarioUid != request.auth.uid
                    && request.resource.data.texto is string
                    && request.resource.data.texto.size() > 0
                    && request.resource.data.texto.size() <= 2000
                    && request.resource.data.status == 'pendente';
      allow update: if isAtivo() && (
                      (
                        request.auth.uid == resource.data.destinatarioUid
                        && resource.data.status in ['pendente', 'reprovada']
                        && request.resource.data.status == 'aguardando_aprovacao'
                        && request.resource.data.remetenteUid == resource.data.remetenteUid
                        && request.resource.data.destinatarioUid == resource.data.destinatarioUid
                        && request.resource.data.texto == resource.data.texto
                        && request.resource.data.justificativaConclusao is string
                        && request.resource.data.justificativaConclusao.size() > 0
                      ) || (
                        request.auth.uid == resource.data.remetenteUid
                        && resource.data.status == 'aguardando_aprovacao'
                        && request.resource.data.status in ['aprovada', 'reprovada']
                        && request.resource.data.remetenteUid == resource.data.remetenteUid
                        && request.resource.data.destinatarioUid == resource.data.destinatarioUid
                        && request.resource.data.texto == resource.data.texto
                        && (request.resource.data.status == 'aprovada'
                            || (request.resource.data.motivoReprovacao is string && request.resource.data.motivoReprovacao.size() > 0))
                      )
                    );
      // histórico da tarefa (Minhas Anotações › registrarHistorico): remetente ou destinatário só acrescentam
      // ao campo historico. Antes não havia regra para isso e o histórico nunca era gravado (erro silencioso).
      allow update: if isAtivo()
                    && (resource.data.remetenteUid == request.auth.uid || resource.data.destinatarioUid == request.auth.uid)
                    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['historico'])
                    && request.resource.data.historico is list
                    && request.resource.data.historico.size() > resource.data.get('historico', []).size();
      allow delete: if isAtivo() && (resource.data.remetenteUid == request.auth.uid || isAdmin());
    }
    // Comunicados (lista em comunicados.js): cada pessoa grava só a própria ciência, uma vez, com a hora do servidor.
    // A pessoa lê as próprias ciências; o administrador lê todas (botão "Ver ciências" no histórico do megafone).
    match /comunicadosCiencia/{docId} {
      allow read: if isAtivo() && (resource.data.uid == request.auth.uid || isAdmin());
      allow create: if isAtivo()
                    && request.resource.data.uid == request.auth.uid
                    && docId == request.resource.data.comunicadoId + '_' + request.auth.uid
                    && request.resource.data.em == request.time;
      allow update, delete: if false;
    }

    // Remuneração variável (tools/remuneracao): só o dono configura, lança o lucro e libera pessoas.
    // Cada pessoa liberada lê apenas o próprio cadastro e o próprio extrato — nem outros admins veem o resto.
    function isDonoRemuneracao() {
      return isAtivo() && request.auth.token.email == 'jonathan@fonsecaebraga.com.br';
    }
    match /remuneracaoConfig/{docId} {
      allow read, write: if isDonoRemuneracao();
    }
    match /remuneracaoMeses/{mes} {
      allow read, write: if isDonoRemuneracao();
    }
    match /remuneracaoPessoas/{uid} {
      allow read: if isDonoRemuneracao()
                  || (isAtivo() && request.auth.uid == uid && resource.data.liberado == true);
      allow write: if isDonoRemuneracao();
    }
    match /remuneracaoExtrato/{uid}/meses/{mes} {
      allow read: if isDonoRemuneracao()
                  || (isAtivo() && request.auth.uid == uid
                      && exists(/databases/$(database)/documents/remuneracaoPessoas/$(uid))
                      && get(/databases/$(database)/documents/remuneracaoPessoas/$(uid)).data.liberado == true);
      allow write: if isDonoRemuneracao();
    }

    // Agenda do Astrea (Números do Escritório › Agenda — Astrea): o robô do PC do escritório
    // (scripts/astrea-importer, conta do robô no login do portal) grava a agenda do dia e o delta.
    // astreaTrigger/pedido é o botão "Executar robô agora": o portal cria/apaga o pedido, o robô atualiza o status.
    // Revisão de segurança (01/11/2026): só a equipe lê a agenda; só o robô (ou o admin) grava a agenda e o delta.
    // Antes de publicar, confirme o e-mail do robô do PC do escritório em isRobo() ou crie robos/{uid}.
    match /astreaDiario/{data} {
      allow read: if isEquipe() || isRobo();
      allow write: if isRobo() || isAdmin();
    }
    match /astreaDelta/{data} {
      allow read: if isEquipe() || isRobo();
      allow write: if isRobo() || isAdmin();
    }
    match /astreaTrigger/{docId} {
      allow read, write: if isEquipe() || isRobo();
    }
    match /robos/{uid} {
      allow read: if isAdmin() || (isSignedIn() && request.auth.uid == uid);
      allow write: if isAdmin();
    }

    // Conferência de e-mails (tools/conferencia-emails): o robô (conta de serviço, fora destas regras) cria
    // e atualiza os documentos. O admin vê todos, troca o responsável, ignora e reabre; cada responsável
    // vê só os seus e pode apenas marcar como respondido.
    match /emailsConferencia/{docId} {
      allow read: if isAdmin()
                  || (isAtivo() && resource.data.responsavelEmail == request.auth.token.email);
      allow update: if isAdmin()
                    || (isAtivo()
                        && resource.data.responsavelEmail == request.auth.token.email
                        && resource.data.status == 'pendente'
                        && request.resource.data.status == 'respondido'
                        && request.resource.data.respondidoModo == 'manual'
                        && request.resource.data.respondidoPor == request.auth.token.email
                        && request.resource.data.respondidoEm == request.time
                        && request.resource.data.diff(resource.data).affectedKeys()
                             .hasOnly(['status', 'respondidoModo', 'respondidoPor', 'respondidoEm']));
      allow create, delete: if false;
    }
    // Resumo da última rodada do robô (data/hora mostrada a todos na aba; contagens e erro só aparecem para admin).
    match /emailsConferenciaMeta/{docId} {
      allow read: if isAtivo();
      allow write: if false;
    }
    // Textos dos e-mails e das respostas (nunca apagados) e lista do que o robô descartou: só o dono lê.
    // O responsável só pode gravar a própria anotação de "Marcar respondido" (nota), nada mais.
    function isDonoConferencia() {
      return isAtivo() && request.auth.token.email == 'jonathan@fonsecaebraga.com.br';
    }
    match /emailsConferenciaTextos/{docId} {
      allow read: if isDonoConferencia();
      allow create, update: if isDonoConferencia()
                            || (isAtivo()
                                && get(/databases/$(database)/documents/emailsConferencia/$(docId)).data.responsavelEmail == request.auth.token.email
                                && request.resource.data.notaPor == request.auth.token.email
                                && request.resource.data.notaEm == request.time
                                && (resource == null
                                    ? request.resource.data.keys().hasOnly(['nota', 'notaPor', 'notaEm'])
                                    : request.resource.data.diff(resource.data).affectedKeys().hasOnly(['nota', 'notaPor', 'notaEm'])));
      allow delete: if false;
    }
    match /emailsConferenciaDescartes/{docId} {
      allow read: if isDonoConferencia();
      allow write: if false;
    }
    match /contratosGerados/{docId} {
      allow read: if isEquipe();
      allow create: if isEquipe()
                    && request.resource.data.criadoPorUid == request.auth.uid
                    && request.resource.data.tipo is string
                    && request.resource.data.nomeDisplay is string
                    && request.resource.data.dados is map;
      allow update: if false;
      allow delete: if isAtivo() && (resource.data.criadoPorUid == request.auth.uid || isAdmin());
    }
    match /peticoes_historico/{docId} {
      allow read: if isAtivo() && resource.data.criadoPor == request.auth.uid;
      allow create: if isAtivo()
                    && request.resource.data.criadoPor == request.auth.uid
                    && request.resource.data.nomeArquivo is string
                    && request.resource.data.docsUrl is string;
      allow update: if false;
      allow delete: if isAtivo() && (resource.data.criadoPor == request.auth.uid || isAdmin());
    }
    // Espelho do diretório de colegas: só nome, e-mail, departamento, ingresso e cargo.
    // Remuneração e custos NÃO podem mais ser gravados aqui (ficam só em users, legível pelo admin).
    match /organograma/{uid} {
      allow read: if isAtivo();
      allow write: if isAdmin()
                   && !('remuneracao' in request.resource.data && request.resource.data.remuneracao != '')
                   && !('custos' in request.resource.data && request.resource.data.custos != null);
      allow create: if isSignedIn() && request.auth.uid == uid && !acessoRevogado()
                    && request.resource.data.displayName is string
                    && request.resource.data.displayName.size() > 0
                    && request.resource.data.deptoAtual == ''
                    && request.resource.data.dataIngresso == ''
                    && request.resource.data.get('remuneracao', '') == ''
                    && request.resource.data.keys().hasOnly(['displayName', 'email', 'deptoAtual', 'dataIngresso', 'remuneracao', 'updatedAt']);
    }
    function isAprovadorDoCondo(slug) {
      return isAtivo() &&
        exists(/databases/$(database)/documents/condoAprovadores/$(slug)) &&
        get(/databases/$(database)/documents/condoAprovadores/$(slug)).data.aprovadorUid == request.auth.uid;
    }
    match /condoAprovadores/{slug} {
      allow read: if isAtivo();
      allow write: if isAdmin();
    }
    match /unidadeResets/{docId} {
      allow read: if isAtivo();
      allow write: if isAdmin();
    }
    match /condoUnidades/{slug} {
      allow read: if isAtivo();
      allow write: if isAdmin();
    }
    match /notificacoesGeradas/{docId} {
      allow read: if isAtivo();
      allow create: if isAtivo()
                    && request.resource.data.criadoPorUid == request.auth.uid
                    && request.resource.data.status == 'pendente'
                    && request.resource.data.tentativa == 1
                    && request.resource.data.condominio is string
                    && request.resource.data.condominioSlug is string
                    && request.resource.data.texto is string && request.resource.data.texto.size() > 0;
      allow update: if isAtivo() && (
                      (
                        resource.data.criadoPorUid == request.auth.uid
                        && resource.data.status == 'rejeitada'
                        && request.resource.data.status == 'pendente'
                        && request.resource.data.criadoPorUid == resource.data.criadoPorUid
                        && request.resource.data.condominio == resource.data.condominio
                        && request.resource.data.condominioSlug == resource.data.condominioSlug
                        && request.resource.data.tentativa == resource.data.tentativa + 1
                      ) || (
                        resource.data.status == 'pendente'
                        && (isAdmin() || isAprovadorDoCondo(resource.data.condominioSlug))
                        && request.resource.data.status in ['aprovada', 'rejeitada']
                        && request.resource.data.decididoPorUid == request.auth.uid
                        && request.resource.data.criadoPorUid == resource.data.criadoPorUid
                        && request.resource.data.texto == resource.data.texto
                        && request.resource.data.condominioSlug == resource.data.condominioSlug
                        && (request.resource.data.status == 'aprovada'
                            || (request.resource.data.motivoRejeicao is string && request.resource.data.motivoRejeicao.size() > 0))
                      )
                    );
      allow delete: if isAdmin();
    }
    // só quem o admin marcou em "⚙ Quem vê tudo" (patrimonioVerTudo == true) vê todo o patrimônio;
    // sem o campo, vê só o que está sob a própria responsabilidade (migração explícita antes de publicar)
    function podeVerTudoPatrimonio() {
      return isAdmin() || (isEquipe() && meuCadastro().get('patrimonioVerTudo', false) == true);
    }
    function temPermGestao(campo) {
      return isAtivo() &&
        exists(/databases/$(database)/documents/permissoesGestao/$(request.auth.uid)) &&
        get(/databases/$(database)/documents/permissoesGestao/$(request.auth.uid)).data.get(campo, false) == true;
    }
    function podeCadastrarPatrimonio() {
      return isAdmin() || temPermGestao('patrimonioCadastro');
    }
    match /permissoesGestao/{uid} {
      allow read: if isAtivo() && (request.auth.uid == uid || isAdmin());
      allow write: if isAdmin();
    }
    // Gestão › Colaboradores › Pagamentos (só admin): pagamentos marcados por mês e colaboradores
    // excluídos do portal que ainda aguardam o pagamento proporcional (com data de saída e dados bancários).
    match /pagamentosColaboradores/{docId} {
      allow read, write: if isAdmin();
    }
    match /colaboradoresDesligados/{uid} {
      allow read, write: if isAdmin();
    }
    // Gestão › Colaboradores › Holerites e guias: quem lança (admin ou permissão "lancarHolerites") só cria;
    // o admin lê e apaga tudo; cada colaborador lê só os documentos com o próprio uid (holerite).
    // Guias de FGTS/INSS/tributos não têm uid: só o admin vê. O arquivo fica em partes (base64) na subcoleção.
    function podeLancarHolerites() {
      return isAdmin() || temPermGestao('lancarHolerites');
    }
    match /holeritesDocs/{docId} {
      allow read: if isAdmin() || (isAtivo() && resource.data.uid == request.auth.uid);
      allow create: if podeLancarHolerites()
                    && request.resource.data.enviadoPorUid == request.auth.uid
                    && request.resource.data.tipo in ['holerite', 'fgts', 'inss', 'tributo']
                    && request.resource.data.partes is int && request.resource.data.partes <= 20;
      allow update: if false;
      allow delete: if isAdmin();
      match /partes/{n} {
        allow read: if isAdmin()
                    || (isAtivo() && get(/databases/$(database)/documents/holeritesDocs/$(docId)).data.uid == request.auth.uid);
        allow create: if podeLancarHolerites();
        allow update: if false;
        allow delete: if isAdmin();
      }
    }
    match /materiaisMarca/{docId} {
      allow read: if isAtivo();
      allow create: if isAdmin();
      allow delete: if isAdmin();
    }
    match /patrimonio/{itemId} {
      allow read: if isEquipe() && (podeVerTudoPatrimonio()
                    || podeCadastrarPatrimonio()
                    || resource.data.responsavelUid == request.auth.uid
                    || resource.data.pendenteParaUid == request.auth.uid);
      allow create: if podeCadastrarPatrimonio()
                    && request.resource.data.nome is string && request.resource.data.nome.size() > 0
                    && request.resource.data.codigo is string
                    && request.resource.data.criadoPorUid == request.auth.uid;
      allow update: if podeCadastrarPatrimonio()
                    || (isAtivo()
                        && resource.data.pendenteParaUid == request.auth.uid
                        && request.resource.data.diff(resource.data).affectedKeys()
                             .hasOnly(['responsavelUid', 'responsavel', 'pendenteParaUid', 'pendente', 'ultimaRecusa', 'termoAtualId', 'historico', 'atualizadoEm'])
                        && (request.resource.data.responsavelUid == request.auth.uid
                            || request.resource.data.responsavelUid == resource.data.responsavelUid))
                    || (isAtivo()
                        && resource.data.responsavelUid == request.auth.uid
                        && request.resource.data.diff(resource.data).affectedKeys()
                             .hasOnly(['devolucao', 'devolucaoPendente', 'historico', 'atualizadoEm']));
      allow delete: if isAdmin();
    }
    match /termosPatrimonio/{termoId} {
      allow read: if podeCadastrarPatrimonio() || (isAtivo() && resource.data.colaboradorUid == request.auth.uid);
      allow create: if isAtivo()
                    && request.resource.data.itemId is string
                    && request.resource.data.assinaturaPng is string
                    && request.resource.data.assinadoEm == request.time
                    && ((request.resource.data.colaboradorUid == request.auth.uid
                         && request.resource.data.get('tipoTermo', 'entrega') == 'entrega')
                        || (podeCadastrarPatrimonio()
                            && request.resource.data.tipoTermo == 'devolucao'
                            && request.resource.data.recebidoPorUid == request.auth.uid));
      allow update: if false;
      allow delete: if isAdmin();
    }
    match /senhasDiversas/{docId} {
      allow read: if isAdmin() || temPermGestao('senhasDiversas');
      allow write: if false;
    }
    match /senhasRestritas/{docId} {
      allow read: if isAdmin() || temPermGestao('senhasRestritas');
      allow write: if false;
    }
    match /senhasSync/{colecao} {
      allow read: if isEquipe();
      allow write: if false;
    }
    match /contadores/{contadorId} {
      allow read, write: if isEquipe();
    }
    match /compras/{docId} {
      allow read: if isEquipe();
      allow create: if isEquipe()
                    && request.resource.data.item is string && request.resource.data.item.size() > 0
                    && request.resource.data.status in ['rascunho', 'pendente']
                    && request.resource.data.solicitanteUid == request.auth.uid;
      allow update: if isAdmin() || (
                      isAtivo()
                      && resource.data.solicitanteUid == request.auth.uid
                      && resource.data.status == 'rascunho'
                      && request.resource.data.status == 'pendente'
                      && request.resource.data.item == resource.data.item
                      && request.resource.data.solicitanteUid == resource.data.solicitanteUid
                    );
      allow delete: if isAdmin() || (
                      isAtivo()
                      && resource.data.solicitanteUid == request.auth.uid
                      && resource.data.status == 'rascunho'
                    );
    }
    match /treinamentoProgresso/{uid} {
      allow read: if isAtivo() && (request.auth.uid == uid || isAdmin() || isGestor());
      allow create, update: if isAtivo() && request.auth.uid == uid;
      allow delete: if isAdmin();
    }
    match /presencaDiaria/{docId} {
      allow read: if isEquipe();
      allow create, update: if isAtivo() && request.resource.data.uid == request.auth.uid
                            && docId.matches(request.auth.uid + '_.*');
    }
  }
}
```

4. Clique em **Publicar**.

> A regra de `perfis` acima é usada pelas ferramentas de aniversariantes: cada pessoa só edita o próprio perfil (data de nascimento + foto), admin pode editar qualquer um, e qualquer usuário logado pode ler (para montar o mural do mês).

> A regra de `sugestoes` acima garante: qualquer usuário logado pode criar sua própria sugestão (sempre como "aberta"); só o admin pode marcar como implantada ou excluída, e não pode alterar o texto/autor originais; marcar como excluída exige preencher o motivo (fica registrado no histórico, visível a todos). Só o admin também pode apagar uma sugestão de vez (botão "Excluir permanentemente" na ferramenta) — pensado para lixo/teste, já que isso não deixa rastro nenhum no histórico (diferente de "Marcar como excluída", que mantém o registro com o motivo).

> A regra `allow update` de `users` acima também permite que a própria pessoa atualize seu cadastro, mas só se `role`, `tabs`, `email` e `displayName` continuarem exatamente iguais — na prática isso só serve para ela marcar `mustChangePassword: false` depois de trocar a senha forçada no primeiro login (ver seção 7). Ela não consegue se autopromover a admin nem alterar suas próprias abas por essa via.

> A regra `allow create` acima é o que permite a tela de **"Cadastre-se"** do login funcionar: qualquer pessoa pode criar a própria conta, mas só com papel `membro` e zero abas — ela só ganha acesso de verdade quando um admin libera as abas pelo painel. Ninguém consegue se autopromover a admin nem se autoliberar abas por essa via, porque a regra trava os valores exatos permitidos na criação.

> **Dados cadastrais (CPF, RG, telefone, endereço, data de ingresso, departamento)**: obrigatórios desde o cadastro (`Cadastre-se aqui`), gravados direto em `users/{uid}` — como a regra de `create` só trava os campos `role`/`tabs`, os campos extras passam sem precisar de ajuste na regra. Ficam visíveis só para o próprio dono do cadastro e para admins (mesma regra de `read` de sempre). **Remuneração do contrato** é o único campo que não entra no autocadastro — só o admin preenche/edita depois, pela aba Administração > Usuários > botão **"Dados"** (mesmo princípio: `isAdmin()` já libera esse `update`, sem precisar mudar a regra).

> As regras de `conversas` / `conversas/{id}/mensagens` (usadas pela ferramenta **Chat Interno**) só deixam ler/escrever quem está no array `participantes` daquela conversa — ninguém vê conversas ou grupos dos quais não faz parte. Mensagens não podem ser editadas nem apagadas depois de enviadas (só o campo `lidaPor`, usado para o contador de não lidas, pode ser atualizado). `chatPrefs/{uid}/conversas/{conversaId}` guarda quais etiquetas e a fixação de cada conversa — é sempre pessoal, cada um só lê/escreve a própria pasta (mesmo participante veem etiquetas diferentes na mesma conversa, de propósito). `chatPrefs/{uid}/etiquetas/{etiquetaId}` é o catálogo reutilizável de etiquetas de cada pessoa (nome sempre em maiúsculas + cor), também pessoal. O chat só suporta texto e foto (fotos comprimidas no navegador, como no mural de aniversariantes) — áudio e vídeo ficaram de fora porque exigiriam ativar o Firebase Storage, que só existe no plano pago (Blaze) do Firebase; se um dia quiserem isso, é só pedir.

> As regras de `pendGrupos` e `pendTarefas` (usadas pela ferramenta **Minhas Anotações**) são 100% pessoais: `ownerUid` trava tudo, então cada pessoa só lê, cria, edita e apaga os próprios grupos e tarefas — inclusive admin não enxerga a lista de pendências de ninguém. Cada tarefa carrega o `grupoId` do grupo em que está; "mover para outro grupo" é só um `update` trocando esse campo. Apagar um grupo também remove (no próprio app, via lote/batch) todas as tarefas dele.

> A regra de `tarefasEnviadas` (usada pela ferramenta **Minhas Anotações**, ver seção 11 mais abaixo) é o que permite **admin e gestor** atribuírem uma tarefa a qualquer outro usuário, com um fluxo de aprovação em duas etapas. Só quem tem papel `admin` ou `gestor` cria um envio (`isAdmin() || isGestor()`), sempre com `remetenteUid` = o próprio uid e `status: 'pendente'`. Cada documento só pode ser lido pelo remetente ou pelo destinatário (mais ninguém, nem outros admins). O `allow update` cobre exatamente duas transições: (1) o **destinatário** marca como feita — `pendente` ou `reprovada` → `aguardando_aprovacao` — sem poder alterar remetente/destinatário/texto, e **obrigado a preencher `justificativaConclusao`** (a ferramenta abre um modal pedindo "o que foi feito" e não deixa confirmar em branco); (2) o **remetente** decide — `aguardando_aprovacao` → `aprovada` ou `reprovada`, exigindo `motivoReprovacao` preenchido quando reprova (a tarefa some da "aguardando aprovação" dele e volta pendente, com o motivo, para o destinatário refazer — a justificativa da tentativa anterior fica visível pros dois, pra dar contexto). Ninguém mais pode escrever nesses documentos. Isso é intencionalmente separado de `pendTarefas`: uma tarefa enviada nunca vira uma tarefa "dona" de outra pessoa (o destinatário não pode editar texto, mover de lista, nem apagar por conta própria) — só o remetente ou um admin pode apagar o envio (`allow delete`), e a ferramenta mostra o botão "Excluir" na aba "Enviadas" exatamente pra essas duas pessoas.
>
> Na tela, o que foi enviado para alguém não aparece só no banner de aviso: vira também uma **lista virtual "📨 Recebidas"**, em cor laranja (diferente de todas as listas normais), fixada no topo da barra lateral em modo Lista e como primeira coluna em modo Kanban — não existe de verdade em `pendGrupos`, é montada na hora a partir de `tarefasEnviadas`, então não pode ser excluída nem recebe tarefas soltas dentro dela. Enquanto houver algo `pendente` ou `reprovada` nela, tanto essa lista/coluna quanto a própria aba "Minhas Anotações" no menu do Portal **piscam** (ver `updateAnotacoesBlink()` no `index.html` do Portal, que reaproveita o mesmo mecanismo `.tab-blink` já usado pela aba "Gestão"); o piscar para assim que o destinatário conclui, sem esperar a aprovação do remetente.

> A regra de `contratosGerados` (usada pela ferramenta **Contratos e Propostas**, histórico "últimos documentos gerados") é compartilhada entre toda a equipe: qualquer usuário logado lê a lista inteira (para reaproveitar contratos gerados por colegas), mas só cria registros com o próprio `criadoPorUid`. Os registros nunca são editados depois de criados (`allow update: if false`) — cada geração de PDF cria um novo documento, não atualiza um existente. Apagar é permitido para quem criou o registro ou para admin (ex.: remover um teste/engano da lista). O campo `dados` guarda o objeto inteiro do formulário (nome, CPF, valores, cláusulas preenchidas etc.) para permitir recarregar o formulário com um clique — não guarda o PDF em si, só os dados usados para gerá-lo.

> A regra de `peticoes_historico` (usada pela ferramenta **Formatador de Petições**, `tools/peticoes/`) é pessoal — diferente de `contratosGerados`: `allow read` exige `resource.data.criadoPor == request.auth.uid`, então cada um só lê o próprio histórico de petições geradas (a ferramenta já filtra assim, com `where('criadoPor','==',uid)`). Cria só com `criadoPor` = o próprio uid; nunca é editado depois de criado; apaga quem criou ou admin. Esta regra **não estava publicada** quando o histórico ficou com seleção múltipla/exclusão (sessão de 2026-10-04) — se alguém publicou algo manualmente nesse meio tempo sem usar o bloco completo desta seção, isso pode ter sobrescrito as regras de outras coleções (Firestore substitui o conjunto de regras inteiro a cada publicação, não é incremental). **Sempre publique o bloco inteiro da seção 3, nunca um trecho isolado.**

> A regra de `organograma` (usada pela ferramenta **Organograma** e como diretório de colegas em **Minhas Anotações** → "Enviar tarefa") existe porque `users/{uid}` só pode ser lido pelo próprio dono do cadastro ou por um admin (regra `allow read` de `users` acima) — então um gestor sem papel de admin nunca conseguiria montar a lista de todo mundo direto de `users`. `organograma/{uid}` é um espelho **só com os campos não sensíveis** (`displayName`, `deptoAtual`, `dataIngresso`, `remuneracao`) que qualquer usuário logado pode ler — CPF, RG, telefone e endereço nunca são copiados para cá, continuam só em `users`. Admin sempre escreve (`allow write: if isAdmin()`) e a ferramenta grava nos dois lugares ao mesmo tempo (`users` e `organograma`) sempre que os 3 campos editáveis são alterados (modal "Dados cadastrais", bloco do Organograma) **ou** quando um admin cria um usuário novo pela aba Administração. A cláusula extra `allow create` permite que a própria pessoa crie seu espelho (só com `displayName`, e só com os outros 3 campos vazios) no momento em que ela mesma se cadastra pela tela **"Cadastre-se"** — sem essa cláusula, quem se autocadastra só apareceria no diretório depois que um admin abrisse "Dados" para ela.

> As regras de `condoAprovadores` e `notificacoesGeradas` (usadas pela ferramenta **Condomínios**, aba "Notificações Prontas") implementam a aprovação de notificações extrajudiciais por condomínio. `condoAprovadores/{slug}` (`slug` = nome do condomínio simplificado, ex. `condominio-exemplo`) guarda **um aprovador por condomínio** (`aprovadorUid`/`aprovadorNome`/`aprovadorEmail`) — só admin atribui (pela própria ferramenta, botão "⚙ Atribuir aprovadores"), qualquer logado lê (necessário para a tela descobrir quem é aprovador de quê). `notificacoesGeradas/{docId}` guarda cada notificação enviada pela aba "Gerar Notificação": `criadoPorUid` só pode criar com `status:'pendente'` e `tentativa:1`. `allow update` cobre exatamente dois casos: (1) o próprio criador reenviando uma notificação que **estava** `rejeitada`, sempre incrementando `tentativa` em exatamente 1 (é esse número que gera o "já rejeitada Nx antes" na tela); (2) o aprovador designado (ou admin) decidindo uma notificação `pendente`, travando que ele não altere `texto`/`criadoPorUid`/`condominioSlug` e exigindo `motivoRejeicao` preenchido sempre que a decisão for `rejeitada`. Ninguém mais pode escrever nesses documentos — nem o próprio criador altera uma notificação já aprovada. `allow read` é `isSignedIn()` simples (qualquer colaborador logado lê qualquer notificação) — mais aberto do que a leitura sempre foi para `update`/`decide`, de propósito: a partir de 2026-08-17 qualquer pessoa criando uma notificação nova precisa poder consultar o histórico de qualquer unidade (ver `unidadeResets` abaixo) para saber se ela é reincidente, mesmo sem ser aprovadora daquele condomínio nem autora das notificações antigas — só a permissão de **decidir** (aprovar/rejeitar) continua travada por `isAprovadorDoCondo`.

> `unidadeResets/{docId}` (`docId` = condomínio+torre+apto simplificados) guarda, por unidade, a partir de qual data as ocorrências antigas deixam de contar para fins de reincidência (`resetAPartirDe`, `resetPorUid`/`resetPorNome`, `resetEm`) — usado quando a unidade troca de inquilino. Qualquer logado lê (necessário tanto para o aprovador consultar quanto para quem está lançando uma notificação nova ver se a unidade é reincidente); **só admin do Portal escreve** (`allow write: if isAdmin()`), pedido explícito do usuário ("quem pode zerar tem que ser somente eu administrador geral" — na prática, qualquer conta com `role:'admin'`, não uma pessoa específica por e-mail). Zerar nunca apaga as notificações antigas — elas continuam existindo em `notificacoesGeradas` para histórico/auditoria; o reset só faz a contagem de reincidência (calculada no cliente, em `aplicarCorteReset()`) ignorar tudo com `criadoEm` anterior à data escolhida.

> A regra de `treinamentoProgresso/{uid}` foi criada para uma trilha gamificada de integração que existiu em **Treinamentos** e foi removida a pedido do usuário em 2026-09-12 (arquivo e sub-aba apagados). A regra ficou — não guarda nada sensível e é inofensiva parada — mas hoje nenhuma ferramenta a usa. Pode ser removida com segurança se quiserem limpar, ou reaproveitada por uma ferramenta futura com o mesmo formato (progresso pessoal por `uid`, leitura liberada a admin/gestor).

> `condoUnidades/{slug}` (usada pela ferramenta **Condomínios**, aba "Clientes" e na calculadora de Pauta de Assembleia) guarda o número de unidades de cada condomínio (`unidades`, `atualizadoPorUid`/`atualizadoPorNome`/`atualizadoEm`). Aparece no card de cada condomínio na grade de clientes (botão "editar", só visível para quem `isAdminUser()`) e é usado pela calculadora de assembleia para dividir o valor de cada item de pauta pelo número de unidades. Qualquer logado lê; só admin escreve — mesmo padrão de `condoAprovadores`/`unidadeResets`.

> As regras de `patrimonio`, `contadores` e `compras` (usadas pela ferramenta **Gestão**, sub-abas "Patrimônio" e "Controle de Compras") liberam qualquer usuário logado a cadastrar/editar itens de patrimônio e a abrir solicitações de compra, mas travam as ações financeiras/administrativas para admin. `patrimonio/{itemId}`: cria (com `criadoPorUid` = o próprio uid, e obrigando `nome`/`codigo` preenchidos) e edita um item qualquer logado; só admin apaga (a ferramenta só mostra o botão "Excluir" para admin). **A leitura tem uma restrição condicional, `podeVerTudoPatrimonio()`**: por padrão todo mundo lê o inventário inteiro (`patrimonioVerTudo` ausente ou `true` no próprio `users/{uid}`, ou ser admin); um admin pode restringir uma pessoa específica a só ler os itens em que ela mesma é `responsavelUid` — desmarcando essa pessoa no modal "⚙ Quem vê tudo" da ferramenta (botão que grava `patrimonioVerTudo:false` no `users/{uid}` dela; a escrita nesse campo já é coberta pela regra de `users` sem precisar mudar nada lá, porque o ramo `isAdmin()` de `allow update` de `users` não trava campos). `contadores/{contadorId}` guarda só o contador sequencial (`seq`) usado pra *sugerir* o próximo código (`PAT-0001`, `PAT-0002`, ...) — qualquer logado pode incrementá-lo, já que criar um item de patrimônio depende disso. **O código deixou de ser gerado automaticamente**: desde que o escritório passou a comprar etiquetas colávei numeradas, o campo "Número da etiqueta (código)" no cadastro/edição é digitado à mão, pra bater exatamente com o número físico da etiqueta colada no item — a aba "Etiqueta" (que imprimia uma etiqueta própria do Portal) foi removida. O contador do Firestore só serve mais pra pré-preencher uma sugestão ao abrir "+ Novo item" (ninguém é obrigado a usá-la) e pra reservar códigos sequenciais de verdade durante a importação em lote por NF (onde os itens são criados sem ninguém digitar nada ainda — o código é editado depois, quando a etiqueta física for colada).
>
> **Responsável com aceite e termo assinado** (Gestão > Patrimônio): o responsável não muda mais direto. O admin clica no nome do responsável na lista e escolhe um usuário do Portal (clientes e acessos revogados ficam de fora); se a pessoa não tiver `tipoColaborador` (`clt`, `estagiario`, `associado` — campo "Tipo de colaborador" nos Dados cadastrais do painel de Administração, gravado em `users/{uid}` e espelhado em `organograma/{uid}`), o envio é bloqueado com mensagem. O envio grava no item `pendenteParaUid` + `pendente{...}` (dados do termo: cargo/setor, curso/supervisor ou área, acessórios, estado, observações, quem enviou). Quem recebe vê um aviso na Gestão (tela inicial e Patrimônio), abre a prévia do termo do seu tipo, confirma a **senha do Portal** (`reauthenticateWithCredential`) e assina num quadro; só então um `termosPatrimonio/{id}` é criado (com CPF/OAB lidos do próprio `users/{uid}`, a assinatura em PNG e `assinadoEm`) e o item passa para `responsavelUid` dela, com `termoAtualId`. A pessoa também pode recusar (`ultimaRecusa`). Os termos são vistos em `tools/gestao/termo-patrimonio.html` (mesmo timbrado, fonte e tamanho do Criador de Documentos; imprimir/baixar PDF). **Regras novas**: leitura de `patrimonio` também para `pendenteParaUid == uid`, e o bloco `termosPatrimonio` (admin lê tudo, cada um lê os seus; cria só o próprio colaborador; ninguém edita).

> **Permissões da Gestão (`permissoesGestao/{uid}`)** — só o admin grava, cada um lê a sua: `patrimonioCadastro` (cadastrar/editar/importar NF/baixar NF/enviar itens/receber devoluções — botão "⚙ Quem cadastra" no Patrimônio), `senhasDiversas` e `senhasRestritas` (botão "⚙ Quem tem acesso" em cada página de senhas). Ficam fora de `users/{uid}` de propósito: o próprio usuário pode editar campos do seu `users/{uid}`, então uma permissão ali poderia ser concedida por ele mesmo. **Devolução**: quem está com o item pede (`devolucao{...}` + `devolucaoPendente:true` — a regra só deixa o responsável mexer nesses campos); quem cadastra confere, confirma a senha e assina o recebimento, criando um `termosPatrimonio` com `tipoTermo:'devolucao'` e `recebidoPorUid`, e o item volta ao estoque. **Senhas** (`senhasDiversas`, `senhasRestritas`): no Portal só leitura (admin ou quem tem a permissão); ninguém grava pelo navegador (`allow write: if false`). A fonte é a planilha do Google: o script `tools/gestao/sincronizar-senhas.gs`, colado em cada planilha (Extensões > Apps Script), grava as linhas via API REST do Firestore com o login Google do dono do projeto (credencial do Google, que não passa pelas regras) a cada alteração da planilha (gatilho onChange) e todo dia às 20h; também grava `senhasSync/{colecao}` (hora da última atualização + link da planilha, que o Portal mostra). As senhas nunca vão para o repositório (o site é público). **Histórico do item** (`historico`, lista em `patrimonio`): envio, aceite, recusa, pedido/cancelamento de devolução, devolução recebida e volta ao estoque; a ficha do item (clique no nome) junta isso com os termos assinados. Termos guardam `registroAssinatura` (IP via api.ipify.org e localização do aparelho, se a pessoa permitir).

> **Importar de Nota Fiscal (XML ou PDF)**, botão na própria aba Patrimônio: lê o arquivo da NF-e direto no navegador — sem IA, sem servidor, sem mandar dado nenhum pra fora. **XML** é lido com `DOMParser` (exato, 100% confiável). **PDF/DANFE** é lido com a biblioteca `pdf.js` (carregada do cdnjs): reconstrói as linhas da tabela de produtos pela posição (x,y) de cada trecho de texto e procura linhas com 2+ valores em R$ — é "melhor esforço", por isso a tela avisa que vale conferir com atenção antes de confirmar. Extrai nome/valor/quantidade de cada produto (mais fornecedor e data de emissão, que viram a observação do item), mostra numa lista pra conferir/ajustar categoria e quantidade, e só então cria os itens no Firestore — cada unidade de uma quantidade >1 vira um item próprio, com seu código e sua etiqueta (ex.: 2 notebooks na mesma nota viram 2 itens `PAT-XXXX` separados). O arquivo original (XML ou PDF, até ~900KB — teto do Firestore por documento) fica anexado em base64 em cada item criado (campo `notaFiscalArquivo`), com um botão "📎 Baixar NF" na lista; o mesmo campo de anexo também existe no modal de editar/criar item manualmente, pra quem quiser guardar a nota de um item cadastrado à mão. Não precisou de regra nova no Firestore: os documentos criados já respeitam a regra de `patrimonio` que já existia (`criadoPorUid` = o próprio uid, `nome`/`codigo` preenchidos). Quando a categoria do item é "Informática", o formulário também mostra campos de versão e chave de licença de Windows e Office (`windowsVersao`, `windowsLicenca`, `officeVersao`, `officeLicenca`) — preenchimento manual, a NF não costuma trazer essa informação estruturada.
>
> `compras/{docId}` tem um ciclo de vida em 2 fases: **rascunho** (a pessoa vai montando a lista aos poucos, salvo item a item) e **enviada** (`pendente` → `aprovado`/`reprovado` → `recebido`). `allow create` permite `status` só como `'rascunho'` ou `'pendente'`, sempre com `solicitanteUid` = o próprio uid. A pessoa dona da lista pode **apagar** os próprios itens só enquanto estiverem em `'rascunho'` (botão "Remover" na ferramenta, antes de enviar) — depois de enviada, `resource.data.status` deixa de ser `'rascunho'` e essa cláusula para de valer, travando a edição. O envio em si ("📤 Enviar para aprovação") é a única coisa que um não-admin pode **atualizar**: a regra permite a transição exata `rascunho`→`pendente` no próprio item (`solicitanteUid` e `item` continuam iguais), mais nada. Daí em diante, só admin atualiza — cobre aprovar/reprovar (grava `aprovadoPor`/`dataAprovacao`/`motivoReprovacao`), lançar a chegada de uma compra aprovada (`valorPago`/`fornecedor`/`notaFiscal`/`dataChegada`/`status:'recebido'`) e apagar uma lista inteira já gerada (botão "🗑 Excluir lista", admin only).

## 4. Criar o primeiro administrador (bootstrap manual)

As regras acima só deixam criar/editar usuários se você **já** for admin — então
o primeiro precisa ser criado manualmente, direto no console:

1. Vá em **Authentication > Users > Add user**. Coloque seu e-mail e uma senha.
2. Copie o **User UID** gerado (aparece na lista de usuários).
3. Vá em **Firestore Database > Dados > Iniciar coleção**. Nome da coleção:
   `users`. ID do documento: **cole o UID copiado**. Campos do documento:
   - `email` (string) — seu e-mail
   - `displayName` (string) — seu nome
   - `role` (string) — `admin`
   - `tabs` (array) — pode deixar vazio `[]` por enquanto

Pronto — esse é o seu login de administrador. As próximas contas (para os
outros funcionários) você já cria pela tela **Administração** dentro do
próprio portal, sem precisar voltar ao console.

## 5. Adicionar as abas iniciais

Depois de logar como admin no portal, vá em **Administração > Abas** e
cadastre, por exemplo:

| Nome | URL |
|---|---|
| Painel de Notícias | `https://jowjow007.github.io/PAINEL-FB/` |
| Matriz de Demandas | `https://jowjow007.github.io/demandas-fb/` |
| Sugestões | `https://jowjow007.github.io/SISTEMA-FB/tools/sugestoes/` |
| Meu Perfil | `https://jowjow007.github.io/SISTEMA-FB/tools/perfil/` |
| Aniversariantes | `https://jowjow007.github.io/SISTEMA-FB/tools/aniversariantes/` |
| Chat Interno | `https://jowjow007.github.io/SISTEMA-FB/tools/chat/` |
| Minhas Anotações | `https://jowjow007.github.io/SISTEMA-FB/tools/minhas-anotacoes/` |
| Sistemas | `https://jowjow007.github.io/SISTEMA-FB/tools/sistemas/` |
| Organograma | `https://jowjow007.github.io/SISTEMA-FB/tools/organograma/` |
| Assistente IA | `https://jowjow007.github.io/SISTEMA-FB/tools/assistente-ia/` |

> **Aba "Organograma"**: diferente das demais, essa aba **não deve ser
> liberada para todo mundo por padrão** — cadastre-a normalmente em
> Administração > Abas, mas só marque a caixinha dela em **Editar abas**
> para os sócios/gestores que devem acompanhar o quadro de colaboradores
> (Depto, data de ingresso e remuneração). Quem não tiver a aba liberada
> simplesmente não a vê no menu lateral, como qualquer outra aba restrita.

Qualquer coisa nova que vocês pedirem para eu construir também pode entrar
aqui como uma aba nova — não precisa mexer no código do portal, só cadastrar
a URL (se for outro site) ou eu publico a ferramenta em um link e você
cadastra do mesmo jeito.

> **Aba "Sistemas"**: reúne, em sub-abas dentro de uma única aba, o acesso a
> ASTREA, E-mail, Digisac, ZapSign, Agenda (Google Calendar), BRCondos,
> AlmahCondo e os principais links de tribunais. Se o catálogo de abas ainda
> tiver "ASTREA" e/ou "E-mail" cadastrados como abas separadas de nível
> superior, exclua-os em **Administração > Abas** — eles foram incorporados
> como sub-abas dentro de "Sistemas" e ficariam duplicados se continuassem
> como abas independentes. Agenda e BRCondos abrem em nova aba do navegador
> em vez de aparecer embutidos, porque esses dois sites bloqueiam
> deliberadamente ser exibidos dentro de outra página (cabeçalho
> `X-Frame-Options`); todos os outros abrem embutidos normalmente.

> **Nota:** para uma aba abrir corretamente dentro do portal (em `<iframe>`),
> o site de destino não pode bloquear ser exibido dentro de outra página
> (cabeçalho `X-Frame-Options`/`Content-Security-Policy: frame-ancestors`).
> Sites no GitHub Pages, por padrão, não bloqueiam — então painel-tv,
> painel-recepção e a matriz devem funcionar sem ajuste nenhum.

## 6. Publicar no GitHub Pages

Igual aos outros painéis: crie um repositório novo (ex: `PORTAL-FB`) em
`github.com/jowjow007`, suba os arquivos desta pasta (`index.html`,
`firebase-config.js` — com as chaves já preenchidas) e ative o GitHub Pages
em **Settings > Pages > Branch: main / root**.

Não tem problema o `firebase-config.js` ficar público no repositório: a
`apiKey` do Firebase não é secreta, ela só identifica o projeto. Quem
protege os dados de verdade são as **regras do Firestore** do passo 3.

## 7. Gerenciar usuários no dia a dia

Tudo pela aba **Administração** do próprio portal (só admins veem essa aba):

- **Usuários**: criar conta nova (nome + e-mail + senha temporária + quais
  abas ela pode ver), editar as abas liberadas de alguém, **revogar**
  acesso (a pessoa deixa de ver qualquer aba, mas o cadastro continua
  existindo — fácil de reverter depois), ou **excluir** definitivamente
  (apaga o cadastro dela por completo — acesso, abas e perfil — e ela para
  de conseguir entrar no sistema imediatamente, mesmo digitando a senha
  certa). Em todos os casos, o *login* em si (e-mail/senha no Firebase
  Authentication) continua tecnicamente existindo — o site, sem servidor
  próprio, não tem permissão para apagar o login de outra pessoa. Para
  apagar o login por completo (não só o acesso ao portal), é preciso ir
  direto no Firebase Console, em Authentication > Users.
- **Senha provisória com troca obrigatória**: toda conta criada pelo admin
  nasce marcada para pedir troca de senha — na primeira vez que a pessoa
  logar com a senha temporária, o sistema mostra uma tela pedindo para ela
  definir uma senha só dela antes de liberar o acesso ao portal. Isso não
  se aplica a quem se cadastra sozinho pelo "Cadastre-se aqui" (ela já
  escolhe a própria senha na hora).
- **Abas**: adicionar, listar e excluir as ferramentas disponíveis no
  sistema.
- **Sistemas** (botão na tabela de Usuários): controla um catálogo fixo de
  8 sistemas externos que o escritório usa (Google Drive, Google Agenda,
  Sistema Google/Workspace, Digisac, ZapSign, ASTREA, Token e
  Authenticator) — marque quais já estão liberados para cada pessoa. Isso
  é só um **painel informativo**: não bloqueia nem libera acesso de
  verdade a esses sistemas (cada um continua sendo gerenciado direto na
  própria plataforma), serve pra equipe acompanhar o que já foi
  providenciado. Cada colaborador vê o próprio status clicando no ícone de
  escudo ao lado da engrenagem, no topo do Portal. Guardado em
  `users/{uid}.sistemasExternos` (array de ids), sem regra nova no
  Firestore — usa a mesma permissão de escrita que já existe pra
  `users` (só admin edita; a própria pessoa só lê).
- **Logomarcas e papéis de parede** (clicando na engrenagem, no topo do
  Portal, qualquer colaborador acessa): mostra as 2 logomarcas padrão
  (fundo escuro/fundo claro) prontas para download, mais qualquer
  logomarca extra ou papel de parede que um admin tenha cadastrado.
  Quem é admin vê um formulário de upload dentro do mesmo painel (nome +
  arquivo de imagem até ~700 KB) — ao salvar, já fica disponível pra
  todo mundo baixar na hora, e pode ser excluído pelo mesmo painel. Como
  o projeto roda no plano Spark (sem Firebase Storage/Blaze), a imagem
  é guardada em base64 dentro do próprio documento Firestore
  (coleção `materiaisMarca`), por isso o limite de tamanho por arquivo —
  se precisar de algo maior, comprima a imagem antes de subir. Regra
  Firestore: qualquer pessoa logada lê, só admin cria/exclui.
- **Papéis (cargos)**: cada conta tem um `role` — `Membro` (padrão),
  `Cliente`, `Gestor` ou `Administrador`. Só `Administrador` vê a aba
  Administração. `Gestor` é o único outro papel com poder especial hoje:
  pode enviar tarefa para qualquer colega pela ferramenta **Minhas
  Anotações** (ver seção 9), do mesmo jeito que admin. `Cliente` e `Membro`
  não têm diferença de permissão no sistema por enquanto — `Cliente` existe
  como identificação (para o dia em que alguma ferramenta precisar tratar
  cliente diferente de colaborador). Trocar o papel de alguém é feito em
  Administração > Usuários > botão **"Dados"** > campo "Cargo".

## 8. Aba "E-mail" (Gmail dentro do Portal)

A ferramenta em `tools/gmail/` mostra a caixa de entrada do Gmail e permite
ler/responder/escrever e-mails sem sair do Portal. Como o Gmail **bloqueia**
ser exibido dentro de um `<iframe>` (diferente dos outros painéis), essa aba
não carrega `mail.google.com` diretamente — ela é uma telinha própria que
conversa com a **Gmail API** usando a conta Google de cada pessoa. Isso exige
uma configuração única no **Google Cloud Console**.

**Importante — projeto SEPARADO do Firebase:** a ideia original era usar o
mesmo projeto que já existe por trás do Firebase (`sistema-fb-4cce5`), mas
isso não deu certo: esse projeto pertence à conta pessoal
`jowjow07@gmail.com`, não ao domínio Workspace, então a Tela de consentimento
OAuth só oferecia o tipo **Externo** (com aviso de "app não verificado" e
limite de usuários de teste). A solução foi criar um **projeto Google Cloud
novo, separado**, chamado **`Portal FB - Gmail`**, logado com a conta
Workspace `jonathan@fonsecaebraga.com.br` — assim o projeto nasce dentro da
organização do domínio e a opção **Interno** fica disponível. O Gmail API
não depende de estar no mesmo projeto do Firebase, então isso não afeta nada
do resto do Portal. Se um dia precisar mexer nessa configuração de novo,
entre no Cloud Console **já logado com a conta `jonathan@fonsecaebraga.com.br`**
e selecione o projeto **`Portal FB - Gmail`** (não o `sistema-fb-4cce5`).

1. Acesse https://console.cloud.google.com logado com
   `jonathan@fonsecaebraga.com.br` e selecione o projeto **`Portal FB -
   Gmail`** no seletor de projetos no topo da tela.
2. Vá em **APIs e serviços > Biblioteca**, busque **"Gmail API"** e clique
   em **Ativar**.
3. Vá em **"Google Auth Platform"** (nome novo da antiga "Tela de
   consentimento OAuth") no menu lateral:
   - Em **Público-alvo**, escolha **Interno** — como o projeto pertence à
     organização do domínio Workspace `@fonsecaebraga.com.br`, isso libera
     o acesso para todo mundo do domínio sem o Google exigir um processo de
     revisão/verificação do app.
   - Preencha nome do app (ex: "Portal Fonseca e Braga — E-mail"), e-mail
     de suporte e domínio autorizado (`fonsecaebraga.com.br`).
   - Em **Escopos**, adicione `.../auth/gmail.modify` (aparece como escopo
     "restrito" — normal, é o que permite ler, marcar como lida e
     responder e-mails).
4. Vá em **"Google Auth Platform" > Clientes** (ou **APIs e serviços >
   Credenciais > Criar credenciais > ID do cliente OAuth**, é a mesma
   coisa em outro menu) > **Criar cliente**:
   - Tipo de aplicativo: **Aplicativo da Web**.
   - Nome: `Portal FB - Gmail` (só identificação interna, não aparece
     para os usuários).
   - Em **Origens JavaScript autorizadas**, adicione os endereços onde o
     Portal roda: `https://portal.fonsecaebraga.com.br` e
     `https://jowjow007.github.io`.
   - Não precisa preencher URI de redirecionamento (o login usa o fluxo
     "token" do Google, tudo pelo navegador, sem voltar para nenhuma URL
     específica).
   - Clique em **Criar** e copie o **Client ID** gerado (algo como
     `123456-abc.apps.googleusercontent.com`). Ele não é secreto — pode
     ficar público no repositório, igual a `apiKey` do Firebase.
5. Cole o Client ID em [`tools/gmail/google-config.js`](tools/gmail/google-config.js),
   no lugar de `COLE_AQUI_SEU_CLIENT_ID...`.
6. Se em algum momento a equipe ver um aviso de que o app foi **bloqueado
   pelo administrador** ao tentar conectar: um admin do Google Workspace
   precisa ir em **admin.google.com > Segurança > Controles de API >
   Acesso de apps de terceiros**, encontrar "Portal Fonseca e Braga — E-mail"
   e marcá-lo como **Confiável** — é uma trava separada que o Workspace
   coloca em cima de qualquer app novo que peça acesso a dados sensíveis
   (como e-mail), independente da tela de consentimento OAuth configurada
   acima.
7. Cadastre a aba **E-mail** em **Administração > Abas**, como na tabela do
   passo 5, apontando para `tools/gmail/`.

**O que a ferramenta faz e não faz:** tem uma coluna de pastas à esquerda —
Caixa de entrada, Marcados, Enviados, Rascunhos, Spam, Lixeira e "Todos os
e-mails", mais as categorias do Gmail (Principal/Social/Promoções/
Atualizações/Fóruns, se a conta tiver categorização ativa) e as etiquetas
personalizadas da conta (com a cor de cada uma) — clicar em qualquer uma
recarrega a lista filtrada por aquele rótulo. Também mostra, em cada
e-mail da lista, as etiquetas personalizadas aplicadas a ele. Dentro de
uma mensagem aberta dá para: marcar/desmarcar com estrela, arquivar,
excluir (manda pra Lixeira, reversível) ou restaurar (se já estiver na
Lixeira), marcar/desmarcar como spam, e adicionar/remover etiquetas
existentes (não cria etiqueta nova pela ferramenta — isso ainda precisa
ser feito no Gmail de verdade). O corpo do e-mail abre dentro de um
`<iframe>` travado (sem rodar scripts nem abrir pop-ups do conteúdo do
e-mail, por segurança) e marca como lida automaticamente ao abrir.
Responder mantém a mesma conversa no Gmail; responder ou escrever um
e-mail novo é sempre em texto simples, sem formatação rica nem anexos por
enquanto. Rascunhos abrem só para leitura (editar de verdade um rascunho
ainda precisa ser feito no Gmail). Cada pessoa conecta a própria conta
Google (o token de acesso fica só na memória da aba, não é salvo em lugar
nenhum) — quando expira (cerca de 1h), a ferramenta tenta renovar sozinha
em segundo plano; se não conseguir, pede para clicar em "Conectar com
Google" de novo.

## 9. Aba "Assistente IA" (chat livre com o Gemini)

A ferramenta em `tools/assistente-ia/` é um chat livre estilo ChatGPT,
usando a **API do Google Gemini**, com um botão opcional de **busca no
Google** (útil para jurisprudência, notícias, qualquer coisa que precise
de informação atual/verificável em vez do modelo "lembrar de cabeça" —
IA sem busca pode inventar número de acórdão que não existe). Não tem
acesso a nenhum dado do Portal (processos, contratos, clientes) — é só um
assistente de propósito geral embutido no sistema.

**A cota realmente gratuita é pequena demais para uso real do escritório**
(testado na prática: só 20 mensagens por dia no total, para todo mundo,
no nível sem faturamento) — e a busca do Google nem funciona sem
faturamento ativado. Por isso o passo a passo abaixo já inclui ativar
faturamento no projeto do Google Cloud (custo baixo, ~US$1,50 por milhão
de tokens de entrada / US$9 por milhão de saída no `gemini-3.5-flash`) **e**
um limite diário configurado no próprio Worker (independente do Google,
nunca deixa passar de um teto fixo de mensagens/dia) como rede de
segurança contra gasto inesperado.

**Importante — mudou desde que o Gmail foi configurado**: as chaves novas
que o Google AI Studio cria hoje vêm obrigatoriamente "vinculadas a uma
conta de serviço", e esse tipo de chave **só aceita autenticação OAuth2 de
verdade** (testado na prática: chamar a API com o formato simples `?key=`
retorna erro 401 "Expected OAuth 2 access token"). Além disso o GitHub
bloqueia automaticamente qualquer push que contenha esse tipo de chave em
texto puro (diferente da `apiKey` do Firebase ou do Client ID do Gmail,
que são seguros para ficar públicos). Por isso a autenticação do Gemini
**não fica em nenhum arquivo deste repositório** — ela mora só dentro de
um **Cloudflare Worker** (gratuito, sem cartão de crédito exigido no
plano free), que funciona como um pequeno intermediário: o navegador de
cada pessoa fala só com o Worker (endereço público, sem segredo nenhum),
e é o Worker — rodando no servidor da Cloudflare, nunca no navegador —
quem assina um token OAuth2 com a chave privada da conta de serviço e
conversa com o Gemini.

1. Acesse https://aistudio.google.com/apikey (pode logar com a mesma conta
   Google usada no Firebase) e clique em **"Create API key"** para gerar
   uma chave nova, escolhendo o projeto `SISTEMA-FB` (`sistema-fb-4cce5`).
   Isso cria automaticamente uma **conta de serviço** dedicada (algo como
   `ais-gemini-key-XXXX@...iam.gserviceaccount.com`) e ativa a Generative
   Language API no projeto — é dela que precisamos, não da chave em si
   (a chave simples gerada aqui não é usada em lugar nenhum).
2. No [Google Cloud Console](https://console.cloud.google.com/iam-admin/serviceaccounts),
   no mesmo projeto, clique na conta de serviço criada no passo 1 → aba
   **"Chaves"** → **"Adicionar chave" → "Criar nova chave"** → formato
   **JSON** → **Criar**. Isso baixa um arquivo `.json` para o computador
   — ele contém duas informações que vamos usar: `client_email` e
   `private_key`. **Guarde esse arquivo com cuidado e não o suba para
   nenhum repositório** — quem tiver esse arquivo consegue se autenticar
   como essa conta de serviço.
3. Acesse https://dash.cloudflare.com e crie uma conta gratuita (só
   e-mail + senha, sem cartão).
4. No menu lateral, vá em **Compute > Workers & Pages > Create
   application**, escolha **"Start with Hello World!"**, dê um nome (ex:
   `portal-fb-gemini`) e clique em **"Deploy"**.
5. Clique em **"Edit code"**, apague todo o conteúdo e cole o código de
   [`tools/assistente-ia/worker.js`](tools/assistente-ia/worker.js) deste
   repositório. Clique em **"Deploy"**.
6. Volte para a página do Worker → aba **"Settings" → "Variables and
   secrets"**:
   - Adicione **`GOOGLE_SA_EMAIL`** (tipo **Secret**) = o valor de
     `client_email` do JSON baixado no passo 2 (algo como
     `ais-gemini-key-...@sistema-fb-4cce5.iam.gserviceaccount.com`).
   - Adicione **`GOOGLE_SA_PRIVATE_KEY`** (tipo **Secret**) = o valor de
     `private_key` do mesmo JSON, **completo**, incluindo as linhas
     `-----BEGIN PRIVATE KEY-----` e `-----END PRIVATE KEY-----` — copie
     só o conteúdo entre as aspas do JSON, sem incluir as aspas nem a
     vírgula do final (é o erro mais fácil de cometer aqui).
   - Opcional: adicione **`GEMINI_MODEL`** (tipo **Text**, não Secret) com
     o modelo desejado — em agosto de 2026 o recomendado é
     `gemini-3.5-flash` (o `gemini-2.5-flash` antigo parou de aceitar
     usuários novos). Sem essa variável, o Worker usa `gemini-3.5-flash`
     por padrão. Vale conferir de tempos em tempos em
     https://ai.google.dev/gemini-api/docs/models se saiu um modelo mais
     novo/melhor.
7. **Passo fácil de esquecer**: adicionar as variáveis cria uma *nova
   versão* do Worker, mas não promove ela automaticamente para receber
   tráfego. Vá na aba **"Deployments"** e confira se a versão mais recente
   da "Version History" é a mesma que aparece em "Active deployment" (com
   100% de tráfego) — se não for, clique nos **"..."** da versão mais nova
   e promova/publique ela.
8. **Ativar faturamento** (necessário — sem isso o limite fica em 20
   mensagens/dia e a busca do Google não funciona): no
   [Google AI Studio](https://aistudio.google.com/apikey), botão
   **"Configurar faturamento"** no topo da tela de "Limite de taxa", ou
   direto em https://console.cloud.google.com/billing — vincule um cartão
   ao projeto `SISTEMA-FB`. Recomendado criar também um **orçamento com
   alerta** (Faturamento > Orçamentos e alertas > Criar orçamento, ex:
   avisar em US$10/mês) — é só um aviso por e-mail, não trava o gasto
   sozinho (por isso o limite diário do passo 9 é a proteção de verdade).
9. **Limite diário próprio, independente do Google** — cria um "cofrinho"
   (KV Namespace) para o Worker contar quantas mensagens já saíram hoje:
   - No Cloudflare, vá em **Compute > Workers & Pages > KV** (menu
     lateral) → **"Create namespace"** → nome ex. `assistente-ia-usage`
     → Criar.
   - Volte no Worker `portal-fb-gemini` → **Settings > Bindings** → **Add
     binding** → tipo **KV Namespace** → **Variable name** (tem que ser
     exatamente) `USAGE_KV` → selecione o namespace criado → Salvar.
   - Opcional: em **Settings > Variables and secrets**, adicione
     **`DAILY_LIMIT`** (tipo **Text**) com o teto desejado de mensagens
     por dia para o escritório inteiro (padrão sem essa variável: `200`).
   - Confirme de novo em **Deployments** que a versão mais nova está ativa
     (mesmo aviso do passo 7).
10. Copie a URL pública do Worker (aparece no topo da página dele, algo
    como `https://portal-fb-gemini.SEU-USUARIO.workers.dev`) e cole em
    [`tools/assistente-ia/gemini-config.js`](tools/assistente-ia/gemini-config.js),
    no lugar de `COLE_AQUI_A_URL_DO_SEU_WORKER`.
11. Cadastre a aba **Assistente IA** em **Administração > Abas**, como na
    tabela do passo 5, apontando para `tools/assistente-ia/`.

**Botão de busca na internet**: dentro do chat, acima da caixa de
mensagem, tem um interruptor "🔎 Pesquisar na internet" — desligado por
padrão (fica salvo por navegador). Quando ligado, cada resposta pode
trazer uma lista de links das fontes reais usadas (aparecem como
"chips" clicáveis embaixo da mensagem) e o assistente é instruído a nunca
inventar jurisprudência, sempre dizendo quando não encontrou nada em vez
de supor. **Ainda assim é IA — sempre confira a fonte antes de citar
algo em uma petição**, o aviso fica visível na tela sempre que a busca
está ligada.

**Testando o Worker sem precisar abrir o Portal** (útil para depurar):

```
curl -s -X POST "https://portal-fb-gemini.SEU-USUARIO.workers.dev" \
  -H "Origin: https://jowjow007.github.io" \
  -H "Content-Type: application/json" \
  -d '{"contents":[{"role":"user","parts":[{"text":"oi"}]}]}'
```

Uma resposta com `"candidates"` significa que está tudo funcionando. Erros
comuns e o que significam:
- `"Credenciais da conta de serviço não configuradas"` → a versão ativa do
  Worker não tem as duas Secrets do passo 6 (veja o passo 7).
- `401 ... Expected OAuth 2 access token` → algo está chamando a API com
  `?key=` em vez de OAuth2 (não deveria acontecer com o `worker.js` atual).
- `403 ... insufficient authentication scopes` → o `scope` usado ao gerar
  o token está errado (tem que ser
  `https://www.googleapis.com/auth/generative-language`, já configurado
  no `worker.js`).
- `404 ... model ... no longer available` → o nome do modelo em
  `GEMINI_MODEL` (ou o padrão no código) ficou desatualizado — veja o
  passo 6.
- `"O Assistente IA atingiu o limite diário..."` → o teto do `DAILY_LIMIT`
  (passo 9) foi atingido — some sozinho à meia-noite UTC, ou aumenta o
  valor da variável se for baixo demais para o dia a dia.
- `429 ... RESOURCE_EXHAUSTED` vindo do Google (não do Worker) → cota do
  Google esgotada — sem faturamento ativado (passo 8) isso acontece muito
  rápido (20/dia); com faturamento ativado, confira o painel "Limite de
  taxa" no AI Studio para ver o teto atual.

O Worker já vem configurado para só aceitar pedidos vindos dos domínios do
Portal (`portal.fonsecaebraga.com.br` e `jowjow007.github.io`) — qualquer
outro site que tentar usá-lo é recusado. Se um dia o domínio do Portal
mudar, é só editar a lista `ALLOWED_ORIGINS` no topo do `worker.js` (tanto
aqui no repositório quanto colando o código atualizado no editor do
Worker) e reimplantar.

**O que a ferramenta faz e não faz:** conversa livre, com histórico
guardado só no navegador de cada pessoa (`localStorage`, não vai para o
Firestore) — trocar de computador ou limpar os dados do navegador reinicia
a conversa. Não lê nem grava nada do Portal. Como as mensagens saem do
Portal e são processadas pelo Google, a própria tela mostra um aviso para
não colar dados sigilosos de clientes (CPF, número de processo, teor de
contratos) no chat — é só um assistente de uso geral, não uma ferramenta
de trabalho com os dados do escritório.

## 10. Exclusão definitiva de usuário (Auth + Firestore)

**O problema que isto resolve**: no botão "Excluir" da tabela de usuários
(Administração > Usuários), o app apagava só o cadastro dentro do Portal
(Firestore) — a pessoa parava de conseguir entrar, mas o **login** dela
(e-mail/senha) continuava existindo escondido dentro do Firebase
Authentication. Resultado: se ela tentasse se cadastrar de novo com o
mesmo e-mail, o sistema recusava dizendo que o e-mail já estava em uso,
mesmo sem aparecer em lugar nenhum da tela de Administração. Isso já
aconteceu na prática (e-mail `hecy.braga@fonsecaebraga.com.br` — corrigido
manualmente apagando o login em Firebase Console > Authentication > Users
enquanto este Worker não estava configurado).

**Por que não dá para simplesmente apagar o login pelo navegador**: o SDK
do Firebase usado no resto do Portal só consegue apagar a conta de login
da **própria pessoa logada** — nunca a de outra pessoa, por desenho de
segurança do Firebase, sem contorno possível só no navegador. Apagar o
login de outra pessoa exige uma "conta de serviço" com permissão de
administrador do projeto, e esse tipo de credencial não pode ficar em
nenhum arquivo público deste repositório — por isso ela mora dentro de
outro **Cloudflare Worker** (mesma técnica gratuita já usada na seção 9,
Worker separado e com credencial própria, para não misturar a permissão
"apagar contas de login" com a do Assistente IA).

**Enquanto este Worker não estiver configurado**, o botão "Excluir" continua
funcionando como antes (só limpa o cadastro no Portal) e mostra um aviso
na confirmação lembrando que o login precisa ser apagado manualmente em
Firebase Console > Authentication > Users. Depois de configurado, o botão
passa a apagar tudo de uma vez automaticamente.

1. No [Google Cloud Console](https://console.cloud.google.com/iam-admin/serviceaccounts),
   confira que está no projeto `SISTEMA-FB` (`sistema-fb-4cce5`) — o mesmo
   do Firebase — e clique em **"Criar conta de serviço"**.
2. Dê um nome, ex: `portal-fb-admin` → **"Criar e continuar"**.
3. Em **"Conceder a esta conta de serviço acesso ao projeto"**, adicione
   **dois** papéis (um de cada vez, botão "Adicionar outro papel"):
   - **Firebase Authentication Admin** (apagar o login de um usuário)
   - **Cloud Datastore User** (ler/apagar documentos no Firestore)

   Não conceda mais nada além disso — é só o suficiente para esta tarefa.
4. **"Concluído"**. Na lista de contas de serviço, clique na que acabou de
   criar → aba **"Chaves"** → **"Adicionar chave" → "Criar nova chave"** →
   formato **JSON** → **Criar**. Isso baixa um arquivo `.json` — guarde com
   cuidado e não suba para nenhum repositório (contém `client_email` e
   `private_key`, que vamos usar a seguir).
5. Em https://dash.cloudflare.com (mesma conta já usada na seção 9), vá em
   **Compute > Workers & Pages > Create application** → **"Start with
   Hello World!"** → nome ex. `portal-fb-admin` → **"Deploy"**.
6. Clique em **"Edit code"**, apague todo o conteúdo e cole o código de
   [`admin-worker.js`](admin-worker.js) deste repositório. Clique em
   **"Deploy"**.
7. Volte para a página do Worker → aba **"Settings" → "Variables and
   secrets"**:
   - Adicione **`ADMIN_SA_EMAIL`** (tipo **Secret**) = o valor de
     `client_email` do JSON baixado no passo 4.
   - Adicione **`ADMIN_SA_PRIVATE_KEY`** (tipo **Secret**) = o valor de
     `private_key` do mesmo JSON, **completo**, incluindo as linhas
     `-----BEGIN PRIVATE KEY-----` e `-----END PRIVATE KEY-----` — copie
     só o conteúdo entre as aspas do JSON, sem incluir as aspas nem a
     vírgula do final.
   - Adicione **`FIREBASE_PROJECT_ID`** (tipo **Text**, não Secret) =
     `sistema-fb-4cce5`.
8. **Passo fácil de esquecer** (mesmo aviso da seção 9): adicionar as
   variáveis cria uma *nova versão* do Worker, mas não promove ela
   automaticamente. Vá na aba **"Deployments"** e confira se a versão mais
   recente está mesmo em **"Active deployment"** (100% do tráfego) — se
   não estiver, promova/publique ela.
9. Copie a URL pública do Worker (topo da página, algo como
   `https://portal-fb-admin.SEU-USUARIO.workers.dev`) e cole em
   [`admin-config.js`](admin-config.js), no lugar de
   `COLE_AQUI_A_URL_DO_SEU_WORKER`. A partir daqui o botão "Excluir" já
   passa a apagar o login de verdade — não precisa cadastrar nada em
   Administração > Abas, isso é só usado internamente pelo próprio botão.

**Correção manual imediata (uma vez só, antes do Worker acima existir)**:
qualquer e-mail já preso nessa situação (o login existe, mas o cadastro no
Portal já foi apagado) precisa ser liberado manualmente: Firebase Console
→ projeto `SISTEMA-FB` → **Authentication → Users**, encontre o e-mail na
lista, menu **⋮** na linha dele → **"Excluir conta"**. Depois disso a
pessoa consegue se cadastrar de novo normalmente.

**O que o Worker verifica antes de apagar qualquer coisa**: confirma que
quem está pedindo a exclusão está mesmo logado no Portal agora (verifica a
assinatura do token de sessão do Firebase) e que essa pessoa tem
`role: "admin"` no Firestore — qualquer outro caso é recusado. Também
recusa se o admin tentar se auto-excluir por esse caminho. Apaga, nessa
ordem: o login (Firebase Authentication) e os documentos `users/{uid}`,
`perfis/{uid}` e `organograma/{uid}` da pessoa alvo. Dados pessoais sem
relação com o cadastro em si (tags de conversa no Chat Interno, anotações
pessoais e tarefas recebidas/enviadas em "Minhas Anotações") não são
apagados por este Worker — ficam órfãos mas inofensivos, sem ninguém mais
conseguindo lê-los; se um dia quiserem uma limpeza completa disso também, é
só pedir.

## 11. Ferramenta "Minhas Anotações" — enviar tarefa para outra pessoa

Além da lista pessoal (seção descrita junto com a criação da ferramenta,
mais acima), quem tem papel `admin` ou `gestor` (ver seção 7) ganha uma
**lista pré-criada e fixa chamada "📨 Envio de Tarefa"** (cor azul, diferente
das listas normais) em `tools/minhas-anotacoes/` — criada sozinha no
primeiro login de quem pode enviar (`garantirListaEnviar()`, doc
`pendGrupos/enviarTarefa_{uid}`, campo `fixa: true`), sem botão nem modal
separado pra abrir. Ela funciona **exatamente como qualquer outra lista**:
digita o texto e aperta Enter (ou clica "+ Adicionar tarefa") pra cadastrar,
com o mesmo comportamento de manter o foco pra digitar a próxima em
sequência. A diferença aparece em cada tarefa cadastrada **dentro dela**:
no lugar do select "Mover para…", tem um select **"📨 Enviar para…"** com
todo mundo do `organograma` (menos você) — ao escolher alguém, envia na
hora (cria o documento em `tarefasEnviadas` e apaga a tarefa da lista
"Envio de Tarefa", já que ela cumpriu o papel de rascunho). Se a tarefa tinha
uma data de vencimento preenchida, essa data vai junto no envio. Por ser
`fixa`, essa lista não tem o "✕" de excluir (nem na barra lateral nem na
coluna do Kanban) — só as tarefas dentro dela podem ser apagadas
normalmente, como em qualquer lista.

Depois de enviada, a tarefa aparece para a pessoa destinatária num **banner
vermelho pulsante fixo no topo da tela dela** ("📬 Enviado por Fulano") —
impossível de não ver, some só quando ela marca como feita ou quando é
aprovada — em vez de entrar como uma tarefa comum dentro de uma das listas
dela (ver a lista virtual "📨 Recebidas" na nota da regra de
`tarefasEnviadas`, na seção 3).

Fluxo completo (documento em `tarefasEnviadas`, ver regra na seção 3):

1. **Admin/gestor** cadastra o texto na lista "📨 Envio de Tarefa" (igual a
   qualquer lista) e, na própria tarefa, escolhe o destinatário no select
   "📨 Enviar para…". Abre um modal para **enviar agora** ou **escolher a
   data de envio** — agendada, a tarefa ganha o campo `enviarEm`
   (`AAAA-MM-DD`) e só aparece para o destinatário (banner, lista, aviso
   piscando na aba) a partir desse dia. Nasce com `status: 'pendente'`.
2. **Destinatário** vê o banner (ou a lista/coluna "📨 Recebidas"), faz o que
   foi pedido e clica "✓ Concluir" — um modal exige uma justificativa antes
   de confirmar, aí vira `status: 'aguardando_aprovacao'`. Ele não pode
   editar o texto nem apagar o envio, só marcar como feito.
3. Quem enviou acompanha tudo isso numa aba própria dentro da mesma
   ferramenta — **"📨 Enviadas"** (só aparece pra quem é admin/gestor) — com
   o que está pendente, o que está aguardando aprovação e o que já foi
   decidido, incluindo a justificativa de quem concluiu. Ali ele **aprova**
   (`status: 'aprovada'`, fecha o ciclo) ou **reprova** com um motivo
   obrigatório (`status: 'reprovada'`) — nesse caso a tarefa volta a
   aparecer no banner vermelho do destinatário, agora mostrando o motivo da
   recusa, para ele refazer e reenviar. Admin (ou o próprio remetente) pode
   excluir um envio a qualquer momento por ali, pelo "✕" no card.

Quem manda só vê o que ela mesma enviou (nunca o que outro admin/gestor
mandou para alguém) — a regra de `tarefasEnviadas` restringe a leitura a
`remetenteUid`/`destinatarioUid`. Não existe hierarquia entre admin e
gestor aqui: os dois têm exatamente o mesmo poder de enviar/aprovar/reprovar
para qualquer colega, inclusive um para o outro.

## 12. Conferência de E-mails (robô + aba `tools/conferencia-emails/`)

Confere de hora em hora os e-mails recebidos na caixa `jonathan@fonsecaebraga.com.br` — inclusive os aliases `condominio@` (responsável padrão: Dra. Yasmin, `yasmin@`) e `juridico@` (Ana Vitória, `avsoares@`) — e marca quais já foram respondidos por alguém do escritório no mesmo fio, na caixa principal ou nos **enviados** do responsável (a cópia encaminhada é achada pelo Message-ID original).

**Peças (configuradas em 28/10/2026):**
- **Conta de serviço** `conferencia-emails@sistema-fb-7a811.iam.gserviceaccount.com` (ID 111660471447043205533), no projeto `sistema-fb-7a811` da conta do escritório. Em admin.google.com › Segurança › Controles de API › Delegação em todo o domínio, autorizada **só** com `https://www.googleapis.com/auth/gmail.readonly`. Para desligar o robô na hora: apague essa linha.
- No projeto do portal (`sistema-fb-4cce5`, conta pessoal), a mesma conta tem o papel **Usuário do Cloud Datastore** — é assim que ela grava `emailsConferencia` e `emailsConferenciaMeta` (contas de serviço não passam pelas regras do Firestore; as regras da seção 3 valem para quem usa o portal).
- **Robô**: `scripts/conferencia-emails/Codigo.gs`, colado num projeto do Google Apps Script (script.google.com) da conta do Jonathan. A chave JSON da conta de serviço vai em **Configurações do projeto › Propriedades do script › `CHAVE_JSON`** (conteúdo inteiro do arquivo) — nunca no código nem no GitHub. O código só abre as caixas listadas em `CONFIG.caixasLiberadas`.

**Instalar / testar o robô:** no editor do Apps Script, rode `testarAcessos` (não grava nada: confere a chave, a delegação, o Firestore e mostra quantos e-mails entrariam), depois `conferirAgora` (primeira conferência real) e por fim `instalarAgendamento` (de hora em hora).

**O que fica de fora:** enviados, rascunhos, spam e lixeira; categorias Promoções, Social, Atualizações e Fóruns; remetentes `@fonsecaebraga.com.br`; mensagens automáticas (cabeçalhos `Auto-Submitted`, `Precedence: bulk/list`, `List-Unsubscribe`, remetentes no-reply/não-responda/newsletter); e-mails em que o Jonathan está só em cópia. "Atrasado" = 24 h corridas sem resposta.

**Textos e histórico (desde 29/10/2026):** o robô guarda o texto do e-mail recebido e o da resposta (até 3.000 caracteres cada, sem o histórico citado, sem anexos, senhas mascaradas) em `emailsConferenciaTextos/{id}` — **nunca é apagado** — e registra cada e-mail descartado (remetente, assunto, para, motivo) em `emailsConferenciaDescartes/{id}`. As duas coleções só são lidas pelo dono (`isDonoConferencia`, travado no e-mail do Jonathan). Quem marca "respondido" à mão pode deixar uma anotação ("Como foi respondido?"), gravada no mesmo documento de textos (campos `nota`/`notaPor`/`notaEm` — a regra só deixa o responsável gravar esses três). Se o robô depois achar a resposta no Gmail de um e-mail marcado à mão, ele guarda o texto também (sem mudar quem marcou).

**Aba no portal:** registrar pelo Admin com a URL `tools/conferencia-emails/` e o rótulo **Conferência de E-mails** (o rótulo precisa ter "e-mail" e "confer" para a aba piscar quando a pessoa tiver e-mail pendente). Admin vê todos os e-mails dos últimos 30 dias, troca o responsável, ignora e reabre; cada responsável vê só os seus e pode marcar como respondido. O dono tem ainda as abas **Histórico** (todos os e-mails desde o início, busca no texto recebido/resposta/anotação, filtro por quem enviou, situação, caixa, quem respondeu, robô/manual e período, conversa lado a lado) e **Relatório** (por período: totais, tempo médio de resposta, % em até 24 h, tabela por remetente e planilha .xlsx com Remetentes, E-mails com textos, Pontos de atenção e Descartados pelo robô). O link "Abrir no Gmail" busca pelo Message-ID (`#search/rfc822msgid:`) na conta de quem clicou — funciona na caixa de qualquer um que tenha recebido a mensagem.

## Contrato de associação (Contratos › Contrato de associação)

**Para que serve:** o administrador prepara o contrato de associação de cada advogado associado com os dados do cadastro do Portal, assina pela sociedade e envia. O associado só volta a usar o Portal depois de ler e assinar.

**Arquivos:**
- `tools/contratos/associacao.html`: sub-aba de preparo, só para o admin.
- `tools/contratos/associacao-documento.html`: o documento com timbrado, Poppins 9,3pt e A4, igual às procurações. Imprime e baixa PDF.
- `contrato-associacao.js`: tela obrigatória no login, chamada por `entrarNoApp`.
- A sub-aba aparece em `tools/contratos/index.html` (botões `data-sub="gerador"` e `data-sub="associacao"`). Para restringir por usuário, cadastre na aba Contratos as sub-abas `gerador:Contratos e propostas` e `associacao:Contrato de associação`.

**Modelo:** o texto **não fica no repositório**, porque o site é público. Ele fica em `privado/contrato-associacao-modelo.txt`, que o git ignora.
- O admin carrega esse arquivo na sub-aba, e ele vai para `contratosAssociacaoConfig/modelo` (leitura só do admin).
- Campos: `{{ASSOCIADO_*}}`, `{{TITULAR_*}}`, `{{DIRETOR_*}}`, `{{VALOR_FIXO}}`, `{{VALOR_FIXO_EXTENSO}}`, `{{DATA_INICIO}}`, `{{PRAZO_HABILITACAO}}`, `{{NIVEL_INICIAL}}`, `{{DATA_HABILITACAO}}`, `{{PIX}}`, `{{DATA_ASSINATURA}}`.
- `[[ASSINATURAS]]` marca onde entram os blocos de assinatura.
- Para mudar o texto: edite o .txt, carregue de novo e salve. Os contratos já enviados não mudam, porque cada um guarda o próprio texto.

**Fluxo:**
1. Todo cadastro com `tipoColaborador: 'associado'` aparece na lista, inclusive os novos.
2. O admin preenche valor fixo, início, prazo de habilitação (de 0 a 12 meses) e nível. A data de habilitação é calculada pelo A1.3 e pode ser editada.
3. O admin abre a prévia e assina com a senha e a assinatura desenhada. Isso cria `contratosAssociacao/{id}` com `status: 'aguardando_associado'`, o `textoFinal` e o `hashTexto` (SHA-256).
4. No login, o associado vê a tela cheia com o contrato. Ele só tem duas saídas: assinar (marca que leu, digita a senha e desenha a assinatura) ou sair do Portal. Ao assinar, o status vira `assinado`.
5. O diretor interveniente, se houver, assina no próprio login e pode deixar para depois.

Cada assinatura guarda o PNG, a data do servidor, o IP e a localização (quando autorizada). A tela recusa assinar se o texto não conferir com o hash.

**Chave "Exigir contrato assinado"** (`contratosAssociacaoConfig/regras.exigirAssinatura`):
- **Desligada (padrão):** só quem recebeu um contrato vê a tela, o que serve para testar.
- **Ligada:** todo associado sem contrato assinado fica bloqueado até assinar. Admin nunca é bloqueado.

**Regras** (em `firestore.rules`):
- O admin cria o contrato só com a senha digitada há pouco (`senhaRecente`). Depois, só cancela (se ainda está aguardando) ou encerra (se já está assinado).
- O associado só muda `status`/`associado`/`assinadoEm` de `aguardando_associado` para `assinado`, também com senha recente.
- O diretor só acrescenta `interveniente`.
- Ninguém apaga contratos.

**Limitação conhecida:** o bloqueio é feito na tela. Um associado que mexa no navegador continua com o acesso que as regras já dão às abas dele. O contrato é a formalidade, e o controle de dados continua nas regras de cada coleção.

## App para Windows (`app-windows/`) e modo offline

**O app:** `PortalFB.exe`, de cerca de 1 MB, abre o portal publicado numa janela própria, sem barra de navegador. Usa o motor do Edge que já vem no Windows (WebView2).
- **Instalação:** na primeira execução ele se instala em `%LOCALAPPDATA%\PortalFB`, cria os atalhos "Portal FB" no menu Iniciar e na área de trabalho e aparece em "Aplicativos instalados", por onde também se desinstala.
- **Links e janelas:** links para fora do portal (WhatsApp, Drive, Astrea) abrem no navegador padrão. O login do Google e as janelas que o portal abre (impressão, termos, PDF) ficam dentro do app.
- **Permissões:** câmera, microfone, localização e notificações ficam liberadas só para o próprio portal.
- **Compilar:** `powershell -ExecutionPolicy Bypass -File app-windows\compilar.ps1`.
  - Baixa o WebView2 SDK do NuGet, confere a assinatura da Microsoft e usa o `csc.exe` do .NET Framework 4, que já vem no Windows.
  - Saída: `app-windows\dist\PortalFB.exe`. As pastas `lib/` e `dist/` ficam fora do git.
- **Aviso do Windows:** o .exe não tem assinatura digital, então o Windows mostra "O Windows protegeu o computador". É preciso clicar em **Mais informações › Executar assim mesmo**.

**Modo offline (só no app):** o app se identifica com `PortalFBApp/x.y.z` no navegador.
- **Dados:** `firebase-config.js` liga o cache local do Firestore (`enablePersistence`, sincronizado entre a casca e as abas). Os dados já abertos ficam disponíveis sem internet, e o que for gravado fica na fila e é enviado quando a conexão volta.
- **Aviso:** a casca mostra a faixa "Sem internet…" e depois "✓ Tudo sincronizado" (`waitForPendingWrites`).
- **Privacidade:** o cache local não passa pelas regras de acesso, por isso pertence a uma conta só (`localStorage['fb-offline-uid']`). Ao sair, ou se outra conta entrar no mesmo computador, o cache é apagado (`terminate` + `clearPersistence`) e a página recarrega. No navegador comum nada disso liga.
- **Telas:** `sw.js` guarda as bibliotecas de CDN de versão fixa (cache `portal-fb-cdn-v1`). Depois do login, o app pede para guardar todas as ferramentas (mensagem `guardar-para-offline`). Sem internet, as abas abrem da cópia guardada, ignorando `?_v=`.
- **O que não funciona sem internet:**
  - entrar pela primeira vez;
  - tudo que confere a senha de novo: assinaturas, contrato e áreas restritas;
  - transações (números sequenciais, como o código de patrimônio);
  - envio de arquivos para o Storage;
  - Assistente IA, Gmail e Google Docs;
  - dados que nunca foram abertos naquele computador.

  Gravações que as regras recusarem quando a conexão voltar são descartadas pelo Firestore.

**Versão única (desde v207):** portal e app têm o mesmo número.
- A cada mudança, sobe-se o `version-tag` do `index.html` e roda-se `app-windows\publicar.ps1`. Ele grava o número no app, compila e atualiza `baixar/PortalFB.exe` e `baixar/versao.json` (versão + SHA-256). Depois, commit.
- O app confere o `versao.json` 6 s depois de abrir. Se houver versão maior, baixa o .exe, confere o SHA-256 e pergunta "Atualizar agora?". O .exe novo roda com `--atualizar`, se reinstala sem perguntar e reabre.
- No app, a casca mostra "v207 · app v207". Os apps 1.0.x, de antes da versão única, não se atualizam sozinhos e precisam ser baixados de novo uma vez.
- **Atualização silenciosa (desde v209):** o app confere o `versao.json` ao abrir e a cada 2 h.
  - Se houver versão maior, baixa o .exe em `%LOCALAPPDATA%\PortalFB\atualizacao`, confere o SHA-256 e grava `pendente.txt`.
  - **Ao fechar o app**, a versão nova se instala sozinha (`--atualizar-silencioso`, sem reabrir). Se o computador for desligado antes, ela é aplicada ao abrir (`--atualizar`, que reabre).
  - Como o download é feito pelo próprio app, não passa pelo SmartScreen.
  - Teste de ponta a ponta, isolado do app instalado (modo `TESTE`: pasta `%TEMP%\PortalFBTeste`, servidor local): `powershell -ExecutionPolicy Bypass -File tests\app-windows\teste-atualizacao.ps1`.

### Termos e remuneração da Diretoria (desde v213)

**Modelos:** ficam em `privado/termos-associacao.txt`, fora do git, e são carregados em Configuração (campo `termos` de `contratosAssociacaoConfig/modelo`). Formato de cada um: `=== id | Título | associado|diretoria`, depois `campos: NOME|tipo|Rótulo; …`, com os tipos moeda, data, texto, longo e nivel.

**Termos do associado** (botão "+ Termo" na linha de quem tem contrato assinado):
- renegociação do repasse fixo (usa o último valor assinado como "atual");
- progressão de nível (Termo de Habilitação e Enquadramento, A3.9);
- registro de indicação (A6);
- encerramento.

Ficam em `contratosAssociacao` com `tipo: 'termo'`, `termoId` e `contratoId`. A assinatura do associado no login é obrigatória, como no contrato.

**Remuneração fixa da Diretoria:**
- Fixada até 25/01 de cada ano, com `tipo: 'prolabore'` e `ano`.
- Quem assina é a sociedade (titular) e, depois, o diretor (`associadoUid` = diretor, `rotuloSignatario` "DIRETOR"). O diretor pode assinar depois.
- A partir de 25/01, sem documento do ano, o admin vê um lembrete no login e um alerta vermelho na sub-aba.
- Ninguém além do admin e do diretor lê esse documento (regras de `contratosAssociacao`).

## 13. ZapSign (teste) — `tools/zapsign-teste/`

Aba só do administrador para testar a API do ZapSign: consultar o plano, enviar um PDF para assinatura, acompanhar e baixar o assinado. O token da API **não** fica no site: mora num Cloudflare Worker (igual ao do Assistente IA, seção 9).

1. **Worker:** em dash.cloudflare.com › Workers & Pages › Create › Worker, nome **`portal-fb-zapsign`** (o endereço fica `https://portal-fb-zapsign.jowjow07.workers.dev`, que é o que a página usa). Deploy, depois **Edit code**, apague tudo, cole `tools/zapsign-teste/worker.js` e **Deploy**.
2. **Token:** Settings › Variables and Secrets › Add › tipo **Secret**, nome `ZAPSIGN_API_TOKEN`, valor = token de ZapSign › Configurações › Integrações › API ZapSign. Salvar. (Para o sandbox, acrescente a variável `ZAPSIGN_API_BASE` com o endereço da API do sandbox.)
3. **Aba:** Administração › Abas › nova aba "ZapSign (teste)", url `tools/zapsign-teste/index.html`, liberada só para o admin.

Regras: nenhuma regra nova do Firestore (a página só lê o próprio `users/{uid}`). O Worker também exige admin com acesso ativo.

Cuidados: cada documento criado gasta 1 da franquia do ZapSign, mesmo se excluído. Tudo o que o portal cria vai para a pasta **"Portal FB - teste"** do ZapSign, e o botão Excluir só funciona para documentos dessa pasta. A opção "Mostrar todos" lista os documentos da conta só para consulta.

## 14. Arquivos dos clientes (Cloudflare R2) — `tools/arquivos/`

Aba da equipe para guardar os arquivos de cada cliente já no caso/processo certo (categorias da PASTA PADRÃO), com quem enviou, quando e observação. Os arquivos ficam num bucket **privado** do Cloudflare R2; o site nunca fala com o R2 direto, só com o Worker `portal-fb-arquivos`, que confere login, acesso ativo e a aba `arquivos` (mesmas condições das regras). A ficha de cada arquivo fica no Firestore (`arquivos/{id}`).

1. **R2:** dash.cloudflare.com › R2 Object Storage › (ativar o R2, pede cartão; 10 GB/mês grátis) › **Create bucket** › nome **`portal-fb-arquivos`**, localização automática. Não ligue "Public access".
2. **Worker:** Workers & Pages › Create › Worker, nome **`portal-fb-arquivos`** (endereço `https://portal-fb-arquivos.jowjow07.workers.dev`, o que a página usa). Deploy › **Edit code** › apague tudo, cole `tools/arquivos/worker.js` › **Deploy**.
3. **Ligar o bucket:** no Worker › Settings › **Bindings** › Add › R2 bucket › Variable name **`ARQ`** › bucket `portal-fb-arquivos` › Deploy.
4. **Chave dos links:** Settings › Variables and Secrets › Add › tipo **Secret**, nome **`CHAVE_LINKS`**, valor = um texto aleatório com 40+ caracteres (assina os links de abrir/baixar, que valem 15 min). Trocar a chave invalida só os links já abertos.
5. **Conferir:** abra `https://portal-fb-arquivos.jowjow07.workers.dev/saude` — deve mostrar `"ok":true`.
6. **Regras do Firestore:** publique `firestore.rules` inteiro (bloco novo `arquivos` + função `temArquivos`).
7. **Aba:** abra `tools/arquivos/index.html` como admin e clique **Registrar aba no menu**; depois libere a aba "Arquivos dos clientes" para quem vai usar em Administração › Usuários.

Como funciona: clientes e casos vêm da base única (`agTeste_clientes` / `agTeste_casos`). Endereço no R2: `c/{cliente}/{caso ou geral}/{categoria}/{data-hora}-{6 letras}-{nome}`; nunca sobrescreve. Até 90 MB vai de uma vez; acima disso, em partes de 25 MB (até 5 GB por arquivo). Abrir na tela: PDF, imagens, vídeo, áudio e texto; o resto (inclusive HTML/SVG) só baixa. Lixeira: qualquer um com a aba manda para a lixeira; só o admin restaura ou **apaga de vez** (tira do R2). Teste: `tests/funcional/arquivos.py` (wrangler dev com R2 simulado + emuladores).

### Trazer as pastas do Google Drive (`tools/arquivos/migrar.html`, só o admin)

1. Gerar o plano no computador que tem o Drive (G:), só leitura:
   `python -I scripts/plano-migracao-drive.py "G:\Drives compartilhados\01. FONSECA E BRAGA\1. FONSECA & BRAGA" <BACKUP_TOTAL do Astrea.zip> <mapa conferido.xlsx> plano.json --pastas "COPPA" ...`
   (ou `--prontas` = todas as "Casou" sem nome repetido + "Parecido" com ok na coluna CORREÇÃO). O mapa vem de `scripts/mapa-drive-clientes.py`.
2. Na aba, botão **Trazer do Drive** → carregar o `plano.json` → escolher a pasta "1. FONSECA & BRAGA" → Começar.
   O envio usa o login do admin e as mesmas regras da aba (origem `drive`; a observação guarda o caminho no Drive e a data).
   Rodar de novo pula o que já foi enviado. Nada é apagado no Drive. Documentos do Google (.gdoc/.gsheet) ficam para uma segunda etapa.
3. Teste: `tests/funcional/migrar_drive.py` (mesmo comando do `arquivos.py`).

**Prévia no quadradinho do tipo (v341):** PDF mostra a 1ª página e imagem a própria imagem, no lugar do rótulo "PDF"/"IMG"; passar o mouse mostra maior; tocar abre. Só gera quando a linha aparece na tela, 3 por vez, e guarda a prévia neste navegador (IndexedDB `fb-arquivos-miniaturas`) para não baixar de novo. PDF grande: o pdf.js (cdnjs 3.11.174, com SRI) pede só os pedaços da 1ª página por Range (o Worker já aceita); se o navegador não conseguir, PDFs até 12 MB são baixados inteiros e os maiores ficam sem prévia. Imagens acima de 25 MB e outros tipos ficam com o rótulo. Não precisou mudar o Worker nem as regras.

**Links públicos, marcar vários e mover (v369):**
- **Link público** (botão *Link* em cada arquivo, *Link público da pasta/do cliente* no topo, ou *Link público…* com vários marcados): endereço `https://portal-fb-arquivos.jowjow07.workers.dev/p/{código}` que abre **sem login** — é o que deixa o ChatGPT ler os arquivos (botão *Copiar para o ChatGPT* copia o link de cada arquivo; `?formato=texto` dá a lista em texto puro). Código de 128 bits aleatórios; validade 1, 7 (padrão) ou 30 dias, e *sem prazo* só para o admin; os buscadores são avisados para não indexar (`X-Robots-Tag`). Link de **pasta** acompanha a pasta (o portal refaz a lista ao abrir o cliente e depois de mover). Arquivo que vai para a lixeira sai de todos os links. Botão **Links públicos** no topo lista todos os ativos; quem criou (ou o admin) desliga na hora.
- O registro de cada link fica no próprio bucket, em `_pub/{código}` (o Firestore não guarda nada dos links, então não precisou de regra para eles).
- **Marcar vários** (caixinha em cada arquivo, "marcar todos"): mover, link público ou excluir de uma vez. **Arrastar** um arquivo (ou os marcados) até uma pasta no topo move para ela. O **admin** também move para **outro cliente** (o arquivo no R2 não muda de endereço; muda a ficha) — regra nova no `firestore.rules` (`clienteId`/`clienteNome` só o admin).
- Configuração: colar o `worker.js` novo no Worker `portal-fb-arquivos` (nenhuma variável nova) e publicar as regras. Teste: `tests/funcional/arquivos_links.py`.

**Tela em pastas e Organizar arquivos (v370):**
- A aba virou um explorador de pastas: caminho clicável em cima (Clientes › cliente › processo › pasta › subpasta), cartões de **processos** (os do Astrea, com arquivo primeiro), de **pastas** e de **arquivos** (com prévia), modo lista, menu do botão direito (ou ⋮) com *Abrir*, *Baixar*, *Copiar link para o ChatGPT*, *Mover para…*, *Excluir*. Arrastar arquivo ou **pasta inteira** até outra pasta, um processo ou um ponto do caminho move; o admin também arrasta até outro cliente na lista da esquerda. Botão **Novo**: *Enviar arquivos* (vai para a pasta aberta) e *Nova pasta*. Busca do topo acha cliente, processo ou nº CNJ; a lista da esquerda mostra quem tem arquivos (com a contagem), os abertos por último e as abas Condomínios / Pessoas e empresas.
- Campo novo `pasta` na ficha (caminho dentro do cliente/processo, até 400 caracteres). Ficha trazida do Drive sem `pasta` usa o caminho guardado na observação ("Do Drive: …"), então as pastas do Drive aparecem mesmo antes de organizar. A categoria passou a ser escolhida pelo nome do arquivo (não aparece mais como pasta).
- **Organizar arquivos** (`tools/arquivos/organizar.html`, só admin, link na lateral): lê todas as fichas, sugere qual pasta do Drive é de qual processo (forte = nº do processo no nome da pasta; média = parte contrária no nome; fraca = nome parecido, desmarcada), separa os soltos do Drive em pastas pelo tipo e grava a contagem por cliente em `arquivosIndice/clientes`. Pode rodar de novo quando quiser; não apaga nada e o arquivo no R2 não muda.
- Regras: `pasta` em `arquivos` (criar e editar) e a coleção `arquivosIndice` (leitura de quem tem a aba, escrita só do admin). Testes: `tests/funcional/arquivos.py` e `arquivos_links.py` (`ARQ_PORTA=8797` se a 8787 estiver ocupada).

**Painel, ficha do processo, filtros (v378), botão Arquivos na Agenda (v379):**
- Clicar num arquivo abre no painel à direita (setas ← → para o próximo, tela cheia, Esc fecha). Dentro do processo, ficha com os dados do Astrea e os 5 últimos arquivos. Filtros por tipo, ordem, separar por ano e "ver tudo junto".
- Agenda: ícone de pasta na ficha do processo e do cliente (só para quem tem a aba `arquivos`); abre a aba já no processo. A aba aceita `?cli=&caso=`.

**Busca dentro dos arquivos e repetidos (v380):**
- O texto dos PDFs (e .txt) fica num banco **D1** do Cloudflare com busca de texto (FTS5, sem acento). O texto é tirado no navegador (pdf.js, `tools/arquivos/texto.js`): na hora do envio pela aba, e para os antigos pelo **Organizar arquivos › 4. Ler o texto dos PDFs** (deixar a página aberta; pausa e continua de onde parou). PDF digitalizado (só imagem) fica "sem texto" — não entra na busca.
- Na aba: buscar dentro do cliente mostra também **Dentro dos arquivos** com o trecho; a busca do topo oferece **Procurar "…" dentro dos arquivos** (todos os clientes, os 60 mais relevantes). "Apagar de vez" tira o texto também.
- **Organizar › 5. Arquivos repetidos** (admin): compara tamanho + etag do R2 de todos os arquivos; em cada grupo fica o que está num processo (senão o mais antigo); cópias do mesmo cliente vêm marcadas, de clientes diferentes desmarcadas; as marcadas vão para a lixeira.
- **Para ligar (uma vez):**
  1. Cloudflare › **Storage & Databases › D1 › Create database**, nome **`portal-fb-textos`** (localização automática).
  2. Worker `portal-fb-arquivos` › **Settings › Bindings › Add › D1 database**, Variable name **`TXT`**, banco `portal-fb-textos` › Deploy.
  3. Worker › **Edit code** › colar o `tools/arquivos/worker.js` novo › **Deploy** (as tabelas são criadas sozinhas no primeiro uso).
  4. Conferir `https://portal-fb-arquivos.jowjow07.workers.dev/saude` → `"textos":true`.
  Sem o D1 tudo continua funcionando; só a busca no texto fica desligada (o Organizar avisa). Nenhuma regra nova do Firestore.
- Testes: `tests/funcional/arquivos_texto.py` (D1 local pelo wrangler). Se a porta 8080 estiver ocupada: `FS_PORTA=8089` e `--config` de um firebase.json com o Firestore na 8089.
- **v382:** o Worker apaga o texto antigo pela posição interna (coluna `r` de `lidos`, criada sozinha) em vez de procurar pelo id — antes cada gravação percorria a tabela inteira e o D1 respondia "overloaded" com ~30 mil textos. Banco ocupado: o Worker repete 3 vezes e devolve 503; o Organizar espera e repete o mesmo arquivo (não conta como erro). PDF danificado ou com senha ("Invalid PDF structure", "No password given", "Bad encoding") fica marcado como lido sem texto e aparece em "não abrem". **Precisa colar o worker.js novo no Cloudflare.**
- **v388 — Organizar › 6. Ligar arquivos aos processos pelo número no texto:** procura o nº CNJ de cada processo (com ou sem pontuação) no texto lido no passo 4 (rota `/textos/numeros`, só admin, 40 números por vez), só em arquivos do **mesmo cliente** que ainda não estão em processo. Cita um processo do cliente = marcada; cita vários = desmarcada para escolher; já em outro processo ou só processo de outro cliente = não muda. O arquivo entra no processo mantendo a pasta; Desfazer vale. **Precisa colar o worker.js novo no Cloudflare.** Teste: `tests/funcional/arquivos_numeros.py`.
- **v389:** nos arquivos que citam vários processos do cliente, o Organizar escolhe sozinho ("provável", já marcada) quando o nº de um deles está no nome do arquivo, senão no nome da pasta, senão quando um nº aparece no texto 3+ vezes e pelo menos o dobro do segundo (rota `/textos/contar`, só admin, 10 arquivos por vez; acha a linha pelo MATCH + id e preenche `lidos.r` dos antigos). O resto continua "escolha". **Precisa colar o worker.js novo no Cloudflare.**
- **v391 — Juntar repetidos** (`tools/arquivos/juntar.html`, só admin; link no topo do Organizar): (2) clientes com mesmo CPF/CNPJ ou mesmo nome sem CPFs diferentes (nome vem marcado só com confirmação: telefone/e-mail/nascimento iguais ou um cadastro vazio); (3) processos com mesmo nº CNJ (clientes somados) ou mesmo título sem nº com cliente em comum (conferir); (4) pastas irmãs cujo nome só muda em acento, maiúsculas, plural ou numeração. O que fica ganha os campos vazios, soma etiquetas/clientes/documentos do Astrea e guarda `idsAntigos`, `astreaIds`, `seqAntigos`; acerta `agTeste_casos.clientes`, `arquivos` (clienteId/casoId/pasta), `agTeste_atividades`, `agTeste_andamentos`, `agTeste_publicacoes` e `peticoes`; Validações guardam só o texto e não mudam. A Agenda e a importação do Astrea resolvem o id antigo pelo `idsAntigos` (não recriam o juntado). Desfazer recria os apagados (cópia neste computador + baixável). Sem regra nova. Testes: `funcional/juntar.py` (38) e `node tests/agenda-astrea-juntados.test.js`.
- **v392:** a etapa de pastas saiu do Juntar repetidos a pedido do usuário (pastas ficam como estão); só clientes e processos.
- **v394:** botão "Baixar planilha dos clientes" no passo 1 do Juntar repetidos (.csv com ; e BOM para o Excel): código, nome, classificação, CPF/CNPJ, contato, endereço, dados pessoais, nº de processos e de arquivos, se veio do Astrea, cadastros juntados, observações e id interno.

## 15. Petições — editor com várias pessoas ao mesmo tempo (`tools/redacao/`, desde v340)

Editor de petições no estilo Google Docs. Fase 1 (v340–v341): edição conjunta; fase 2 (v343): modo sugestão + aprovação; fase 3 (v345): PDF para protocolo + guardar no processo + protocolada.

- **O que faz:** cada petição é ligada a um cliente e a um processo (base única da Agenda: `agTeste_clientes` / `agTeste_casos`). Várias pessoas editam ao mesmo tempo, vendo o cursor e o nome das outras; tudo é salvo sozinho. Estilos do escritório: parágrafo numerado (1., 2.), sem número, citação, pedido (a, b), endereçamento, centralizado, título da peça (em caixa), seção (I –) e subseção (I.1 —). A numeração é automática (CSS), nunca texto. Quebra de página (e quebra que recomeça a numeração, para razões). Tabelas, imagens (coladas, arrastadas ou escolhidas; reduzidas no navegador), comentários com respostas, versões (automática a cada 20 min de edição e ao sair; com nome pelo botão; ver e restaurar). Colar do Word ou do chat de IA (Markdown) converte números, alíneas, seções romanas e fecho escritos à mão; o botão "Ajustar ao padrão" faz o mesmo no texto todo e também reconhece endereçamento e título da peça.
- **Como funciona por dentro:** editor TipTap/ProseMirror + Yjs (MIT), num arquivo só, `tools/redacao/vendor/editor.js`, gerado de `editor-src/` (`cd editor-src && npm.cmd install && node construir.mjs`). A sincronização usa o próprio Firestore: `peticoes/{id}/mudancas` (atualizações Yjs em bytes), `estado` (foto compactada; o editor junta as mudanças a cada ~5 min e apaga as já incluídas, só depois de gravar a foto), `presenca` (cursores), `comentarios`, `versoes`.
- **Para ligar:**
  1. publicar as regras (bloco `temRedacao()` + `match /peticoes/{id}` com as subcoleções) — publique o arquivo `firestore.rules` inteiro;
  2. entrar na aba como admin (`tools/redacao/index.html`) e clicar em "Registrar aba no menu";
  3. testar; depois liberar a aba `redacao` para a equipe em Administração › Usuários. Cliente/síndico/conselheiro nunca acessam, mesmo com a aba marcada.
- **Lixeira:** qualquer um com a aba manda para a lixeira; só o admin vê a Lixeira e restaura.
- **Tipo de documento (v341):** no topo do editor (e na janela "Nova petição") escolhe-se Texto livre, Petição, Parecer, Notificação ou Termo/contrato. O tipo fica no campo `modelo` da petição (regra aceita só esses 5 valores). Fora o texto livre, a página recebe a estrutura do Formatador (`tools/peticoes`): endereçamento com a vara do processo (`orgao` do caso), nº dos autos, qualificação, título em caixa, seções, pedidos, fecho, local/data e assinatura com nome e OAB vindos de `assinantes`; a notificação traz destinatário, ASSUNTO/NOTIFICANTE/NOTIFICADO, anexos e protocolo de recebimento; o termo traz partes, cláusulas e linhas de assinatura. O que está entre [colchetes] é para preencher. Com texto já escrito, o modelo entra no começo (ou "Só marcar o tipo"). Estilo novo de parágrafo: "Sem recuo" (`esquerda`).
- **Subir PDF (botão vermelho, v341):** na lista e no editor. Guarda um PDF pronto (ex.: do Formatador) direto em Arquivos dos clientes › processo › Petições (`arquivos/{id}` com `categoria: 'peticoes'`, `origem: 'peticoes'`), pelo Worker `portal-fb-arquivos`. Exige a aba `arquivos` liberada para a pessoa; confere que o arquivo começa com `%PDF`; até 90 MB.
- **Modo sugestão (fase 2, v343):** botão "✎ Editando / 💬 Sugerindo" na barra. Sugerindo, o texto digitado entra sublinhado em verde e o apagado fica riscado em vermelho (marcas `sugIns`/`sugDel` dentro do próprio documento Yjs, com autor e hora); trocar uma palavra vira um cartão "Substituiu". A aba lateral "Sugestões" lista os cartões com Aceitar/Rejeitar (um por um ou todas). Apagar a própria sugestão some de vez; desfazer (Ctrl+Z) funciona normalmente. "Ajustar ao padrão", trocar de tipo e restaurar versão aplicam direto, sem virar sugestão.
- **Aprovação (fase 2, v343):** "Enviar para aprovação" → escolhe-se qualquer pessoa da equipe (lista do `organograma`; a regra só aceita quem está ativo e tem a aba `redacao`, ou é admin) e uma mensagem opcional. Situações no campo `status`: `rascunho` → `revisao` (em aprovação) → `aprovada` ou `ajustes` (devolvida, com motivo obrigatório); quem enviou (ou o admin) pode cancelar o envio; "Reabrir para edição" volta a aprovada para rascunho. Quem aprova abre já em Sugerindo; se houver sugestões pendentes, oferece "Aceitar todas e aprovar". Aprovada = texto travado (a regra recusa novas `mudancas`). Cada passo grava uma versão e um registro em `peticoes/{id}/eventos` (histórico na aba Versões). A lista ganhou a etiqueta da situação e os filtros "Aguardando minha aprovação" e "Enviadas por mim".
- **Gerar PDF (fase 3, v345):** botão vermelho "Gerar PDF" no topo do editor (funciona também com o texto travado). O PDF é montado no próprio navegador por `tools/redacao/pdf.js` com o pdfmake (MIT, `tools/redacao/vendor/pdfmake.min.js`, carregado só na hora): texto de verdade (pesquisável, ~0,7 MB com o timbrado), papel timbrado `assets/timbrado-bg.png` em todas as páginas, "n/N" no lugar do "1/1" impresso no papel, margens e estilos iguais aos da folha do editor (1., 2. com o texto a 1,25 cm; a), b); I –; I.1 —; título em caixa; citação; tabelas; imagens; quebra de página e numeração que recomeça). Sugestões não aceitas ficam de fora (o riscado continua). Fonte: a Century Gothic **instalada no computador** — o navegador pergunta uma vez se a página pode usar as fontes do computador ("Permitir"); a fonte não fica guardada no site. Sem ela (celular, ou permissão negada) sai com a Poppins do portal, e a janela avisa. A cópia do pdfmake tem um ajuste na justificação (o espaço depois do número não estica, como a tabulação do Word; espaço só onde há espaço): para atualizar, `cd editor-src && npm.cmd install && node pdfmake-ajuste.mjs`.
- **Janela "PDF para protocolo":** prévia, nº de páginas e tamanho, avisos (sugestões pendentes, trechos entre [colchetes], não aprovada, fonte), nome do arquivo no POP 008 (título – CRIADOR – DD.MM.AA, editável), **Baixar** e **Guardar no processo** (cliente/processo da petição já escolhidos; vai para Arquivos dos clientes › processo › Petições, exige a aba `arquivos`). A caixinha "Já protocolei" marca `status: 'protocolada'` (de rascunho, ajustes ou aprovada; em aprovação não), grava `protocoladaPor/Em`, o último PDF (`pdfArquivoId`, `pdfNome`, `pdfEm`, `pdfPor`), um evento `protocolada`, uma versão e avisa no sino quem enviou/aprovou. Protocolada = texto travado; "Reabrir para edição" volta para rascunho (o PDF continua guardado).
- **Aviso no sino:** coleção `petAvisos` (`para`, `de`, `peticaoId`, `tipo`: revisao/aprovada/ajustes/cancelada/reaberta/protocolada). A regra só aceita avisar o aprovador, quem enviou ou quem decidiu daquela petição; só a pessoa avisada lê e marca como lido. O sino do portal mostra a seção "Petições" e, ao tocar, abre a aba já na petição.
- **Teste:** `firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/redacao.py"` (dentro de `tests/`) — 44 verificações com duas pessoas editando ao mesmo tempo. Tipos, Subir PDF e miniaturas: `python funcional/peticoes_modelos.py` (sobe o Worker local com o R2 simulado, como `arquivos.py`). Sugestões e aprovação: `python funcional/peticoes_aprovacao.py` (Ana envia, Beto recebe no sino, sugere, Ana vê ao vivo, aceita/rejeita, aprova; regras recusam aprovar a si mesmo, aprovador sem a aba e editar aprovada). PDF: `python funcional/peticoes_pdf.py` (gera com a Century Gothic, confere páginas, numeração, fonte embutida e sugestão fora; guarda no processo, protocola, reabre; Beto sem a aba Arquivos só baixa, com a Poppins).

## 16. Asaas — buscar cobranças direto no Relatório de Cobranças (`tools/cobrancas/worker.js`)

O Relatório de Cobranças ganha a opção **"Direto do Asaas"** (só o administrador vê). Ela busca no Asaas, na hora, as cobranças vencidas e a vencer com nome e CPF/CNPJ do cliente, e monta o mesmo relatório da planilha. A chave da API **não** fica no site: mora num Cloudflare Worker, como no ZapSign (seção 13).

**Fase 1 = só leitura.** O Worker só faz consultas (GET). Ele não tem nenhum caminho para criar, alterar ou excluir cobranças.

1. **Chave de teste:** crie uma conta em sandbox.asaas.com e gere a chave em Integrações › Chaves de API. Ela começa com `$aact_hmlg_`. A conta de produção fica para depois da conferência.
2. **Worker:** em dash.cloudflare.com › Workers & Pages › Create › Worker, nome **`portal-fb-asaas`** (o endereço fica `https://portal-fb-asaas.jowjow07.workers.dev`, que é o que a página usa). Deploy, depois **Edit code**, apague tudo, cole `tools/cobrancas/worker.js` e **Deploy**.
3. **Chave no Worker:** Settings › Variables and Secrets › Add › tipo **Secret**, nome `ASAAS_API_KEY`, valor = a chave. O Worker descobre pelo começo da chave se é teste (`aact_hmlg_`, vai para api-sandbox.asaas.com) ou produção (`aact_prod_`, vai para api.asaas.com). Uma chave antiga, sem esse começo, vale como produção, a não ser que exista a variável de texto `ASAAS_AMBIENTE` = `teste`.
4. **Usar:** Relatório de Cobranças › 1. Dados das cobranças › **Direto do Asaas** › Buscar cobranças em aberto. No ambiente de teste aparece uma faixa amarela avisando que os dados são de teste.

Regras: nenhuma regra nova do Firestore (a página só lê o próprio `users/{uid}`). O Worker também exige admin com acesso ativo. Testes: `node tests/worker-asaas/worker.test.mjs` (Firebase e Asaas simulados).

Para trocar para a conta real: gere a chave de produção no Asaas e troque o Secret `ASAAS_API_KEY`. Não é preciso mudar o código.

## 17. Financeiro dentro do Portal (`tools/financeiro/`)

O Financeiro (receitas, despesas, honorários, conciliação, DRE, importações do Asaas e dos bancos) abre como uma aba do Portal, com as áreas em abas no topo e as telas de cada área logo abaixo (como em Condomínios). O login é o do Portal; não há senha própria.

**Quem entra.** O dono (`jonathan@fonsecaebraga.com.br`) entra sempre, como sócio administrador. As outras pessoas da equipe só entram depois de liberadas por ele em **Financeiro › Administração › Usuários e permissões** (ou no botão com o nome › "Quem pode abrir o Financeiro"), com um destes perfis: Sócio administrador, Gestor financeiro, Administrativo, Contabilidade externa, Auditor. Contabilidade e Auditor só leem. Cliente do Portal nunca entra. A liberação fica em `financeiroAcesso/{uid}`. Além disso, a pessoa precisa ter a aba "Financeiro" no Portal para vê-la no menu.

**Onde ficam os dados.** No Firestore do Portal (São Paulo, com os backups automáticos já ligados), numa área travada pelas regras:
- `financeiro/{store}__{AAAA-MM|geral}`: registros compactados em pacotes por mês;
- `financeiroAuditoria/{a…}`: trilha de auditoria encadeada por hash (um documento por gravação; ninguém altera; apagar só o dono, ao restaurar ou zerar);
- `financeiroArquivos/{store}__{id}` e `/partes/{n}`: anexos e arquivos originais das importações;
- `financeiroAcesso/{uid}`: quem pode abrir e com qual perfil.

Duas pessoas usando ao mesmo tempo veem as mudanças uma da outra sem recarregar.

**Instalar (uma vez):**
1. Publicar as regras do Firestore com o bloco "Financeiro (06/12/2026)" (cole o arquivo `firestore.rules` inteiro; confira antes com `python tests/comparar-regras.py`).
2. Administração › Abas › nova aba **Financeiro**, caminho `tools/financeiro/index.html`; dê a aba só a quem também for liberado no Financeiro.
3. Abrir o Financeiro como dono: na primeira vez aparece **Primeiro acesso**. Escolha **Carregar arquivo de dados** (migração do Meu Dinheiro ou backup do Financeiro de teste) ou **Começar do zero**.
4. Atualizar o Worker `portal-fb-asaas` (seção 16) colando de novo `tools/cobrancas/worker.js`. Isso libera a busca de cobranças dentro do Financeiro.

**Asaas dentro do Financeiro.** Em Importar lançamentos › Importar dados do Asaas › **Buscar direto do Asaas**, escolha o período. O botão traz todas as cobranças com vencimento ou pagamento no período, em qualquer situação, no mesmo formato da planilha "Cobranças › Exportar". Depois segue a conferência normal: nada é gravado antes de confirmar, e buscar de novo não duplica nada, porque o identificador é o número da fatura, o mesmo da planilha. Quem pode buscar: o dono e quem estiver liberado como Sócio ou Gestor. O extrato da conta Asaas continua pelo arquivo (XLSX ou OFX).

**Testes:**
- `python tests/financeiro/rodar_testes.py`: lógica e telas.
- `tests/firestore-rules/regras.test.js`: grupo 17.
- `node tests/worker-asaas/worker.test.mjs`.
- `tests/funcional/financeiro.py`, no emulador, em portas próprias: Firestore 8181, Auth 9191 e site 8792.

- v397 (Juntar repetidos): passo novo "CPF/CNPJ escrito no nome" (passa o número válido para o campo CPF/CNPJ, limpa o nome e o nome nas fichas de arquivo; com Desfazer) e grupos "Nomes parecidos" nos clientes (desmarcados; erro de digitação, nome abreviado, "e outros", "(vítima)"; caixinha "não é o mesmo" por cadastro em qualquer grupo).

- v400 (Organizar › 7): liga ao processo os arquivos soltos pela pasta (outros arquivos da mesma pasta/pasta de cima já num único processo) e pela parte contrária citada no texto (rota nova do Worker /textos/termos, só admin; colar worker.js v400 no Cloudflare). Pasta genérica, banco/financeira e sinais que discordam vêm desmarcados; órgão público não é usado.

## 18. FB SAC — WhatsApp do escritório (`tools/fb-sac/`)

Central de atendimento do WhatsApp (API oficial da Meta), aberta como aba do portal com o login do próprio portal.

- **Não editar à mão:** `tools/fb-sac/` e `novo/tools/fb-sac/` são gerados a partir do ramo `feature/fb-whatsapp-ai` por `py -3 tools/whatsapp/montar_portal.py <raiz do portal>`. Detalhes em `workers/whatsapp/HOMOLOGACAO.md` daquele ramo.
- **Servidor:** Worker `portal-fb-whatsapp-dev` (implantado pelo próprio ramo). Ele confere o login do portal e decide quem entra; a tela não guarda nenhuma credencial.
- **Aba:** Administração › Abas › nova aba "FB SAC", url `tools/fb-sac/index.html`. Liberar em Editar abas para quem atende. O admin entra sempre; membro e gestor só com a aba (gestor entra como Gestão no FB SAC). Tirar a aba corta o acesso na hora.
- Sem regra nova no Firestore: o servidor lê só o cadastro da própria pessoa e o catálogo de abas, com o login dela.

## 19. Códigos de acesso — Google Authenticator no portal (`novo/tools/codigos/`)

Mostra os códigos de 6 dígitos dos sistemas sem o celular do escritório. As chaves ficam criptografadas num banco D1 do Cloudflare, e só o Worker `portal-fb-codigos` consegue abri-las; o navegador recebe apenas o código do momento.

1. **Banco:** dash.cloudflare.com › Storage & Databases › D1 › Create database, nome `portal-fb-codigos`. Não precisa criar tabelas.
2. **Worker:** Workers & Pages › Create › Worker, nome **`portal-fb-codigos`** › Deploy › **Edit code**, apague tudo, cole `novo/tools/codigos/worker.js` › Deploy.
3. **Ligar o banco:** no Worker, Settings › Bindings › Add › D1 database, nome da variável `DB`, banco `portal-fb-codigos`.
4. **Chave de criptografia:** no PowerShell, rode a linha abaixo. Ela cria a chave e a deixa copiada, sem mostrar na tela. Depois, em Settings › Variables and Secrets › Add › tipo **Secret**, nome `CODIGOS_CHAVE`, cole e salve. Não guarde a chave em outro lugar. Se ela se perder, basta ler os QR Codes do celular de novo.
   `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b) | Set-Clipboard`
5. **Aba:** Administração › Abas › nova aba "Códigos de acesso", url `tools/codigos/index.html`. Libere a aba para quem vai usar: a pessoa já recebe todos os sistemas (inclusive os futuros). As exceções são desmarcadas em "Quem tem acesso". Tirar a aba corta o acesso.
6. **Cadastrar:** Adicionar sistema › Ler QR Code (Google Authenticator › Transferir contas › Exportar contas). Deixe de fora o e-mail Google principal, o Firebase e os bancos. Mantenha as contas no celular, que é a reserva.

- A senha do portal abre a página por 4 horas, só naquele login. Cliente, síndico, conselheiro e conta bloqueada são recusados pelo Worker.
- O registro guarda quem pegou cada código e as mudanças do administrador, nunca o código. Se o registro falhar, o código não é entregue.
- Nenhuma regra nova no Firestore. Leitor de QR: jsQR 1.4.0 (Apache-2.0), em `vendor/`.
- Testes: `node tests/worker-codigos/worker.test.mjs` e `tests/funcional/novo_codigos.py`.

- v430 (/novo/ › Organizar › 7): passa a tratar a **pasta inteira** do cliente, não arquivo solto. Soma os sinais dos arquivos (já no processo, número e parte contrária no texto, nome da pasta); 2+ sinais e 80% no mesmo processo = marcada; pasta dividida ou geral desce para as subpastas. Usa as rotas do worker v400 (/textos/numeros e /textos/termos). Testes em portas próprias: AUTH_PORTA/FS_PORTA + `--config firebase-outra-porta.json`.
- v433 (/novo/ › Organizar › 7): nº CNJ no caminho da pasta diferente do processo sugerido = não sugere nem marca; só parte contrária em menos da metade dos arquivos e pastas de declarações/DRPs/certidões/preparo = conferir; botão "Baixar a lista" (CSV com todas as linhas).
- v434 (/novo/ › Organizar › 7): advogado do escritório (pessoa que aparece como "contrária" de 4+ clientes), o próprio cliente e a administradora (BR Condos) deixam de valer como parte contrária; passa para o próximo nome do campo. Nº CNJ digitado sem o "8." no nome da pasta também é conferido. Menos de 10 sinais e menos de 15% dos arquivos = conferir.
- v437 (/novo/ › Organizar › 7): botão "Abrir lista conferida" lê um CSV local (`Cliente;Pasta;Arquivos;Processo`) e monta só as pastas dele, já marcadas, sem precisar procurar. Cada linha só vale se o cliente, o processo e a quantidade de arquivos soltos baterem; o resto é pulado e listado no registro. Sem regra nova.
- v443 (/novo/ › Organizar › 7): na lista conferida, "Processo" pode ser só o nº CNJ, e a 5ª coluna opcional "Sai de" (Prc-/Cas-) tira a pasta do processo errado e põe no certo. Sem regra nova.

## 20. Agenda do escritório sempre ligada (`novo/tools/agenda/`, rota `/agenda` do Worker `portal-fb-push`)

A agenda comum do escritório no Google aparece na Agenda do portal para quem tem acesso a ela, sem ninguém entrar no Google.
O Worker usa a conta de serviço que já manda as notificações do Chat; ela só alcança a agenda que for compartilhada com ela.
A agenda particular de cada pessoa continua opcional ("Conectar também a minha agenda").

1. Google Cloud, projeto `sistema-fb-4cce5` › APIs e serviços › Biblioteca › **Google Calendar API** › Ativar.
2. Cloudflare › Worker `portal-fb-push` › Edit code › colar [`scripts/push-worker/worker.js`](scripts/push-worker/worker.js) › Deploy.
3. Google Agenda › agenda do escritório › Configurações › **Integrar agenda** › copiar o **ID da agenda**; no Worker,
   Settings › Variables and Secrets › `AGENDA_ESCRITORIO_ID` (Text) = esse ID › Deploy.
4. No portal, Agenda › botão do Google: o administrador vê o que falta e o botão **Copiar o e-mail do robô**.
5. Google Agenda › a mesma agenda › **Compartilhar com pessoas específicas** › colar o e-mail › **Fazer alterações nos eventos**.
   Se essa opção não aparecer: admin.google.com › Apps › Google Workspace › Agenda › Configurações de compartilhamento ›
   opções externas para agendas secundárias › permitir que pessoas de fora alterem.
6. No portal, **Conferir de novo**.

Limites: a conta de serviço não manda convite por e-mail nem cria Google Meet (nessa agenda o link é de uma sala Jitsi).
Eventos particulares aparecem para a equipe como "Compromisso reservado". Evento criado direto no Google só o administrador exclui.
Testes: `node tests/worker-push/agenda.test.mjs` e `tests/funcional/agenda_escritorio.py`.
