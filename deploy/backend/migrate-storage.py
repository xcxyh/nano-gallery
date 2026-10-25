#!/usr/bin/env python3
"""Copy storage objects through authenticated APIs and verify every SHA-256."""
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
import os
from pathlib import Path
import time
import urllib.request
import urllib.error
import urllib.parse

ROOT=Path(__file__).resolve().parent
def env_file(p):
    result={}
    for line in Path(p).read_text().splitlines():
        if '=' in line and not line.startswith('#'):
            k,v=line.split('=',1); result[k]=v.strip().strip('"').strip("'")
    return result
source=env_file('/opt/nano-gallery/releases/20261025/.env.local')
target=env_file(ROOT/'.env')
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def request(url,key,data=None,method='GET',headers=None):
    h={'Authorization':'Bearer '+key,'apikey':key}
    h.update(headers or {})
    req=urllib.request.Request(url,data=data,headers=h,method=method)
    with opener.open(req,timeout=90) as r: return r.read()
for bucket in json.loads((ROOT/'migration-export/storage-buckets.json').read_text()):
    body={k:bucket[k] for k in ('id','name','public','file_size_limit','allowed_mime_types') if bucket.get(k) is not None}
    try:
        request('http://127.0.0.1:3033/bucket',target['SERVICE_ROLE_KEY'],json.dumps(body).encode(),'POST',{'Content-Type':'application/json'})
    except urllib.error.HTTPError as e:
        if e.code not in (400,409): raise
        # Bucket existence is verified explicitly, rather than ignoring arbitrary failures.
        request('http://127.0.0.1:3033/bucket/'+urllib.parse.quote(bucket['id']),target['SERVICE_ROLE_KEY'])

def copy(row):
    path=urllib.parse.quote(row['bucket_id']+'/'+row['name'],safe='/')
    last=None
    for attempt in range(4):
        try:
            data=request(source['NEXT_PUBLIC_SUPABASE_URL']+'/storage/v1/object/authenticated/'+path,source['SUPABASE_SERVICE_ROLE_KEY'])
            digest=hashlib.sha256(data).hexdigest()
            request('http://127.0.0.1:3033/object/'+path,target['SERVICE_ROLE_KEY'],data,'POST',{'Content-Type':(row.get('metadata') or {}).get('mimetype','application/octet-stream'),'x-upsert':'true'})
            check=request('http://127.0.0.1:3033/object/authenticated/'+path,target['SERVICE_ROLE_KEY'])
            if hashlib.sha256(check).hexdigest()!=digest: raise RuntimeError('checksum mismatch')
            return {'id':row['id'],'bucket':row['bucket_id'],'name':row['name'],'bytes':len(data),'sha256':digest}
        except Exception as e:
            last=type(e).__name__
            if attempt<3: time.sleep(2**attempt)
    raise RuntimeError('Object migration failed ('+str(last)+'); original data is unchanged')

rows=json.loads((ROOT/'migration-export/storage-objects.json').read_text())
results=[]
with ThreadPoolExecutor(max_workers=4) as pool:
    jobs=[pool.submit(copy,row) for row in rows]
    for job in as_completed(jobs):
        results.append(job.result())
        if len(results)%25==0: print('verified objects',len(results),'/',len(rows),flush=True)
fd=os.open(str(ROOT/'storage-verification.private.json'),os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600)
with os.fdopen(fd,'w') as f: json.dump(results,f)
print('storage complete; objects',len(results),'bytes',sum(r['bytes'] for r in results),flush=True)
