"""Servidor local para os testes automatizados do Financeiro FB.

Serve os arquivos do projeto e recebe o resultado dos testes por POST em /__resultado,
gravando-o em tests/resultado.json. Uso:
    python tests/servidor_testes.py [porta]
e abra http://127.0.0.1:<porta>/tests/financeiro/index.html num perfil de navegador limpo.
"""
import http.server
import os
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SAIDA = os.path.join(RAIZ, 'tests', 'financeiro', 'resultado.json')


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=RAIZ, **k)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self):
        if self.path != '/__resultado':
            self.send_error(404)
            return
        n = int(self.headers.get('Content-Length', 0))
        dados = self.rfile.read(min(n, 20 * 1024 * 1024))
        with open(SAIDA, 'wb') as f:
            f.write(dados)
        self.send_response(204)
        self.end_headers()

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    porta = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
    http.server.ThreadingHTTPServer(('127.0.0.1', porta), Handler).serve_forever()
