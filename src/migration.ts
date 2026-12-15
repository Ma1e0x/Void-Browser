import { randomUUID } from 'node:crypto';
import { readdir, realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, sep } from 'node:path';
import { safeText, webURL } from './model.ts';

export type BrowserSource = {id:string; browser:string; profile:string; path:string; kind:'chromium'|'firefox'; bookmarks:boolean; history:boolean};
export type Bookmark = {url:string; title:string; folder:string};
export type Visit = {url:string; title:string; time:number};
export type MigrationData = {bookmarks:Bookmark[]; history:Visit[]; issues:Partial<Record<'bookmarks'|'history','busy'|'unreadable'>>};
export const MAX_BOOKMARKS=4000;
export const MAX_HISTORY=700;
export const containsPath=(root:string,path:string)=>{
  const suffix=relative(root,path);
  return !isAbsolute(suffix) && suffix!=='..' && !suffix.startsWith('..'+sep);
};
export async function sourceFile(root:string,name:string) {
  try {
    const path=await realpath(join(root,name));
    if (!containsPath(root,path)) return null;
    const info=await stat(path);
    return info.isFile()?{path,info}:null;
  } catch (error) {
    if (error?.code==='ENOENT'||error?.code==='ENOTDIR') return null;
    throw error;
  }
}
const present=async (root:string,name:string)=>Boolean(await sourceFile(root,name).catch(()=>null));
export async function inspectProfile(path:string,browser:string,profile:string,kind:BrowserSource['kind']):Promise<BrowserSource|null> {
  const places=kind==='firefox' && await present(path,'places.sqlite');
  const [bookmarks,history]=kind==='firefox'?[places,places]:await Promise.all([present(path,'Bookmarks'),present(path,'History')]);
  return bookmarks||history?{id:randomUUID(),browser,profile,path,kind,bookmarks,history}:null;
}
const roots=[
  ['local','Google Chrome','Google/Chrome/User Data'],['local','Microsoft Edge','Microsoft/Edge/User Data'],
  ['local','Brave','BraveSoftware/Brave-Browser/User Data'],['local','Chromium','Chromium/User Data'],
  ['local','Thorium','Thorium/User Data'],['local','Vivaldi','Vivaldi/User Data'],
  ['roaming','Opera','Opera Software/Opera Stable'],['roaming','Opera GX','Opera Software/Opera GX Stable'],
  ['roaming','Mozilla Firefox','Mozilla/Firefox/Profiles']
] as const;
export async function detectBrowsers(local:string|undefined,roaming:string|undefined):Promise<BrowserSource[]> {
  const groups=await Promise.all(roots.map(async ([area,browser,tail])=>{
    const home=area==='local'?local:roaming;
    if (!home || !isAbsolute(home)) return [];
    try {
      const base=await realpath(home);
      const root=await realpath(join(base,tail));
      if (!containsPath(base,root)) return [];
      const files=await readdir(root,{withFileTypes:true});
      const firefox=browser==='Mozilla Firefox';
      const folders=files.filter(item=>item.isDirectory() && (firefox || /^(?:Default|Profile \d+)$/i.test(item.name)));
      const candidates=[...(firefox?[]:[root]),...folders.slice(0,40).map(item=>join(root,item.name))];
      return (await Promise.all(candidates.map(async path=>{
        const canonical=await realpath(path).catch(()=>null);
        if (!canonical || !containsPath(root,canonical)) return null;
        const profile=path===root?'Default':basename(path);
        return inspectProfile(canonical,browser,profile,firefox?'firefox':'chromium');
      }))).filter((item):item is BrowserSource=>item!==null);
    } catch {return [];}
  }));
  const unique=new Map<string,BrowserSource>();
  for (const source of groups.flat()) if (!unique.has(source.path.toLowerCase())) unique.set(source.path.toLowerCase(),source);
  return [...unique.values()];
}
export function sanitizeBookmark(url:unknown,title:unknown,folder:unknown):Bookmark|null {
  const parsed=webURL(url);
  return parsed?{url:parsed.href,title:safeText(title,150)||parsed.hostname,folder:safeText(folder,100)}:null;
}
export function sanitizeVisit(url:unknown,title:unknown,time:number):Visit|null {
  const parsed=webURL(url);
  if (!parsed || !Number.isFinite(time) || time<=0 || time>Date.now()+86400000) return null;
  return {url:parsed.href,title:safeText(title,200)||parsed.hostname,time};
}
export function mergeMigration(existingBookmarks: Array<Bookmark&{id:string}>,existingHistory: Visit[],incoming:MigrationData) {
  const bookmarks=[...existingBookmarks];
  const key=(item:Bookmark)=>JSON.stringify([item.url,item.folder||'']);
  const bookmarkKeys=new Set(existingBookmarks.map(key));
  let newBookmarks=0;
  for (const item of incoming.bookmarks) {
    if (bookmarks.length>=MAX_BOOKMARKS) break;
    const identity=key(item);
    if (bookmarkKeys.has(identity)) continue;
    bookmarkKeys.add(identity);
    bookmarks.push({...item,id:randomUUID()});
    newBookmarks++;
  }
  const current=new Map(existingHistory.map(item=>[item.url,item]));
  const visits=new Map(current);
  for (const item of incoming.history) {
    if ((visits.get(item.url)?.time??0)<item.time) visits.set(item.url,item);
  }
  const history=[...visits.values()].sort((a,b)=>b.time-a.time).slice(0,MAX_HISTORY);
  const saved=new Set(history.map(item=>item.url));
  let newHistory=0, updatedHistory=0;
  for (const item of history) {
    const prior=current.get(item.url);
    if (!prior) newHistory++;
    else if (item.time>prior.time) updatedHistory++;
  }
  const historyTrimmed=[...current.keys()].filter(url=>!saved.has(url)).length;
  return {bookmarks,history,newBookmarks,newHistory,updatedHistory,historyTrimmed};
}
