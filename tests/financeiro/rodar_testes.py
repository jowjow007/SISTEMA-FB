"""Executa os testes automatizados no Chrome/Edge headless com perfil limpo.

    python tests/financeiro/rodar_testes.py [caminho-do-navegador]

Sobe o servidor de testes, abre tests/index.html, aguarda o resultado (POST em /__resultado)
e imprime o resumo. Código de saída 0 = todos os testes passaram.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import http.server

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import servidor_testes  # noqa: E402

CANDIDATOS = [
    r'C:\Program Files\Google\Chrome\Application\chrome.exe',
    r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]


def main():
    nav = sys.argv[1] if len(sys.argv) > 1 else next((c for c in CANDIDATOS if os.path.exists(c)), None)
    if not nav:
        print('Navegador Chromium não encontrado.')
        return 2
    if os.path.exists(servidor_testes.SAIDA):
        os.remove(servidor_testes.SAIDA)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), servidor_testes.Handler)
    porta = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    perfil = tempfile.mkdtemp(prefix='ffb-teste-')
    url = f'http://127.0.0.1:{porta}/tests/financeiro/index.html'
    proc = subprocess.Popen([nav, '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
                             f'--user-data-dir={perfil}', url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    inicio = time.time()
    res = None
    try:
        while time.time() - inicio < 300:
            if os.path.exists(servidor_testes.SAIDA):
                try:
                    res = json.load(open(servidor_testes.SAIDA, encoding='utf-8'))
                except Exception:
                    res = None
                if res and (res.get('fim') or res.get('erroGlobal')):
                    break
            time.sleep(0.5)
    finally:
        proc.kill()
        srv.shutdown()
        time.sleep(0.5)
        shutil.rmtree(perfil, ignore_errors=True)
    if not res:
        print('Sem resultado (tempo esgotado).')
        return 3
    falhas = [r for r in res['resultados'] if not r[0]]
    for r in falhas:
        print('FALHOU:', r[1], '-', r[2] if len(r) > 2 else '')
    if res.get('erroGlobal'):
        print('ERRO GLOBAL:', res['erroGlobal'])
    print(f"{len(res['resultados']) - len(falhas)} de {len(res['resultados'])} testes passaram em {time.time() - inicio:.1f}s")
    return 0 if not falhas and not res.get('erroGlobal') else 1


if __name__ == '__main__':
    sys.exit(main())
