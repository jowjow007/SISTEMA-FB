"""Publish only the existing isolated Secretária FB Pages project.

The project's existing public Firebase web configuration is preserved; no
secrets or other repository paths are included in the static assets.
"""
import ast
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

PROJECT = "portal-fb-sac-dev"
HOST = PROJECT + ".pages.dev"
ORIGIN = "https://" + HOST
WORKER = "https://portal-fb-whatsapp-dev.jowjow07.workers.dev"
FIREBASE = "fb-sac---teste"
REPO = "jowjow007/SISTEMA-FB"
BRANCH = "refs/heads/feature/fb-whatsapp-ai"
ASSETS = ("index.html", "app.js", "app.css", "model.js",
          "homologacao.html", "homologacao.js", "homologacao.css", "sac-ui.js", "operations-ui.js", "google-ui.js", "google-connect.js",
          "midia-ui.js", "historico-ui.js", "ia-ui.js", "webm-ogg.js",
          "atendimentos-ui.js", "mensagens-ui.js", "pdf-chamado.js", "recorte-foto.js", "inter-tight.woff2", "bricolage-grotesque.woff2")
ROOT = Path(__file__).resolve().parent
PUBLIC_FIELDS = {"apiKey", "authDomain", "projectId", "appId", "storageBucket",
                 "messagingSenderId", "measurementId"}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fail(message):
    raise SystemExit(message)


def read_url(url, token=None, limit=2_000_000):
    headers = {"Cache-Control": "no-cache", "User-Agent": "FB-SAC-homologacao-deploy"}
    if token:
        headers["Authorization"] = "Bearer " + token
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=30) as r:
            result = r.read(limit + 1)
            if len(result) > limit:
                raise ValueError("Response too large")
            return result
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}") from None
    except (OSError, ValueError):
        raise RuntimeError("Response unavailable or invalid") from None


# Restricted JS object-literal parser: no eval, functions, expressions or arbitrary
# source code. Only static strings and nested objects are accepted.
TOKEN = re.compile(r"""\s+|//[^\r\n]*|/\*[\s\S]*?\*/|"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*'|[A-Za-z_$][\w$]*|[{}:,=;]""")

def parse_config(raw):
    src = raw.decode("utf-8")
    tokens = []
    pos = 0
    while pos < len(src):
        match = TOKEN.match(src, pos)
        if not match:
            raise ValueError("Unexpected configuration syntax")
        value = match.group()
        pos = match.end()
        if not value.isspace() and not value.startswith(("//", "/*")):
            tokens.append(value)
    if tokens[:4] != ["export", "const", "settings", "="]:
        raise ValueError("Unexpected module")
    i = 4

    def take(expected=None):
        nonlocal i
        if i >= len(tokens):
            raise ValueError("Incomplete config")
        value = tokens[i]
        i += 1
        if expected is not None and value != expected:
            raise ValueError("Unexpected config syntax")
        return value

    def string(t):
        if not t.startswith(("'", '"')):
            raise ValueError("Expected string")
        value = ast.literal_eval(t)
        if not isinstance(value, str) or any(ord(c) < 32 for c in value):
            raise ValueError("Invalid string")
        return value

    def obj(depth=0):
        if depth > 1:
            raise ValueError("Unexpected nested configuration")
        take("{")
        result = {}
        while i < len(tokens) and tokens[i] != "}":
            name = take()
            name = string(name) if name.startswith(("'", '"')) else name
            if name in result or not re.fullmatch(r"[A-Za-z][A-Za-z0-9]*", name):
                raise ValueError("Invalid configuration key")
            take(":")
            result[name] = obj(depth + 1) if i < len(tokens) and tokens[i] == "{" else string(take())
            if i < len(tokens) and tokens[i] == ",":
                take(",")
            else:
                break
        take("}")
        return result

    config = obj()
    if tokens[i:] not in ([], [";"]):
        raise ValueError("Unexpected trailing code")
    firebase = config.get("firebase")
    if set(config) != {"apiOrigin", "firebase"} or config["apiOrigin"] != WORKER or not isinstance(firebase, dict):
        raise ValueError("Not the expected homologation configuration")
    if not set(firebase) <= PUBLIC_FIELDS or not {"apiKey", "authDomain", "projectId", "appId"} <= set(firebase):
        raise ValueError("Unexpected Firebase fields")
    if any(not isinstance(v, str) or not v for v in firebase.values()):
        raise ValueError("Empty or invalid Firebase field")
    if firebase["projectId"] != FIREBASE or firebase["authDomain"] != FIREBASE + ".firebaseapp.com":
        raise ValueError("Not the expected Firebase project")
    if not re.fullmatch(r"AIza[A-Za-z0-9_-]{20,80}", firebase["apiKey"]) or not re.fullmatch(r"1:[0-9]+:web:[A-Za-z0-9]+", firebase["appId"]):
        raise ValueError("Unexpected public Firebase configuration format")
    return config


def project_branch(data):
    if (data.get("name") != PROJECT or data.get("subdomain") != HOST
            or data.get("source") or any(d != HOST for d in data.get("domains", []))):
        raise ValueError("Not the expected standalone test Pages project")
    branch = data.get("production_branch")
    if not isinstance(branch, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,127}", branch):
        raise ValueError("Unexpected Pages branch")
    return branch


def main():
    if os.getenv("GITHUB_REPOSITORY") != REPO or os.getenv("GITHUB_REF") != BRANCH:
        fail("Only the authorized repository and homologation branch may deploy.")
    token = os.getenv("CLOUDFLARE_PAGES_TOKEN", "")
    account = os.getenv("CLOUDFLARE_ACCOUNT_ID", "")
    if not token or not re.fullmatch(r"[a-fA-F0-9]{32}", account):
        fail("Pages deployment blocked: missing token or account ID.")
    base = "https://api.cloudflare.com/client/v4/accounts/" + account + "/pages/projects/" + PROJECT
    try:
        data = json.loads(read_url(base, token))
        if not data.get("success"):
            raise ValueError("Project lookup rejected")
        branch = project_branch(data["result"])
        raw_config = read_url(ORIGIN + "/config.js", limit=16384)
        parse_config(raw_config)
        prior = data["result"].get("canonical_deployment") or {}
        print("Existing isolated Pages project and public Firebase configuration verified.", flush=True)
        if prior.get("id"):
            print("Previous deployment ID:", prior["id"], flush=True)
    except (RuntimeError, ValueError, KeyError, TypeError):
        fail("Pages preflight failed: check token permission, project identity or public Firebase config. No deployment attempted.")
    with tempfile.TemporaryDirectory(prefix="fb-sac-pages-") as temp:
        directory = Path(temp) / "static"
        directory.mkdir()
        for name in ASSETS:
            shutil.copyfile(ROOT / name, directory / name)
        logo = ROOT.parent.parent / "assets" / "logo-dark-small.png"
        if not logo.is_file() or not logo.read_bytes().startswith(b"\x89PNG\r\n\x1a\n"):
            fail("Official FB logo not found; no deployment.")
        shutil.copyfile(logo, directory / "logo-fb.png")
        (directory / "config.js").write_bytes(raw_config)
        # Explicit project and its existing Pages branch. No Worker, DNS, or
        # other Pages project is targeted. The repo remains on the test branch.
        env = {**os.environ, "CLOUDFLARE_API_TOKEN": token, "WRANGLER_SEND_METRICS": "false", "CI": "true"}
        env.pop("CLOUDFLARE_PAGES_TOKEN", None)
        result = subprocess.run(
            ["npx", "--yes", "wrangler@4", "pages", "deploy", str(directory),
             "--project-name", PROJECT, "--branch", branch],
            cwd=temp, env=env, capture_output=True, text=True, timeout=480)
        if result.returncode:
            fail(f"Pages upload failed (exit {result.returncode}); output suppressed to protect credentials.")
        print("Upload accepted. Checking existing homologation URL.", flush=True)
        expected = {name: (directory / name).read_bytes() for name in (*ASSETS, "logo-fb.png", "config.js")}
        for attempt in range(12):
            try:
                # Pages serves .html files at extensionless routes.
                observed = {}
                for name in expected:
                    path = "/homologacao" if name == "homologacao.html" else "/" if name == "index.html" else "/" + name
                    observed[name] = read_url(ORIGIN + path + "?verify=" + os.getenv("GITHUB_SHA", "check"))
                if observed == expected:
                    print("Published static assets verified byte-for-byte, including unchanged public Firebase settings.", flush=True)
                    return
            except RuntimeError:
                pass
            time.sleep(5)
        fail("Upload accepted, but public asset verification did not match. Inspect Pages deployment before retrying.")


if __name__ == "__main__":
    main()
