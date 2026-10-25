#!/usr/bin/env python3
"""Generate private backend configuration; refuses to replace existing secrets."""
import argparse
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import time

root=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--google-config',type=Path,help='Private original Auth config export; never commit this file')
args=parser.parse_args()
if (root/'.env').exists(): raise SystemExit('Existing .env found; refusing to replace secrets')
env={k:secrets.token_hex(32) for k in ('POSTGRES_PASSWORD','AUTH_DB_PASSWORD','REST_DB_PASSWORD','STORAGE_DB_PASSWORD','JWT_SECRET')}
def encode(v): return base64.urlsafe_b64encode(json.dumps(v,separators=(',',':')).encode()).decode().rstrip('=')
def jwt(role):
    body=encode({'alg':'HS256','typ':'JWT'})+'.'+encode({'role':role,'iss':'nano-gallery','iat':int(time.time()),'exp':int(time.time())+10*365*86400})
    return body+'.'+base64.urlsafe_b64encode(hmac.new(env['JWT_SECRET'].encode(),body.encode(),hashlib.sha256).digest()).decode().rstrip('=')
config=json.loads(args.google_config.read_text()) if args.google_config else {}
env.update(ANON_KEY=jwt('anon'),SERVICE_ROLE_KEY=jwt('service_role'),GOOGLE_ENABLED='true' if config.get('external_google_enabled') else 'false',GOOGLE_CLIENT_ID=config.get('external_google_client_id',''),GOOGLE_SECRET=config.get('external_google_secret',''))
def write_private(p,text):
    fd=os.open(str(p),os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as f: f.write(text)
write_private(root/'.env','\n'.join(k+'='+str(v) for k,v in env.items())+'\n')
sql=(root/'init/roles.sql.template').read_text()
for key in ('REST_DB_PASSWORD','AUTH_DB_PASSWORD','STORAGE_DB_PASSWORD'):
    sql=sql.replace('{'+key+'}',env[key])
role_file=root/'init/roles.private'
write_private(role_file,sql)
if os.geteuid()==0: os.chown(str(role_file),70,70)
print('Private configuration created; no secret values logged')
