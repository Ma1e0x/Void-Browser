import { webURL } from './model.ts';

function videoId(url:URL) {
  const host=url.hostname;
  let id='';
  if (host==='youtu.be') id=url.pathname.split('/')[1]||'';
  else if (['www.youtube.com','m.youtube.com','youtube.com'].includes(host)) {
    if (url.pathname==='/watch') id=url.searchParams.get('v')||'';
    else if (/^\/(shorts|live)\//.test(url.pathname)) id=url.pathname.split('/')[2]||'';
  }
  return /^[\w-]{11}$/.test(id)?id:'';
}
export function youtubeResume(input:string,seconds:number|null) {
  const url=webURL(input);
  if (!url) return null;
  const id=videoId(url);
  if (!id || !Number.isInteger(seconds) || seconds<0 || seconds>604800) return url.href;
  const watch=new URL('https://www.youtube.com/watch');
  watch.searchParams.set('v',id);
  watch.searchParams.set('t',seconds+'s');
  return watch.href;
}

export function isYoutubeVideo(input:string) {
  const url=webURL(input);
  return !!url && !!videoId(url);
}
