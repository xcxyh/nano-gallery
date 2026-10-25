#!/usr/bin/env python3
"""Import private JSON exports into the isolated local database. Never logs rows."""
import json
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent
EXPORT = ROOT / 'migration-export'
OLD = 'https://lqdgjjjyxrfhlfxktxde.supabase.co/storage/v1/'
NEW = 'https://nano-gallery.vnipanda.xyz/backend/storage/v1/'


def psql(sql):
    result = subprocess.run(['docker','compose','exec','-T','db','psql','-U','postgres','-d','gallery','-v','ON_ERROR_STOP=1','-At'],input=sql.encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE,cwd=str(ROOT))
    if result.returncode:
        fd=os.open(str(ROOT/'migration-error.private'),os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600)
        with os.fdopen(fd,'wb') as f: f.write(result.stderr)
        raise RuntimeError('Import failed; details are in the private server error file')
    return result.stdout.decode().strip()


def rewrite(value):
    if isinstance(value,str): return value.replace(OLD,NEW)
    if isinstance(value,list): return [rewrite(v) for v in value]
    if isinstance(value,dict): return {k:rewrite(v) for k,v in value.items()}
    return value


statements=['BEGIN;']
for schema,table in [('auth','users'),('auth','identities'),('public','profiles'),('public','templates')]:
    rows=json.loads((EXPORT/(schema+'-'+table+'.json')).read_text())
    columns=psql("SELECT column_name FROM information_schema.columns WHERE table_schema='%s' AND table_name='%s' AND is_generated='NEVER' ORDER BY ordinal_position;" % (schema,table)).splitlines()
    if not columns: raise RuntimeError('Target schema is not ready: '+schema+'.'+table)
    for row in rows:
        if schema=='public': row=rewrite(row)
        selected=[c for c in columns if c in row]
        names=','.join('"'+c+'"' for c in selected)
        data=json.dumps(row,ensure_ascii=False).replace("'","''")
        updates=','.join('"'+c+'"=EXCLUDED."'+c+'"' for c in selected if c!='id')
        statements.append("INSERT INTO %s.%s (%s) SELECT %s FROM jsonb_populate_record(NULL::%s.%s,'%s'::jsonb) ON CONFLICT(id) DO UPDATE SET %s;" % (schema,table,names,names,schema,table,data,updates))
    print('prepared',schema+'.'+table,'rows',len(rows),flush=True)
statements.append("SELECT setval(pg_get_serial_sequence('public.templates','id'),coalesce((SELECT max(id) FROM public.templates),1),exists(SELECT 1 FROM public.templates));")
statements.append('COMMIT;')
psql('\n'.join(statements))
print('import committed',flush=True)
