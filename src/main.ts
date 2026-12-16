import { app, BrowserWindow, WebContentsView, protocol, session, net, ipcMain, dialog, clipboard, shell, nativeTheme } from 'electron';
import { randomUUID } from 'node:crypto';
import { join, basename, extname } from 'node:path';
import { existsSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { cleanSettings, defaults, inRange, navigation, presets, readJSON, safeText, setting, theme, webURL, writeJSON } from './model';
import { Shield, applyNight, batteryStatus, cities, forecast, gpuUsage, resources } from './services';
import { checkUpdate, downloadUpdate, installPreparedUpdate, updateStatus } from './updates';
import { accountSignIn, accountSignOut, accountStatus, accountTabs } from './account';
import { isYoutubeVideo, youtubeResume } from './tab-handoff';
import { inspectExtension } from './extensions';
import type { BrowserSource, MigrationData } from './migration';
import { containsPath, detectBrowsers, inspectProfile, MAX_HISTORY, mergeMigration } from './migration';
import { runSmoke } from './smoke';

const smoke=process.argv.includes('--void-smoke');
const live=smoke && process.argv.includes('--void-live');
const smokeArg=process.argv.find(arg=>arg.startsWith('--void-smoke-output='));
if (smoke) app.setPath('userData',join(tmpdir(),'void-smoke-'+randomUUID()));
app.setName('Void Browser');
app.enableSandbox();
app.setAppUserModelId('app.voidbrowser.desktop');
protocol.registerSchemesAsPrivileged([{scheme:'void-ui', privileges:{standard:true,secure:true,supportFetchAPI:true,codeCache:true}}]);
const uiOrigin='void-ui://browser';
const uiEntry=uiOrigin+'/index.html';
const preferences = {
  sandbox:true,contextIsolation:true,nodeIntegration:false,nodeIntegrationInSubFrames:false,
  nodeIntegrationInWorker:false,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,
  backgroundThrottling:true,navigateOnDragDrop:false,experimentalFeatures:false
};
const root=()=>app.getPath('userData');
const profilePath=(id: string)=>join(root(),'profiles',id+'.json');
const allowedPermissions=new Set(['media','notifications','geolocation','clipboard-read','fullscreen','pointerLock']);
const windows=new Map<number,Workspace>();
const partitions=new Map<any,Workspace>();
const shield=new Shield();
const reservedDownloads=new Set<string>();
const emptyData=()=>({settings:cleanSettings(null),bookmarks:[],history:[],tabs:[],permissions:{},downloads:[],extensionPaths:[],usage:0});
let names: Array<{id:string; name:string}> = [];
let currentProfile = 'default';
let uiSession: Electron.Session;
let closingForQuit=false;

function localPaths(url: string) {
  const parsed=new URL(url);
  if (parsed.host!=='browser' || parsed.search || parsed.hash) return null;
  const files={
    '/index.html':'ui/index.html','/app.js':'ui/app.js','/locale.js':'ui/locale.js',
    '/panels.js':'ui/panels.js','/widgets.js':'ui/widgets.js','/icons.js':'ui/icons.js','/setup.js':'ui/setup.js','/style.css':'ui/style.css',
    '/logo.svg':'assets/logo.svg'
  };
  return Object.hasOwn(files,parsed.pathname) ? join(app.getAppPath(),files[parsed.pathname]) : null;
}
function configureUI() {
  uiSession=session.fromPartition('void-ui');
  uiSession.setPermissionCheckHandler(()=>false);
  uiSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  uiSession.protocol.handle('void-ui',request=>{
    const path=localPaths(request.url);
    if (!path || request.method!=='GET') return new Response(null,{status:404});
    return net.fetch(pathToFileURL(path).href);
  });
  uiSession.webRequest.onBeforeRequest((details,callback)=>callback({
    cancel:!details.url.startsWith(uiOrigin+'/') && !details.url.startsWith('data:image/')
  }));
}
function cleanProfiles(value: any) {
  const valid=Array.isArray(value)?value.filter(item=>item && /^[a-z0-9-]{1,60}$/.test(item.id) && typeof item.name==='string'):[];
  if (!valid.some(item=>item.id==='default')) valid.unshift({id:'default',name:'Void'});
  return valid.slice(0,20);
}
function saveProfiles() { writeJSON(join(root(),'profiles.json'),{names,currentProfile}); }
function tabRecord(url='',options: any={}) {
  return {id:randomUUID(),url,title:safeText(options.title),pinned:options.pinned===true,group:safeText(options.group,35),sleepAllowed:options.sleepAllowed===true,
    sleeping:options.sleeping===true,view:null,loading:false,muted:false,playing:false,mediaPermission:false,downloadLocks:0,lastUsed:Date.now(),blocked:0,error:'',zoom:1,nightStyle:''};
}
function showWorkspace(id: string, privateMode=false) {
  if (!privateMode) {
    const open=[...windows.values()].find(item=>!item.privateMode && item.id===id);
    if (open) { open.win.show(); open.win.focus(); return open; }
    currentProfile=id;
    saveProfiles();
  }
  return new Workspace(id,privateMode);
}
function normalizeSession(raw: any) {
  const data=emptyData();
  data.settings=cleanSettings(raw?.settings);
  for (const key of ['bookmarks','history','tabs','downloads']) if (Array.isArray(raw?.[key])) data[key]=raw[key];
  if (Array.isArray(raw?.extensionPaths)) data.extensionPaths=raw.extensionPaths.filter(path=>typeof path==='string').slice(0,12);
  if (raw?.permissions && typeof raw.permissions==='object') data.permissions=raw.permissions;
  data.usage=inRange(raw?.usage,0,Number.MAX_SAFE_INTEGER,0);
  return data;
}

class Workspace {
  id: string;
  privateMode: boolean;
  win: Electron.BrowserWindow;
  ses: Electron.Session;
  data: ReturnType<typeof emptyData>;
  tabs: ReturnType<typeof tabRecord>[]=[];
  closed: ReturnType<typeof tabRecord>[]=[];
  active='';
  overlay=false;
  full=false;
  layout={top:91,side:68};
  saveTimer: ReturnType<typeof setTimeout>;
  tick: ReturnType<typeof setInterval>;
  pendingPermission=false;
  downloads=new Map<string,Electron.DownloadItem>();
  openedAt=Date.now();
  lastUsage=Date.now();
  count=0;
  settingsRevision=0;
  lastSettingsSent=-1;
  extensionPaths=new Map<string,string>();
  stateTimer: ReturnType<typeof setTimeout>;
  activity = new Set<number>();
  nightSignature='';
  importSources=new Map<string,BrowserSource>();
  importGeneration=0;
  importInFlight=false;
  importWorker:Worker|null=null;
  pendingImport:{token:string;validUntil:number;data:MigrationData}|null=null;
  previewMaterial:string|null=null;
  constructor(id: string, privateMode: boolean) {
    this.id=id;
    this.privateMode=privateMode;
    const persisted=normalizeSession(readJSON(profilePath(id),null));
    this.data=privateMode?emptyData():persisted;
    if (privateMode) this.data.settings=structuredClone(persisted.settings);
    this.ses=session.fromPartition(privateMode?'void-private-'+randomUUID():'persist:void-web-'+id);
    this.win=new BrowserWindow({
      show:false,frame:false,width:1440,height:940,minWidth:750,minHeight:550,
      backgroundColor:'#00000000',icon:join(app.getAppPath(),'assets','icon.ico'),autoHideMenuBar:true,
      title:privateMode?'Void Browser — Private':'Void Browser',
      webPreferences:{...preferences,session:uiSession,preload:join(__dirname,'preload.cjs')}
    });
    windows.set(this.win.webContents.id,this);
    partitions.set(this.ses,this);
    this.configureSession();
    void this.restoreExtensions();
    const wc=this.win.webContents;
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    wc.on('will-navigate',event=>event.preventDefault());
    wc.on('will-redirect',event=>event.preventDefault());
    wc.on('will-attach-webview',event=>event.preventDefault());
    wc.on('before-input-event',(event,input)=>this.keys(event,input));
    this.win.on('resize',()=>this.place());
    this.win.on('maximize',()=>this.send());
    this.win.on('unmaximize',()=>this.send());
    this.win.on('blur',()=>this.recordUsage());
    this.win.on('focus',()=>{this.lastUsage=Date.now();this.send();});
    this.win.on('close',()=>{
      this.recordUsage(true);
      this.save(true);
      for (const tab of this.tabs) this.release(tab);
    });
    this.win.on('closed',()=>{
      clearInterval(this.tick);
      clearTimeout(this.stateTimer);
      windows.delete(wc.id);
      partitions.delete(this.ses);
      this.resetImport();
      if (this.privateMode) void this.ses.clearData().catch(()=>{});
    });
    const restored=this.data.settings.restore && !privateMode ? this.data.tabs.slice(0,100) : [];
    for (const record of restored) {
      if (!record.url || webURL(record.url)) this.tabs.push(tabRecord(record.url,{...record,sleeping:!!record.url}));
    }
    if (!this.tabs.length) this.tabs.push(tabRecord());
    this.select(this.tabs[Math.max(0,restored.findIndex(item=>item.active))]?.id || this.tabs[0].id);
    this.material();
    wc.once('did-finish-load',()=>{if (!this.win.isDestroyed() && !smoke) this.win.show();this.send();});
    this.win.loadURL(uiEntry).catch(error=>{if (!this.win.isDestroyed()) console.error('Void UI:',error);});
    this.tick=setInterval(()=>this.maintain(),15000);
  }
  get s() { return this.data.settings; }
  get tab() { return this.tabs.find(item=>item.id===this.active); }
  get contents() { return this.tab?.view?.webContents; }
  get polish() { return this.s.language==='pl'; }
  tr(pl: string,en: string) { return this.polish?pl:en; }
  recordUsage(force=false) {
    const now=Date.now();
    if (!this.privateMode && (force || this.win.isFocused())) this.data.usage+=Math.max(0,Math.min(20000,now-this.lastUsage));
    this.lastUsage=now;
  }
  save(sync=false) {
    if (this.privateMode) return;
    clearTimeout(this.saveTimer);
    const persist=()=>{
      this.data.tabs=this.tabs.map(tab=>({url:tab.url,title:tab.title,pinned:tab.pinned,group:tab.group,sleepAllowed:tab.sleepAllowed,active:this.active===tab.id}));
      try { writeJSON(profilePath(this.id),this.data);return true; }
      catch {if (!closingForQuit) this.ui('notice',this.tr('Nie udało się zapisać profilu','Could not save profile'));return false;}
    };
    if (sync) return persist();
    else this.saveTimer=setTimeout(persist,250);
  }
  resetImport() {
    this.importGeneration++;
    this.pendingImport=null;
    this.importSources.clear();
    if (this.importWorker) void this.importWorker.terminate().catch(()=>{});
    this.importWorker=null;
  }
  async listImports() {
    if (this.privateMode) return [];
    this.resetImport();
    const generation=this.importGeneration;
    const sources=await detectBrowsers(smoke?join(root(),'migration-fixtures','Local'):process.env.LOCALAPPDATA,
      smoke?join(root(),'migration-fixtures','Roaming'):process.env.APPDATA);
    if (generation!==this.importGeneration) return [];
    this.importSources=new Map(sources.map(source=>[source.id,source]));
    return sources.map(({id,browser,profile,bookmarks,history})=>({id,browser,profile,bookmarks,history}));
  }
  async pickImportFolder() {
    if (this.privateMode||this.importInFlight) return null;
    const generation=this.importGeneration;
    const result=await dialog.showOpenDialog(this.win,{title:this.tr('Wybierz folder profilu','Choose a profile folder'),properties:['openDirectory']});
    if (result.canceled||generation!==this.importGeneration) return null;
    const path=await realpath(result.filePaths[0]);
    const profile=basename(path);
    const source=await inspectProfile(path,'Mozilla Firefox',profile,'firefox') ||
      await inspectProfile(path,this.tr('Profil Chromium','Chromium profile'),profile,'chromium');
    if (!source || generation!==this.importGeneration) return null;
    const existing=[...this.importSources.values()].find(item=>item.path===source.path);
    const {id,browser,bookmarks,history}=existing||source;
    if (!existing) this.importSources.set(id,source);
    this.pendingImport=null;
    return {id,browser,profile,bookmarks,history};
  }
  async importPreview(value: any) {
    const source=this.importSources.get(safeText(value?.source,40));
    const categories={bookmarks:source?.bookmarks&&value.bookmarks===true,history:source?.history&&value.history===true};
    if (this.privateMode || !source || this.importInFlight || (!categories.bookmarks&&!categories.history)) return null;
    this.pendingImport=null;
    const generation=this.importGeneration;
    this.importInFlight=true;
    let data:MigrationData|null=null;
    let scratch:string|undefined,tempRoot:string|undefined,worker:Worker|undefined;
    try {
      tempRoot=await realpath(tmpdir());
      scratch=await mkdtemp(join(tempRoot,'void-migrate-'));
      if (generation!==this.importGeneration) return null;
      worker=this.importWorker=new Worker(join(__dirname,'import-worker.cjs'),{workerData:{source,categories,scratch}});
      data=await new Promise<MigrationData|null>(resolve=>{
        let timeout;
        const finish=(data:MigrationData|null)=>{clearTimeout(timeout);resolve(data);};
        worker.once('message',finish);
        worker.once('error',()=>finish(null));
        worker.once('exit',()=>finish(null));
        timeout=setTimeout(()=>finish(null),65000);
      });
    } finally {
      if (worker) await worker.terminate().catch(()=>{});
      if (scratch && tempRoot && containsPath(tempRoot,scratch) && scratch!==tempRoot) await rm(scratch,{recursive:true,force:true}).catch(()=>{});
      this.importWorker=null;
      this.importInFlight=false;
    }
    if (!data || generation!==this.importGeneration) return null;
    const {newBookmarks,newHistory,updatedHistory,historyTrimmed}=mergeMigration(this.data.bookmarks,this.data.history,data);
    const token=randomUUID();
    this.pendingImport={token,validUntil:Date.now()+5*60000,data};
    return {token,newBookmarks,newHistory,updatedHistory,historyTrimmed,issues:data.issues};
  }
  importCommit(token: unknown) {
    const pending=this.pendingImport;
    if (this.privateMode || !pending || token!==pending.token || pending.validUntil<Date.now()) return null;
    this.pendingImport=null;
    const previous={bookmarks:this.data.bookmarks,history:this.data.history};
    const merged=mergeMigration(previous.bookmarks,previous.history,pending.data);
    this.data.bookmarks=merged.bookmarks;
    this.data.history=merged.history;
    if (!this.save(true)) {
      Object.assign(this.data,previous);
      this.save();
      return null;
    }
    this.send();
    const {newBookmarks,newHistory,updatedHistory,historyTrimmed}=merged;
    return {newBookmarks,newHistory,updatedHistory,historyTrimmed};
  }
  state(includeSettings=true) {
    const wc=this.contents;
    const history=wc?.navigationHistory;
    return {
      ...(includeSettings?{settings:this.s,presets}:{}), privateMode:this.privateMode,id:this.id, profiles:names,active:this.active, full:this.full,
      tabs:this.tabs.map(({id,url,title,pinned,group,sleepAllowed,sleeping,loading,muted,playing,error,blocked,zoom})=>({id,url,title,pinned,group,sleepAllowed,sleeping,loading,muted,playing,error,blocked,zoom})),
      bookmarks:this.data.bookmarks,history:this.data.history.slice(0,150),
      downloads:this.data.downloads,permissions:this.data.permissions,
      canBack:!!history?.canGoBack(),canForward:!!history?.canGoForward(),
      maximized:this.win.isMaximized(),shieldStatus:shield.status,blocked:this.count,
      glassNative:process.platform==='win32' && Number(process.getSystemVersion().split('.')[2])>=22621,
      version:app.getVersion(), chromium:process.versions.chrome, electron:process.versions.electron, usage:this.data.usage
    };
  }
  send() {
    if (this.stateTimer || this.win.isDestroyed()) return;
    this.stateTimer=setTimeout(()=>{
      this.stateTimer=null;
      if (!this.win.isDestroyed()) {
        this.win.webContents.send('void:state',this.state(this.lastSettingsSent!==this.settingsRevision));
        this.lastSettingsSent=this.settingsRevision;
      }
    },35);
  }
  ui(event: string, value?: any) {
    if (!this.win.isDestroyed()) this.win.webContents.send('void:ui',event,value);
  }
  async restoreExtensions() {
    if (this.privateMode) return;
    for (const path of this.data.extensionPaths) {
      try {
        await inspectExtension(path);
        const ext=await this.ses.extensions.loadExtension(path,{allowFileAccess:false});
        this.extensionPaths.set(ext.id,path);
      } catch {}
    }
  }
  async installExtension() {
    if (this.privateMode || this.data.extensionPaths.length>=12) return false;
    const selection=await dialog.showOpenDialog(this.win,{title:this.tr('Wybierz folder z manifest.json','Select a folder containing manifest.json'),properties:['openDirectory']});
    if (selection.canceled) return false;
    const path=selection.filePaths[0];
    if (this.data.extensionPaths.includes(path)) return false;
    const {name,hosts}=await inspectExtension(path);
    const consent=await dialog.showMessageBox(this.win,{type:'question',title:name,
      message:this.tr('Wczytać lokalne rozszerzenie?','Load this local extension?'),
      detail:[path,...hosts.slice(0,8)].join('\n'),buttons:[this.tr('Anuluj','Cancel'),this.tr('Wczytaj','Load')],defaultId:0,cancelId:0,noLink:true});
    if (consent.response!==1) return false;
    await inspectExtension(path);
    const ext=await this.ses.extensions.loadExtension(path,{allowFileAccess:false});
    this.extensionPaths.set(ext.id,path);
    this.data.extensionPaths.push(path);this.save();
    return true;
  }
  configureSession() {
    if (this.ses.__voidConfigured) return;
    this.ses.__voidConfigured=true;
    const workspace=()=>partitions.get(this.ses);
    this.ses.setPermissionCheckHandler((wc,permission,origin,details)=>{
      const owner=workspace();
      const requesting=webURL(origin), current=webURL(wc?.getURL());
      if (!owner || !requesting || requesting.protocol!=='https:' || !current || requesting.origin!==current.origin || !allowedPermissions.has(permission)) return false;
      if (['fullscreen','pointerLock'].includes(permission)) return wc===owner.contents && details.isMainFrame!==false;
      const grant=owner.data.permissions[requesting.origin]?.[permission]==='allow' && details.isMainFrame!==false &&
        !(permission==='notifications' && owner.s.profile==='GAMING');
      if (grant && permission==='media') {
        const tab=owner.tabs.find(value=>value.view?.webContents===wc);
        if (tab) tab.mediaPermission=true;
      }
      return grant;
    });
    this.ses.setPermissionRequestHandler(async (wc,permission,callback,details)=>{
      const owner=workspace();
      const requesting=webURL(details.requestingUrl),current=webURL(wc?.getURL());
      if (!owner || wc!==owner.contents || !owner.win.isFocused() || details.isMainFrame===false ||
          !requesting || requesting.protocol!=='https:' || requesting.origin!==current?.origin || !allowedPermissions.has(permission) ||
          (permission==='notifications' && owner.s.profile==='GAMING')) { callback(false); return; }
      if (['fullscreen','pointerLock'].includes(permission)) { callback(true); return; }
      const saved=owner.data.permissions[requesting.origin]?.[permission];
      if (saved) {
        if (saved==='allow' && permission==='media' && owner.tab) owner.tab.mediaPermission=true;
        callback(saved==='allow'); return;
      }
      if (owner.pendingPermission) { callback(false); return; }
      owner.pendingPermission=true;
      let allow=false;
      try {
        const result=await dialog.showMessageBox(owner.win,{type:'question',
          title:owner.tr('Uprawnienie witryny','Site permission'), message:owner.tr('Prośba o dostęp','Permission request'),
          detail:requesting.origin+'\n'+permission,buttons:[owner.tr('Odmów','Deny'),owner.tr('Zezwól raz','Allow once')],defaultId:0,cancelId:0,noLink:true});
        allow=result.response===1 && owner.contents===wc && webURL(wc.getURL())?.origin===requesting.origin;
        if (allow && permission==='media' && owner.tab) owner.tab.mediaPermission=true;
      } catch {}
      finally {owner.pendingPermission=false;callback(allow);}
    });
    this.ses.webRequest.onBeforeRequest((details,callback)=>{
      const owner=workspace();
      if (!owner) { callback({}); return; }
      const url=webURL(details.url);
      if (details.resourceType==='mainFrame' && url?.protocol==='http:' && owner.s.httpsOnly) { callback({cancel:true});return; }
      const tab=owner.tabs.find(value=>value.view?.webContents.id===details.webContentsId);
      const source=webURL(details.referrer)?.href || tab?.url || details.url;
      const top=webURL(tab?.url)?.hostname;
      if (!owner.s.shield || !tab || owner.s.exceptions.includes(top) || shield.allows(details.url,source,details.resourceType)) { callback({});return; }
      owner.count++;tab.blocked++;
      callback({cancel:true});
      if (tab.id===owner.active) owner.send();
    });
    this.ses.on('will-download',(_event,item,wc)=>workspace()?.addDownload(item,wc));
  }
  addDownload(item: Electron.DownloadItem,wc: Electron.WebContents) {
    const tab=this.tabs.find(value=>value.view?.webContents===wc);
    if (tab) tab.downloadLocks++;
    const id=randomUUID();
    const raw=basename(item.getFilename()).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,170).replace(/[. ]+$/g,'') || 'download';
    const filename=/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(raw)?'_'+raw:raw;
    const entry={id,name:filename,state:'progressing',received:0,total:item.getTotalBytes(),path:'',paused:false};
    this.downloads.set(id,item);
    this.data.downloads.unshift(entry);
    this.data.downloads=this.data.downloads.filter((entry,index)=>index<100 || this.downloads.has(entry.id));
    if (smoke) item.setSavePath(join(root(),filename));
    else if (this.s.askDownload) item.setSaveDialogOptions({title:this.tr('Zapisz pobierany plik','Save download'),defaultPath:join(app.getPath('downloads'),filename)});
    let reserved='';
    if (!smoke && !this.s.askDownload) {
      const downloads=app.getPath('downloads'), ext=extname(filename), stem=basename(filename,ext);
      reserved=join(downloads,filename);
      while (reservedDownloads.has(reserved.toLowerCase()) || existsSync(reserved)) reserved=join(downloads,stem+' '+randomUUID().slice(0,8)+ext);
      reservedDownloads.add(reserved.toLowerCase());
      item.setSavePath(reserved);
    }
    item.on('updated',(_event,status)=>{
      Object.assign(entry,{state:status,received:item.getReceivedBytes(),total:item.getTotalBytes(),paused:item.isPaused()});
      this.send();
    });
    item.once('done',(_event,status)=>{
      Object.assign(entry,{state:status,path:status==='completed'?item.getSavePath():'',received:item.getReceivedBytes(),paused:false});
      if (tab) tab.downloadLocks--;
      if (reserved) reservedDownloads.delete(reserved.toLowerCase());
      this.downloads.delete(id);
      this.save();this.send();
    });
    this.send();
  }
  material() {
    const supported=process.platform==='win32' && Number(process.getSystemVersion().split('.')[2])>=22621;
    if (!supported) return;
    const active=this.s.profile!=='GAMING' && this.s.profile!=='ECO';
    const glass=this.previewMaterial||this.s.glass;
    const material=active && glass==='Mica'?'mica':active && ['Glass','Frosted'].includes(glass)?'acrylic':'none';
    this.win.setBackgroundMaterial(material);
  }
  maintain() {
    if (this.win.isDestroyed()) return;
    this.recordUsage();
    if (this.win.isFocused() && !this.privateMode && Date.now()-this.openedAt>30_000) this.save();
    const delay = this.s.profile==='ECO'?5:this.s.profile==='GAMING'?6:this.s.profile==='CUSTOM'?this.s.sleepMinutes:25;
    for (const tab of this.tabs) {
      if (tab.id!==this.active && tab.sleepAllowed && Date.now()-tab.lastUsed>delay*60000) this.sleep(tab);
    }
    const now=new Date();
    const signature=[this.s.night,now.getHours(),now.getMinutes(),nativeTheme.shouldUseDarkColors].join('/');
    if (signature!==this.nightSignature && ['system','schedule'].includes(this.s.night)) {
      this.nightSignature=signature;
      this.refreshNight();
    }
  }
  refreshNight() { for (const tab of this.tabs) if (tab.view) void applyNight(tab,this.s); }
  sleep(tab: ReturnType<typeof tabRecord>) {
    const wc=tab.view?.webContents;
    if (!wc || tab.id===this.active || tab.loading || tab.playing || wc.isCurrentlyAudible() || tab.mediaPermission || tab.downloadLocks || tab.pinned || !webURL(tab.url)) return false;
    tab.sleeping=true;
    this.release(tab);
    this.send();
    return true;
  }
  release(tab: ReturnType<typeof tabRecord>) {
    const view=tab.view;
    if (!view) return;
    tab.view=null;
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(view);
    if (!view.webContents.isDestroyed()) view.webContents.close();
  }
  place() {
    if (this.win.isDestroyed()) return;
    const [width,height]=this.win.getContentSize();
    for (const tab of this.tabs) {
      const view=tab.view;
      if (!view) continue;
      const visible=tab.id===this.active && !this.overlay && !tab.error;
      view.setVisible(visible);
      if (visible) {
        const x=this.full?0:this.layout.side, y=this.full?0:this.layout.top;
        view.setBounds({x,y,width:Math.max(1,width-x),height:Math.max(1,height-y)});
      }
    }
  }
  open(url='',options: any={}) {
    if (this.tabs.length>=100) return null;
    const tab=tabRecord(url,options);
    this.tabs.push(tab);
    if (!options.background) this.select(tab.id);
    else tab.sleeping=!!url;
    this.save();this.send();
    return tab;
  }
  select(id: string) {
    const next=this.tabs.find(item=>item.id===id);
    if (!next) return;
    const old=this.tab;
    if (old && old!==next) old.lastUsed=Date.now();
    this.active=id;
    next.lastUsed=Date.now();
    if (!next.view && next.url && !next.error) this.load(next,next.url);
    this.place();this.save();this.send();
  }
  close(id: string) {
    const index=this.tabs.findIndex(tab=>tab.id===id);
    if (index<0) return;
    const tab=this.tabs[index];
    if (tab.downloadLocks) { this.ui('notice',this.tr('Ta karta nadal pobiera plik','This tab has an active download'));return; }
    this.closed.unshift(tab);this.closed=this.closed.slice(0,30);
    this.release(tab);this.tabs.splice(index,1);
    if (!this.tabs.length) this.open();
    else if (this.active===id) this.select(this.tabs[Math.min(index,this.tabs.length-1)].id);
    this.save();this.send();
  }
  reopen() {
    const old=this.closed.shift();
    if (old) this.open(old.url,old);
  }
  move(id: string, before: string) {
    const from=this.tabs.findIndex(tab=>tab.id===id);
    if (from<0 || before===id) return;
    const [tab]=this.tabs.splice(from,1);
    const index=this.tabs.findIndex(value=>value.id===before);
    this.tabs.splice(index<0?this.tabs.length:index,0,tab);
    this.save();this.send();
  }
  navigate(input: unknown, newTab=false) {
    const url=navigation(input,this.s.engine);
    if (!url) { this.ui('notice',this.tr('Adres lub protokół jest niedozwolony','Address or protocol is blocked'));return; }
    const tab=newTab?this.open():this.tab;
    if (tab) this.load(tab,url);
  }
  home() {
    const tab=this.tab;
    if (!tab) return;
    if (tab.downloadLocks) {this.open();return;}
    this.release(tab);
    Object.assign(tab,{url:'',title:'',error:'',loading:false,playing:false,mediaPermission:false,blocked:0});
    this.place();this.save();this.send();
  }
  makeView(tab: ReturnType<typeof tabRecord>) {
    const view=new WebContentsView({webPreferences:{...preferences,session:this.ses,plugins:true}});
    view.setVisible(false);
    view.setBackgroundColor(this.s.theme.background);
    tab.view=view;
    this.win.contentView.addChildView(view);
    const wc=view.webContents;
    wc.setAudioMuted(tab.muted);
    wc.setWindowOpenHandler(details=>{
      const url=webURL(details.url);
      if (url && tab.id===this.active && this.tabs.length<100) {
        setImmediate(()=>{if (!this.win.isDestroyed()) this.open(url.href,{background:details.disposition==='background-tab'});});
      }
      return {action:'deny'};
    });
    const guard=(event: any,details?: any)=>{
      const url=webURL(event.url || details?.url || details);
      if (!url || (this.s.httpsOnly && url.protocol!=='https:')) {
        event.preventDefault();
        if (event.isMainFrame!==false) this.ui('notice',this.tr('Nawigacja została zablokowana','Navigation was blocked'));
      }
    };
    wc.on('will-navigate',guard);
    wc.on('will-redirect',(event,...args)=>{if (event.isMainFrame!==false) guard(event,args[0]);});
    wc.on('will-attach-webview',event=>event.preventDefault());
    wc.on('did-start-navigation',details=>{
      if (details.isMainFrame && !details.isSameDocument) {
        const url=webURL(details.url);
        if (url) {tab.url=url.href;tab.blocked=0;}
        tab.loading=true;tab.error='';
        this.place();this.send();
      }
    });
    wc.on('did-navigate',(_event,url)=>this.visited(tab,url));
    wc.on('did-navigate-in-page',(_event,url,isMainFrame)=>{if (isMainFrame) this.visited(tab,url);});
    wc.on('page-title-updated',(_event,title)=>{
      tab.title=safeText(title);
      if (!this.privateMode && this.data.history[0]?.url===tab.url) this.data.history[0].title=tab.title;
      this.send();this.save();
    });
    wc.on('did-stop-loading',()=>{tab.loading=false;this.send();});
    wc.on('did-fail-load',(_event,code,description,failed,main)=>{
      if (!main || code===-3 || !webURL(failed)) return;
      tab.error=description || String(code);tab.loading=false;
      this.place();this.send();
    });
    wc.on('dom-ready',()=>{tab.nightStyle='';void applyNight(tab,this.s);});
    wc.on('render-process-gone',()=>{
      tab.error=this.tr('Proces karty został zamknięty','Tab process closed');
      tab.loading=false;this.release(tab);this.send();
    });
    wc.on('media-started-playing',()=>{tab.playing=true;this.send();});
    wc.on('media-paused',()=>{tab.playing=wc.isCurrentlyAudible();this.send();});
    wc.on('enter-html-full-screen',()=>{
      if (tab.id!==this.active) return;
      this.full=true;this.win.setFullScreen(true);this.place();this.send();
    });
    wc.on('leave-html-full-screen',()=>this.leaveFull());
    wc.on('before-input-event',(event,input)=>this.keys(event,input));
    wc.on('found-in-page',(_event,result)=>{if (result.finalUpdate && tab.id===this.active) this.ui('find-result',{active:result.activeMatchOrdinal,count:result.matches});});
    wc.on('context-menu',(_event,info)=>{
      if (tab.id===this.active) this.ui('site-menu',{x:info.x+this.layout.side,y:info.y+this.layout.top,link:webURL(info.linkURL)?.href||'',selection:safeText(info.selectionText,4096),editable:info.isEditable});
    });
    return view;
  }
  load(tab: ReturnType<typeof tabRecord>, input: unknown) {
    const url=webURL(input);
    if (!url) return;
    if (this.s.httpsOnly && url.protocol==='http:') url.protocol='https:';
    tab.url=url.href;tab.error='';tab.sleeping=false;tab.loading=true;tab.lastUsed=Date.now();
    const wc=(tab.view||this.makeView(tab)).webContents;
    void wc.loadURL(url.href).catch(()=>{});
    this.place();this.send();this.save();
  }
  visited(tab: ReturnType<typeof tabRecord>, input: string) {
    const url=webURL(input);
    if (!url) return;
    tab.url=url.href;tab.error='';tab.sleeping=false;
    if (!this.privateMode) {
      this.data.history=[{url:tab.url,title:tab.title || url.hostname,time:Date.now()},
        ...this.data.history.filter(item=>item.url!==tab.url)].slice(0,MAX_HISTORY);
    }
    this.save();this.send();
  }
  leaveFull() {
    if (!this.full) return;
    this.full=false;this.win.setFullScreen(false);this.place();this.send();
  }
  zoom(change: number) {
    if (!this.tab || !this.contents) return;
    this.tab.zoom=change===0?1:Math.min(3,Math.max(.5,Math.round((this.tab.zoom+change)*10)/10));
    this.contents.setZoomFactor(this.tab.zoom);
    this.send();
  }
  keys(event: Electron.Event,input: Electron.Input) {
    if (input.type!=='keyDown') return;
    const key=input.key.toLowerCase(), ctrl=input.control||input.meta;
    let act: ()=>unknown;
    if (key==='escape' && this.full) act=()=>this.leaveFull();
    else if (key==='escape' && this.overlay) act=()=>this.ui('close-panel');
    else if (key==='f11') act=()=>{
      this.full=!this.full;this.win.setFullScreen(this.full);this.place();this.send();
    };
    else if (key==='f5' || (ctrl && key==='r')) act=()=>this.reload();
    else if (ctrl && key==='l') act=()=>this.ui('focus-address');
    else if (ctrl && input.shift && key==='u') act=()=>this.ui('panel','look');
    else if (ctrl && key==='t' && input.shift) act=()=>this.reopen();
    else if (ctrl && key==='t') act=()=>{this.open();this.ui('focus-address');};
    else if (ctrl && key==='w') act=()=>this.close(this.active);
    else if (ctrl && key==='n' && input.shift) act=()=>showWorkspace(this.id,true);
    else if (ctrl && key==='f') act=()=>this.ui('find');
    else if (ctrl && key==='d') act=()=>this.toggleBookmark();
    else if (ctrl && key==='j') act=()=>this.ui('panel','downloads');
    else if (ctrl && key==='h') act=()=>this.ui('panel','history');
    else if (ctrl && key==='p') act=()=>this.contents?.print();
    else if (ctrl && key==='tab') act=()=>{
      const index=this.tabs.findIndex(tab=>tab.id===this.active);
      this.select(this.tabs[(index+this.tabs.length+(input.shift?-1:1))%this.tabs.length].id);
    };
    else if (ctrl && /^[1-9]$/.test(key)) act=()=>this.select(this.tabs[Number(key)-1]?.id);
    else if (ctrl && ['+','=','-','0'].includes(key)) act=()=>this.zoom(key==='0'?0:key==='-'?-.1:.1);
    else if (input.alt && key==='arrowleft') act=()=>this.contents?.navigationHistory.goBack();
    else if (input.alt && key==='arrowright') act=()=>this.contents?.navigationHistory.goForward();
    else if (['mediaplaypause','mediastop','medianexttrack','mediaprevioustrack'].includes(key) && !this.contents) act=()=>void this.media(key==='mediastop'?'pause':'toggle');
    if (act) {event.preventDefault();act();}
  }
  reload() {
    const tab=this.tab;
    if (!tab?.url) return;
    if (!this.contents || tab.error) this.load(tab,tab.url);
    else if (tab.loading) this.contents.stop();
    else this.contents.reload();
  }
  toggleBookmark() {
    const t=this.tab, url=webURL(t?.url);
    if (!url || this.privateMode) return false;
    const existing=this.data.bookmarks.findIndex(item=>item.url===url.href);
    if (existing>=0) this.data.bookmarks.splice(existing,1);
    else this.data.bookmarks.unshift({id:randomUUID(),title:t.title||url.hostname,url:url.href,folder:''});
    this.save();this.send();return existing<0;
  }
  async media(command: string) {
    const target=this.tabs.find(tab=>tab.playing && tab.view) || (this.tab?.view?this.tab:null);
    const wc=target?.view?.webContents;
    if (!wc) return false;
    if (command==='mute') {target.muted=!target.muted;wc.setAudioMuted(target.muted);this.send();return true;}
    const scripts={
      toggle:`const element=media.find(item=>!item.paused)||media[0]; if(!element) return false; if(element.paused) await element.play(); else element.pause(); return true;`,
      pause:`media.forEach(item=>item.pause()); return !!media.length;`,
      pip:`if (document.pictureInPictureElement) {await document.exitPictureInPicture();return true;} const video=media.find(item=>item.tagName==='VIDEO' && item.readyState>0); if (!video || !document.pictureInPictureEnabled) return false; await video.requestPictureInPicture();return true;`
    };
    if (!Object.hasOwn(scripts,command)) return false;
    try { return await wc.executeJavaScriptInIsolatedWorld(151,[{code:`(async()=>{const media=[...document.querySelectorAll('video,audio')];${scripts[command]}})()`}],command==='pip'); }
    catch { return false; }
  }
}

const escapeHTML=(value: string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const unescapeHTML=(value: string)=>value.replace(/&(amp|lt|gt|quot|#39);/g,(_match,key)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"}[key]));
async function bookmarks(owner: Workspace, mode: string) {
  if (owner.privateMode) return false;
  if (mode==='export') {
    const result=await dialog.showSaveDialog(owner.win,{defaultPath:'void-bookmarks.html',filters:[{name:'Bookmarks HTML',extensions:['html']}]});
    if (result.canceled) return false;
    const groups=new Map<string,any[]>();
    for (const item of owner.data.bookmarks) {
      if (!groups.has(item.folder)) groups.set(item.folder,[]);
      groups.get(item.folder).push(item);
    }
    const link=(item: any)=>'<DT><A HREF="'+escapeHTML(item.url)+'">'+escapeHTML(item.title)+'</A>';
    const output=[...groups].map(([group,items])=>group?'<DT><H3>'+escapeHTML(group)+'</H3>\n<DL><p>\n'+items.map(link).join('\n')+'\n</DL><p>':items.map(link).join('\n'));
    await writeFile(result.filePath,'<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Void Browser</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n'+output.join('\n')+'\n</DL><p>');
    return true;
  }
  const result=await dialog.showOpenDialog(owner.win,{properties:['openFile'],filters:[{name:'Bookmarks HTML',extensions:['html','htm']}]});
  if (result.canceled) return false;
  const input=(await import('node:fs/promises'));
  if ((await input.stat(result.filePaths[0])).size>8_000_000) return false;
  const text=await readFile(result.filePaths[0],'utf8');
  const folderStack: string[]=[];
  let folder='';
  let count=0;
  const pattern=/<h3\b[^>]*>([^<]{0,300})<\/h3>|<dl\b[^>]*>|<\/dl\s*>|<a\b[^>]*\bhref\s*=\s*(?:"([^"]{1,4096})"|'([^']{1,4096})')[^>]*>([^<]{0,500})<\/a>/gi;
  for (const match of text.matchAll(pattern)) {
    if (match[1]) {folder=safeText(unescapeHTML(match[1]),80);continue;}
    if (/^<dl/i.test(match[0])) {folderStack.push(folder);folder='';continue;}
    if (/^<\/dl/i.test(match[0])) {folderStack.pop();continue;}
    const url=webURL(unescapeHTML(match[2]||match[3]));
    if (!url || owner.data.bookmarks.some(item=>item.url===url.href)) continue;
    owner.data.bookmarks.push({id:randomUUID(),title:safeText(unescapeHTML(match[4]),150)||url.hostname,url:url.href,folder:folderStack.filter(Boolean).join(' / ').slice(0,100)});
    if (++count>=3000 || owner.data.bookmarks.length>=4000) break;
  }
  owner.save();owner.send();
  return count;
}

async function request(owner: Workspace, action: string, value: any) {
  const tab=owner.tab, wc=owner.contents;
  switch (action) {
    case 'state': return owner.state();
    case 'navigate': owner.navigate(value?.text,value?.newTab===true);return;
    case 'home': owner.home();return;
    case 'new': owner.open();return;
    case 'select': owner.select(safeText(value,40));return;
    case 'close': owner.close(safeText(value,40));return;
    case 'move': owner.move(safeText(value?.id,40),safeText(value?.before,40));return;
    case 'reopen': owner.reopen();return;
    case 'pin': case 'group': case 'sleep-allow': case 'sleep': {
      const target=owner.tabs.find(item=>item.id===safeText(value?.id,40));
      if (!target) return false;
      if (action==='sleep') return owner.sleep(target);
      if (action==='pin') target.pinned=!target.pinned;
      if (action==='sleep-allow') target.sleepAllowed=!target.sleepAllowed;
      if (action==='group') target.group=safeText(value.group,35);
      owner.save();owner.send();return true;
    }
    case 'back': wc?.navigationHistory.goBack();return;
    case 'forward': wc?.navigationHistory.goForward();return;
    case 'reload': owner.reload();return;
    case 'layout':
      owner.layout={top:inRange(value?.top,45,190,91),side:inRange(value?.side,0,410,68)};owner.place();return;
    case 'overlay': owner.overlay=value===true;owner.place();return;
    case 'look-preview':
      owner.previewMaterial=setting('glass',value)||null;
      owner.material();return true;
    case 'look-save': {
      if (!value || typeof value!=='object') return false;
      const previous=owner.s;
      const next={...previous,theme:{...previous.theme}};
      for (const key of ['glass','blur','opacity','saturation','tint','glassAreas','sidebar','vertical','reduced']) {
        if (Object.hasOwn(value,key)) {
          const valid=setting(key,value[key]);
          if (valid!==undefined) next[key]=valid;
        }
      }
      if (value.theme && typeof value.theme==='object') {
        for (const key of ['accent','glow','radius','scale']) if (Object.hasOwn(value.theme,key)) next.theme[key]=value.theme[key];
        next.theme=theme(next.theme);
      }
      owner.data.settings=next;
      if (!owner.privateMode && !owner.save(true)) {owner.data.settings=previous;owner.save();return false;}
      owner.previewMaterial=null;owner.settingsRevision++;
      owner.material();owner.send();
      return next;
    }
    case 'import-sources': return owner.listImports();
    case 'import-folder': return owner.pickImportFolder();
    case 'import-preview': return owner.importPreview(value);
    case 'import-save': return owner.importCommit(value);
    case 'import-reset': owner.resetImport();return;
    case 'history-list': {
      if (owner.privateMode) return [];
      return owner.data.history.slice(0,MAX_HISTORY);
    }
    case 'window':
      if (value==='minimize') owner.win.minimize();
      if (value==='maximize') owner.win.isMaximized()?owner.win.unmaximize():owner.win.maximize();
      if (value==='close') owner.win.close();
      if (value==='fullscreen') {owner.full=!owner.full;owner.win.setFullScreen(owner.full);owner.place();owner.send();}
      return;
    case 'setting': {
      if (typeof value?.key!=='string') return false;
      const validated=setting(value.key,value.value);
      if (validated===undefined || !Object.hasOwn(defaults,value.key)) return false;
      owner.s[value.key]=validated;
      owner.settingsRevision++;
      if (['profile','glass'].includes(value.key)) owner.material();
      if (/^(night|brightness|contrast|temperature)/.test(value.key)) owner.refreshNight();
      owner.save();owner.send();return true;
    }
    case 'validate-theme': return theme(value);
    case 'export-theme': {
      const output=await dialog.showSaveDialog(owner.win,{defaultPath:'void-theme.json',filters:[{name:'Void theme',extensions:['json']}]});
      if (output.canceled) return false;
      await writeFile(output.filePath,JSON.stringify({name:'Void theme',theme:theme(value)},null,2));
      return true;
    }
    case 'private': showWorkspace(owner.id,true);return;
    case 'profile': if (names.some(item=>item.id===value)) showWorkspace(value);return;
    case 'profile-create': {
      const name=safeText(value,35);
      if (!name || names.length>=20 || owner.privateMode) return false;
      const id=randomUUID();
      names.push({id,name});saveProfiles();
      showWorkspace(id);
      for (const window of windows.values()) window.send();
      return true;
    }
    case 'bookmark': return owner.toggleBookmark();
    case 'bookmark-edit': {
      if (owner.privateMode) return false;
      const item=owner.data.bookmarks.find(item=>item.id===safeText(value?.id,40));
      if (!item) return false;
      if (value.remove===true) owner.data.bookmarks=owner.data.bookmarks.filter(bookmark=>bookmark!==item);
      else { item.title=safeText(value.title,150)||item.title;item.folder=safeText(value.folder,100); }
      owner.save();owner.send();return true;
    }
    case 'bookmark-file': if (['import','export'].includes(value)) return bookmarks(owner,value);return false;
    case 'clear-history': owner.data.history=[];owner.save();owner.send();return true;
    case 'clear-web': await owner.ses.clearData();await owner.ses.clearCache();owner.data.permissions={};owner.save();owner.send();return true;
    case 'shield-update': {const result=await shield.update();owner.send();return result;}
    case 'shield-site': case 'night-site': {
      const host=webURL(tab?.url)?.hostname;
      if (!host) return false;
      const list=action==='shield-site'?owner.s.exceptions:owner.s.nightExceptions;
      const index=list.indexOf(host);
      if (index<0 && list.length<500) list.push(host);
      else if (index>=0) list.splice(index,1);
      owner.settingsRevision++;
      if (action==='night-site') owner.refreshNight();
      else owner.reload();
      owner.save();owner.send();return index<0;
    }
    case 'permission': {
      const origin=webURL(value?.origin);
      if (origin?.protocol!=='https:' || !allowedPermissions.has(value?.permission) || !['allow','deny','ask'].includes(value?.status)) return false;
      if (value.status==='ask') {
        delete owner.data.permissions[origin.origin]?.[value.permission];
        if (!Object.keys(owner.data.permissions[origin.origin]||{}).length) delete owner.data.permissions[origin.origin];
      } else {
        owner.data.permissions[origin.origin]??={};
        owner.data.permissions[origin.origin][value.permission]=value.status;
      }
      owner.save();owner.send();return true;
    }
    case 'download': {
      const id=safeText(value?.id,40);
      const item=owner.downloads.get(id);
      if (item && value.command==='pause') item.pause();
      if (item && value.command==='resume' && item.canResume()) item.resume();
      if (item && value.command==='cancel') item.cancel();
      if (value.command==='reveal') {
        const path=owner.data.downloads.find(entry=>entry.id===id && entry.state==='completed')?.path;
        if (path) shell.showItemInFolder(path);
      }
      if (value.command==='remove' && !item) owner.data.downloads=owner.data.downloads.filter(entry=>entry.id!==id);
      owner.send();owner.save();return true;
    }
    case 'find':
      if (wc) {
        const text=safeText(value?.text,400);
        if (text) wc.findInPage(text,{forward:value.reverse!==true,findNext:value.next===true});
        else wc.stopFindInPage('clearSelection');
      }
      return;
    case 'zoom': if (value===0 || value===.1 || value===-.1) owner.zoom(value);return;
    case 'print': wc?.print();return;
    case 'page-edit':
      if (value==='copy') wc?.copy();
      if (value==='paste') wc?.paste();
      if (value==='cut') wc?.cut();
      if (value==='select-all') wc?.selectAll();
      return;
    case 'copy': clipboard.writeText(safeText(value,4096));return;
    case 'cities': return cities(value,owner.s.language);
    case 'forecast': return forecast(owner.s.city);
    case 'resources': {
      const result=resources();
      const usage=await gpuUsage();
      return {...result,gpuUsage:usage,tabs:owner.tabs.map(item=>({id:item.id,title:item.title,url:item.url,pid:item.view?.webContents.getOSProcessId()||null,playing:item.playing,sleeping:item.sleeping}))};
    }
    case 'battery': return batteryStatus();
    case 'media': return owner.media(safeText(value,15));
    case 'extensions': return owner.ses.extensions.getAllExtensions().map(({id,name,version})=>({id,name,version}));
    case 'extension-install': return owner.installExtension();
    case 'extension-remove': {
      const path=owner.extensionPaths.get(value);
      if (path && /^[a-p]{32}$/.test(value)) {
        owner.ses.extensions.removeExtension(value);
        owner.extensionPaths.delete(value);
        owner.data.extensionPaths=owner.data.extensionPaths.filter(item=>item!==path);
        owner.save();
      }
      return true;
    }
    case 'account-status': return owner.privateMode?{signedIn:false,error:'private'}:accountStatus(owner.id);
    case 'account-auth': return owner.privateMode?{signedIn:false,error:'private'}:accountSignIn(owner.id,value?.action,value);
    case 'account-logout': return owner.privateMode?{signedIn:false,error:'private'}:accountSignOut(owner.id);
    case 'tabs-list':
      return owner.privateMode?{error:'private'}:accountTabs(owner.id,'tabs-list');
    case 'tabs-send': {
      if (owner.privateMode) return {error:'private'};
      const current=webURL(wc?.getURL());
      if (!current) return {error:'invalid_tab'};
      let seconds=null;
      if (isYoutubeVideo(current.href)) {
        const time=await wc.executeJavaScriptInIsolatedWorld(151,[{
          code:"(()=>{const video=document.querySelector('video.html5-main-video')||document.querySelector('video');return video&&video.readyState>0&&Number.isFinite(video.duration)?Math.floor(video.currentTime):null;})()"
        }]).catch(()=>null);
        if (wc.isDestroyed() || wc.getURL()!==current.href || owner.contents!==wc) return {error:'invalid_tab'};
        if (Number.isInteger(time)&&time>=0&&time<=604800) seconds=time;
      }
      const title=Array.from(safeText(tab?.title,140)).slice(0,49).join('');
      const sent=await accountTabs(owner.id,'tabs-send',{url:current.href,title,seconds});
      return {...sent,seconds};
    }
    case 'tabs-open': {
      if (owner.privateMode || typeof value!=='string' || !/^[a-f0-9]{32}$/.test(value)) return {error:'invalid_tab'};
      const result=await accountTabs(owner.id,'tabs-list');
      const incoming=result.tabs?.find(item=>item.id===value);
      const address=youtubeResume(incoming?.url,incoming?.seconds);
      if (!address) return {error:result.error||'invalid_tab'};
      if (!owner.open(address)) return {error:'tab_limit'};
      await accountTabs(owner.id,'tabs-ack',{id:value});
      return {ok:true};
    }
    case 'update-status': return updateStatus();
    case 'update-check': return checkUpdate();
    case 'update-install': {
      if ([...windows.values()].some(window=>window.downloads.size>0)) return false;
      const started=await installPreparedUpdate(true);
      if (started) setImmediate(()=>app.quit());
      return started;
    }
    case 'update-save': {
      const output=await dialog.showSaveDialog(owner.win,{defaultPath:'VoidBrowser-Setup.exe',filters:[{name:'Windows executable',extensions:['exe']}]});
      if (output.canceled) return false;
      return downloadUpdate(output.filePath);
    }
    default: throw new Error('Unsupported request');
  }
}

ipcMain.handle('void:request',(event,action,value)=>{
  const owner=windows.get(event.sender.id);
  if (!owner || event.sender!==owner.win.webContents || event.senderFrame!==event.sender.mainFrame || event.senderFrame?.url!==uiEntry ||
      typeof action!=='string' || action.length>40) throw new Error('Unexpected request');
  return request(owner,action,value);
});

app.on('before-quit',()=>{closingForQuit=true;});
app.on('window-all-closed',()=>app.quit());
app.on('certificate-error',(event,_contents,_url,_error,_certificate,callback)=>{
  event.preventDefault();callback(false);
});
if (!smoke && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{
    const owner=showWorkspace(currentProfile);
    if (owner.win.isMinimized()) owner.win.restore();
  });
  app.whenReady().then(async()=>{
    if (!smoke && await installPreparedUpdate()) {app.quit();return;}
    const stored=readJSON(join(root(),'profiles.json'),{});
    names=cleanProfiles(stored.names);
    if (names.some(item=>item.id===stored.currentProfile)) currentProfile=stored.currentProfile;
    configureUI();
    const owner=showWorkspace(currentProfile);
    shield.start();
    owner.send();
    if (smoke) await runSmoke(owner,{request,shield,showWorkspace,live,output:smokeArg?.slice('--void-smoke-output='.length)});
    else {
      const check=async()=>{
        const status=await checkUpdate();
        if (status.state==='ready') for (const window of windows.values()) window.ui('update-ready',status);
      };
      setTimeout(()=>void check(),90000).unref();
      setInterval(()=>void check(),6*3600000).unref();
    }
  }).catch(error=>{console.error(error);app.exit(1);});
}
