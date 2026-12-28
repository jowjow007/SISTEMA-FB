"""Monta a aba "FB SAC" do portal a partir da tela de homologação deste ramo (27/12/2026).

Uso:  py -3 tools/whatsapp/montar_portal.py <raiz do portal (ramo main)>

Grava <raiz>/tools/fb-sac/ (portal atual) e <raiz>/novo/tools/fb-sac/ (versão nova). A tela é a mesma da
homologação; muda só o login (o do próprio portal, via portal-boot.js) e os textos da caixa de entrada.
Não copia config.js nem nenhuma credencial. As pastas geradas não devem ser editadas à mão.
"""
import shutil
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent
REPO = SRC.parent.parent
MARCA = "Gerado por tools/whatsapp/montar_portal.py (ramo feature/fb-whatsapp-ai). Não editar à mão."
COPIAR = ("homologacao.js", "homologacao.css", "sac-ui.js", "operations-ui.js", "google-ui.js", "google-connect.js",
          "midia-ui.js", "webm-ogg.js", "historico-ui.js", "ia-ui.js", "atendimentos-ui.js", "mensagens-ui.js", "pdf-chamado.js", "recorte-foto.js", "portal-boot.js",
          "tema-escuro.css", "tema-portal.js",
          "inter-tight.woff2", "bricolage-grotesque.woff2", "FONTES-OFL.txt")
# Mesmos arquivos (versão e integridade) que as outras ferramentas do portal já usam.
FIREBASE = (
    '<script src="https://www.gstatic.com/firebasejs/10.13.0/firebase-app-compat.js" '
    'integrity="sha384-1hBNr0agKHNFwbheHcAJzeLri4PPLTLbaXUH5d9CauwS3A/PrkIt2tzxBJK3bHjY" crossorigin="anonymous"></script>\n'
    '<script src="https://www.gstatic.com/firebasejs/10.13.0/firebase-auth-compat.js" '
    'integrity="sha384-QCZO5nLB2oUUv0yv01wZHylPt2CPzKdo0YnmSYCTIOo8XPPIlsIP3f1cikv2oiJ1" crossorigin="anonymous"></script>\n'
    '<script src="../../firebase-config.js"></script>\n<script src="portal-boot.js"></script>\n')
TROCAS = (
    ("<title>Fonseca Braga SAC — Homologação</title>",
     '<title>FB SAC — Fonseca e Braga</title><link rel="icon" type="image/png" href="../../assets/favicon.png">'),
    ('<p class="suave">Ambiente de homologação. Use a conta de teste e não use dados de clientes.</p>',
     '<p class="suave">Atendimento do WhatsApp do escritório, com o seu login do portal.</p>'),
    ('  <a href="index.html">Abrir demonstração local</a>\n', ""),
    ('<script type="module" src="homologacao.js"></script>', FIREBASE + '<script type="module" src="homologacao.js"></script>'),
    # tema escuro só dentro do portal, seguindo a escolha do portal (antes da primeira pintura)
    ('<link rel="stylesheet" href="homologacao.css"></head>',
     '<link rel="stylesheet" href="homologacao.css"><link rel="stylesheet" href="tema-escuro.css">'
     '<script src="tema-portal.js"></script></head>'),
)


def fail(msg):
    print("ERRO: " + msg)
    sys.exit(1)


def pagina():
    html = (SRC / "homologacao.html").read_text(encoding="utf-8")
    for antes, depois in TROCAS:
        if html.count(antes) != 1:
            fail("a tela mudou e a troca não se aplica mais: " + antes[:60])
        html = html.replace(antes, depois)
    if not html.startswith("<!doctype html>\n"):
        fail("a tela não começa com <!doctype html>")
    return "<!doctype html>\n<!-- " + MARCA + " -->\n" + html[len("<!doctype html>\n"):]


def montar(destino, html):
    if destino.exists():
        leia = destino / "LEIA-ME.txt"
        if not leia.is_file() or MARCA not in leia.read_text(encoding="utf-8"):
            fail(str(destino) + " existe e não foi gerada por este script; nada alterado.")
        for f in destino.iterdir():
            if f.is_file():
                f.unlink()
            else:
                fail("pasta inesperada em " + str(destino))
    destino.mkdir(parents=True, exist_ok=True)
    (destino / "index.html").write_text(html, encoding="utf-8", newline="\n")
    for nome in COPIAR:
        shutil.copyfile(SRC / nome, destino / nome)
    shutil.copyfile(REPO / "assets" / "logo-dark-small.png", destino / "logo-fb.png")
    shutil.copyfile(REPO / "workers" / "whatsapp" / "NOTICE.md", destino / "NOTICE.md")
    (destino / "LEIA-ME.txt").write_text(
        MARCA + "\nAba FB SAC: atendimento do WhatsApp com o login do portal. Quem entra é decidido pelo servidor do\n"
        "FB SAC (admin do portal, ou quem tem esta aba liberada em Editar abas). Créditos em NOTICE.md.\n",
        encoding="utf-8", newline="\n")


def main():
    if len(sys.argv) != 2:
        fail("informe a raiz do portal (ramo main).")
    raiz = Path(sys.argv[1]).resolve()
    if not (raiz / "firebase-config.js").is_file() or not (raiz / "novo" / "firebase-config.js").is_file():
        fail("isto não parece a raiz do portal: " + str(raiz))
    for nome in COPIAR:
        if not (SRC / nome).is_file():
            fail("arquivo da tela ausente: " + nome)
    html = pagina()
    for destino in (raiz / "tools" / "fb-sac", raiz / "novo" / "tools" / "fb-sac"):
        montar(destino, html)
        print("ok " + str(destino))


if __name__ == "__main__":
    main()
