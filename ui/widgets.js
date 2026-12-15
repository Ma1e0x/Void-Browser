import { WIDGETS, esc, t, locale, number, timeElapsed, weatherName } from './locale.js';
import { icon } from './icons.js';

let lastHTML='';
const timers={timer:{deadline:0,timeout:0,finished:false},stopwatch:{elapsed:0,start:0},calculation:''};
const input=(id,field,type,value='',placeholder='')=>'<input id="'+id+'" class="form-field" type="'+type+'" data-widget-input="'+field+'" value="'+esc(value)+'" placeholder="'+esc(placeholder)+'">';
const empty=text=>'<p class="empty">'+esc(text)+'</p>';
const valueText=text=>'<span class="widget-big">'+esc(text)+'</span>';
const attr=(key,value)=>'data-'+key+'="'+esc(value)+'"';
const action=(ctx,name,label,ic,attrs='')=>ctx.textButton(name,label,ic,attrs,'quiet');
const visiting=(ctx,items,limit=4)=>items.slice(0,limit).map(item=>'<div class="list-row">'+
  action(ctx,'visit',item.title||item.url,'globe',attr('url',item.url))+'</div>').join('');

function calendar(date) {
  const month=date.getMonth(),year=date.getFullYear();
  const first=new Date(year,month,1),start=(first.getDay()+6)%7,days=new Date(year,month+1,0).getDate();
  const weekday=new Intl.DateTimeFormat(locale(),{weekday:'short'});
  const labels=Array.from({length:7},(_,i)=>'<span>'+esc(weekday.format(new Date(2026,0,i+5)))+'</span>').join('');
  return '<p>'+esc(new Intl.DateTimeFormat(locale(),{month:'long',year:'numeric'}).format(date))+'</p><div class="calendar-grid">'+labels+
    '<span></span>'.repeat(start)+Array.from({length:days},(_,i)=>'<span'+(i+1===date.getDate()?' class="today"':'')+'>'+(i+1)+'</span>').join('')+'</div>';
}
function weather(ctx,forecast) {
  const city=ctx.state.settings.city;
  const data=ctx.weather;
  if (!city) return action(ctx,'city',t('Wybierz miasto','Choose city'),'location');
  if (!data) return empty(ctx.weatherError?t('Pogoda niedostępna','Weather unavailable'):t('Wczytywanie…','Loading…'));
  if (!forecast) return valueText(Math.round(data.current.temperature_2m)+'°C')+
    '<p class="small">'+esc(city.name+' · '+weatherName(data.current.weather_code))+'</p><span class="weather-credit">Open-Meteo</span>';
  const date=new Intl.DateTimeFormat(locale(),{weekday:'short'});
  return '<div class="forecast">'+data.daily.time.map((day,index)=>'<span>'+esc(date.format(new Date(day+'T12:00:00')))+
    '<strong>'+Math.round(data.daily.temperature_2m_max[index])+'°</strong>'+Math.round(data.daily.temperature_2m_min[index])+'°</span>').join('')+
    '</div><span class="weather-credit">Open-Meteo</span>';
}
function tasks(ctx) {
  const items=ctx.state.settings.tasks;
  return '<div class="stack">'+items.map((item,index)=>'<div class="row"><input aria-label="'+esc(t('Zadanie ukończone','Task completed'))+
    '" type="checkbox" data-widget-input="task-check" data-index="'+index+'"'+(item.done?' checked':'')+'><span class="grow">'+esc(item.text)+'</span>'+
    ctx.action('widget-task-remove',t('Usuń zadanie','Remove task'),'close',attr('index',index))+'</div>').join('')+
    '<div class="row">'+input('widget-new-task','task','text','',t('Nowe zadanie','New task'))+ctx.action('widget-task-add',t('Dodaj zadanie','Add task'),'plus')+'</div></div>';
}
function renderContent(ctx,item) {
  const {state,resources,battery}=ctx,s=state.settings;
  switch(item.type) {
    case 'clock': return '<time id="widget-digital" class="widget-big"></time>';
    case 'analog': return '<div class="analog-face" role="img" id="widget-analog"><i id="analog-h"></i><i id="analog-m"></i></div>';
    case 'weather': return weather(ctx,false);
    case 'forecast': return weather(ctx,true);
    case 'calendar': return calendar(new Date());
    case 'notes': return '<textarea class="form-field" id="widget-notes" maxlength="20000" data-widget-input="notes" placeholder="'+esc(t('Zapisz notatkę…','Write a note…'))+'">'+esc(s.notes)+'</textarea>';
    case 'tasks': return tasks(ctx);
    case 'bookmarks': return visiting(ctx,state.bookmarks)||empty(t('Brak zakładek','No bookmarks'));
    case 'history': return visiting(ctx,state.history)||empty(t('Brak historii','No history'));
    case 'resources': {
      if (!resources) return empty(t('Odczytywanie zasobów…','Reading system resources…'));
      return '<div class="widget-metrics"><span>CPU<strong>'+(resources.cpu===null?'—':resources.cpu+'%')+'</strong></span><span>RAM<strong>'+
        number(resources.ram/1024)+' GB</strong></span><span>GPU<strong>'+(resources.gpuUsage==null?'—':number(resources.gpuUsage)+'%')+
        '</strong></span></div>'+action(ctx,'gaming',t('Menedżer zasobów','Resource manager'),'chip');
    }
    case 'connection': return resources?valueText(resources.online?t('Online','Online'):t('Offline','Offline')):empty(t('Odczytywanie stanu…','Reading status…'));
    case 'timer': return '<p id="widget-timer" class="widget-big"></p><div class="row">'+input('widget-minutes','timer','number',5,t('Minuty','Minutes'))+
      ctx.action('widget-timer-start',t('Uruchom minutnik','Start timer'),'play')+ctx.action('widget-timer-stop',t('Zatrzymaj minutnik','Stop timer'),'close')+'</div>';
    case 'stopwatch': return '<p id="widget-stopwatch" class="widget-big"></p><div class="flow">'+ctx.action('widget-watch-toggle',t('Start lub pauza','Start or pause'),'play')+
      ctx.action('widget-watch-reset',t('Wyzeruj','Reset'),'rerun')+'</div>';
    case 'calculator': return '<div class="row">'+input('widget-expression','calculator','text','',t('Np. 12 * 8','e.g. 12 * 8'))+
      ctx.action('widget-calculate',t('Oblicz','Calculate'),'check')+'</div><p id="widget-calc-result" class="widget-big">'+esc(timers.calculation)+'</p>';
    case 'countdown': return '<p id="widget-countdown" class="widget-big"></p>'+input('widget-countdown-input','countdown','date',s.countdown);
    case 'shield': return valueText(number(state.blocked))+empty(t('Zablokowane żądania w tym oknie','Requests blocked in this window'));
    case 'media': {
      const playing=state.tabs.find(tab=>tab.playing);
      return empty(playing?.title||t('Brak aktywnych multimediów','No active playback'))+
        '<div class="flow">'+action(ctx,'media-toggle',t('Odtwórz / wstrzymaj','Play / pause'),'play')+action(ctx,'media-mute',t('Przełącz dźwięk','Toggle mute'),'volume')+'</div>';
    }
    case 'gaming': return visiting(ctx,s.shortcuts.filter(item=>['discord','twitch','steam','youtube'].includes(item.icon)))||action(ctx,'gaming','Gaming Hub','game');
    case 'battery': return battery?valueText(battery.battery===null?'—':battery.battery+'%')+
      empty(battery.onBattery?t('Zasilanie z baterii','On battery power'):t('Zasilanie sieciowe','Plugged in')):empty(t('Odczytywanie stanu…','Reading status…'));
    case 'usage': return valueText(timeElapsed(state.usage))+empty(t('Czas aktywnego okna profilu','Active window time for this profile'));
    default: return '';
  }
}
function controls(ctx,item,index) {
  const attrs=attr('index',index);
  return '<div class="widget-controls">'+ctx.action('widget-up',t('Przesuń wcześniej','Move earlier'),'up',attrs)+
    ctx.action('widget-down',t('Przesuń później','Move later'),'chevron',attrs)+
    ctx.action('widget-remove',t('Usuń widżet','Remove widget'),'close',attrs)+'</div>';
}
function styleControls(ctx,item,index) {
  const field=(label,key,type,num,min,max)=>'<label class="setting">'+esc(label)+'<input type="'+type+'" min="'+min+'" max="'+max+'" value="'+esc(num)+
    '" class="form-field" data-widget-input="'+key+'" data-index="'+index+'"></label>';
  return field(t('Szerokość','Width'),'size','number',item.size,1,3)+field(t('Krycie','Opacity'),'opacity','range',item.opacity,45,100)+
    field(t('Rozmycie','Blur'),'blur','range',item.blur,0,24)+field(t('Kolor','Color'),'color','color',item.color||ctx.state.settings.theme.surface,0,0);
}
export function renderWidgets(ctx) {
  const box=ctx.$('widgets'),s=ctx.state.settings;
  if (!s.widgets.length || s.profile==='GAMING') {box.hidden=true;return;}
  box.hidden=false;
  const editing=ctx.widgetEdit;
  const content='<div class="section-title"><h2>Void Widgets</h2>'+action(ctx,'widget-edit',editing?t('Zakończ edycję','Finish editing'):t('Edytuj układ','Edit layout'),editing?'check':'edit')+'</div><div class="widget-grid">'+
    s.widgets.map((item,index)=>{
      const widget=WIDGETS[item.type];
      const color=item.color||'var(--void-surface)';
      const style='background:color-mix(in srgb,'+color+' '+item.opacity+'%,transparent);backdrop-filter:blur('+(s.profile==='ECO'?0:item.blur)+'px)';
      return '<article class="widget glass-widgets" data-size="'+item.size+'" data-index="'+index+'" draggable="'+editing+'" style="'+style+'">'+
        '<div class="widget-heading"><h3>'+icon(widget[2],16)+esc(t(widget[0],widget[1]))+'</h3>'+(editing?controls(ctx,item,index):'')+'</div>'+
        (editing?styleControls(ctx,item,index):renderContent(ctx,item))+'</article>';
    }).join('')+'</div>';
  if (lastHTML!==content && (!box.contains(document.activeElement)||document.activeElement.tagName==='BUTTON'||editing)) {
    lastHTML=content;box.innerHTML=content;
    for (const widget of box.querySelectorAll('.glass-widgets')) widget.toggleAttribute('data-glass',s.glassAreas.includes('widgets'));
  }
  updateWidgetClocks(ctx,new Date());
}
export function updateWidgetClocks(ctx,now) {
  const $=ctx.$;
  const dial=$('widget-digital'),hour=$('analog-h'),minute=$('analog-m');
  const time=new Intl.DateTimeFormat(locale(),{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  if(dial) dial.textContent=time.format(now);
  if(hour&&minute) {
    hour.style.transform='rotate('+(now.getHours()*30+now.getMinutes()/2)+'deg)';
    minute.style.transform='rotate('+(now.getMinutes()*6)+'deg)';
    $('widget-analog').setAttribute('aria-label',time.format(now));
  }
  if ($('widget-timer')) $('widget-timer').textContent=timers.timer.finished?t('Koniec','Done'):timeElapsed(timers.timer.deadline-now.getTime());
  if ($('widget-stopwatch')) $('widget-stopwatch').textContent=timeElapsed(timers.stopwatch.elapsed+(timers.stopwatch.start?now.getTime()-timers.stopwatch.start:0));
  if ($('widget-countdown')) {
    const raw=ctx.state.settings.countdown;
    const deadline=raw?new Date(raw+'T00:00:00').getTime():0;
    $('widget-countdown').textContent=raw?Math.max(0,Math.ceil((deadline-now.getTime())/86400000))+' '+t('dni','days'):'—';
  }
}
function calculate(expression) {
  const raw=expression.trim().replaceAll(',','.');
  const re=/^(-?\d+(?:\.\d+)?)\s*([+*/%−-])\s*(-?\d+(?:\.\d+)?)$/;
  const match=raw.match(re);
  if (!match) return null;
  const a=Number(match[1]),b=Number(match[3]);
  const ops={'+':()=>a+b,'-':()=>a-b,'−':()=>a-b,'*':()=>a*b,'/':()=>a/b,'%':()=>a%b};
  const result=ops[match[2]]();
  return Number.isFinite(result)?number(result):null;
}
const defaultWidget=type=>({type,size:1,color:'',opacity:90,blur:0});
async function updateList(ctx,next) {
  await ctx.setting('widgets',next);
  renderWidgets(ctx);
}
export async function widgetAction(ctx,name,data) {
  const {$,setting,closePanel,drawHome}=ctx,s=ctx.state.settings;
  const index=Number(data.index);
  if (name==='catalog-save'||name==='catalog-edit') {
    const next=s.widgets.filter(item=>ctx.pickedWidgets.has(item.type));
    for (const item of ctx.pickedWidgets) if (!next.some(widget=>widget.type===item)) next.push(defaultWidget(item));
    ctx.widgetEdit=name==='catalog-edit';
    await updateList(ctx,next);closePanel();
    if (ctx.widgetEdit) ctx.focusHome();else drawHome();
    return true;
  }
  if (!name.startsWith('widget-')) return false;
  switch (name) {
    case 'widget-edit': ctx.widgetEdit=!ctx.widgetEdit;renderWidgets(ctx);break;
    case 'widget-remove': await updateList(ctx,s.widgets.filter((_,idx)=>idx!==index));break;
    case 'widget-up': case 'widget-down': {
      const destination=index+(name==='widget-up'?-1:1);
      if (destination>=0&&destination<s.widgets.length) {
        const next=[...s.widgets];[next[index],next[destination]]=[next[destination],next[index]];
        await updateList(ctx,next);
      }break;
    }
    case 'widget-task-add': {
      const value=$('widget-new-task')?.value.trim();
      if (value) {await setting('tasks',[...s.tasks,{text:value,done:false}]);drawHome();}
      break;
    }
    case 'widget-task-remove': await setting('tasks',s.tasks.filter((_,i)=>i!==index));drawHome();break;
    case 'widget-timer-start': {
      const minutes=Number($('widget-minutes')?.value);
      if (!Number.isFinite(minutes)||minutes<=0||minutes>1440) {ctx.notice(t('Wpisz czas do 1440 minut','Enter a time up to 1440 minutes'));break;}
      clearTimeout(timers.timer.timeout);
      timers.timer.deadline=Date.now()+minutes*60000;timers.timer.finished=false;
      timers.timer.timeout=setTimeout(()=>{
        timers.timer.finished=true;
        if (ctx.state.settings.profile!=='GAMING') ctx.notice(t('Minutnik zakończył odliczanie','Timer finished'));
        updateWidgetClocks(ctx,new Date());
      },minutes*60000);
      break;
    }
    case 'widget-timer-stop': clearTimeout(timers.timer.timeout);timers.timer.deadline=0;timers.timer.finished=false;break;
    case 'widget-watch-toggle':
      if (timers.stopwatch.start) {timers.stopwatch.elapsed+=Date.now()-timers.stopwatch.start;timers.stopwatch.start=0;}
      else timers.stopwatch.start=Date.now();
      break;
    case 'widget-watch-reset': timers.stopwatch={elapsed:0,start:0};break;
    case 'widget-calculate':
      timers.calculation=calculate($('widget-expression')?.value||'')??t('Nieprawidłowe działanie','Invalid expression');
      $('widget-calc-result').textContent=timers.calculation;
      break;
  }
  updateWidgetClocks(ctx,new Date());
  return true;
}
export async function widgetChange(ctx,el) {
  const key=el.dataset.widgetInput,index=Number(el.dataset.index),s=ctx.state.settings;
  if(['size','opacity','blur','color'].includes(key) && s.widgets[index]) {
    const next=s.widgets.map((widget,i)=>i===index?{...widget,[key]:key==='color'?el.value:Number(el.value)}:widget);
    await updateList(ctx,next);
  }
  if (key==='notes'||key==='countdown') await ctx.setting(key,el.value);
  if (key==='task-check') await ctx.setting('tasks',s.tasks.map((item,i)=>i===index?{...item,done:el.checked}:item));
}
export async function widgetDrop(ctx,event) {
  const from=Number(event.dataTransfer.getData('text/void-widget'));
  const to=Number(event.target.closest('.widget').dataset.index);
  const next=[...ctx.state.settings.widgets];
  if (!event.dataTransfer.types.includes('text/void-widget')||!next[from]||!next[to]||from===to) return;
  const [widget]=next.splice(from,1);next.splice(to,0,widget);
  await updateList(ctx,next);
}
