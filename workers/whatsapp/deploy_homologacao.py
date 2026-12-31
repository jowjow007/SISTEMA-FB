"""Deploy only the existing FB SAC development Worker. No data migrations or sends."""
import hashlib
import hmac
import json
import os
import re
import secrets
import subprocess
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

WORKER = "portal-fb-whatsapp-dev"
DB_ID = "5fc782c4-a605-4e80-b7cf-d9e3b30e59af"
INBOUND, DLQ = "fb-wa-in-dev", "fb-wa-in-dlq-dev"
# Anexos guardados para sempre (autorizado pelo escritório em 26/12/2026): bucket só do FB SAC.
BUCKET = "fb-sac-midias-dev"
BASE = "https://portal-fb-whatsapp-dev.jowjow07.workers.dev"
ROOT = Path(__file__).resolve().parent
BRANCH = "refs/heads/feature/fb-whatsapp-ai"
FIXED = {
    "PORTAL_ORIGIN": "https://portal-fb-sac-dev.pages.dev",
    "FIREBASE_PROJECT_ID": "fb-sac---teste",
    # Aba "FB SAC" do portal (27/12/2026): o login do portal também entra, só pela tela do portal e só para
    # quem tem a aba liberada. O Worker lê apenas o próprio cadastro (users/{uid}) e o catálogo de abas, com o
    # login da própria pessoa, como o portal já faz.
    "PORTAL_APP_ORIGIN": "https://portal.fonsecaebraga.com.br",
    "PORTAL_FIREBASE_PROJECT_ID": "sistema-fb-4cce5",
    "STAGE": "homologacao",
    "META_API_VERSION": "v27.0",
    # Direct do Instagram (29/12/2026): conta @fonsecaebraga. Só envia com o segredo INSTAGRAM_ACCESS_TOKEN.
    "INSTAGRAM_ACCOUNT_ID": "17841404559756643",
    "META_SEND_ENABLED": "false",
    "AI_DRAFT_ENABLED": "false",
    "OPENAI_SYNTHETIC_LAB_ENABLED": "false",
    "ANTHROPIC_SYNTHETIC_LAB_ENABLED": "false",
    "GEMINI_SYNTHETIC_LAB_ENABLED": "true",
    "GEMINI_MODEL": "gemini-3.5-flash-lite",
    # Reserva da assistente virtual quando o principal responde "ocupado" (503) ou limite (26/12/2026).
    "GEMINI_FALLBACK_MODEL": "gemini-3.1-flash-lite",
    # Atendimento aberto (26/12/2026): recebe de qualquer pessoa no número autorizado; a equipe
    # responde só dentro da janela de 24 h da Meta. Sem campanhas nem modelos.
    "OPEN_INBOX": "true",
    # Assistente virtual (26/12/2026): o código fica disponível, mas começa desligado (a administração liga
    # na tela). Com o Gemini gratuito, responde só aos números de teste e ao simulador. AI_ALLOW_ALL só
    # vira "true" depois de o escritório confirmar que a conta do Gemini é paga.
    "AI_AUTO_ENABLED": "true",
    "AI_ALLOW_ALL": "false",
    # Chat do site institucional (29/12/2026): origens que podem usar as rotas públicas /site/*. O site novo ainda
    # roda só no computador do escritório (127.0.0.1:8080); o domínio entra para quando ele for publicado.
    # fonsecaebraga-site.pages.dev = prévia para aprovação dos sócios (29/12/2026), fora do Google.
    "SITE_ORIGINS": "https://www.fonsecaebraga.com.br,https://fonsecaebraga.com.br,https://fonsecaebraga-site.pages.dev,http://127.0.0.1:8080,http://localhost:8080",
}
# Número do financeiro registrado na API oficial em 26/12/2026 (conta nova do WhatsApp Business).
PHONE_ID = "1457957514075499"
WABA_ID = "1483206954002977"
# Número do Atendimento (31/12/2026): preencher com o "ID do número de telefone" quando ele for registrado na MESMA conta do
# WhatsApp Business acima. Vazio = Atendimento continua só com o histórico. Não é segredo.
ATENDIMENTO_PHONE_ID = ""
if ATENDIMENTO_PHONE_ID:
    FIXED["META_ATENDIMENTO_PHONE_ID"] = ATENDIMENTO_PHONE_ID
APP_ID = "2431339657636941"
IG_SECRETS = ("INSTAGRAM_VERIFY_TOKEN", "INSTAGRAM_ACCESS_TOKEN")
# Atendimento pela Z-API (31/12/2026), fase ESPELHO: só recebe; nada sai pelo FB SAC. Segredos opcionais no GitHub
# (ambiente fb-sac-homologacao): ZAPI_INSTANCE_ID e ZAPI_TOKEN (painel da Z-API > Instâncias) e ZAPI_CLIENT_TOKEN
# (painel > Segurança > Token de segurança da conta). Sem eles, nada muda.
ZAPI_SECRETS = ("ZAPI_INSTANCE_ID", "ZAPI_TOKEN", "ZAPI_CLIENT_TOKEN")
ZAPI_API = "https://api.z-api.io"
# Número do Atendimento com DDI e DDD (ex.: 5534999999999). Não é segredo: trava o número esperado; se outro celular ler o
# QR code, o Worker não grava nada. Vazio = sem trava.
ZAPI_NUMERO = "553432252737"  # (34) 3225-2737, fixo: sem o 9 de celular
if ZAPI_NUMERO:
    FIXED["ZAPI_NUMERO"] = ZAPI_NUMERO
SECRET_NAMES = ("META_APP_SECRET", "META_VERIFY_TOKEN", "META_PHONE_NUMBER_ID", "TEST_RECIPIENTS")


def fail(message):
    raise SystemExit(message)


def api(method, path, body=None):
    account = os.environ["CLOUDFLARE_ACCOUNT_ID"]
    request = urllib.request.Request(
        "https://api.cloudflare.com/client/v4/accounts/" + account + path,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + os.environ["CLOUDFLARE_API_TOKEN"],
                 "Content-Type": "application/json"},
        method=method,
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            result = json.load(response)
    except urllib.error.HTTPError as exc:
        fail(f"Cloudflare API: HTTP {exc.code}; no response body printed.")
    except (OSError, ValueError):
        fail("Cloudflare API unavailable or invalid response.")
    if not result.get("success"):
        fail("Cloudflare API rejected request.")
    return result["result"]


def find_queue(name):
    result = api("GET", "/queues?" + urllib.parse.urlencode({"name": name}))
    exact = [q for q in result if q.get("queue_name") == name]
    if len(exact) > 1:
        fail("Ambiguous queue; no deployment.")
    return exact[0] if exact else None


def belongs_to_worker(binding):
    # Queue API returns script for producers and script_name for consumers.
    names = [binding[k] for k in ("script", "script_name", "worker_name") if binding.get(k)]
    return bool(names) and all(name == WORKER for name in names) and binding.get("type") in (None, "worker")


def verify_queue(q, name):
    if not q:
        return
    consumers, producers = q.get("consumers", []), q.get("producers", [])
    if name == DLQ and (consumers or producers):
        fail("DLQ already has bindings; review before continuing.")
    if name == INBOUND and any(not belongs_to_worker(b) for b in consumers + producers):
        # Only metadata shape and match booleans, never names or message bodies.
        for b in consumers + producers:
            print("Queue binding diagnostic:", json.dumps({"keys": sorted(b.keys()), "is_worker_type": b.get("type") == "worker", "has_target_name": any(b.get(k) == WORKER for k in ("script", "script_name", "worker_name"))}))
        fail("Inbound queue binding cannot be safely attributed to the test Worker; no deployment.")
    if q.get("consumers_total_count", len(consumers)) != len(consumers) or q.get("producers_total_count", len(producers)) != len(producers):
        fail("Incomplete queue metadata; no deployment.")


def config(media=False):
    cfg = {"name": WORKER, "main": "worker.js", "compatibility_date": "2026-12-24",
           "keep_vars": True, "workers_dev": True, "vars": FIXED,
           "d1_databases": [{"binding": "DB", "database_name": "fb-whatsapp-dev", "database_id": DB_ID,
                             "migrations_dir": "migrations"}],
           "queues": {"producers": [{"binding": "INBOUND_QUEUE", "queue": INBOUND}],
                      "consumers": [{"queue": INBOUND, "max_retries": 5, "dead_letter_queue": DLQ}]}}
    if media:
        cfg["r2_buckets"] = [{"binding": "MEDIA", "bucket_name": BUCKET}]
    return cfg


def ensure_bucket(already_bound):
    """Creates the attachments bucket once. Without R2 permission on the token, deploy goes on without it."""
    try:
        result = api("GET", "/r2/buckets?" + urllib.parse.urlencode({"name_contains": BUCKET}))
        buckets = result.get("buckets", []) if isinstance(result, dict) else (result or [])
        if any(b.get("name") == BUCKET for b in buckets):
            print("R2 attachments bucket already exists.")
            return True
        api("POST", "/r2/buckets", {"name": BUCKET})
        print("Created R2 attachments bucket.")
        return True
    except SystemExit as exc:
        if already_bound:
            print("R2 listing unavailable, keeping the existing attachments binding:", str(exc))
            return True
        print("WARNING: R2 unavailable for this Cloudflare token (" + str(exc) + "). Attachments stay off. "
              "Add the permission 'Workers R2 Storage: Edit' to the token and run again.")
        return False


def main():
    if os.getenv("GITHUB_REF") != BRANCH or os.getenv("GITHUB_REPOSITORY") != "jowjow007/SISTEMA-FB":
        fail("Only the authorized repository and homologation branch may deploy.")
    if not os.getenv("CLOUDFLARE_API_TOKEN") or not os.getenv("CLOUDFLARE_ACCOUNT_ID"):
        fail("Deployment blocked: awaiting Cloudflare authorization.")
    if not re.fullmatch(r"[0-9a-fA-F]{32}", os.environ["CLOUDFLARE_ACCOUNT_ID"]):
        fail("Invalid Cloudflare account identifier.")
    supplied = {name: os.getenv(name, "") for name in SECRET_NAMES}
    if any(supplied.values()) and not all(supplied.values()):
        fail("Webhook credentials incomplete; no changes.")
    if all(supplied.values()):
        if not re.fullmatch(r"[0-9]{10,20}", supplied["META_PHONE_NUMBER_ID"]) or not re.fullmatch(r"[0-9]{10,15}", supplied["TEST_RECIPIENTS"]):
            fail("Configure exactly one phone ID and one test recipient.")
        if len(supplied["META_VERIFY_TOKEN"]) < 32 or len(supplied["META_APP_SECRET"]) < 16:
            fail("Invalid webhook secret configuration.")
    # Optional sending credential: read-only Meta preflight before any change.
    access = os.getenv("META_ACCESS_TOKEN", "")
    if access:
        if not all(supplied.values()) or len(access) < 20 or any(c.isspace() for c in access):
            fail("Meta sending credentials incomplete or invalid.")
        verify_meta_token(access, supplied["META_PHONE_NUMBER_ID"])
        print("Meta preflight verified for the authorized phone, account and app.")
    else:
        print("No Meta access token supplied; sending remains disabled.")
    # Instagram é opcional: cada segredo entra quando existir; um valor inválido não derruba o WhatsApp, só fica de fora.
    instagram = {}
    for name in IG_SECRETS:
        value = os.getenv(name, "").strip()
        if value and all(supplied.values()):
            if len(value) >= 20 and not any(c.isspace() for c in value):
                instagram[name] = value
            else:
                print(f"{name} ignored: at least 20 characters, no spaces.")
    zapi = read_zapi() if all(supplied.values()) else {}
    settings = api("GET", f"/workers/scripts/{WORKER}/settings")
    bindings = {b.get("name"): b for b in settings.get("bindings", [])}
    if bindings.get("DB", {}).get("database_id") != DB_ID:
        fail("Existing Worker does not bind the expected D1 database.")
    for name in ("STAGE", "FIREBASE_PROJECT_ID", "PORTAL_ORIGIN"):
        if bindings.get(name, {}).get("text") != FIXED[name]:
            fail("Existing Worker is not the expected homologation environment.")
    if bindings.get("GEMINI_API_KEY", {}).get("type") != "secret_text":
        fail("Existing Gemini secret missing; no deployment.")
    for name, b in bindings.items():
        if b.get("type") not in ("plain_text", "secret_text") and name not in ("DB", "INBOUND_QUEUE", "MEDIA"):
            fail("Unexpected resource binding; review before deploying.")
    if "MEDIA" in bindings and bindings["MEDIA"].get("bucket_name") != BUCKET:
        fail("Existing attachments binding does not match the FB SAC bucket.")
    if any(name in FIXED and b.get("type") == "secret_text" for name, b in bindings.items()):
        fail("Existing secret conflicts with config; no deployment.")
    if all(supplied.values()) and any(name in bindings and bindings[name].get("type") != "secret_text" for name in SECRET_NAMES):
        fail("Existing plaintext webhook variable must be reviewed before replacing.")
    if access and "META_ACCESS_TOKEN" in bindings and bindings["META_ACCESS_TOKEN"].get("type") != "secret_text":
        fail("Existing plaintext sending variable must be reviewed before replacing.")
    if "INBOUND_QUEUE" in bindings and bindings["INBOUND_QUEUE"].get("queue_name") != INBOUND:
        fail("Existing inbound queue binding does not match.")
    for name in (DLQ, INBOUND):
        verify_queue(find_queue(name), name)
    event_file = os.getenv("GITHUB_EVENT_PATH")
    event = json.loads(Path(event_file).read_text()) if event_file else {}
    commit_message = (event.get("head_commit") or {}).get("message", "")
    if commit_message.startswith("[synthetic-e2e]"):
        verify_deployment(supplied)
        synthetic_e2e(supplied)
        return
    audit_only = commit_message.startswith("[audit]")
    if audit_only:
        print("Read-only audit of already deployed resources.")
        diagnose_webhook_logs(settings)
        verify_deployment(supplied)
        verify_meta_subscription_and_signature(supplied)
        return
    if access:
        # Only a real deploy (not audit/synthetic modes) transfers the credential and enables manual test sending.
        supplied["META_ACCESS_TOKEN"] = access
        supplied.update(instagram)
        print("Instagram secrets configured:", ", ".join(sorted(instagram)) or "none")
        FIXED["META_SEND_ENABLED"] = "true"
    if zapi:
        # Como o Instagram: só uma implantação de verdade leva os segredos da Z-API.
        supplied.update(zapi)
        print("Z-API secrets configured:", ", ".join(sorted(zapi)))
    media = ensure_bucket("MEDIA" in bindings)
    for name in (DLQ, INBOUND):
        if find_queue(name) is None:
            api("POST", "/queues", {"queue_name": name, "settings": {"message_retention_period": 86400}})
            print(f"Created queue: {name}")
        else:
            print(f"Queue already exists: {name}")
    # Use a temporary configuration; no credentials are written to the repository.
    cfg_path = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", dir=ROOT, delete=False) as cfg:
            cfg_path = Path(cfg.name)
            json.dump(config(media), cfg)
        with tempfile.TemporaryDirectory() as temp:
            command = ["npx", "--yes", "wrangler@4", "deploy", "--config", str(cfg_path)]
            if all(supplied.values()):
                secret_file = Path(temp) / "secrets.json"
                secret_file.write_text(json.dumps(supplied), encoding="utf-8")
                secret_file.chmod(0o600)
                command += ["--secrets-file", str(secret_file)]
            result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=600,
                env={**os.environ, "WRANGLER_SEND_METRICS": "false", "CI": "true"})
            if result.returncode:
                fail(f"Wrangler deployment failed (exit {result.returncode}); output suppressed to protect secrets.")
    finally:
        if cfg_path is not None:
            cfg_path.unlink(missing_ok=True)
    print("Wrangler deployment completed; current environment secrets synchronized.")
    verify_deployment(supplied, media)
    if zapi:
        configure_zapi(zapi)


def read_zapi():
    """Optional Z-API credentials (letters and digits only). Invalid or incomplete = Z-API stays off; WhatsApp unaffected."""
    values = {name: os.getenv(name, "").strip() for name in ZAPI_SECRETS}
    if not values["ZAPI_INSTANCE_ID"] and not values["ZAPI_TOKEN"]:
        print("No Z-API credentials supplied; Atendimento mirror stays off.")
        return {}
    if not re.fullmatch(r"[A-Za-z0-9]{10,64}", values["ZAPI_INSTANCE_ID"]) or not re.fullmatch(r"[A-Za-z0-9]{10,128}", values["ZAPI_TOKEN"]):
        print("Z-API credentials ignored: instance ID and token must be letters and digits only (10+ characters).")
        return {}
    if values["ZAPI_CLIENT_TOKEN"] and not re.fullmatch(r"[A-Za-z0-9]{10,128}", values["ZAPI_CLIENT_TOKEN"]):
        print("ZAPI_CLIENT_TOKEN ignored: letters and digits only (10+ characters).")
        values["ZAPI_CLIENT_TOKEN"] = ""
    if not values["ZAPI_CLIENT_TOKEN"]:
        print("Z-API account security token not supplied: enable it in the Z-API panel (Security) and add ZAPI_CLIENT_TOKEN.")
    return {name: value for name, value in values.items() if value}


def zapi_webhook_secret(token):
    # Mesmo cálculo de segredoZapi() em zapi.js: HMAC-SHA256(token da instância, rótulo fixo), 48 primeiros hexadecimais.
    return hmac.new(token.encode(), b"fbsac-zapi-webhook", hashlib.sha256).hexdigest()[:48]


def configure_zapi(zapi):
    """Point the Z-API notices to this Worker (mirror mode). Never prints URLs, tokens or bodies; failures do not undo the deploy."""
    url = BASE + "/webhook/zapi/" + zapi_webhook_secret(zapi["ZAPI_TOKEN"])
    root = ZAPI_API + "/instances/" + urllib.parse.quote(zapi["ZAPI_INSTANCE_ID"]) + "/token/" + urllib.parse.quote(zapi["ZAPI_TOKEN"]) + "/"
    headers = {"Content-Type": "application/json", "User-Agent": "FB-SAC-Homologacao/1.0"}
    if zapi.get("ZAPI_CLIENT_TOKEN"):
        headers["Client-Token"] = zapi["ZAPI_CLIENT_TOKEN"]
    def call(method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(root + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.build_opener(NoRedirect()).open(req, timeout=20) as response:
                return response.status, json.loads(response.read(4096) or b"{}")
        except urllib.error.HTTPError as exc:
            return exc.code, {}
        except (OSError, ValueError):
            return None, {}
    steps = [
        # "Ao receber - enviadas por mim": mensagens recebidas E as respondidas pelo Digisac/celular (tem prioridade).
        ("received+sent-by-me", "PUT", "update-webhook-received-delivery", {"value": url}),
        ("notify-sent-by-me", "PUT", "update-notify-sent-by-me", {"notifySentByMe": True}),
        ("message-status", "PUT", "update-webhook-message-status", {"value": url}),
        ("connected", "PUT", "update-webhook-connected", {"value": url}),
        ("disconnected", "PUT", "update-webhook-disconnected", {"value": url}),
        # Leitura automática DESLIGADA: o cliente não pode ver "lida" só porque a Z-API recebeu.
        ("auto-read-off", "PUT", "update-auto-read-message", {"value": False}),
    ]
    result = {}
    for label, method, path, body in steps:
        code, _ = call(method, path, body)
        result[label] = code
    code, status = call("GET", "status")
    print("Z-API webhook setup (HTTP status per step):", json.dumps(result))
    print("Z-API instance:", json.dumps({"http": code, "connected": status.get("connected") is True,
                                         "phone_online": status.get("smartphoneConnected") is True}))
    if any(c != 200 for c in result.values()):
        print("Z-API setup incomplete: check the instance ID, token and account security token; the Worker deploy itself is fine.")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def verify_meta_token(token, phone_id):
    """Read-only preflight; never print response bodies or credential."""
    if phone_id != PHONE_ID:
        fail("Meta token may only be configured for the authorized phone (update the META_PHONE_NUMBER_ID secret).")
    def get(path, step):
        req = urllib.request.Request("https://graph.facebook.com/v27.0/" + path,
                                     headers={"Authorization": "Bearer " + token, "User-Agent": "FB-SAC-Homologacao/1.0"})
        try:
            with urllib.request.build_opener(NoRedirect()).open(req, timeout=20) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            # Only the numeric Meta error code is printed (e.g. 190 invalid token, 200/10 missing permission, 100 no access).
            try:
                code = json.loads(exc.read(4096) or b"{}").get("error", {}).get("code")
            except ValueError:
                code = None
            fail(f"Meta preflight ({step}) failed: HTTP {exc.code}, Meta error code {code if isinstance(code, int) else 'n/a'}. "
                 "Check that the token was generated for the new WhatsApp account; no body printed.")
        except (OSError, ValueError):
            fail(f"Meta preflight ({step}) unavailable; no body printed.")
    result = get(phone_id + "?fields=health_status", "phone health")
    status = result.get("health_status", {})
    entities = status.get("entities", [])
    def short(text):
        return " ".join(str(text or "").split())[:200]
    # Entity types, states, numeric codes and Meta's generic error descriptions (no names, numbers or bodies).
    print("Meta health:", json.dumps({"phone": status.get("can_send_message"), "entities": [
        {"type": e.get("entity_type"), "state": e.get("can_send_message"),
         "codes": [x.get("error_code") for x in e.get("errors", []) if isinstance(x.get("error_code"), int)]}
        for e in entities]}))
    # Identity is the hard gate: the token must point to exactly this phone, account and app.
    expected = {"PHONE_NUMBER": PHONE_ID, "WABA": WABA_ID, "APP": APP_ID}
    missing = [kind for kind, ident in expected.items()
               if not any(e.get("entity_type") == kind and e.get("id") == ident for e in entities)]
    if not any(e.get("entity_type") == "BUSINESS" for e in entities):
        missing.append("BUSINESS")
    if result.get("id") != phone_id or missing:
        fail("Meta preflight: token does not point to the authorized number; check: " + (", ".join(missing) or "PHONE"))
    # A blocked state (e.g. payment method) only stops sending; receiving must not wait for it.
    for e in entities:
        if e.get("can_send_message") != "AVAILABLE":
            for x in e.get("errors", []):
                if isinstance(x.get("error_code"), int):
                    print(f"Meta warning {e.get('entity_type')} {e.get('can_send_message')} {x['error_code']}: "
                          f"{short(x.get('error_description'))} | {short(x.get('possible_solution'))}")
    if status.get("can_send_message") == "BLOCKED":
        print("Meta warning: sending is blocked by Meta for now; receiving will work. Fix the item above in WhatsApp Manager.")
    apps = get(WABA_ID + "/subscribed_apps", "webhook subscription")
    if not any(x.get("whatsapp_business_api_data", {}).get("id") == APP_ID for x in apps.get("data", [])):
        fail("Meta preflight: app not subscribed to the new WhatsApp account (turn on 'Assinar webhooks').")


def probe(path):
    # Identify the integration honestly, per Cloudflare's HTTP client guidance.
    # No redirects: the verification secret must never go to a different host.
    request = urllib.request.Request(BASE + path, headers={"User-Agent": "FB-SAC-Homologacao-Healthcheck/1.0"})
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(request, timeout=30) as response:
            return response.read(4096)
    except urllib.error.HTTPError as exc:
        body = exc.read(4096).decode("utf-8", errors="replace").lower()
        kind = ("worker-token-rejected" if body.strip() == "forbidden"
                else "cloudflare-1010" if "1010" in body and "cloudflare" in body
                else "cloudflare-challenge" if exc.headers.get("cf-mitigated") == "challenge"
                else "other")
        fail(f"Probe HTTP {exc.code}; response classification: {kind}; no secret or body printed.")
    except OSError:
        fail("Probe connection failed; URL suppressed.")


def diagnose_webhook_logs(settings):
    # Read only aggregates for our Worker, no request URLs or contents.
    import time
    obs = settings.get("observability") or {}
    logs = obs.get("logs") or {}
    print("Worker logs enabled:", bool(logs.get("enabled", obs.get("enabled", False))))
    end = int(time.time()*1000)
    params = {
        "queryId": "fb-sac-webhook-diagnostics",
        "timeframe": {"from": end-15*60*1000, "to": end},
        "dry": True, "view": "calculations", "ignoreSeries": True, "limit": 10,
        "parameters": {"calculations": [{"operator":"count", "alias":"requests"}],
            "filters": [
                {"key":"$metadata.service","operation":"eq","type":"string","value":WORKER},
                {"key":"$workers.event.request.path","operation":"eq","type":"string","value":"/webhook/meta"},
                {"key":"$workers.event.request.method","operation":"eq","type":"string","value":"GET"}
            ],
            "groupBys": [{"type":"number","value":"$workers.event.response.status"}]
        }
    }
    try:
        result = api("POST", "/workers/observability/telemetry/query", params)
    except SystemExit as exc:
        print("Observability query unavailable:", str(exc))
        return
    for calculation in result.get("calculations", []):
        for aggregate in calculation.get("aggregates", []):
            # Group key is only HTTP status, numeric values only.
            groups = aggregate.get("groups", [])
            print("Webhook GET aggregate:", json.dumps({"groups":groups if all(isinstance(g, dict) and all(isinstance(v,(int,float)) for v in g.values()) for g in groups) else [], "count":aggregate.get("count"), "value":aggregate.get("value")}))
    if not any(x.get("aggregates") for x in result.get("calculations", [])):
        print("No matching GET invocation aggregates returned; absence is inconclusive.")


def verify_meta_subscription_and_signature(supplied):
    import hmac
    import hashlib
    if not all(supplied.values()):
        fail("Webhook credentials missing.")
    app_id = APP_ID
    opener = urllib.request.build_opener(NoRedirect())
    req = urllib.request.Request(f"https://graph.facebook.com/v27.0/{app_id}/subscriptions",
        headers={"Authorization":"Bearer "+app_id+"|"+supplied["META_APP_SECRET"],"User-Agent":"FB-SAC-Homologacao/1.0"})
    try:
        with opener.open(req, timeout=30) as res:
            data = json.load(res)
        matches = [x for x in data.get("data",[]) if x.get("object")=="whatsapp_business_account"]
        fields = [f.get("name") if isinstance(f,dict) else f for x in matches for f in x.get("fields",[])]
        print("Meta app WhatsApp subscription:", json.dumps({"found":bool(matches),"active":any(x.get("active") is True for x in matches),"callback_matches":any(x.get("callback_url")==BASE+"/webhook/meta" for x in matches),"messages_subscribed":"messages" in fields}))
    except urllib.error.HTTPError as exc:
        print(f"Meta app subscription read unavailable: HTTP {exc.code}; body suppressed.")
    except (OSError,ValueError):
        print("Meta app subscription read unavailable; no credentials printed.")
    # Empty synthetic event: no recipients, messages, DB writes or queue entries.
    body = b'{"object":"whatsapp_business_account","entry":[]}'
    signature = "sha256="+hmac.new(supplied["META_APP_SECRET"].encode(),body,hashlib.sha256).hexdigest()
    for valid in (False,True):
        req = urllib.request.Request(BASE+"/webhook/meta",data=body,method="POST",
            headers={"User-Agent":"FB-SAC-Homologacao/1.0","Content-Type":"application/json",
                     "X-Hub-Signature-256":signature if valid else "sha256="+"0"*64})
        try:
            with opener.open(req,timeout=30) as res:
                success = valid and res.status==200 and res.read(128)==b"Ignored"
        except urllib.error.HTTPError as exc:
            success = not valid and exc.code==403 and exc.read(128).strip()==b"Forbidden"
        except OSError:
            success = False
        if not success:
            fail("Synthetic webhook signature check failed; no data or secrets printed.")
        print("Synthetic webhook signature check:", "valid accepted without persistence" if valid else "invalid rejected")


def synthetic_e2e(supplied):
    import hashlib
    import hmac
    import time
    if not all(supplied.values()):
        fail("Synthetic test requires configured secrets.")
    # The only recipient is the explicitly configured test allowlist.
    # This is not a WhatsApp send and never calls the Graph messages endpoint.
    provider_id = "wamid.FB_SAC_SYNTHETIC_20261226_01"
    who = supplied["TEST_RECIPIENTS"]
    payload = {"object":"whatsapp_business_account","entry":[{"id":WABA_ID,"changes":[{"field":"messages","value":{
        "metadata":{"phone_number_id":supplied["META_PHONE_NUMBER_ID"]},
        "contacts":[{"wa_id":who,"profile":{"name":"Teste sintético FB SAC"}}],
        "messages":[{"from":who,"id":provider_id,"timestamp":str(int(time.time())),
            "type":"text","text":{"body":"TESTE SINTÉTICO FB SAC - recebimento e fila de homologação. Nenhuma mensagem real foi enviada."}}]
    }}]}]}
    body=json.dumps(payload,ensure_ascii=False,separators=(",",":")).encode()
    signature="sha256="+hmac.new(supplied["META_APP_SECRET"].encode(),body,hashlib.sha256).hexdigest()
    request=urllib.request.Request(BASE+"/webhook/meta",data=body,method="POST",
        headers={"User-Agent":"FB-SAC-Homologacao/1.0","Content-Type":"application/json","X-Hub-Signature-256":signature})
    try:
        with urllib.request.build_opener(NoRedirect()).open(request,timeout=30) as response:
            if response.status!=200 or response.read(128)!=b"OK":
                fail("Synthetic test not accepted for queue processing.")
    except urllib.error.HTTPError as exc:
        fail(f"Synthetic test HTTP {exc.code}; no payload printed.")
    except OSError:
        fail("Synthetic test connection failed.")
    print("One synthetic inbound event accepted for the queue; no real WhatsApp sent.")
    event_id=hashlib.sha256(body).hexdigest()
    for _ in range(5):
        time.sleep(3)
        try:
            result=api("POST",f"/d1/database/{DB_ID}/query",{
                "sql":"SELECT (SELECT COUNT(*) FROM wa_messages WHERE provider_id = ? AND direction = 'in') AS messages, (SELECT COUNT(*) FROM wa_events WHERE id = ? AND processed_at IS NOT NULL) AS processed",
                "params":[provider_id,event_id]})
        except SystemExit as exc:
            print("D1 read unavailable with limited token:",str(exc))
            print("Confirm the TESTE SINTÉTICO FB SAC message in the authenticated development portal.")
            return
        rows = result[0].get("results",[]) if isinstance(result,list) and result else []
        if rows and rows[0].get("messages")==1 and rows[0].get("processed")==1:
            print("Synthetic test end-to-end verified: one inbound message persisted, queue event processed.")
            return
    fail("Synthetic event accepted but persistence was not confirmed within the check window.")


def verify_deployment(supplied, media=None):
    after = api("GET", f"/workers/scripts/{WORKER}/settings")
    current = {b.get("name"): b for b in after.get("bindings", [])}
    if media and current.get("MEDIA", {}).get("bucket_name") != BUCKET:
        fail("Post-deploy attachments binding not verified.")
    if media:
        print("Verified R2 attachments binding.")
    if any(current.get(name, {}).get("text") != value for name, value in FIXED.items()):
        fail("Post-deploy safety flags not verified.")
    if current.get("GEMINI_API_KEY", {}).get("type") != "secret_text":
        fail("Existing Gemini secret not verified.")
    if current.get("DB", {}).get("database_id") != DB_ID:
        fail("Post-deploy D1 binding not verified.")
    if current.get("INBOUND_QUEUE", {}).get("queue_name") != INBOUND:
        fail("Post-deploy queue binding not verified.")
    q = find_queue(INBOUND)
    if not q or not any(belongs_to_worker(c) and c.get("dead_letter_queue") == DLQ
                       and c.get("settings", {}).get("max_retries") == 5 for c in q.get("consumers", [])):
        fail("Post-deploy queue consumer not verified.")
    print("Verified D1 binding, Gemini secret, send/AI flags as configured, queue producer and consumer with five retries and DLQ.")
    route = api("GET", f"/workers/scripts/{WORKER}/subdomain")
    if not route.get("enabled"):
        fail("Worker workers.dev subdomain is not enabled.")
    print("Verified workers.dev subdomain enabled.")
    if all(supplied.values()):
        if any(current.get(name, {}).get("type") != "secret_text" for name in supplied):
            fail("Webhook secrets not verified.")
        print(f"Verified {len(supplied)} secret bindings; values are not printed.")
    try:
        if not json.loads(probe("/health")).get("ok"):
            fail("Worker health check failed.")
    except ValueError:
        fail("Worker health response was not JSON.")
    print("Public health endpoint verified.")
    if all(supplied.values()):
        challenge = str(secrets.randbelow(900000000) + 100000000)
        query = urllib.parse.urlencode({"hub.mode": "subscribe", "hub.verify_token": supplied["META_VERIFY_TOKEN"], "hub.challenge": challenge})
        if probe("/webhook/meta?" + query) != challenge.encode():
            fail("Webhook challenge mismatch.")
        print("Webhook challenge verified with the GitHub secret. Configure the Meta app callback in the official dashboard.")
    else:
        print("Webhook credentials not supplied; no Meta configuration performed.")
    print("Homologation Worker and queues verified. Controlled outbound sending: " + FIXED["META_SEND_ENABLED"] + ". No test message sent by deploy.")


if __name__ == "__main__":
    main()
