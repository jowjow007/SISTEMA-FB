import tempfile, pathlib, csv, importlib.util
p=pathlib.Path(__file__).resolve().parents[2]/'scripts/digisac-importer/importar.py'
spec=importlib.util.spec_from_file_location('importar',p); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as d:
 p=pathlib.Path(d)/'teste.csv'; data={'Protocolo':'FICTICIO','Nome':'Pessoa Exemplo','Número':'5500000000000','Departamento':'Recepção','Conexão':'Teste','Data de início':'24/12/2026 09:00:00','Data de encerramento':'','Resumo do chamado':'Resumo fictício'}
 with p.open('w',encoding='utf-8-sig',newline='') as f:
  w=csv.DictWriter(f,fieldnames=list(data),delimiter=';');w.writeheader();w.writerow(data);w.writerow(data)
 r=m.run(p);assert r['valid']==1 and r['duplicates']==1 and r['with_summary']==1 and r['message_transcripts']==0
 out=pathlib.Path(d)/'private.jsonl';m.run(p,out);assert out.stat().st_mode&0o777==0o600
 assert '"contains_message_transcript": false' in out.read_text()
print('Importador: OK')
