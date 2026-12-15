import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { cp, copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const root=resolve(import.meta.dirname,'..');
const php=resolve(process.argv[2]||join(root,'.cache','php-8.4.28','php.exe'));
const bundle=resolve(process.argv[3]||join(root,'dist','0.3.0','VoidBrowser-0.3.0.voidrelease'));
const tempParent=join(root,'.cache');
await mkdir(tempParent,{recursive:true});
const work=await mkdtemp(join(tempParent,'void-website-test-'));
const webroot=join(work,'public');
const storage=join(work,'state');
const publicFolder=join(webroot,'Void-Browser');
let phpServer;
try {
  await cp(join(root,'website','Void-Browser'),publicFolder,{recursive:true});
  await mkdir(storage);
  await copyFile(bundle,join(publicFolder,'releases','VoidBrowser-0.3.0.voidrelease'));
  const reservation=createServer().listen(0,'127.0.0.1');
  await once(reservation,'listening');
  const port=reservation.address().port;
  await new Promise(resolve=>reservation.close(resolve));
  const origin='http://127.0.0.1:'+port+'/Void-Browser/';
  phpServer=spawn(php,['-d','extension_dir='+join(dirname(php),'ext'),'-d','extension=pdo_sqlite','-d','extension=sodium',
    '-S','127.0.0.1:'+port,'-t',webroot],{windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,VOID_DATA_DIR:storage,VOID_TEST_LOOPBACK:'1'}});
  let diagnostics='';
  phpServer.stderr.on('data',data=>{if (diagnostics.length<16000) diagnostics+=data;});
  phpServer.on('error',error=>{diagnostics+=String(error);});
  let landing;
  for (let attempt=0;attempt<30;attempt++) {
    try {landing=await fetch(origin);break;} catch {await delay(100);}
  }
  assert.ok(landing,diagnostics);
  assert.equal(landing.status,200);
  const html=await landing.text();
  assert.match(html,/Void Account/);
  assert.match(html,/Pobierz Void Browser/);
  const csrf=html.match(/name="csrf" value="([a-f0-9]{64})"/)?.[1];
  assert.ok(csrf);
  const csrfCookie=landing.headers.getSetCookie().find(value=>value.startsWith('void-test-csrf=')).split(';',1)[0];
  const username='smoke_'+randomBytes(8).toString('hex');
  const password=randomBytes(24).toString('base64url');
  const api=(action,options={})=>fetch(origin+'account-api.php?action='+action,options);
  const json=(username,password)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  assert.equal((await api('me')).status,401);
  assert.equal((await fetch(origin,{method:'POST',redirect:'manual',body:new URLSearchParams({action:'login',username,password})})).status,403);
  const registration=await api('register',json(username,password));
  assert.equal(registration.status,201);
  const appSession=await registration.json();
  assert.equal(appSession.account.username,username);
  assert.match(appSession.token,/^[a-f0-9]{64}$/);
  const authorization={Authorization:'Bearer '+appSession.token};
  assert.equal((await (await api('me',{headers:authorization})).json()).account.username,username);
  assert.equal((await api('login',json(username,'wrong password'))).status,401);
  const login=await fetch(origin,{method:'POST',redirect:'manual',headers:{Cookie:csrfCookie},
    body:new URLSearchParams({action:'login',username,password,csrf})});
  assert.equal(login.status,303);
  const webCookie=login.headers.getSetCookie().find(value=>value.startsWith('void-test-session=')).split(';',1)[0];
  const signedIn=await (await fetch(origin,{headers:{Cookie:webCookie}})).text();
  assert.ok(signedIn.includes('Zalogowano jako '+username));
  assert.equal((await api('logout',{method:'POST',headers:authorization})).status,200);
  assert.equal((await api('me',{headers:authorization})).status,401);
  const remote=await fetch(origin+'release.php');
  assert.equal(remote.status,200);
  const manifest=await remote.json();
  assert.equal(manifest.release.version,'0.3.0');
  const file=await fetch(origin+'release.php?download=0.3.0',{headers:{Range:'bytes=0-1'}});
  assert.equal(file.status,206);
  assert.equal(Buffer.from(await file.arrayBuffer()).toString('ascii'),'MZ');
  console.log('PASS PHP portal, signed release manifest and ranged installer download');
  console.log('PASS shared Void Account registration, desktop session, website login, CSRF check and token revocation');
} finally {
  if (phpServer&&phpServer.exitCode===null&&phpServer.pid) {
    const exited=once(phpServer,'exit');
    phpServer.kill();
    await exited;
  }
  await rm(work,{recursive:true,force:true});
}
