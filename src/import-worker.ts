import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';
import { copyFile, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Bookmark, BrowserSource, MigrationData } from './migration.ts';
import { containsPath, MAX_BOOKMARKS, MAX_HISTORY, sanitizeBookmark, sanitizeVisit, sourceFile } from './migration.ts';
import { safeText } from './model.ts';

type Categories={bookmarks:boolean;history:boolean};
const MAX_DATABASE=512*1024*1024;
const MAX_JSON=20*1024*1024;

async function sqliteSnapshot<T>(path:string,name:string, read:(db:DatabaseSync)=>T,scratch?:string) {
  const temp=await realpath(scratch||tmpdir());
  const work=await mkdtemp(join(temp,'void-import-'));
  try {
    const snapshot=join(work,name);
    const states=()=>Promise.all([sourceFile(path,name),sourceFile(path,name+'-wal')]);
    const fingerprint=(files:Awaited<ReturnType<typeof states>>)=>JSON.stringify(files.map(file=>file&&[file.info.size,file.info.mtimeMs,file.info.ino]));
    let copied=false;
    for (let attempt=0;attempt<3;attempt++) {
      const files=await states();
      if (!files[0] || files.some(file=>file && file.info.size>MAX_DATABASE)) throw new Error('Unsupported database');
      await copyFile(files[0].path,snapshot);
      if (files[1]) await copyFile(files[1].path,snapshot+'-wal');
      else await rm(snapshot+'-wal',{force:true});
      if (fingerprint(files)===fingerprint(await states())) {copied=true;break;}
    }
    if (!copied) throw Object.assign(new Error('Browser data changed while being copied'),{code:'EBUSY'});
    const db=new DatabaseSync(snapshot,{readOnly:true,enableForeignKeyConstraints:false,allowExtension:false,defensive:true});
    try {db.exec('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON');return read(db);}
    finally {db.close();}
  } finally {if (containsPath(temp,work) && work!==temp) await rm(work,{recursive:true,force:true});}
}
async function chromiumBookmarks(path:string) {
  const file=await sourceFile(path,'Bookmarks');
  if (!file || file.info.size>MAX_JSON) throw new Error('Unsupported bookmarks');
  const data=JSON.parse(await readFile(file.path,'utf8'));
  const roots=data?.roots;
  if (!roots || typeof roots!=='object' || Array.isArray(roots)) throw new Error('Unknown bookmarks format');
  const output:Bookmark[]=[];
  const descend=(nodes:unknown,folder:string,depth:number)=>{
    if (!Array.isArray(nodes)||depth>=45) return;
    for (const node of nodes) {
      if (output.length>=MAX_BOOKMARKS) break;
      if (node?.type==='folder') descend(node.children,[folder,safeText(node.name,70)].filter(Boolean).join(' / '),depth+1);
      if (node?.type==='url') {
        const item=sanitizeBookmark(node.url,node.name,folder);
        if (item) output.push(item);
      }
    }
  };
  for (const root of Object.values(roots)) descend((root as any)?.children,safeText((root as any)?.name,70),0);
  return output;
}
function firefoxBookmarks(db:DatabaseSync) {
  const folders=db.prepare('SELECT id, parent, title, guid FROM moz_bookmarks WHERE type = 2 LIMIT 40000').all();
  const parents=new Map(folders.map(item=>[item.id,item]));
  const rows=db.prepare(`SELECT b.title AS title, b.parent AS parent, p.url, p.title AS fallback
    FROM moz_bookmarks b JOIN moz_places p ON b.fk = p.id WHERE b.type = 1 ORDER BY b.parent, b.position LIMIT 6000`).all();
  return rows.flatMap(row=>{
    const parts:string[]=[];
    let folder=parents.get(row.parent);
    for (let depth=0;folder && depth<45;depth++) {
      if (folder.guid==='tags________') return [];
      const name=safeText(folder.title,70);
      if (name && folder.guid!=='root________') parts.unshift(name);
      folder=parents.get(folder.parent);
    }
    const item=sanitizeBookmark(row.url,row.title||row.fallback,parts.join(' / '));
    return item?[item]:[];
  }).slice(0,MAX_BOOKMARKS);
}
function history(db:DatabaseSync,firefox:boolean) {
  const sql=firefox
    ? 'SELECT url, title, last_visit_date AS time FROM moz_places WHERE visit_count > 0 AND hidden = 0 AND last_visit_date > 0 ORDER BY last_visit_date DESC LIMIT ?'
    : 'SELECT url, title, last_visit_time AS time FROM urls WHERE visit_count > 0 AND hidden = 0 ORDER BY last_visit_time DESC LIMIT ?';
  const query=db.prepare(sql);
  query.setReadBigInts(true);
  return query.all(MAX_HISTORY*2).flatMap(row=>{
    const time=Number(row.time)/1000-(firefox?0:11644473600000);
    const item=sanitizeVisit(row.url,row.title,Math.floor(time));
    return item?[item]:[];
  }).slice(0,MAX_HISTORY);
}
export async function readBrowser(source:BrowserSource, categories:Categories,scratch?:string):Promise<MigrationData> {
  const data:MigrationData={bookmarks:[],history:[],issues:{}};
  const current=await realpath(source.path);
  if (!containsPath(source.path,current)) throw new Error('Source changed');
  const read=async (category:keyof Categories,operation:()=>Promise<any[]>)=>{
    if (!categories[category]) return;
    try {data[category]=await operation();}
    catch(error) {
      data.issues[category]=['EBUSY','EACCES','EPERM','ERR_SQLITE_BUSY','ERR_SQLITE_LOCKED'].includes(error?.code)||[5,6].includes(error?.errcode)?'busy':'unreadable';
    }
  };
  if (source.kind==='firefox') {
    if (!categories.bookmarks && !categories.history) return data;
    let database;
    try {
      database=await sqliteSnapshot(current,'places.sqlite',db=>{
        const result:MigrationData={bookmarks:[],history:[],issues:{}};
        if (categories.bookmarks) {
          try {result.bookmarks=firefoxBookmarks(db);} catch {result.issues.bookmarks='unreadable';}
        }
        if (categories.history) {
          try {result.history=history(db,true);} catch {result.issues.history='unreadable';}
        }
        return result;
      },scratch);
    } catch(error) {
      await read('bookmarks',()=>Promise.reject(error));
      await read('history',()=>Promise.reject(error));
      return data;
    }
    return database;
  }
  await read('bookmarks',()=>chromiumBookmarks(current));
  await read('history',()=>sqliteSnapshot(current,'History',db=>history(db,false),scratch));
  return data;
}

if (parentPort) {
  readBrowser(workerData.source,workerData.categories,workerData.scratch).then(data=>parentPort?.postMessage(data),()=>parentPort?.postMessage(null));
}
