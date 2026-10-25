#!/usr/bin/env python3
"""Verify migration fidelity and auth/RLS without printing user data or tokens."""
import base64
import hashlib
import hmac
import json
from pathlib import Path
import secrets
import subprocess
import time
import urllib.request
import urllib.error
import uuid

ROOT=Path(__file__).resolve().parent
ENV=dict(line.split('=',1) for line in (ROOT/'.env').read_text().splitlines() if '=' in line)
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def api(port,path,key,body=None,method='GET'):
    req=urllib.request.Request('http://127.0.0.1:'+str(port)+path,data=json.dumps(body).encode() if body is not None else None,method=method,headers={'Authorization':'Bearer '+key,'apikey':key,'Content-Type':'application/json'})
    with opener.open(req,timeout=20) as r:
        data=r.read(); return json.loads(data) if data else None
def sql(query):
    out=subprocess.check_output(['docker','compose','exec','-T','db','psql','-U','postgres','-d','gallery','-At','-v','ON_ERROR_STOP=1','-c',query],cwd=str(ROOT))
    return out.decode().strip()
def token(user_id):
    def enc(v): return base64.urlsafe_b64encode(json.dumps(v,separators=(',',':')).encode()).decode().rstrip('=')
    value=enc({'alg':'HS256','typ':'JWT'})+'.'+enc({'sub':user_id,'role':'authenticated','aud':'authenticated','iat':int(time.time()),'exp':int(time.time())+600})
    return value+'.'+base64.urlsafe_b64encode(hmac.new(ENV['JWT_SECRET'].encode(),value.encode(),hashlib.sha256).digest()).decode().rstrip('=')

users=json.loads((ROOT/'migration-export/auth-users.json').read_text())
profiles=json.loads((ROOT/'migration-export/public-profiles.json').read_text())
templates=json.loads((ROOT/'migration-export/public-templates.json').read_text())
target_users=json.loads(sql('SELECT coalesce(jsonb_agg(jsonb_build_object(\'id\',id,\'hash\',encrypted_password)),\'[]\') FROM auth.users;'))
expected={x['id']:x['encrypted_password'] for x in users}
assert {x['id']:x['hash'] for x in target_users}==expected,'User IDs/password hashes differ'
target_profiles=json.loads(sql('SELECT coalesce(jsonb_agg(jsonb_build_object(\'id\',id,\'role\',role,\'credits\',credits)),\'[]\') FROM public.profiles;'))
assert {x['id']:(x['role'],x['credits']) for x in target_profiles}=={x['id']:(x['role'],x['credits']) for x in profiles},'Profile roles/credits differ'
target_owners=json.loads(sql('SELECT coalesce(jsonb_agg(jsonb_build_object(\'id\',id,\'owner_id\',owner_id)),\'[]\') FROM public.templates;'))
assert {x['id']:x['owner_id'] for x in target_owners}=={x['id']:x['owner_id'] for x in templates},'Template ownership differs'
print('verified user IDs, password hashes, roles, credits and template ownership',flush=True)

visible={x['id'] for x in templates if x.get('status')=='approved' and x.get('is_published')}
anon=api(3032,'/templates?select=id',ENV['ANON_KEY'])
assert {x['id'] for x in anon}==visible,'Anonymous template scope differs'
user=next((p for p in profiles if p['role']=='user'),None)
if user:
    items=api(3032,'/templates?select=id',token(user['id']))
    assert {x['id'] for x in items}==visible|{x['id'] for x in templates if x['owner_id']==user['id']},'User template scope differs'
    own_profiles=api(3032,'/profiles?select=id',token(user['id']))
    assert {x['id'] for x in own_profiles}=={user['id']},'Profile isolation failed'
assert sql("SELECT has_function_privilege('anon','public.deduct_credits(uuid,integer)','execute');")=='f'
assert sql("SELECT has_function_privilege('authenticated','public.deduct_credits(uuid,integer)','execute');")=='f'
print('verified anonymous/user row isolation and credit RPC permissions',flush=True)

test_id=str(uuid.uuid4())
email='migration-check-'+uuid.uuid4().hex+'@example.invalid'
password=secrets.token_urlsafe(24)
created=False
try:
    created_user=api(3031,'/admin/users',ENV['SERVICE_ROLE_KEY'],{'id':test_id,'email':email,'password':password,'email_confirm':True},'POST')
    test_id=created_user['id']
    created=True
    signed=api(3031,'/token?grant_type=password',ENV['ANON_KEY'],{'email':email,'password':password},'POST')
    assert signed.get('access_token') and signed['user']['id']==test_id,'Password auth failed'
    fetched=api(3031,'/user',signed['access_token'])
    assert fetched['id']==test_id,'Session verification failed'
    api(3032,'/profiles',ENV['SERVICE_ROLE_KEY'],{'id':test_id,'name':'Migration validation','role':'user','credits':3},'POST')
    try:
        api(3032,'/templates',signed['access_token'],{'title':'Disposable moderation check','owner_id':test_id,'status':'approved','is_published':True},'POST')
        raise AssertionError('A normal user bypassed template moderation')
    except urllib.error.HTTPError as error:
        assert error.code in (401,403),'Unexpected moderation response'
    sql("BEGIN; DO $$ DECLARE a jsonb; b jsonb; BEGIN a:=public.deduct_credits('%s',2); b:=public.deduct_credits('%s',2); IF a->>'success'<>'true' OR a->>'remainingCredits'<>'1' OR b->>'success'<>'false' THEN RAISE EXCEPTION 'Credit overdraft check failed'; END IF; END $$; ROLLBACK;" % (test_id,test_id))
    print('verified moderation cannot be bypassed and credits cannot overdraw',flush=True)
    print('verified local password sign-in and authenticated session',flush=True)
finally:
    if created:
        api(3032,'/templates?owner_id=eq.'+test_id,ENV['SERVICE_ROLE_KEY'],method='DELETE')
        api(3031,'/admin/users/'+test_id,ENV['SERVICE_ROLE_KEY'],method='DELETE')
assert int(sql('SELECT count(*) FROM auth.users;'))==len(users),'Test user cleanup failed'
print('temporary validation account removed; original user count preserved',flush=True)
