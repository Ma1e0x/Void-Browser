import { app, net } from 'electron';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { readJSON, webURL, writeJSON } from './model';

const maxSize=320*1024*1024;
const config=()=>readJSON(join(app.getAppPath(),'assets','update.json'),{});
const version=/^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const newer=(candidate: string,current: string)=>{
  const c=candidate.split('.').map(Number), v=current.split('.').map(Number);
  const index=c.findIndex((part,i)=>part!==v[i]);
  return index>=0 && c[index]>v[index];
};
type Release={version:string; url:string; sha256:string; bytes:number};
type Manifest={release:Release;signature:string};
let verified: Manifest|null=null;
let checking:Promise<any>|null=null;
const cache=()=>join(app.getPath('userData'),'updates');
const pending=()=>join(cache(),'pending.json');
const installer=(version:string)=>join(cache(),'VoidBrowser-'+version+'-Setup.exe');
const installed=()=>app.isPackaged&&process.platform==='win32'&&existsSync(join(dirname(process.execPath),'void-installed.marker'));
let currentState: {state:string;version?:string}={state:'idle'};
function channel() {
  const settings=config(),url=webURL(settings.manifest);
  if (url?.protocol!=='https:' || typeof settings.publicKey!=='string' || settings.publicKey.length>1000) return null;
  try {
    const key=createPublicKey(settings.publicKey);
    return key.asymmetricKeyType==='ed25519'?{url,key}:null;
  } catch {return null;}
}
function validateManifest(payload:any) {
  const source=channel();
  if (!source) return null;
  const release=payload?.release as Release;
  const url=webURL(release?.url);
  if (!release || typeof release.version!=='string' || !version.test(release.version) ||
      url?.origin!==source.url.origin || url?.pathname!==source.url.pathname ||
      url.search!==('?download='+release.version) || url.hash ||
      !/^[a-f\d]{64}$/.test(release.sha256) ||
      !Number.isSafeInteger(release.bytes) || release.bytes<10000 || release.bytes>maxSize ||
      typeof payload.signature!=='string' || !/^[a-z\d+/]{86}==$/i.test(payload.signature)) return null;
  const signed=JSON.stringify([release.version,release.url,release.sha256,release.bytes]);
  return verify(null,Buffer.from(signed),source.key,Buffer.from(payload.signature,'base64'))?{release,signature:payload.signature} as Manifest:null;
}
async function checkChannel() {
  const source=channel();
  verified=null;
  if (!source) return {state:'unconfigured'};
  try {
    const result=await net.fetch(source.url.href,{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
    if (!result.ok || !result.body) return {state:'error'};
    const reader=result.body.getReader(), chunks=[];
    let total=0;
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      total+=value.byteLength;
      if (total>16384) {await reader.cancel();return {state:'error'};}
      chunks.push(value);
    }
    const manifest=validateManifest(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (!manifest) return {state:'error'};
    if (!newer(manifest.release.version,app.getVersion())) return {state:'current'};
    verified=manifest;
    return {state:'available',version:manifest.release.version};
  } catch {return {state:'error'};}
}
async function downloadVerified(path:string,manifest:Manifest|null) {
  const release=manifest?.release;
  if (!release) return false;
  const temp=path+'.'+randomUUID()+'.partial';
  try {
    const response=await net.fetch(release.url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(180000)});
    if (!response.ok || !response.body) return false;
    const hash=createHash('sha256');
    let total=0;
    const digest=new Transform({
      transform(chunk,_encoding,callback) {
        total+=chunk.length;
        if (total>release.bytes) {callback(new Error('Update size mismatch'));return;}
        hash.update(chunk);
        callback(null,chunk);
      }
    });
    await pipeline(Readable.fromWeb(response.body),digest,createWriteStream(temp,{flags:'wx',mode:0o600}));
    if (total!==release.bytes || hash.digest('hex')!==release.sha256) return false;
    await rename(temp,path);
    return true;
  } catch {return false;}
  finally {await rm(temp,{force:true}).catch(()=>{});}
}
export function updateStatus() {return currentState;}
export async function downloadUpdate(path:string) {return downloadVerified(path,verified);}
export function checkUpdate() {
  if (!checking) checking=prepareUpdate().finally(()=>{checking=null;});
  return checking;
}
async function prepareUpdate() {
  const status=await checkChannel();
  currentState=status;
  const manifest=verified;
  if (status.state!=='available'||!manifest||!installed()) return status;
  const version=manifest.release.version;
  const prior=readJSON(pending(),null);
  if (prior?.manifest?.release?.version===version && await matchesInstaller(installer(version),manifest.release)) {
    return currentState={state:'ready',version};
  }
  currentState={state:'downloading',version};
  try {
    await mkdir(cache(),{recursive:true});
    if (!await downloadVerified(installer(version),manifest)) return currentState={state:'error'};
    writeJSON(pending(),{manifest,lastAttempt:0});
    return currentState={state:'ready',version};
  } catch {return currentState={state:'error'};}
}
async function matchesInstaller(path:string,release:Release) {
  try {
    if ((await stat(path)).size!==release.bytes) return false;
    const hash=createHash('sha256');
    for await(const chunk of createReadStream(path)) hash.update(chunk);
    return hash.digest('hex')===release.sha256;
  } catch {return false;}
}
export async function installPreparedUpdate(allowRetry=false) {
  if (!installed()) return false;
  const stored=readJSON(pending(),null);
  const manifest=validateManifest(stored?.manifest);
  if (!manifest) return false;
  const release=manifest.release,file=installer(release.version);
  if (!newer(release.version,app.getVersion())) {
    await rm(file,{force:true}).catch(()=>{});
    await rm(pending(),{force:true}).catch(()=>{});
    return false;
  }
  if (!allowRetry && typeof stored.lastAttempt==='number' && Date.now()-stored.lastAttempt<24*3600000) return false;
  if (!await matchesInstaller(file,release)) return false;
  try {
    writeJSON(pending(),{manifest,lastAttempt:Date.now()});
    const child=spawn(file,['/S','--updated','--force-run'],{
      detached:true,stdio:'ignore',windowsHide:true
    });
    await new Promise<void>((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
    child.unref();
    return true;
  } catch {return false;}
}
