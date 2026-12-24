#!/usr/bin/env python3
"""Importação local e privada de relatórios de chamados Digisac. Nunca envia dados."""
import argparse, csv, json, os, re, sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

REQUIRED = {"Protocolo", "Nome", "Número", "Departamento", "Conexão", "Data de início", "Data de encerramento", "Resumo do chamado"}
TZ = ZoneInfo("America/Sao_Paulo")
def date(value):
    if not value.strip(): return None
    return datetime.strptime(value.strip(), "%d/%m/%Y %H:%M:%S").replace(tzinfo=TZ).isoformat()

def normalize(row):
    protocol = row["Protocolo"].strip()
    if not protocol: raise ValueError("protocolo ausente")
    raw = row["Número"].strip()
    digits = re.sub(r"\D", "", raw) if re.fullmatch(r"[+\d()\s.-]+", raw) else None
    return {
        "source": "digisac_ticket_csv", "source_id": protocol, "contact": row["Nome"].strip(),
        "contact_identifier": raw, "phone_candidate": digits if digits and 10 <= len(digits) <= 15 else None,
        "department": row["Departamento"].strip(), "connection": row["Conexão"].strip(),
        "agent": row.get("Atendente", "").strip(), "tags": row.get("Tags", "").strip(),
        "opened_at": date(row["Data de início"]), "closed_at": date(row["Data de encerramento"]),
        "subject": row.get("Assunto(s)", "").strip(), "summary": row["Resumo do chamado"].strip(),
        "direction": row.get("Tipo (Receptivo/Ativo)", "").strip(),
        "transfers": row.get("Transferências", "").strip(),
        "metrics": {k: v for k,v in row.items() if "tempo" in k.lower()},
        "client_id": None, "knowledge_status": "pending_review",
        "contains_message_transcript": False,
    }

def run(path, out=None):
    counts=Counter(); seen=set(); contacts=set(); dates=[]; staged=[]
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader=csv.DictReader(f, delimiter=";")
        if not REQUIRED.issubset(reader.fieldnames or []): raise ValueError("CSV incompatível: faltam colunas obrigatórias")
        for row in reader:
            counts["rows"]+=1
            try: item=normalize(row)
            except (ValueError, TypeError, AttributeError): counts["invalid"]+=1; continue
            if item["source_id"] in seen: counts["duplicates"]+=1; continue
            seen.add(item["source_id"]); contacts.add(item["contact_identifier"]); counts["valid"]+=1
            counts["with_summary"]+=bool(item["summary"]); counts["with_subject"]+=bool(item["subject"])
            counts["open"]+=item["closed_at"] is None
            if item["opened_at"]: dates.append(item["opened_at"])
            if out: staged.append(item)
    if out:
        target=Path(out).resolve()
        # Refuse any destination within a Git worktree (including feature branch).
        if any((p / ".git").exists() for p in [target.parent,*target.parent.parents]): raise ValueError("saída privada deve estar fora de qualquer repositório Git")
        fd=os.open(target,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
        with os.fdopen(fd,"w",encoding="utf-8") as f:
            for item in staged: f.write(json.dumps(item,ensure_ascii=False)+"\n")
    return {**counts,"distinct_contact_identifiers":len(contacts),"earliest":min(dates,default=None),"latest":max(dates,default=None),"message_transcripts":0,"exported_locally":bool(out)}

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("csv");p.add_argument("--private-jsonl",help="arquivo novo, fora de qualquer Git; contém dados reais")
    args=p.parse_args()
    try: print(json.dumps(run(args.csv,args.private_jsonl),ensure_ascii=False,indent=2))
    except (ValueError,OSError) as e: print("Falha:",str(e),file=sys.stderr);sys.exit(1)
