import { icon } from './icons.js';
import { language, t, locale, esc, weatherName } from './locale.js';
import { applyTheme, catalogTheme, renderPanel, panelAction, panelChange } from './panels.js';
import { renderWidgets, widgetAction, widgetChange, updateWidgetClocks, widgetDrop } from './widgets.js';
import { changeImport, changeLook, lookDraft, lookSettings, refreshLook, scanImports, setupAction } from './setup.js';

const $=id=>document.getElementById(id);
const api=window.voidBrowser;
const tab=()=>ctx.state?.tabs.find(item=>item.id===ctx.state.active);
const here=()=>{try{return new URL(tab()?.url);}catch{return null;}};
const call=(name,value)=>api.call(name,value).catch(()=>{notice(t('Operacja nie powiodła się','The operation failed'));return undefined;});
const action=(name,label,ic,attrs='',cls='icon-button')=>'<button type="button" class="'+cls+'" data-action="'+name+'" '+attrs+' title="'+esc(label)+'" aria-label="'+esc(label)+'">'+(ic?icon(ic,18):esc(label))+'</button>';
const textButton=(name,label,ic='',attrs='',cls='secondary')=>'<button type="button" class="'+cls+'" data-action="'+name+'" '+attrs+'>'+(ic?icon(ic,16):'')+esc(label)+'</button>';
const mark=(stamp,label,ic,content)=>'<section id="'+stamp+'"><h2>'+icon(ic,17)+esc(label)+'</h2>'+content+'</section>';
const go=(value,newTab=false)=>{closePanel();closeMenu();return call('navigate',{text:value,newTab});};
const setting=(key,value)=>call('setting',{key,value}).then(ok=>{
  if (ok) ctx.state.settings[key]=value;
  return ok;
});
let toastTimeout;
let weatherKey='';
let weatherExpires=0;
let resourceAt=0;
let batteryAt=0;
let usageRequestAt=0;
let dynamicBusy=false;
let panelOrigin=null;
let draggableTab=null;
let signature=new Map();
let activeRendered='';
let modeGeneration=0;
let lastLayout='';
const ctx={
  $,call,setting,tab,here,go,action,textButton,mark,t,locale,icon,esc,notice,
  panel:null,section:'general',openPanel,closePanel,drawPanel,drawHome,refreshDynamic,
  weather:null,weatherError:false,resources:null,battery:null,widgetEdit:false,
  state:null,editing:null,editingIndex:-1,search:'',cityResults:null,cityQuery:'',pickedWidgets:new Set(),
  approval:null,focusHome:()=>{closePanel();call('home');},
  drawChrome,applyTheme,look:null,lookBusy:false,migration:null,historical:null,historyFilter:''
};
function update(id,html) {
  const el=$(id);
  if (signature.get(id)!==html) {el.innerHTML=html;signature.set(id,html);}
}
function setLabel(element,label) {
  element.setAttribute('aria-label',label);
  if (element.matches('input')) element.placeholder=label;
}
function notice(text) {
  if (!text) return;
  clearTimeout(toastTimeout);
  $('toast').textContent=text;
  $('toast').hidden=false;
  toastTimeout=setTimeout(()=>$('toast').hidden=true,3200);
}
function applyLayout() {
  const chrome=Math.round($('chrome').getBoundingClientRect().height);
  const top=chrome+($('findbar').hidden?0:56);
  $('findbar').style.top=chrome+6+'px';
  const side=Math.round($('rail').getBoundingClientRect().width+$('vertical').getBoundingClientRect().width);
  const dimensions=top+':'+side;
  if (dimensions!==lastLayout) {lastLayout=dimensions;void call('layout',{top,side});}
}
function refreshOverlay() {
  const visible=!$('overlay').hidden || !$('context').hidden;
  void call('overlay',visible);
  $('chrome').inert=!$('overlay').hidden;
  $('workspace').inert=!$('overlay').hidden;
}
function openPanel(name,section) {
  closeMenu();
  if (name==='migration'&&ctx.state.privateMode) return;
  if (!ctx.panel) panelOrigin=document.activeElement;
  else if (ctx.panel!==name) endPanelPreview();
  ctx.panel=name;
  if (name==='settings') {ctx.section=section||'general';ctx.search='';}
  if (name==='city') {ctx.cityResults=null;ctx.cityQuery='';}
  if (name==='catalog') ctx.pickedWidgets=new Set(ctx.state.settings.widgets.map(item=>item.type));
  if (name==='studio') ctx.editing=null;
  if (name==='decision') ctx.approval=section;
  if (name==='look'&&!ctx.look) ctx.look=lookDraft(ctx.state.settings);
  if (name==='migration') void scanImports(ctx);
  if (name==='history') {
    ctx.historical=null;ctx.historyFilter='';
    void call('history-list').then(items=>{
      if (ctx.panel==='history'&&items) {ctx.historical=items;drawPanel({preserve:true});}
    });
  }
  if (name==='account') {
    ctx.accountMode='login';
    ctx.account=null;
    const visit=Symbol();
    ctx.accountVisit=visit;
    void call('account-status').then(value=>{
      if (ctx.panel==='account'&&ctx.accountVisit===visit) {ctx.account=value||{signedIn:false,error:'service_unavailable'};drawPanel({preserve:true});}
    });
  }
  if (name==='handoff') {
    ctx.handoff=null;
    const visit=Symbol();
    ctx.handoffVisit=visit;
    void call('tabs-list').then(value=>{
      if (ctx.panel==='handoff'&&ctx.handoffVisit===visit) {ctx.handoff=value||{error:'service_unavailable'};drawPanel();}
    });
  }
  if (name==='settings'&&section==='updates') void call('update-status').then(value=>{if(ctx.panel==='settings'&&ctx.section==='updates'){ctx.update=value;drawPanel();}});
  $('overlay').hidden=false;
  refreshOverlay();
  drawChrome();
  drawPanel();
  refreshLook(ctx);
  $('drawer').focus();
  void refreshDynamic(true);
}
function endPanelPreview() {
  if (ctx.panel==='look') {
    ctx.look=null;
    void call('look-preview',null);
    applyTheme(ctx.state.settings,ctx.state);
  }
  if (ctx.panel==='migration') {
    ctx.migration=null;
    void call('import-reset');
  }
}
function closePanel() {
  if (!ctx.panel) return;
  endPanelPreview();
  ctx.panel=null;
  ctx.editing=null;
  ctx.previewGlass=null;
  ctx.approval=null;
  $('overlay').hidden=true;
  $('drawer').replaceChildren();
  applyTheme(ctx.state.settings,ctx.state);
  refreshOverlay();
  if (panelOrigin?.isConnected) panelOrigin.focus();
  drawChrome();
}
function drawPanel({preserve=false}={}) {
  if (!ctx.panel) return;
  const focused=document.activeElement;
  const active=preserve && $('drawer').contains(focused)?focused:null;
  const id=active?.id;
  const selection=active?.selectionStart;
  const scroll=$('drawer').scrollTop;
  $('drawer').innerHTML=renderPanel(ctx);
  $('drawer').scrollTop=scroll;
  if (id && $(id)) {
    $(id).focus({preventScroll:true});
    if (selection!==null && selection!==undefined) $(id).setSelectionRange(selection,selection);
  }
}
function closeMenu() {
  if ($('context').hidden) return;
  $('context').hidden=true;refreshOverlay();
}
function menu(entries,x,y) {
  $('context').innerHTML=entries.map(item=>textButton(item[0],item[1],item[2],item[3]||'','quiet')).join('');
  $('context').hidden=false;
  $('context').style.left=Math.max(5,Math.min(x,innerWidth-$('context').offsetWidth-8))+'px';
  $('context').style.top=Math.max(5,Math.min(y,innerHeight-$('context').offsetHeight-8))+'px';
  refreshOverlay();
}
function tabMenu(item,x,y) {
  const attr='data-id="'+esc(item.id)+'"';
  menu([
    ['pin',item.pinned?t('Odepnij kartę','Unpin tab'):t('Przypnij kartę','Pin tab'),'pin',attr],
    ['tab-group',t('Ustaw grupę','Set group'),'folder',attr],
    ['sleep-allow',item.sleepAllowed?t('Wyłącz usypianie karty','Disable tab sleeping'):t('Pozwól usypiać kartę','Allow tab sleeping'),'moon',attr],
    ...(item.id!==ctx.state.active && item.url && !item.sleeping?[['sleep',t('Uśpij kartę','Sleep tab'),'clock',attr]]:[]),
    ['close',t('Zamknij kartę','Close tab'),'close',attr],['reopen',t('Przywróć zamkniętą','Reopen closed tab'),'history']
  ],x,y);
}
function tabMarkup(item) {
  const label=item.title || (item.url ? (()=>{try{return new URL(item.url).hostname;}catch{return item.url;}})() : t('Nowa karta','New tab'));
  const attr='data-id="'+esc(item.id)+'"';
  return '<div class="tab'+(item.id===ctx.state.active?' active':'')+(item.pinned?' pinned':'')+'" draggable="true" '+attr+'>'
    +'<button class="tab-main" data-action="select" '+attr+' title="'+esc(label)+'" aria-pressed="'+(item.id===ctx.state.active)+'">'
    +icon(item.loading?'rerun':item.sleeping?'moon':item.playing?'volume':item.pinned?'pin':item.url?'globe':'home',15)+'<span class="tab-title">'+esc(label)+'</span></button>'
    +action('close',t('Zamknij kartę','Close tab'),'close',attr,'tab-close')+'</div>';
}
function drawChrome() {
  const state=ctx.state,s=ctx.panel==='look'?lookSettings(ctx):state.settings,current=tab(),address=$('address');
  const active=!!current?.url;
  const url=here();
  const bookmarked=state.bookmarks.some(item=>item.url===current?.url);
  const newLabel=t('Nowa karta','New tab');
  setLabel(address,t('Szukaj lub wpisz adres','Search or enter an address'));
  if (activeRendered!==current?.id || document.activeElement!==address) address.value=current?.url||'';
  activeRendered=current?.id;
  $('address-hint').hidden=active || document.activeElement===address;
  const plus=action('new',newLabel,'plus','','icon-button new-tab');
  const grouped=[];
  const pinned=state.tabs.filter(item=>item.pinned);
  const normal=state.tabs.filter(item=>!item.pinned);
  grouped.push(...pinned.map(tabMarkup));
  const used=new Set();
  for (const item of normal) {
    if (!item.group) grouped.push(tabMarkup(item));
    else if (!used.has(item.group)) {
      used.add(item.group);
      grouped.push('<span class="tabgroup">'+esc(item.group)+'</span>',...normal.filter(value=>value.group===item.group).map(tabMarkup));
    }
  }
  update('tabs',s.vertical?plus:grouped.join('')+plus);
  $('vertical').hidden=!s.vertical;
  if (s.vertical) update('vertical',grouped.join('')+plus);
  update('window-controls',action('minimize',t('Minimalizuj','Minimize'),'min')+action('maximize',state.maximized?t('Przywróć','Restore'):t('Maksymalizuj','Maximize'),state.maximized?'restore':'max')+action('window-close',t('Zamknij okno','Close window'),'close'));
  update('navigation',action('back',t('Wstecz','Back'),'back',state.canBack?'':'disabled')+action('forward',t('Dalej','Forward'),'forward',state.canForward?'':'disabled')+
    action('reload',current?.loading?t('Zatrzymaj','Stop'):t('Odśwież','Reload'),current?.loading?'close':'rerun',active?'':'disabled')+action('home',t('Strona startowa','Home'),'home'));
  update('site-status',action(active?'site-info':'focus-address',active?(url?.protocol==='https:'?'HTTPS':t('Niezabezpieczony HTTP','Unsecured HTTP')):t('Szukaj','Search'),url?.protocol==='https:'?'lock':active?'alert':'search'));
  update('address-actions',active&&!state.privateMode?action('bookmark',t('Przełącz zakładkę','Toggle bookmark'),'star','',bookmarked?'icon-button active':'icon-button'):'');
  const shieldLabel=t('Void Shield','Void Shield')+(current?.blocked?' · '+current.blocked:'');
  update('toolbar-end',action('shield',shieldLabel,'shield','',s.shield?'icon-button active':'icon-button')+
    action('vertical-tabs',t('Przełącz pionowe karty','Toggle vertical tabs'),'columns','',s.vertical?'icon-button active':'icon-button')+
    '<i class="divider"></i>'+action('look',t('Szybka konfiguracja','Quick setup'),'sliders','',ctx.panel==='look'?'icon-button active':'icon-button')+
    (!state.privateMode?action('handoff',t('Karty między urządzeniami','Tabs across devices'),'phone'):'')+
    action('profile',t('Profile','Profiles'),state.privateMode?'private':'user')+action('main-menu',t('Menu','Menu'),'menu'));
  $('rail').hidden=!s.sidebar;
  const rail=(name,label,ic,isActive)=>action(name,label,ic,'',isActive?'icon-button active':'icon-button');
  update('rail','<div class="rail-group">'+rail('home',t('Void Home','Void Home'),'home',!active&&!ctx.panel)+
    rail('catalog',t('Void Widgets','Void Widgets'),'grid',ctx.panel==='catalog')+
    rail('gaming','Gaming Hub','game',ctx.panel==='gaming')+
    rail('studio','Void Studio','studio',ctx.panel==='studio')+'<i class="rail-rule"></i>'+
    rail('bookmarks',t('Zakładki','Bookmarks'),'star',ctx.panel==='bookmarks')+
    rail('history',t('Historia','History'),'history',ctx.panel==='history')+
    rail('downloads',t('Pobieranie','Downloads'),'downloads',ctx.panel==='downloads')+'</div><div class="rail-group">'+
    rail('settings',t('Ustawienia','Settings'),'settings',ctx.panel==='settings')+'</div>');
  document.body.classList.toggle('private',state.privateMode);
  document.body.classList.toggle('full',state.full);
  $('home').hidden=active;
  if (!active && !$('findbar').hidden) $('findbar').hidden=true;
  $('page-error').hidden=!active||!current.error;
  if (active && current.error) update('page-error',icon('alert',37)+'<h1>'+t('Strona jest niedostępna','This page is unavailable')+'</h1><p>'+esc(current.url)+'</p><p>'+esc(current.error)+'</p>'+textButton('reload',t('Spróbuj ponownie','Try again'),'rerun'));
  applyLayout();
}
function time() {
  if (!ctx.state || $('home').hidden || document.hidden) return;
  const now=new Date(), hour=now.getHours();
  const greeting=ctx.state.privateMode?t('Okno prywatne','Private window'):hour<6?t('Dobranoc','Good night'):hour<18?t('Dzień dobry','Good day'):t('Dobry wieczór','Good evening');
  update('greeting',greeting+'<span class="greeting-point">.</span>');
  $('clock').textContent=new Intl.DateTimeFormat(locale(),{hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
  const date=new Intl.DateTimeFormat(locale(),{weekday:'long',day:'numeric',month:'long'}).format(now);
  $('date').textContent=date.charAt(0).toUpperCase()+date.slice(1);
  updateWidgetClocks(ctx,now);
}
function weatherContent() {
  const city=ctx.state.settings.city;
  if (!city) return '<div class="first-weather"><p class="empty">'+t('Wybierz miasto, aby zobaczyć prognozę.','Choose a city to see the forecast.')+'</p>'+
    textButton('city',t('Wybierz miasto','Choose city'),'location')+'</div>';
  const current=ctx.weather?.current;
  if (!current) return '<div class="first-weather"><p class="empty">'+esc(city.name)+' · '+(ctx.weatherError?t('Pogoda niedostępna','Weather unavailable'):t('Wczytywanie…','Loading…'))+'</p>'+textButton('city',t('Zmień miasto','Change city'),'location')+'</div>';
  return '<div class="first-weather"><div class="selected-weather"><strong class="temp">'+Math.round(current.temperature_2m)+'°</strong><div><div>'+esc(city.name.split(',')[0])+'</div><div class="small">'+weatherName(current.weather_code)+'</div></div></div>'+
    textButton('city',t('Zmień miasto','Change city'),'location')+'</div><span class="weather-credit">Open-Meteo</span>';
}
function drawHome() {
  if ($('home').hidden || !ctx.state) return;
  const {settings:s,history,privateMode}=ctx.state;
  time();
  setLabel($('search'),t('Szukaj w sieci lub wpisz adres','Search the web or enter an address'));
  setLabel($('home-submit'),t('Szukaj','Search'));
  update('home-search-icon',icon('search',21));
  update('home-submit',icon('arrow',21));
  $('quick-title').textContent=t('Szybki dostęp','Quick access');
  update('shortcut-add',icon('plus',15)+t('Dodaj skrót','Add shortcut'));
  update('quick-links',s.shortcuts.map((item,index)=>{
    const host=new URL(item.url).hostname.replace(/^www\./,'');
    return '<div class="shortcut"><button class="shortcut-main" data-action="visit" data-url="'+esc(item.url)+'"><span class="shortcut-icon">'+icon(item.icon,20)+'</span><span class="grow"><strong>'+esc(item.title)+'</strong><small>'+esc(host)+'</small></span></button>'+
      action('shortcut-menu',t('Opcje skrótu','Shortcut options'),'menu','data-index="'+index+'"')+'</div>';
  }).join(''));
  update('recent','<div class="section-title"><h2>'+icon('history',17)+t('Ostatnio odwiedzane','Recent sites')+'</h2>'+textButton('history',t('Historia','History'),'arrow','','quiet')+'</div>'+
    (history.length?history.slice(0,3).map(item=>'<div class="list-row"><button class="list-link" data-action="visit" data-url="'+esc(item.url)+'"><span class="truncate">'+esc(item.title)+'</span></button></div>').join(''):
      '<p class="empty">'+(privateMode?t('W tym oknie historia nie jest zapisywana.','Browsing history is off in this window.'):t('Odwiedzone witryny pojawią się tutaj.','Sites you visit will appear here.'))+'</p>'));
  update('weather','<div class="section-title"><h2>'+icon('weather',17)+t('Pogoda','Weather')+'</h2></div>'+weatherContent());
  update('home-footer','<span><i class="status-dot"></i>'+esc(s.profile)+' <span>·</span> '+(privateMode?t('Prywatne','Private'):s.shield?t('Shield aktywny','Shield active'):t('Shield wyłączony','Shield off'))+'</span><span>'+
    (!s.onboarding?textButton('welcome',t('Pierwsze uruchomienie','Getting started'),'studio','','quiet'):'')+
    textButton('look',t('Dostosuj wygląd','Customize appearance'),'sliders','','quiet')+'</span>');
  renderWidgets(ctx);
}
async function refreshDynamic(force=false) {
  if (!ctx.state || document.hidden || dynamicBusy) return;
  const now=Date.now(), home=!$('home').hidden;
  const {settings:s}=ctx.state;
  const gaming=ctx.panel==='gaming';
  const activeWidgets=home && s.profile!=='GAMING'?s.widgets:[];
  const needs=id=>activeWidgets.some(widget=>widget.type===id);
  const tasks=[];
  const key=s.city?[s.city.latitude,s.city.longitude].join(','):'';
  if (key!==weatherKey) {ctx.weather=null;weatherExpires=0;weatherKey=key;}
  if (home && key && now>weatherExpires && s.profile!=='GAMING') {
    weatherExpires=now+120_000;
    tasks.push(call('forecast').then(value=>{
      if (key!==weatherKey) return;
      ctx.weatherError=!value;
      if (value) {ctx.weather=value;weatherExpires=now+900_000;}
    }));
  }
  if ((gaming||needs('resources')||needs('connection')) && (force||now-resourceAt>(s.profile==='ECO'?15000:3500))) {
    resourceAt=now;tasks.push(call('resources').then(value=>{ctx.resources=value||null;}));
  }
  if (needs('battery') && (force||now-batteryAt>45000)) {
    batteryAt=now;tasks.push(call('battery').then(value=>{ctx.battery=value||null;}));
  }
  if (needs('usage') && now-usageRequestAt>15000) {
    usageRequestAt=now;tasks.push(call('state').then(value=>{if(value)ctx.state.usage=value.usage;}));
  }
  if (!tasks.length) return;
  dynamicBusy=true;
  await Promise.allSettled(tasks);
  dynamicBusy=false;
  if (ctx.panel==='gaming' && !$('drawer').contains(document.activeElement.closest('input,select,button'))) drawPanel();
  if (home) drawHome();
}
function onState(state) {
  const previous=ctx.state;
  if (!state.settings) {
    if (!previous) return;
    state={...state,settings:previous.settings,presets:previous.presets};
  }
  ctx.state=state;
  language(state.settings.language);
  drawChrome();
  if (ctx.panel==='look') refreshLook(ctx);
  else applyTheme(ctx.editing&&ctx.panel==='studio'?{...state.settings,theme:ctx.editing,glass:ctx.previewGlass||state.settings.glass}:state.settings,state);
  if (previous?.settings.language!==state.settings.language) {
    signature=new Map();
    if (ctx.panel) drawPanel({preserve:true});
  }
  if (['history','bookmarks','shield','downloads','profile'].includes(ctx.panel) && !$('drawer').contains(document.activeElement.closest('input,select'))) drawPanel({preserve:true});
  drawHome();
  void refreshDynamic();
}
function find() {
  if (!tab()?.url) return;
  if ($('findbar').hidden) {
    $('findbar').innerHTML='<input id="find-input" class="form-field" placeholder="'+esc(t('Znajdź na stronie','Find on page'))+'"><span id="find-count" class="small"></span>'+
      action('find-back',t('Poprzedni','Previous'),'up')+action('find-next',t('Następny','Next'),'chevron')+action('find-close',t('Zamknij','Close'),'close');
    $('findbar').hidden=false;
  }
  applyLayout();
  $('find-input').focus();
}
function findUpdate(reverse=false,next=false) {void call('find',{text:$('find-input')?.value||'',reverse,next});}
function closeFind() {$('findbar').hidden=true;applyLayout();void call('find',{});}
function focusAddress() {$('address').focus();$('address').select();}
function mainMenu(button) {
  const box=button.getBoundingClientRect();
  const items=[
    ['new',t('Nowa karta','New tab'),'plus'],['private',t('Nowe okno prywatne','New private window'),'private'],
    ['sidebar',t('Przełącz panel boczny','Toggle sidebar'),'columns'],['fullscreen',t('Pełny ekran','Full screen'),'fullscreen'],
    ['find',t('Znajdź na stronie','Find on page'),'search'],['print',t('Drukuj','Print'),'external'],
    ['zoom-in',t('Powiększ','Zoom in'),'plus'],['zoom-out',t('Pomniejsz','Zoom out'),'min'],
    ['look',t('Szybka konfiguracja','Quick setup'),'sliders'],...(ctx.state.privateMode?[]:[['migration',t('Importuj dane','Import browser data'),'downloads']]),
    ['settings',t('Ustawienia','Settings'),'settings'],['night-site',t('Przełącz wyjątek Void Night','Toggle Void Night exception'),'moon']
  ];
  menu(items,box.right-224,box.bottom+5);
}
async function fire(event,button) {
  const name=button.dataset.action, id=button.dataset.id;
  const data=button.dataset;
  if (!name) return;
  if (!['main-menu','shortcut-menu'].includes(name)) closeMenu();
  if (['catalog','gaming','studio','bookmarks','history','downloads','settings','profile','shield','city','site-info','welcome','look','migration','account','handoff'].includes(name)) {openPanel(name);return;}
  if (['back','forward','reload','reopen','private','print'].includes(name)) {await call(name);return;}
  if (['close','select'].includes(name)) {await call(name,id);return;}
  if (['pin','sleep','sleep-allow'].includes(name)) {const ok=await call(name,{id});if(ok===false)notice(t('Nie można teraz uśpić tej karty','This tab cannot sleep right now'));return;}
  if (['minimize','maximize','window-close','fullscreen'].includes(name)) {await call('window',name==='window-close'?'close':name);return;}
  if (name==='focus-address') {focusAddress();return;}
  if (name==='new') {closePanel();await call('new');focusAddress();return;}
  if (name==='home') {ctx.focusHome();return;}
  if (name==='visit'||name==='open-tab') {await go(data.url,name==='open-tab'||event.ctrlKey||event.metaKey);return;}
  if (name==='main-menu') {mainMenu(button);return;}
  if (name==='panel-close') {closePanel();return;}
  if (name==='sidebar'||name==='vertical-tabs') {const key=name==='sidebar'?'sidebar':'vertical';await setting(key,!ctx.state.settings[key]);return;}
  if (name==='bookmark') {
    if (ctx.state.privateMode) return;
    const ok=await call('bookmark');
    notice(ok?t('Dodano zakładkę','Bookmark added'):t('Usunięto zakładkę','Bookmark removed'));
    return;
  }
  if (name==='find') {find();return;}
  if (name==='find-close') {closeFind();return;}
  if (name.startsWith('find-')) {findUpdate(name==='find-back',true);return;}
  if (name==='zoom-in'||name==='zoom-out') {await call('zoom',name==='zoom-in'?.1:-.1);return;}
  if (name==='night-site'||name==='shield-site') {
    const result=await call(name);
    if (here()) notice(result?t('Dodano wyjątek witryny','Site exception added'):t('Usunięto wyjątek witryny','Site exception removed'));
    return;
  }
  if (name==='copy') {await call('copy',data.value);return;}
  if (name==='copy-selection'||name==='paste'||name==='select-all') {await call('page-edit',name==='copy-selection'?'copy':name);return;}
  if (name==='shortcut-menu') {
    const box=button.getBoundingClientRect();
    menu([['shortcut-edit',t('Edytuj skrót','Edit shortcut'),'edit','data-index="'+data.index+'"'],['shortcut-remove',t('Usuń skrót','Remove shortcut'),'close','data-index="'+data.index+'"']],box.left-125,box.bottom);
    return;
  }
  if (await widgetAction(ctx,name,data)) return;
  if (await setupAction(ctx,name,data)) return;
  await panelAction(ctx,name,data);
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]');
  if (button) {event.preventDefault();void fire(event,button);return;}
  if (event.target===$('overlay')) closePanel();
  if (!event.target.closest('#context')) closeMenu();
});
document.addEventListener('submit',event=>{
  event.preventDefault();
  if (event.target===$('address-form')) void go($('address').value);
  if (event.target===$('home-search')) {const text=$('search').value; $('search').value='';void go(text);}
  if (event.target.id==='city-form') void panelAction(ctx,'city-search',{});
  if (event.target.id==='quick-form') void panelAction(ctx,'shortcut-save',{});
  if (event.target.id==='account-form') void panelAction(ctx,'account-submit',{});
});
document.addEventListener('input',event=>{
  const el=event.target;
  if (el.id==='find-input') findUpdate();
  if (el.id==='settings-search') {ctx.search=el.value;drawPanel({preserve:true});}
  if (el.id==='history-search') {ctx.historyFilter=el.value;drawPanel({preserve:true});}
  if (el.dataset.look&&['range','color'].includes(el.type)) changeLook(ctx,el);
  if (el.dataset.theme) catalogTheme(ctx,el);
  if (el.id==='city-query') ctx.cityQuery=el.value;
});
document.addEventListener('change',event=>{
  const el=event.target;
  if (el.dataset.look||el.dataset.lookArea) changeLook(ctx,el);
  else if (el.hasAttribute('data-import-source')||el.dataset.importKind) changeImport(ctx,el);
  else if (el.dataset.setting) {
    const value=el.type==='checkbox'?el.checked:el.type==='range'||el.type==='number'?Number(el.value):el.value;
    const generation=++modeGeneration;
    void setting(el.dataset.setting,value).then(()=>{if(generation===modeGeneration&&ctx.panel)drawPanel({preserve:true});});
  } else if (el.dataset.widgetInput) void widgetChange(ctx,el);
  else void panelChange(ctx,el);
});
document.addEventListener('keydown',event=>{
  if (event.key==='Escape') {
    if (!$('context').hidden) closeMenu();
    else if (ctx.panel) closePanel();
    else if (!$('findbar').hidden) closeFind();
  }
  if (event.key==='Enter'&&event.target.id==='find-input') {event.preventDefault();findUpdate(event.shiftKey,true);}
  if (event.key==='Tab'&&ctx.panel) {
    const matches=[...$('drawer').querySelectorAll('button:not(:disabled),input:not(:disabled),select,textarea,[href]')].filter(el=>el.offsetParent);
    const first=matches[0],last=matches.at(-1);
    if (event.shiftKey && (document.activeElement===first||document.activeElement===$('drawer'))) {event.preventDefault();last?.focus();}
    else if (!event.shiftKey && document.activeElement===last) {event.preventDefault();first?.focus();}
  }
});
document.addEventListener('contextmenu',event=>{
  const el=event.target.closest('.tab');
  if (el) {event.preventDefault();const item=ctx.state.tabs.find(item=>item.id===el.dataset.id);if(item)tabMenu(item,event.clientX,event.clientY);}
});
document.addEventListener('dragstart',event=>{
  const el=event.target.closest('.tab');
  if (el) {draggableTab=el.dataset.id;event.dataTransfer.setData('text/void-tab',draggableTab);}
  const widget=event.target.closest('.widget[draggable=true]');
  if (widget) event.dataTransfer.setData('text/void-widget',widget.dataset.index);
});
document.addEventListener('dragover',event=>{if ((draggableTab&&event.target.closest('.tab'))||event.target.closest('.widget[draggable=true]'))event.preventDefault();});
document.addEventListener('dragend',()=>{draggableTab=null;});
document.addEventListener('drop',event=>{
  const el=event.target.closest('.tab');
  if (el&&draggableTab) {event.preventDefault();void call('move',{id:draggableTab,before:el.dataset.id});}
  else if (event.target.closest('.widget[draggable=true]')) {event.preventDefault();void widgetDrop(ctx,event);}
});
$('address').addEventListener('focus',()=>$('address-hint').hidden=true);
$('address').addEventListener('blur',()=>{if(ctx.state)$('address-hint').hidden=!!tab()?.url;});
api.onState(onState);
api.onUI((name,value)=>{
  if (name==='notice') notice(value);
  if (name==='focus-address') {closePanel();focusAddress();}
  if (name==='close-panel') {closeMenu();closePanel();}
  if (name==='find') find();
  if (name==='panel') openPanel(value);
  if (name==='update-ready') {
    ctx.update=value;
    if (ctx.panel==='settings'&&ctx.section==='updates') drawPanel();
    notice(t('Pobrano aktualizację. Zainstaluje się przy następnym uruchomieniu.','Update downloaded. It will install on next launch.'));
  }
  if (name==='find-result'&&$('find-count')) $('find-count').textContent=value.active+'/'+value.count;
  if (name==='site-menu') {
    const items=[];
    if (value.link) items.push(['open-tab',t('Otwórz odnośnik w nowej karcie','Open link in new tab'),'external','data-url="'+esc(value.link)+'"'],['copy',t('Kopiuj adres odnośnika','Copy link address'),'globe','data-value="'+esc(value.link)+'"']);
    if (value.selection) items.push(['copy',t('Kopiuj zaznaczenie','Copy selection'),'check','data-value="'+esc(value.selection)+'"']);
    if (value.editable) items.push(['paste',t('Wklej','Paste'),'edit']);
    items.push(['back',t('Wstecz','Back'),'back'],['reload',t('Odśwież','Reload'),'rerun'],['print',t('Drukuj','Print'),'external']);
    menu(items,value.x,value.y);
  }
});
window.addEventListener('resize',applyLayout);
document.addEventListener('visibilitychange',()=>{
  if (ctx.panel==='look') refreshLook(ctx);
  else if (ctx.state) applyTheme(ctx.state.settings,ctx.state);
  if (!document.hidden) {time();void refreshDynamic();}
});
setInterval(()=>{if(!document.hidden){time();void refreshDynamic();}},1000);
const initial=await call('state');
if (initial) onState(initial);
