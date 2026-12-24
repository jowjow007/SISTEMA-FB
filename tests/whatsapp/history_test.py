import importlib.util
import sqlite3
import tempfile
import unittest
from pathlib import Path

p=Path(__file__).resolve().parents[2]/'scripts/whatsapp-history/importar.py'
spec=importlib.util.spec_from_file_location('history',p)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class HistoryTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.d=Path(self.tmp.name)
    def write(self,name,content):
        p=self.d/name;p.write_text(content,encoding='utf-8');return p
    def test_txt_and_exact_duplicate(self):
        p=self.write('a.txt','24/12/2026 09:00 - Pessoa A: Teste\nsegunda linha\n24/12/2026 09:00 - Pessoa A: Teste\n[24/12/26, 09:01:03] Pessoa B: OK\n')
        copy=self.write('b.txt',p.read_text())
        out=self.d/'private.sqlite'
        r=m.run([p,copy],out)
        self.assertEqual((r['messages'],r['duplicates'],r['unknown_direction']), (3,1,3))
        self.assertEqual(out.stat().st_mode&0o777,0o600)
        with sqlite3.connect(out) as db:
            self.assertEqual(db.execute('SELECT body FROM messages ORDER BY ordinal').fetchall(),[('Teste\nsegunda linha',),('Teste',),('OK',)])
            self.assertEqual(db.execute('SELECT client_id,review_state FROM chats').fetchone(),(None,'pending'))
        with self.assertRaises(m.InvalidExport): m.run([p],out)
    def test_csv(self):
        p=self.write('a.csv','chat_id,sent_at,sender,direction,body,media_ref,message_id\na,2026-12-24T10:00:00-03:00,Teste,in,"Olá, exemplo",,x\nb,2026-12-24T10:01:00-03:00,FB,out,Anexo,arquivo.pdf,y\n')
        r=m.run([p])
        self.assertEqual((r['chats'],r['messages'],r['media_refs']),(2,2,1))
        self.assertFalse(r['persisted']);self.assertFalse(r['rag_enabled'])
    def test_invalid_rolls_back(self):
        p=self.write('a.txt','24/12/2026 09:00 - Pessoa A: Teste')
        q=self.write('b.txt','12/24/2026 09:00 - Pessoa A: Teste')
        out=self.d/'private.sqlite'
        with self.assertRaises(m.InvalidExport): m.run([p,q],out)
        with sqlite3.connect(out) as db: self.assertEqual(db.execute('SELECT count(*) FROM messages').fetchone()[0],0)
    def test_refuses_git_and_unrecognized(self):
        p=self.write('a.txt','arquivo sem formato')
        with self.assertRaises(m.InvalidExport): m.run([p])
        (self.d/'.git').mkdir()
        with self.assertRaises(m.InvalidExport): m.run([p],self.d/'out.sqlite')
    def test_unknown_format_csv(self):
        p=self.write('a.csv','Protocolo;Nome\n123;Exemplo')
        with self.assertRaises(m.InvalidExport): m.run([p])
    def test_timezone_required(self):
        p=self.write('a.csv','chat_id,sent_at,sender,direction,body\na,2026-12-24T10:00:00,Teste,in,Olá')
        with self.assertRaises(m.InvalidExport): m.run([p])

if __name__=='__main__': unittest.main()
