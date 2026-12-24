#!/usr/bin/env python3
"""Local staging only. Never authenticates against WhatsApp, sends, or publishes."""
import argparse
import csv
import hashlib
import io
import json
import os
import re
import sqlite3
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

# Android and iOS text exports using day/month ordering and 24-hour clocks.
DATE = r"(?P<date>\d{1,2}/\d{1,2}/(?:\d{4}|\d{2}))"
TIME = r"(?P<time>\d{1,2}:\d{2}(?::\d{2})?)"
ANDROID = re.compile(r"^[\u200e\u200f]*" + DATE + r",? " + TIME + r" - (?P<body>.*)$")
IOS = re.compile(r"^[\u200e\u200f]*\[" + DATE + r",? " + TIME + r"\] (?P<body>.*)$")
DATE_LIKE = re.compile(r"^[\u200e\u200f]*\[?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}")
REQUIRED = {"chat_id", "sent_at", "sender", "direction", "body"}
SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS sources(
 digest TEXT PRIMARY KEY, format TEXT NOT NULL, filename TEXT NOT NULL,
 imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS chats(
 id TEXT PRIMARY KEY, digest TEXT NOT NULL REFERENCES sources(digest),
 source_chat_id TEXT NOT NULL, client_id TEXT,
 review_state TEXT NOT NULL DEFAULT 'pending' CHECK(review_state='pending')
);
CREATE TABLE IF NOT EXISTS messages(
 id TEXT PRIMARY KEY, chat_id TEXT NOT NULL REFERENCES chats(id),
 ordinal INTEGER NOT NULL, sent_at TEXT NOT NULL, sender TEXT NOT NULL,
 direction TEXT NOT NULL CHECK(direction IN ('in','out','unknown','system')),
 body TEXT NOT NULL, media_ref TEXT, source_message_id TEXT,
 UNIQUE(chat_id,ordinal)
);
CREATE INDEX IF NOT EXISTS messages_chat_time ON messages(chat_id,sent_at,ordinal);
"""
class InvalidExport(ValueError):
    pass

def key(*parts):
    return hashlib.sha256(json.dumps(parts,ensure_ascii=False).encode()).hexdigest()

def txt_records(raw, tz):
    items=[]
    for line_no,line in enumerate(raw.splitlines(),1):
        match=ANDROID.match(line) or IOS.match(line)
        if match:
            d,t,body=match['date'],match['time'],match['body'].lstrip('\u200e\u200f')
            fmt='%d/%m/%Y' if len(d.rsplit('/',1)[1])==4 else '%d/%m/%y'
            try: at=datetime.strptime(d+' '+t,fmt+' %H:%M'+(':%S' if t.count(':')==2 else '')).replace(tzinfo=tz)
            except ValueError: raise InvalidExport(f"data inválida na linha {line_no}") from None
            # A colon in an event is not reliable proof of a participant. Never infer direction.
            sender,sep,msg=body.partition(': ')
            items.append(dict(chat_id='single',sent_at=at.isoformat(),sender=sender if sep else '',direction='unknown',body=msg if sep else body,media_ref=None,source_message_id=None))
        elif DATE_LIKE.match(line):
            raise InvalidExport(f"formato de data não reconhecido na linha {line_no}")
        elif items:
            items[-1]['body']+='\n'+line
        elif line.strip():
            raise InvalidExport(f"cabeçalho não reconhecido na linha {line_no}")
    return items

def csv_records(raw):
    # Explicit canonical schema, no heuristic mapping of third-party spreadsheet headers.
    sample=raw[:4096]
    try: dialect=csv.Sniffer().sniff(sample, delimiters=',;\t')
    except csv.Error: dialect=csv.excel
    reader=csv.DictReader(io.StringIO(raw,newline=''), dialect=dialect, strict=True)
    if not REQUIRED.issubset(reader.fieldnames or []):
        raise InvalidExport("CSV não segue o esquema canônico; adaptar colunas antes de importar")
    items=[]
    for i,row in enumerate(reader,2):
        if None in row or any(row.get(k) is None for k in REQUIRED):
            raise InvalidExport(f"colunas inválidas na linha {i}")
        try: at=datetime.fromisoformat(row['sent_at'])
        except (ValueError,TypeError): raise InvalidExport(f"data inválida na linha {i}") from None
        if at.utcoffset() is None or not row['chat_id'].strip() or row['direction'] not in ('in','out','unknown','system'):
            raise InvalidExport(f"identidade, fuso ou direção inválidos na linha {i}")
        items.append(dict(chat_id=row['chat_id'],sent_at=at.isoformat(),sender=row['sender'],direction=row['direction'],body=row['body'],media_ref=row.get('media_ref') or None,source_message_id=row.get('message_id') or None))
    return items

def private_database(path):
    if path is None:
        return sqlite3.connect(':memory:')
    target=Path(path).resolve()
    if any((p/'.git').exists() for p in [target.parent,*target.parent.parents]):
        raise InvalidExport("banco privado deve ficar fora de qualquer repositório Git")
    if target.exists():
        raise InvalidExport("destino já existe; use outro arquivo para não sobrescrever")
    fd=os.open(target,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    os.close(fd)
    return sqlite3.connect(target)

def run(paths, output=None, timezone='America/Sao_Paulo'):
    tz=ZoneInfo(timezone)
    files=[]
    for path in map(Path,paths):
        if path.is_dir():
            files.extend(sorted(p for p in path.rglob('*') if p.is_file() and p.suffix.lower() in ('.txt','.csv')))
        else:
            files.append(path)
    if not files: raise InvalidExport("nenhum TXT ou CSV encontrado")
    report={'files':0,'duplicates':0,'chats':0,'messages':0,'unknown_direction':0,'system':0,'media_refs':0,'persisted':bool(output),'review_state':'pending','rag_enabled':False}
    db=private_database(output)
    try:
        db.executescript(SCHEMA)
        with db:
            for n,path in enumerate(files,1):
                try:
                    raw=path.read_bytes()
                    digest=hashlib.sha256(raw).hexdigest()
                    if db.execute('SELECT 1 FROM sources WHERE digest=?',(digest,)).fetchone():
                        report['duplicates']+=1
                        continue
                    fmt=path.suffix.lower()
                    if fmt not in ('.txt','.csv'): raise InvalidExport("tipo não suportado")
                    decoded=raw.decode('utf-8-sig')
                    items=txt_records(decoded,tz) if fmt=='.txt' else csv_records(decoded)
                    if not items: raise InvalidExport("arquivo sem mensagens reconhecidas")
                    db.execute('INSERT INTO sources(digest,format,filename) VALUES(?,?,?)',(digest,fmt,path.name))
                    chats={}
                    for ordinal,item in enumerate(items,1):
                        cid=item['chat_id']
                        if cid not in chats:
                            chats[cid]=key(digest,cid)
                            db.execute('INSERT INTO chats(id,digest,source_chat_id) VALUES(?,?,?)',(chats[cid],digest,cid))
                        db.execute('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?)',(key(digest,ordinal),chats[cid],ordinal,item['sent_at'],item['sender'],item['direction'],item['body'],item['media_ref'],item['source_message_id']))
                        report['unknown_direction']+=item['direction']=='unknown'
                        report['system']+=item['direction']=='system'
                        report['media_refs']+=bool(item['media_ref'])
                    report['files']+=1
                    report['messages']+=len(items)
                    report['chats']+=len(chats)
                except (OSError,UnicodeError,csv.Error,InvalidExport) as exc:
                    detail=str(exc) if isinstance(exc,InvalidExport) else 'leitura ou codificação inválida'
                    raise InvalidExport(f"arquivo {n}: {detail}") from None
        return report
    finally:
        db.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs',nargs='+',help='TXT, CSV canônico ou diretório de exportações')
    parser.add_argument('--private-db',help='novo SQLite fora do Git; sem esta opção só prévia em memória')
    parser.add_argument('--timezone',default='America/Sao_Paulo',help='fuso dos horários de TXT')
    args=parser.parse_args()
    try: print(json.dumps(run(args.inputs,args.private_db,args.timezone),ensure_ascii=False,indent=2))
    except Exception:
        # CLI intentionally avoids tracebacks/paths/content; details from known parser errors below.
        exc=sys.exc_info()[1]
        print('Falha:',str(exc) if isinstance(exc,InvalidExport) else 'erro local; confira formato, permissões e fuso',file=sys.stderr)
        sys.exit(1)
