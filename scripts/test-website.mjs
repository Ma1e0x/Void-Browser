import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { access, cp, copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const root=resolve(import.meta.dirname,'..');
const project=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
const php=resolve(process.argv[2]||join(root,'.cache','php-8.4.28','php.exe'));
const bundle=resolve(process.argv[3]||join(root,project.build.directories.output,'VoidBrowser-'+project.version+'.voidrelease'));
const releaseVersion=basename(bundle).match(/^VoidBrowser-(\d+\.\d+\.\d+)\.voidrelease$/)?.[1];
assert.ok(releaseVersion);
const androidBundle=join(dirname(bundle),'VoidBrowser-Android-'+releaseVersion+'.voidrelease');
const hasAndroid=await access(androidBundle).then(()=>true,()=>false);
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
  await copyFile(bundle,join(publicFolder,'releases',basename(bundle)));
  if (hasAndroid) await copyFile(androidBundle,join(publicFolder,'releases',basename(androidBundle)));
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
  assert.ok(csrf,diagnostics);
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
  const mobile=(action,options={})=>fetch(origin+'account-api.php?platform=android&action='+action,options);
  const mobileLogin=await mobile('login',json(username,password));
  assert.equal(mobileLogin.status,200);
  const mobileSession=await mobileLogin.json();
  const mobileAuth={Authorization:'Bearer '+mobileSession.token};
  const authenticatedJSON=(headers,body)=>({method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await mobile('tabs-list',{headers:authorization})).status,401);
  const video='https://www.youtube.com/watch?v=aqz-KE-bpKQ';
  assert.equal((await api('tabs-send',authenticatedJSON(authorization,{url:video,title:'Test',seconds:173}))).status,200);
  assert.equal((await api('tabs-list',{headers:authorization})).status,200);
  assert.deepEqual((await (await api('tabs-list',{headers:authorization})).json()).tabs,[]);
  const inbox=(await (await mobile('tabs-list',{headers:mobileAuth})).json()).tabs;
  assert.equal(inbox.length,1);
  assert.equal(inbox[0].seconds,173);
  assert.equal(inbox[0].url,video);
  const second=await api('register',json('other_'+randomBytes(8).toString('hex'),password));
  assert.equal(second.status,201);
  const stranger={Authorization:'Bearer '+(await second.json()).token};
  assert.equal((await api('tabs-ack',authenticatedJSON(stranger,{id:inbox[0].id}))).status,200);
  assert.equal((await (await mobile('tabs-list',{headers:mobileAuth})).json()).tabs.length,1);
  assert.equal((await mobile('tabs-ack',authenticatedJSON(mobileAuth,{id:inbox[0].id}))).status,200);
  assert.deepEqual((await (await mobile('tabs-list',{headers:mobileAuth})).json()).tabs,[]);
  assert.equal((await mobile('tabs-send',authenticatedJSON(mobileAuth,{url:'https://example.test/',title:'Android',seconds:400}))).status,200);
  const desktopInbox=(await (await api('tabs-list',{headers:authorization})).json()).tabs;
  assert.equal(desktopInbox[0].title,'Android');
  assert.equal(desktopInbox[0].seconds,null);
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
  assert.equal(manifest.release.version,releaseVersion);
  const file=await fetch(origin+'release.php?download='+releaseVersion,{headers:{Range:'bytes=0-1'}});
  assert.equal(file.status,206);
  assert.equal(Buffer.from(await file.arrayBuffer()).toString('ascii'),'MZ');
  if(hasAndroid){
    const mobileManifest=await (await fetch(origin+'android-release.php')).json();
    assert.equal(mobileManifest.release.version,releaseVersion);
    const apk=await fetch(origin+'android-release.php?download='+releaseVersion,{headers:{Range:'bytes=0-1'}});
    assert.equal(apk.status,206);
    assert.equal(apk.headers.get('Content-Type'),'application/vnd.android.package-archive');
    assert.equal(Buffer.from(await apk.arrayBuffer()).toString('ascii'),'PK');
    console.log('PASS independent signed Android channel and APK download');
  }
  console.log('PASS PHP portal, signed release manifest and ranged installer download');
  console.log('PASS shared Void Account registration, desktop session, website login, CSRF check and token revocation');
  console.log('PASS phone and PC exchange tabs, retain YouTube time and acknowledge received tabs');
} finally {
  if (phpServer&&phpServer.exitCode===null&&phpServer.pid) {
    const exited=once(phpServer,'exit');
    phpServer.kill();
    await exited;
  }
  await rm(work,{recursive:true,force:true});
}
