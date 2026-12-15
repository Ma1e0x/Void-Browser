import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const shortcuts = [
  { title: 'YouTube', url: 'https://www.youtube.com/', icon: 'youtube' },
  { title: 'Discord', url: 'https://discord.com/app', icon: 'discord' },
  { title: 'Twitch', url: 'https://www.twitch.tv/', icon: 'twitch' },
  { title: 'Steam', url: 'https://store.steampowered.com/', icon: 'steam' }
];
export const engines = {
  DuckDuckGo: 'https://duckduckgo.com/?q=',
  Google: 'https://www.google.com/search?q=',
  Bing: 'https://www.bing.com/search?q=',
  Brave: 'https://search.brave.com/search?q='
};
export const baseTheme = {
  background:'#08080C', surface:'#12121A', accent:'#8B5CF6', glow:'#A855F7',
  text:'#F4F4F5', secondary:'#91919F', active:'#211833', inactive:'#12121A',
  address:'#12121A', sidebar:'#0D0D14', button:'#191524', radius:12, scale:100,
  animation:180, font:'Segoe UI', rgb:false, wallpaper:'', gradient:true
};
export const presets = {
  'Original Void': baseTheme,
  Crimson: { ...baseTheme, accent:'#F05A69', glow:'#FA5267', active:'#35171D' },
  Arctic: { ...baseTheme, background:'#EAF3FA', surface:'#FFFFFF', accent:'#174F9E', glow:'#3783DA', text:'#102541', secondary:'#475B74', active:'#D7E8FC', inactive:'#FFFFFF', address:'#F1F7FE', sidebar:'#E4EFFA', button:'#DCE9F9' },
  Cyberpunk: { ...baseTheme, background:'#100824', accent:'#46E0FD', glow:'#A855F7', rgb:true },
  AMOLED: { ...baseTheme, background:'#000000', surface:'#000000', sidebar:'#000000', address:'#000000', inactive:'#000000', gradient:false },
  'Phantom Glass': { ...baseTheme, surface:'#151022', accent:'#B19AFB', glow:'#9370EC' },
  Emerald: { ...baseTheme, background:'#070D0C', surface:'#101D19', accent:'#51DCA6', glow:'#2AE9AA', active:'#14372C' },
  Minimal: { ...baseTheme, background:'#141414', surface:'#202020', accent:'#D0D0D0', glow:'#AAAAAA', active:'#303030', gradient:false, animation:0 }
};
export const widgetTypes = ['clock','analog','weather','forecast','calendar','notes','tasks','bookmarks','history','resources','connection','timer','stopwatch','calculator','countdown','shield','media','gaming','battery','usage'];
export const defaults = {
  language:'pl', engine:'DuckDuckGo', vertical:false, restore:true, sidebar:true,
  theme:baseTheme, themes:{}, profile:'BALANCED', sleepMinutes:20, reduced:false,
  glass:'Solid', blur:18, opacity:78, saturation:120, tint:'#12121A', glassAreas:['chrome','side','panel','home','widgets','toast'],
  night:'off', nightFrom:'21:00', nightTo:'07:00', brightness:92, contrast:88, nightSaturation:80, temperature:15, nightExceptions:[],
  shield:true, exceptions:[], httpsOnly:false, askDownload:true,
  city:null, widgets:[], notes:'', tasks:[], countdown:'', shortcuts,
  onboarding:false
};
const color = /^#[\da-f]{6}$/i;
const picture = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const safeText = (value: unknown, length = 200) => typeof value === 'string' ? value.trim().slice(0,length) : '';
export const inRange = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
export function webURL(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 16384) return null;
  try {
    const url = new URL(raw);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch { return null; }
}
export function navigation(raw: unknown, engine: keyof typeof engines) {
  const query = safeText(raw, 4096);
  if (!query) return null;
  if (/^(?:localhost|(?:[\w-]+\.)+[\w-]+|\[[a-f\d:]+\])(?::\d+)?(?:[/?#]|$)/i.test(query) && !/\s/.test(query)) return webURL('https://' + query)?.href ?? null;
  if (/^[a-z][a-z\d+.-]*:/i.test(query)) return webURL(query)?.href ?? null;
  return engines[engine] + encodeURIComponent(query);
}
export function theme(value: any) {
  const result = { ...baseTheme };
  if (!value || typeof value !== 'object') return result;
  for (const [k,v] of Object.entries(baseTheme)) {
    if (typeof v === 'string' && color.test(v) && typeof value[k] === 'string' && color.test(value[k])) result[k] = value[k];
  }
  result.radius = inRange(value.radius,0,32,result.radius);
  result.scale = inRange(value.scale,85,130,result.scale);
  result.animation = inRange(value.animation,0,600,result.animation);
  if (['Segoe UI','Bahnschrift','Arial','Consolas','Georgia'].includes(value.font)) result.font=value.font;
  if (typeof value.wallpaper === 'string' && value.wallpaper.length < 5_000_000 && picture.test(value.wallpaper)) result.wallpaper=value.wallpaper;
  for (const key of ['rgb','gradient']) if (typeof value[key] === 'boolean') result[key]=value[key];
  return result;
}
export function setting(key: string, value: any) {
  switch (key) {
    case 'language': return ['pl','en'].includes(value) ? value : undefined;
    case 'engine': return Object.hasOwn(engines,value) ? value : undefined;
    case 'vertical': case 'restore': case 'sidebar': case 'reduced': case 'shield':
    case 'httpsOnly': case 'askDownload': case 'onboarding': return typeof value === 'boolean' ? value : undefined;
    case 'glass': return ['Glass','Frosted','Mica','Solid','Performance'].includes(value) ? value : undefined;
    case 'profile': return ['ECO','BALANCED','GAMING','CUSTOM'].includes(value) ? value : undefined;
    case 'night': return ['off','on','system','schedule'].includes(value) ? value : undefined;
    case 'nightFrom': case 'nightTo': return typeof value === 'string' && clock.test(value) ? value : undefined;
    case 'tint': return typeof value === 'string' && color.test(value) ? value : undefined;
    case 'sleepMinutes': return inRange(value,2,240,20);
    case 'blur': return inRange(value,0,32,18);
    case 'opacity': return inRange(value,45,100,78);
    case 'saturation': return inRange(value,50,175,120);
    case 'brightness': case 'contrast': case 'nightSaturation': case 'temperature': return inRange(value,0,150,defaults[key]);
    case 'theme': return theme(value);
    case 'themes': return value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).slice(0,30).map(([name,item])=>[safeText(name,40),theme(item)]).filter(([name])=>name && !['__proto__','constructor','prototype'].includes(String(name))))
      : undefined;
    case 'exceptions': case 'nightExceptions': return Array.isArray(value)
      ? [...new Set(value.slice(0,500).map(item=>safeText(item,253).toLowerCase()).filter(item=>/^[\w.-]+$/.test(item)))] : undefined;
    case 'glassAreas': return Array.isArray(value) ? value.filter(item=>defaults.glassAreas.includes(item)).slice(0,6) : undefined;
    case 'notes': return typeof value === 'string' ? value.slice(0,20000) : undefined;
    case 'tasks': return Array.isArray(value) ? value.slice(0,100).map(task=>({ text:safeText(task?.text,400), done:task?.done===true })).filter(task=>task.text) : undefined;
    case 'countdown': return typeof value === 'string' && /^(?:\d{4}-\d{2}-\d{2})?$/.test(value) ? value : undefined;
    case 'widgets': return Array.isArray(value) ? value.slice(0,20).filter(item=>widgetTypes.includes(item?.type)).map(item=>({
      type:item.type, size:inRange(item.size,1,3,1), opacity:inRange(item.opacity,45,100,90),
      blur:inRange(item.blur,0,24,0), color:typeof item.color==='string' && color.test(item.color) ? item.color : ''
    })) : undefined;
    case 'shortcuts': return Array.isArray(value) ? value.slice(0,16).flatMap(item=>{
      const url=webURL(item?.url);
      return url && safeText(item?.title,50) ? [{ title:safeText(item.title,50), url:url.href, icon:['youtube','discord','twitch','steam'].includes(item.icon)?item.icon:'globe' }] : [];
    }) : undefined;
    case 'city': return value===null ? null : value && typeof value.latitude==='number' && Math.abs(value.latitude)<=90
      && typeof value.longitude==='number' && Math.abs(value.longitude)<=180 && safeText(value.name,120)
      ? { name:safeText(value.name,120), latitude:value.latitude, longitude:value.longitude } : undefined;
    default: return undefined;
  }
}
export function cleanSettings(source: any) {
  const result = structuredClone(defaults);
  for (const key of Object.keys(defaults)) {
    const valid = setting(key,source?.[key]);
    if (source?.[key] !== undefined && valid !== undefined) result[key]=valid;
  }
  return result;
}
export function readJSON(path: string, fallback: any) {
  try { return JSON.parse(readFileSync(path,'utf8')); } catch { return fallback; }
}
export function writeJSON(path: string, value: any) {
  mkdirSync(dirname(path),{recursive:true});
  const temp=path+'.tmp';
  writeFileSync(temp, JSON.stringify(value), { mode:0o600 });
  renameSync(temp,path);
}
