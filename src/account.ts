import { app, net, safeStorage } from 'electron';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readJSON, writeJSON } from './model';

const endpoint='https://bened.pl/Void-Browser/account-api.php';
const usernamePattern=/^[a-zA-Z0-9._-]{3,30}$/;
const tokenPattern=/^[a-f0-9]{64}$/;
const memory=new Map<string,string>();
const inFlight=new Set<string>();
const file=(profile:string)=>join(app.getPath('userData'),'account-sessions',profile+'.json');
const empty=(error:string)=>({signedIn:false,error});
const secureStorage=async()=>await safeStorage.isAsyncEncryptionAvailable() &&
  !(process.platform==='linux' && safeStorage.getSelectedStorageBackend?.()==='basic_text');

async function request(action:string,{token,body}: {token?:string;body?:Record<string,unknown>}={}) {
  const headers:Record<string,string>={Accept:'application/json'};
  if (token) headers.Authorization='Bearer '+token;
  if (body) headers['Content-Type']='application/json';
  try {
    const url=new URL(endpoint);url.searchParams.set('action',action);
    const reply=await net.fetch(url.href,{method:['me','tabs-list'].includes(action)?'GET':'POST',headers,body:body?JSON.stringify(body):undefined,
      redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});
    if (!reply.body) return {error:'service_unavailable',status:reply.status};
    const reader=reply.body.getReader(), chunks=[];
    let bytes=0;
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      bytes+=value.length;
      if (bytes>(action==='tabs-list'?48_000:8192)) {await reader.cancel();return {error:'service_unavailable',status:reply.status};}
      chunks.push(value);
    }
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!reply.ok) return {error:typeof data?.error==='string'?data.error:'service_unavailable',status:reply.status};
    if (action.startsWith('tabs-')) return {tabs:Array.isArray(data.tabs)?data.tabs:undefined,ok:data.ok===true,status:reply.status};
    if (action==='logout') return {status:reply.status};
    if (!usernamePattern.test(data?.account?.username||'')) return {error:'service_unavailable',status:reply.status};
    return {account:data.account,token:typeof data.token==='string'&&tokenPattern.test(data.token)?data.token:undefined,status:reply.status};
  } catch {return {error:'service_unavailable',status:0};}
}
export async function accountTabs(profile:string,action:'tabs-list'|'tabs-send'|'tabs-ack',body?:Record<string,unknown>) {
  const token=await getToken(profile);
  if (!token) return {error:'not_signed_in'};
  const reply=await request(action,{token,body});
  if (reply.status===401 && memory.get(profile)===token) await forget(profile);
  return {error:reply.error,tabs:reply.tabs,ok:reply.ok};
}
async function store(profile:string,token:string) {
  memory.set(profile,token);
  try {
    if (!await secureStorage()) return;
    const envelope=await safeStorage.encryptStringAsync(token);
    writeJSON(file(profile),{envelope:envelope.toString('base64')});
  } catch { /* the session remains available until this process exits */ }
}
async function getToken(profile:string) {
  if (memory.has(profile)) return memory.get(profile);
  const saved=readJSON(file(profile),null);
  if (!saved || typeof saved.envelope!=='string' || saved.envelope.length>10000) return;
  try {
    if (!await secureStorage()) return;
    const {decryptedString}=await safeStorage.decryptStringAsync(Buffer.from(saved.envelope,'base64'));
    if (tokenPattern.test(decryptedString)) memory.set(profile,decryptedString);
    return memory.get(profile);
  } catch {return undefined;}
}
async function forget(profile:string) {
  memory.delete(profile);
  await rm(file(profile),{force:true});
}
export async function accountStatus(profile:string) {
  const token=await getToken(profile);
  if (!token) return {signedIn:false};
  const reply=await request('me',{token});
  if (reply.status===401) {
    if (memory.get(profile)===token) await forget(profile);
    return {signedIn:false};
  }
  return reply.account?{signedIn:true,username:reply.account.username}:empty(reply.error||'service_unavailable');
}
export async function accountSignIn(profile:string,action:string,value:any) {
  if (inFlight.has(profile)) return empty('busy');
  const username=typeof value?.username==='string'?value.username.trim():'';
  const password=typeof value?.password==='string'&&value.password.length<=72?value.password:'';
  if (!['login','register'].includes(action) || !usernamePattern.test(username) || Buffer.byteLength(password)>72 || password.includes('\0') ||
      [...password].length<(action==='register'?12:1)) return empty(action==='register'?'invalid_registration':'invalid_credentials');
  inFlight.add(profile);
  try {
    const reply=await request(action,{body:{username,password}});
    if (!reply.account||!reply.token) return empty(reply.error||'service_unavailable');
    const previous=await getToken(profile);
    if (previous) void request('logout',{token:previous});
    await forget(profile);
    await store(profile,reply.token);
    return {signedIn:true,username:reply.account.username};
  } finally {inFlight.delete(profile);}
}
export async function accountSignOut(profile:string) {
  if (inFlight.has(profile)) return empty('busy');
  inFlight.add(profile);
  try {
    const token=await getToken(profile);
    await forget(profile);
    if (token) await request('logout',{token});
    return {signedIn:false};
  } finally {inFlight.delete(profile);}
}
