import { app, net, nativeTheme, powerMonitor } from 'electron';
import { FiltersEngine, Request } from '@ghostery/adblocker';
import { cpus, freemem, totalmem } from 'node:os';
import { join } from 'node:path';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { safeText, webURL } from './model';

const sources = ['https://easylist.to/easylist/easylist.txt','https://easylist.to/easylist/easyprivacy.txt'];
const filterPath = () => join(app.getPath('userData'), 'shield-filters.txt');
const parse = (input: string) => FiltersEngine.parse(input,{ loadCosmeticFilters:false });
export class Shield {
  engine: ReturnType<typeof parse> | undefined;
  count=0;
  status='loading';
  timer: ReturnType<typeof setTimeout>;
  busy=false;
  start() {
    try { if (existsSync(filterPath())) this.engine=parse(readFileSync(filterPath(),'utf8')); } catch { /* use bundled lists */ }
    if (!this.engine) {
      try {
        this.engine=parse(['easylist','easyprivacy'].map(name=>readFileSync(join(app.getAppPath(),'assets',name+'.txt'),'utf8')).join('\n'));
      } catch { this.status='unavailable'; return; }
    }
    this.status='ready';
  }
  allows(url: string, sourceUrl: string, type: any) {
    if (!this.engine || type==='mainFrame' || !webURL(url)) return true;
    try {
      const {match,redirect} = this.engine.match(Request.fromRawDetails({url,sourceUrl,type}));
      if (!match || redirect) return true;
      this.count++;
      return false;
    } catch { return true; }
  }
  async update() {
    if (this.busy) return false;
    this.busy=true;
    try {
      const texts=await Promise.all(sources.map(async url=>{
        const response=await net.fetch(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});
        if (!response.ok) throw new Error('Filter update');
        const text=await response.text();
        if (text.length<10000 || text.length>8_000_000 || !text.startsWith('[')) throw new Error('Invalid list');
        return text;
      }));
      const content=texts.join('\n');
      const next=parse(content);
      writeFileSync(filterPath()+'.tmp',content,{mode:0o600});
      renameSync(filterPath()+'.tmp',filterPath());
      this.engine=next;
      this.status='ready';
      return true;
    } catch { return false; }
    finally { this.busy=false; }
  }
}

const weatherCache=new Map<string,{time:number; data:any}>();
async function json(url: URL) {
  const response=await net.fetch(url.href,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('Open-Meteo');
  return response.json();
}
export async function cities(input: unknown, language: string) {
  const name=safeText(input,120);
  if (name.length<2) return [];
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search=new URLSearchParams({ name, count:'7', language, format:'json' }).toString();
  const {results=[]}=await json(url);
  return results.map(item=>({name:[item.name,item.admin1,item.country].filter(Boolean).join(', '),latitude:item.latitude,longitude:item.longitude}));
}
export async function forecast(city: any) {
  if (!city) return null;
  const key=city.latitude+','+city.longitude;
  const cached=weatherCache.get(key);
  if (cached && Date.now()-cached.time<15*60000) return cached.data;
  const url=new URL('https://api.open-meteo.com/v1/forecast');
  url.search=new URLSearchParams({
    latitude:String(city.latitude),longitude:String(city.longitude),
    current:'temperature_2m,weather_code',daily:'weather_code,temperature_2m_max,temperature_2m_min',
    timezone:'auto',forecast_days:'4'
  }).toString();
  const data=await json(url);
  if (weatherCache.size>=32) weatherCache.delete(weatherCache.keys().next().value);
  weatherCache.set(key,{time:Date.now(),data});
  return data;
}

let priorCPU = cpuTotals();
function cpuTotals() {
  return cpus().reduce((sum,cpu)=>({
    idle:sum.idle+cpu.times.idle,
    total:sum.total+Object.values(cpu.times).reduce((a,b)=>a+b,0)
  }),{idle:0,total:0});
}
let lastBattery = 0;
let battery: number | null = null;
let lastGPU=0;
let gpu: number|null=null;
let gpuSample: Promise<number|null>|null=null;
const windowsPowerShell=()=>join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
export function gpuUsage() {
  if (process.platform!=='win32' || Date.now()-lastGPU<10000) return Promise.resolve(gpu);
  if (gpuSample) return gpuSample;
  gpuSample=new Promise(resolve=>{
    const query='Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction Stop | Where-Object UtilizationPercentage -gt 0 | ForEach-Object { $_.Name + "|" + $_.UtilizationPercentage }';
    execFile(windowsPowerShell(),['-NoProfile','-NonInteractive','-Command',query],{windowsHide:true,timeout:6500},(error,stdout)=>{
      if (error) resolve(null);
      else {
        const totals=new Map<string,number>();
        for (const row of stdout.trim().split(/\r?\n/)) {
          const [instance,count]=row.split('|');
          const engine=instance.match(/^pid_\d+_(luid_.+)$/i)?.[1];
          if (engine && /^\d+$/.test(count)) totals.set(engine,(totals.get(engine)||0)+Number(count));
        }
        resolve(Math.min(100,Math.max(0,...totals.values())));
      }
    });
  }).then(value=>{gpu=value;lastGPU=Date.now();gpuSample=null;return gpu;});
  return gpuSample;
}
export function resources() {
  const now=cpuTotals();
  const elapsed=now.total-priorCPU.total;
  const cpu=elapsed>0?Math.round(100*(1-(now.idle-priorCPU.idle)/elapsed)):null;
  priorCPU=now;
  return {cpu,ram:Math.round((totalmem()-freemem())/1048576),total:Math.round(totalmem()/1048576),
    gpu:app.getGPUFeatureStatus(), metrics:app.getAppMetrics().map(value=>({
      pid:value.pid,cpu:value.cpu.percentCPUUsage,ram:Math.round(value.memory.workingSetSize/1024),type:value.type
    })),online:net.isOnline(),onBattery:powerMonitor.isOnBatteryPower()};
}
export async function batteryStatus() {
  if (process.platform==='win32' && Date.now()-lastBattery>60_000) {
    lastBattery=Date.now();
    battery=await new Promise(resolve=>execFile(windowsPowerShell(),
      ['-NoProfile','-NonInteractive','-Command','(Get-CimInstance Win32_Battery | Select-Object -First 1).EstimatedChargeRemaining'],
      {windowsHide:true,timeout:5500},(error,stdout)=>{
        const raw=stdout.trim();
        resolve(!error && /^\d{1,3}$/.test(raw) && Number(raw)<=100?Number(raw):null);
      }));
  }
  return {battery,onBattery:powerMonitor.isOnBatteryPower()};
}
export function nightActive(settings: any, hostname: string) {
  if (settings.nightExceptions.includes(hostname)) return false;
  if (settings.night==='on') return true;
  if (settings.night==='system') return nativeTheme.shouldUseDarkColors;
  if (settings.night!=='schedule') return false;
  const now=new Date();
  const time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
  const {nightFrom:from,nightTo:to}=settings;
  return from<to ? time>=from && time<to : time>=from || time<to;
}
export async function applyNight(tab: any, settings: any) {
  const wc=tab.view?.webContents;
  const url=webURL(tab.url);
  if (!wc || wc.isDestroyed() || !url) return;
  const epoch=tab.nightEpoch=(tab.nightEpoch||0)+1;
  if (tab.nightStyle) await wc.removeInsertedCSS(tab.nightStyle).catch(()=>{});
  tab.nightStyle='';
  if (!nightActive(settings,url.hostname)) return;
  try {
    const native=await wc.executeJavaScriptInIsolatedWorld(151,[{code:`(() => {
      const root = getComputedStyle(document.documentElement);
      if (window.matchMedia('(prefers-color-scheme: dark)').matches && root.colorScheme.includes('dark')) return true;
      const background = [document.body, document.documentElement].filter(Boolean).map(element =>
        getComputedStyle(element).backgroundColor.match(/[\\d.]+/g)?.map(Number)).find(rgb => rgb && rgb[3] !== 0);
      return !!background && background[0]*.2126 + background[1]*.7152 + background[2]*.0722 < 85;
    })()`}]);
    if (native || tab.nightEpoch!==epoch || wc.isDestroyed()) return;
    const light=Math.round(15*settings.brightness/100);
    const fg=Math.min(92,45+settings.contrast/2);
    const sat=Math.min(45,settings.nightSaturation/3);
    const hue=225-Math.min(settings.temperature,100)*1.7;
    const key=await wc.insertCSS(`
      :root { color-scheme: dark !important; scroll-behavior:auto; }
      html, body { background-color:hsl(${hue} ${sat}% ${light}%) !important; color:hsl(${hue} ${sat}% ${fg}%) !important; }
      :where(article, section, nav, main, header, footer, aside, dialog, table, pre, form, input, select, textarea, button) {
        background-color:hsl(${hue} ${sat}% ${Math.min(33,light+7)}%) !important;
        color:hsl(${hue} ${sat}% ${fg}%) !important;
      }
      :where(p, h1, h2, h3, h4, li, label) { color:inherit !important; }
      a { color:#b9a2ff !important; }
    `,{cssOrigin:'user'});
    if (tab.nightEpoch===epoch) tab.nightStyle=key;
    else await wc.removeInsertedCSS(key).catch(()=>{});
  } catch { /* document changed */ }
}
