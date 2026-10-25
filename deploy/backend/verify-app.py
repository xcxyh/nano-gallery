#!/usr/bin/env python3
"""Exercise deployed Next.js server actions using a disposable local account."""
import http.cookiejar
import json
from pathlib import Path
import secrets
import urllib.request
import urllib.parse
import uuid

ROOT=Path(__file__).resolve().parent
ENV=dict(l.split('=',1) for l in (ROOT/'.env').read_text().splitlines() if '=' in l)
ACTIONS=json.loads((ROOT/'action-ids.json').read_text())
SITE='https://nano-gallery.vnipanda.xyz'
jar=http.cookiejar.CookieJar()
browser=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPCookieProcessor(jar))
plain=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def api(port,path,body=None,method='GET'):
    req=urllib.request.Request('http://127.0.0.1:'+str(port)+path,data=json.dumps(body).encode() if body is not None else None,method=method,headers={'Authorization':'Bearer '+ENV['SERVICE_ROLE_KEY'],'Content-Type':'application/json'})
    with plain.open(req,timeout=20) as r:
        data=r.read(); return json.loads(data) if data else None
def action(name,args):
    req=urllib.request.Request(SITE+'/zh',data=json.dumps(args).encode(),method='POST',headers={'Next-Action':ACTIONS[name],'Origin':SITE,'Content-Type':'text/plain;charset=UTF-8','Accept':'text/x-component'})
    with browser.open(req,timeout=120) as r:
        assert r.status==200
        return r.read().decode()

response=action('getTemplatesAction',[1,1,''])
assert 'aspectRatio' in response and 'imageUrl' in response,'Gallery server action returned no template data'
assert 'lqdgjjjyxrfhlfxktxde.supabase.co/storage' not in response,'Cloud image URL remains'
print('deployed gallery server action reads local database with local image URLs',flush=True)

user_id=None
try:
    email='migration-app-'+uuid.uuid4().hex+'@example.invalid'
    password=secrets.token_urlsafe(24)
    user=api(3031,'/admin/users',{'email':email,'password':password,'email_confirm':True},'POST')
    user_id=user['id']
    response=action('loginAction',[email,password])
    assert '"success":true' in response and user_id in response,'App login failed'
    assert any(c.name.startswith('sb-') for c in jar),'Session cookie was not set'
    response=action('getSessionAction',[])
    assert user_id in response,'App session did not persist'
    print('deployed password login and session cookie verified',flush=True)
    if 'saveTemplateAction' in ACTIONS:
        response=action('saveTemplateAction',[{'id':'','title':'Migration validation disposable','prompt':'Local validation, no model call','aspectRatio':'1:1','isPublished':False}])
        assert '"success":true' in response,'Template save failed'
        rows=api(3032,'/templates?owner_id=eq.'+user_id+'&select=id,status,owner_id')
        assert len(rows)==1 and rows[0]['status']=='pending','Template owner/moderation incorrect'
        print('deployed template save and pending moderation verified',flush=True)
    response=action('logoutAction',[])
    assert '"success":true' in response
    response=action('getSessionAction',[])
    assert user_id not in response,'Logout session still valid'
    print('deployed logout verified',flush=True)
finally:
    if user_id:
        api(3032,'/templates?owner_id=eq.'+user_id,method='DELETE')
        api(3031,'/admin/users/'+user_id,method='DELETE')
print('disposable application records removed',flush=True)

objects=json.loads((ROOT/'migration-export/storage-objects.json').read_text())
for row in objects[:3]:
    url=SITE+'/backend/storage/v1/object/public/'+urllib.parse.quote(row['bucket_id']+'/'+row['name'],safe='/')
    with plain.open(url,timeout=20) as r:
        assert r.status==200 and len(r.read())>0
print('public HTTPS local image responses verified',flush=True)
