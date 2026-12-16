import { SHORTCUTS, WIDGETS, esc, t, number, timeElapsed } from './locale.js';
import { icon } from './icons.js';
import { importPanel, lookPanel } from './setup.js';

const settingsSections={
  general:['Ogólne','General','settings'],appearance:['Wygląd','Appearance','studio'],migration:['Import danych','Import data','downloads'],glass:['Void Glass','Void Glass','grid'],
  studio:['Void Studio','Void Studio','studio'],widgets:['Void Widgets','Void Widgets','grid'],performance:['Void Performance','Void Performance','bolt'],
  night:['Void Night','Void Night','moon'],shield:['Void Shield','Void Shield','shield'],gaming:['Gaming Hub','Gaming Hub','game'],
  privacy:['Prywatność i bezpieczeństwo','Privacy and security','lock'],extensions:['Rozszerzenia','Extensions','grid'],downloads:['Pobieranie','Downloads','downloads'],
  media:['YouTube i multimedia','YouTube and media','play'],home:['Strona startowa','Home page','home'],search:['Wyszukiwarki','Search engines','search'],
  keys:['Skróty klawiaturowe','Keyboard shortcuts','bolt'],language:['Język','Language','globe'],account:['Void Account','Void Account','user'],updates:['Aktualizacje','Updates','rerun'],about:['O Void Browser','About Void Browser','globe']
};
const themeLabels={
  background:['Tło','Background'],surface:['Panele','Surfaces'],accent:['Akcent','Accent'],glow:['Poświata','Glow'],text:['Tekst','Text'],
  secondary:['Tekst dodatkowy','Secondary text'],active:['Aktywna karta','Active tab'],inactive:['Nieaktywna karta','Inactive tab'],
  address:['Pasek adresu','Address bar'],sidebar:['Panel boczny','Sidebar'],button:['Przyciski','Buttons']
};
const glassLabels={chrome:['Paski przeglądarki','Browser chrome'],side:['Panel boczny','Sidebar'],panel:['Panele i menu','Panels and menus'],
  home:['Strona nowej karty','New tab page'],widgets:['Widżety','Widgets'],toast:['Komunikaty','Notifications']};
const localInput=(type,id,value='',placeholder='')=>'<input type="'+type+'" class="form-field" id="'+id+'" value="'+esc(value)+'" placeholder="'+esc(placeholder)+'">';
const message=text=>'<p class="empty">'+esc(text)+'</p>';
const line=(label,content)=>'<label class="setting"><span>'+esc(label)+'</span>'+content+'</label>';
const toggle=(label,key,value)=>line(label,'<input type="checkbox" data-setting="'+key+'"'+(value?' checked':'')+'>');
const options=(values,current)=>values.map(item=>{
  const [value,label]=Array.isArray(item)?item:[item,item];
  return '<option value="'+esc(value)+'"'+(value===current?' selected':'')+'>'+esc(label)+'</option>';
}).join('');
const select=(label,key,values,current)=>line(label,'<select class="form-field" data-setting="'+key+'">'+options(values,current)+'</select>');
const input=(label,key,type,value,min='',max='')=>line(label,'<input class="form-field" type="'+type+'" data-setting="'+key+'" value="'+esc(value)+'" min="'+min+'" max="'+max+'">');
const title=item=>t(item[0],item[1]);
const attr=(key,value)=>'data-'+key+'="'+esc(value)+'"';
const disabled=value=>value?' disabled':'';
const storedCount=state=>new Intl.NumberFormat().format(state.blocked);
const bars=items=>'<div class="widget-metrics">'+items.map(([name,value])=>'<span>'+esc(name)+'<strong>'+esc(value)+'</strong></span>').join('')+'</div>';
export function applyTheme(s,state) {
  const root=document.documentElement;
  const theme=s.theme;
  const properties={
    background:'void-background',surface:'void-surface',accent:'void-accent',glow:'void-glow',text:'void-text',
    secondary:'void-text-secondary',active:'active',inactive:'inactive',address:'address',sidebar:'sidebar',button:'button'
  };
  for (const [key,property] of Object.entries(properties)) root.style.setProperty('--'+property,theme[key]);
  root.style.setProperty('--radius',theme.radius+'px');
  root.style.setProperty('--duration',theme.animation+'ms');
  root.style.setProperty('--type','"'+theme.font+'",sans-serif');
  root.style.fontSize=14*theme.scale/100+'px';
  root.style.colorScheme=theme.background.toUpperCase()==='#EAF3FA'?'light':'dark';
  const still=s.profile==='GAMING'||s.profile==='ECO'||s.reduced||s.glass==='Performance';
  const homeAnimation=!still&&!document.hidden&&!document.getElementById('home').hidden;
  const wallpaper=theme.wallpaper && (!theme.wallpaper.startsWith('data:image/gif')||homeAnimation)?'url("'+theme.wallpaper+'")':'none';
  root.style.setProperty('--wallpaper',wallpaper);
  root.style.setProperty('--gradient',theme.gradient?'1':'0');
  root.style.setProperty('--blur',s.blur+'px');
  root.style.setProperty('--opacity',Math.max(s.glass==='Frosted'?69:45,s.opacity)+'%');
  root.style.setProperty('--sat',s.saturation+'%');
  root.style.setProperty('--tint',s.tint);
  for (const area of Object.keys(glassLabels)) for (const el of document.querySelectorAll('.glass-'+area)) el.toggleAttribute('data-glass',s.glassAreas.includes(area));
  const fx=!['Solid','Performance'].includes(s.glass)&&!['ECO','GAMING'].includes(s.profile);
  document.body.classList.toggle('fx',fx);
  document.body.classList.toggle('native-fx',fx&&state.glassNative);
  document.body.classList.toggle('still',still);
  document.body.classList.toggle('rgb',theme.rgb&&!still);
}
function drawerHeader(ctx,label,ic) {
  return '<div class="drawer-header"><h2>'+icon(ic,23)+esc(label)+'</h2>'+ctx.action('panel-close',t('Zamknij panel','Close panel'),'close')+'</div>';
}
function quickVisit(ctx,item,secondary='') {
  return '<button class="list-link" data-action="visit" '+attr('url',item.url)+'><span class="truncate"><strong>'+esc(item.title||item.url)+'</strong><small>'+esc(secondary||item.url)+'</small></span></button>';
}
function studio(ctx) {
  const {state,textButton}=ctx;
  const draft=ctx.editing||state.settings.theme;
  const template=Object.keys(state.presets).map(name=>textButton('theme-preset',name,'',attr('name',name),'secondary')).join('');
  const fields=Object.entries(themeLabels).map(([key,label])=>line(title(label),'<input class="form-field" type="color" data-theme="'+key+'" value="'+esc(draft[key])+'">')).join('');
  const range=(key,pl,en,min,max)=>line(t(pl,en),'<input type="range" min="'+min+'" max="'+max+'" data-theme="'+key+'" value="'+draft[key]+'">');
  const tick=(key,pl,en)=>line(t(pl,en),'<input type="checkbox" data-theme="'+key+'"'+(draft[key]?' checked':'')+'>');
  const saved=Object.keys(state.settings.themes).map(name=>'<div class="list-row">'+textButton('theme-load',name,'studio',attr('name',name),'quiet')+
    textButton('theme-duplicate',t('Duplikuj','Duplicate'),'',attr('name',name),'quiet')+textButton('theme-remove',t('Usuń','Remove'),'',attr('name',name),'quiet')+'</div>').join('');
  return '<div class="stack"><div class="flow">'+template+'</div><div class="settings-body"><h3>'+t('Paleta i układ','Palette and layout')+'</h3><div class="color-grid">'+fields+'</div>'+
    range('radius','Zaokrąglenie','Corner radius',0,32)+range('scale','Skala tekstu','Text scale',85,130)+range('animation','Czas animacji (ms)','Animation duration (ms)',0,600)+
    line(t('Czcionka','Typeface'),'<select class="form-field" data-theme="font">'+options(['Segoe UI','Bahnschrift','Arial','Consolas','Georgia'],draft.font)+'</select>')+
    tick('rgb','Oświetlenie RGB','RGB lighting')+tick('gradient','Fioletowa poświata tła','Background glow')+
    line(t('Tapeta PNG, JPG, WebP lub GIF','PNG, JPG, WebP or GIF wallpaper'),'<input class="form-field" type="file" id="wallpaper-file" accept="image/png,image/jpeg,image/webp,image/gif">')+
    '<div class="flow">'+textButton('wallpaper-remove',t('Usuń tapetę','Remove wallpaper'),'close')+textButton('go-glass','Void Glass','grid')+'</div></div>'+
    '<div class="row">'+localInput('text','theme-name',ctx.themeName||'',t('Nazwa motywu','Theme name'))+textButton('theme-save',t('Zapisz motyw','Save theme'),'check')+'</div>'+
    '<div class="flow">'+textButton('theme-apply',t('Zastosuj','Apply'),'check','','primary')+textButton('theme-reset',t('Przywróć Original Void','Restore Original Void'),'rerun')+textButton('theme-export',t('Eksportuj','Export'),'downloads')+
    '<label class="secondary file-label">'+t('Importuj JSON','Import JSON')+' <input type="file" id="theme-file" accept=".json,application/json"></label></div>'+saved+'</div>';
}
function performance(ctx) {
  const {settings:s}=ctx.state;
  return select(t('Profil wydajności','Performance profile'),'profile',['ECO','BALANCED','GAMING','CUSTOM'],s.profile)+
    input(t('Usypianie po (min), profil CUSTOM','Sleep after (min), CUSTOM profile'),'sleepMinutes','number',s.sleepMinutes,2,240)+
    toggle(t('Ogranicz animacje','Reduce animations'),'reduced',s.reduced)+
    message(t('Uśpienie zwalnia proces karty. Wyraź zgodę dla wybranych kart w ich menu. Karty przypięte, używające multimediów lub pobierające pliki są chronione.','Sleeping releases the page process. Opt in from a tab’s menu. Pinned tabs and tabs using media or downloading files are protected.'));
}
function knownPermissions(ctx,onlyActive=false) {
  const {state,here}=ctx;
  const host=here()?.origin;
  const origins=onlyActive?[host].filter(Boolean):Object.keys(state.permissions);
  if (!origins.length) return message(t('Brak zapisanych uprawnień','No stored permissions'));
  return origins.map(origin=>{
    const values=state.permissions[origin]||{};
    const keys=onlyActive?['media','notifications','geolocation','clipboard-read']:Object.keys(values);
    return '<h3>'+esc(origin)+'</h3>'+keys.map(key=>{
      const label={media:t('Kamera i mikrofon','Camera and microphone'),notifications:t('Powiadomienia','Notifications'),geolocation:t('Lokalizacja','Location'),'clipboard-read':t('Odczyt schowka','Read clipboard')}[key]||key;
      return line(label,'<select class="form-field" data-permission="'+esc(key)+'" data-origin="'+esc(origin)+'"'+disabled(!origin.startsWith('https://'))+'>'+
        options([['ask',t('Pytaj','Ask')],['deny',t('Blokuj','Block')],['allow',t('Zezwalaj','Allow')]],values[key]||'ask')+'</select>');
    }).join('');
  }).join('');
}
function themeGrid(ctx) {
  return '<div class="flow">'+Object.keys(ctx.state.presets).map(name=>ctx.textButton('theme-direct',name,'studio',attr('name',name))).join('')+'</div>';
}
function settingsBody(ctx) {
  const {state,textButton}=ctx, s=state.settings;
  switch (ctx.section) {
    case 'general': return toggle(t('Przywróć poprzednią sesję','Restore previous session'),'restore',s.restore)+
      toggle(t('Zawsze używaj HTTPS','Always use HTTPS'),'httpsOnly',s.httpsOnly)+
      '<div class="flow">'+textButton('profile',t('Profile użytkowników','User profiles'),'user')+textButton('private',t('Okno prywatne','Private window'),'private')+'</div>';
    case 'appearance': return textButton('look',t('Szybka konfiguracja','Quick setup'),'sliders','','primary')+
      toggle(t('Pionowe karty','Vertical tabs'),'vertical',s.vertical)+toggle(t('Pokaż panel boczny','Show sidebar'),'sidebar',s.sidebar)+
      toggle(t('Ogranicz animacje','Reduce animations'),'reduced',s.reduced)+themeGrid(ctx);
    case 'migration': return state.privateMode?message(t('Import jest dostępny w zwykłym profilu.','Import is available in a regular profile.')):
      textButton('migration',t('Importuj z innej przeglądarki','Import from another browser'),'downloads','','primary');
    case 'glass': return select(t('Profil szkła','Glass profile'),'glass',['Glass','Frosted','Mica','Solid','Performance'],s.glass)+
      input(t('Rozmycie wewnątrz aplikacji','In-app blur'),'blur','range',s.blur,0,32)+input(t('Krycie paneli','Panel opacity'),'opacity','range',s.opacity,45,100)+
      input(t('Nasycenie','Saturation'),'saturation','range',s.saturation,50,175)+input(t('Kolor nakładki','Overlay tint'),'tint','color',s.tint)+
      '<div class="catalog">'+Object.entries(glassLabels).map(([key,label])=>'<label><input type="checkbox" data-glass-area="'+key+'"'+(s.glassAreas.includes(key)?' checked':'')+'>'+esc(title(label))+'</label>').join('')+'</div>'+
      message(state.glassNative?t('Systemowe Mica i Acrylic stosują ustawienia rozmycia systemu Windows. Suwaki sterują efektem w interfejsie aplikacji.','Mica and Acrylic use Windows’ system blur. These controls apply to the in-app effect.'):
        t('Systemowe Mica i Acrylic wymagają Windows 11 22H2. Dostępny efekt wewnątrz aplikacji.','System Mica and Acrylic require Windows 11 22H2. In-app glass is available.'));
    case 'studio': return textButton('studio',t('Otwórz kreator motywów','Open Theme Creator'),'studio','','primary')+themeGrid(ctx);
    case 'widgets': return textButton('catalog',t('Otwórz katalog widżetów','Open widget catalog'),'grid','','primary')+
      message(t('Układ, kolory i rozmiar można zmienić w trybie edycji strony startowej.','Use Home edit mode to change layout, color, and size.'));
    case 'performance': return performance(ctx);
    case 'night': return select(t('Tryb','Mode'),'night',[['off',t('Wyłączony','Off')],['on',t('Zawsze','Always')],['system',t('Motyw systemowy','System theme')],['schedule',t('Harmonogram','Schedule')]],s.night)+
      input(t('Od','From'),'nightFrom','time',s.nightFrom)+input(t('Do','Until'),'nightTo','time',s.nightTo)+
      input(t('Jasność','Brightness'),'brightness','range',s.brightness,0,150)+input(t('Kontrast','Contrast'),'contrast','range',s.contrast,0,150)+
      input(t('Nasycenie','Saturation'),'nightSaturation','range',s.nightSaturation,0,150)+input(t('Temperatura','Temperature'),'temperature','range',s.temperature,0,100)+
      (ctx.here()?textButton('night-site',t('Przełącz wyjątek bieżącej witryny','Toggle current site exception'),'moon'):'')+
      '<h3>'+t('Wyjątki','Exceptions')+'</h3>'+exceptionList(ctx,'nightExceptions');
    case 'shield': return shieldPanel(ctx);
    case 'gaming': return textButton('gaming',t('Otwórz Gaming Hub','Open Gaming Hub'),'game','','primary')+performance(ctx);
    case 'privacy': return toggle(t('Zawsze używaj HTTPS','Always use HTTPS'),'httpsOnly',s.httpsOnly)+
      '<div class="flow">'+textButton('confirm-clear-history',t('Wyczyść historię','Clear history'),'history','','danger')+
      textButton('confirm-clear-web',t('Wyczyść cookies, dane witryn i cache','Clear cookies, site data and cache'),'shield','','danger')+'</div>'+knownPermissions(ctx);
    case 'extensions': return message(t('Electron obsługuje podzbiór API rozszerzeń. Instalacja bezpośrednio z Chrome Web Store jest niedostępna.','Electron supports a subset of extension APIs. Direct installation from the Chrome Web Store is unavailable.'))+
      '<div class="flow">'+textButton('extensions-list',t('Pokaż załadowane rozszerzenia','List loaded extensions'),'grid')+
      (!state.privateMode?textButton('extension-install',t('Wczytaj lokalny folder','Load local folder'),'folder'):'')+'</div>'+
      (ctx.extensions||[]).map(item=>'<div class="list-row"><span class="grow">'+esc(item.name)+' '+esc(item.version)+'</span>'+
      textButton('extension-remove',t('Usuń','Remove'),'close',attr('id',item.id))+'</div>').join('');
    case 'downloads': return toggle(t('Pytaj, gdzie zapisać plik','Ask where to save files'),'askDownload',s.askDownload)+textButton('downloads',t('Menedżer pobierania','Download manager'),'downloads');
    case 'media': return media(ctx);
    case 'home': return '<div class="flow">'+textButton('studio',t('Motyw i tapeta','Theme and wallpaper'),'studio')+textButton('city',t('Pogoda i miasto','Weather and city'),'weather')+
      textButton('catalog',t('Widżety','Widgets'),'grid')+textButton('shortcut-add',t('Dodaj skrót','Add shortcut'),'plus')+'</div>'+
      message(s.city?s.city.name:t('Nie wybrano miasta.','No city selected.'));
    case 'search': return select(t('Domyślna wyszukiwarka','Default search engine'),'engine',['DuckDuckGo','Google','Bing','Brave'],s.engine);
    case 'keys': return '<div class="stack">'+SHORTCUTS.map(([key,pl,en])=>'<div class="row"><span class="grow">'+esc(t(pl,en))+'</span><kbd class="soft-key">'+esc(key)+'</kbd></div>').join('')+'</div>';
    case 'language': return select(t('Język interfejsu','Interface language'),'language',[['pl','Polski'],['en','English']],s.language);
    case 'account': return state.privateMode?message(t('Otwórz zwykłe okno, aby użyć konta.','Open a regular window to use your account.')):textButton('account','Void Account','user','','primary');
    case 'updates': {
      const update=ctx.update;
      const status={unconfigured:t('Kanał aktualizacji nie jest skonfigurowany.','The update channel is not configured.'),current:t('Ta wersja jest aktualna.','You are up to date.'),
        available:t('Dostępna wersja','Available version')+' '+(update?.version||''),
        downloading:t('Pobieranie aktualizacji.','Downloading update.'),
        ready:t('Aktualizacja jest gotowa do zainstalowania przy następnym uruchomieniu.','The update is ready to install on next launch.'),
        error:t('Nie udało się potwierdzić aktualizacji.','The update could not be verified.')};
      return message(t('Zainstalowana wersja','Installed version')+' '+state.version)+
        '<div class="flow">'+textButton('update-check',t('Sprawdź aktualizacje','Check for updates'),'rerun')+
        (update?.state==='available'?textButton('update-save',t('Zapisz zweryfikowaną aktualizację','Save verified update'),'downloads'):'')+
        (update?.state==='ready'?textButton('update-install',t('Zainstaluj i uruchom ponownie','Install and restart'),'rerun','','primary'):'')+'</div>'+
        (update?message(status[update.state]||''):'');
    }
    case 'about': return '<div class="row"><img alt="" src="/logo.svg" width="56" height="56"><div><h3>Void Browser '+esc(state.version)+'</h3><p>Beyond the ordinary.</p></div></div><p>Chromium '+esc(state.chromium)+' · Electron '+esc(state.electron)+'</p>';
    default: return '';
  }
}
function exceptionList(ctx,key) {
  const list=ctx.state.settings[key];
  return list.length?list.map(host=>'<div class="list-row"><span class="grow">'+esc(host)+'</span>'+ctx.textButton('exception-remove',t('Usuń','Remove'),'close',attr('key',key)+' '+attr('host',host),'quiet')+'</div>').join(''):
    message(t('Brak wyjątków','No exceptions'));
}
function shieldPanel(ctx) {
  const {state,textButton,here}=ctx,s=state.settings;
  const host=here()?.hostname;
  const exempt=host && s.exceptions.includes(host);
  return toggle(t('Blokuj reklamy i trackery','Block ads and trackers'),'shield',s.shield)+
    bars([[t('Zablokowane żądania','Blocked requests'),storedCount(state)],[t('Silnik','Engine'),'Ghostery'],[t('Filtry','Filters'),state.shieldStatus==='ready'?t('Gotowe','Ready'):t('Niedostępne','Unavailable')]])+
    '<h3>EasyList · EasyPrivacy</h3>'+message(t('Filtrowanie sieciowe działa na listach EasyList i EasyPrivacy.','Network filtering uses EasyList and EasyPrivacy.'))+
    '<div class="flow">'+textButton('shield-update',t('Zaktualizuj filtry','Update filters'),'rerun')+(host?textButton('shield-site',exempt?t('Włącz dla tej witryny','Enable for this site'):t('Wyłącz dla tej witryny','Disable for this site'),'globe'):'')+
    '</div><h3>'+t('Wyjątki','Exceptions')+'</h3>'+exceptionList(ctx,'exceptions');
}
function metrics(ctx) {
  const data=ctx.resources;
  if (!data) return message(t('Odczytywanie zasobów…','Reading system resources…'));
  return bars([['CPU',data.cpu===null?'—':data.cpu+'%'],['RAM',number(data.ram/1024)+' / '+number(data.total/1024)+' GB'],
    ['GPU',data.gpuUsage==null?'—':number(data.gpuUsage)+'%']])+
    message('GPU '+(data.gpu.gpu_compositing||'—')+' · '+t('dekodowanie wideo','video decode')+' '+(data.gpu.video_decode||'—'))+
    '<table class="performance-table"><thead><tr><th>'+t('Karta','Tab')+'</th><th>PID</th><th>CPU</th><th>RAM</th></tr></thead><tbody>'+
    data.tabs.map(tab=>{
      const metric=data.metrics.find(item=>item.pid===tab.pid);
      return '<tr><td>'+esc(tab.title||tab.url||t('Nowa karta','New tab'))+'</td><td>'+(tab.pid||'—')+'</td><td>'+(metric?number(metric.cpu)+'%':'—')+'</td><td>'+(metric?metric.ram+' MB':'—')+'</td></tr>';
    }).join('')+'</tbody></table>'+message(t('Karty współdzielące PID pokazują metryki tego samego procesu.','Tabs sharing a PID show metrics from the same process.'));
}
function media(ctx) {
  const video=document.createElement('video');
  const capabilities=[['AV1','video/mp4; codecs="av01.0.08M.08"'],['VP9','video/webm; codecs="vp9"'],['H.264','video/mp4; codecs="avc1.42E01E"']];
  const tabs=ctx.state.tabs.filter(item=>item.playing);
  return message(t('Steruj odtwarzaniem w aktywnej karcie lub w karcie z grającym materiałem.','Control playback in the current tab or a tab playing media.'))+
    '<div class="flow">'+ctx.textButton('media-toggle',t('Odtwórz / wstrzymaj','Play / pause'),'play')+ctx.textButton('media-mute',t('Przełącz dźwięk','Toggle mute'),'volume')+
    ctx.textButton('media-pip','Picture-in-Picture','external')+ctx.textButton('fullscreen',t('Pełny ekran','Full screen'),'fullscreen')+'</div>'+
    '<h3>'+t('Obsługa kodeków w środowisku','Runtime codec support')+'</h3>'+bars(capabilities.map(([name,mime])=>[name,video.canPlayType(mime)?t('Dostępny','Available'):'—']))+
    (tabs.length?'<h3>'+t('Odtwarzanie','Playback')+'</h3>'+tabs.map(tab=>message(tab.title||tab.url)).join(''):'');
}
function dlPanel(ctx) {
  const {state,textButton}=ctx;
  const states={progressing:t('Pobieranie','Downloading'),completed:t('Ukończono','Completed'),interrupted:t('Przerwano','Interrupted'),cancelled:t('Anulowano','Cancelled')};
  if (!state.downloads.length) return message(t('Brak pobranych plików','No downloaded files'));
  return state.downloads.map(item=>{
    const status=item.paused?t('Wstrzymano','Paused'):states[item.state]||item.state;
    const size=item.total>0?Math.round(item.received/item.total*100)+'%':Math.round(item.received/1024)+' KB';
    const cmd=(name,label,ic)=>textButton('download-command',label,ic,attr('id',item.id)+' '+attr('command',name),'quiet');
    return '<div class="list-row"><div class="grow"><strong>'+esc(item.name)+'</strong><p>'+esc(status+' · '+size)+'</p></div>'+
      (['progressing','interrupted'].includes(item.state)?cmd(item.paused||item.state==='interrupted'?'resume':'pause',item.paused||item.state==='interrupted'?t('Wznów','Resume'):t('Wstrzymaj','Pause'),'pause')+
        cmd('cancel',t('Anuluj','Cancel'),'close'):item.state==='completed'?cmd('reveal',t('Pokaż plik','Show file'),'folder'):'')+
      (item.state!=='progressing'?cmd('remove',t('Usuń wpis','Remove entry'),'close'):'')+'</div>';
  }).join('');
}
function bookmarkPanel(ctx) {
  const {state,textButton}=ctx;
  const groups=new Map();
  for (const item of state.bookmarks) {
    const group=item.folder||t('Bez folderu','No folder');
    if (!groups.has(group)) groups.set(group,[]);
    groups.get(group).push(item);
  }
  return '<div class="flow">'+textButton('bookmark',t('Przełącz zakładkę','Toggle bookmark'),'star','','primary')+
    textButton('bookmark-import',t('Import HTML','Import HTML'),'folder')+textButton('bookmark-export',t('Eksport HTML','Export HTML'),'downloads')+
    (!state.privateMode?textButton('migration',t('Z innej przeglądarki','From another browser'),'globe'):'')+'</div>'+
    (groups.size?[...groups].map(([group,items])=>'<h3>'+esc(group)+'</h3>'+items.map(item=>'<div class="list-row">'+quickVisit(ctx,item)+
      textButton('bookmark-edit',t('Edytuj','Edit'),'edit',attr('id',item.id),'quiet')+'</div>').join('')).join(''):message(t('Brak zakładek','No bookmarks')));
}
function historyPanel(ctx) {
  const {state,textButton}=ctx;
  if (state.privateMode) return message(t('Historia w oknie prywatnym jest wyłączona.','History is disabled in this private window.'));
  const list=ctx.historical||state.history;
  const filter=ctx.historyFilter.trim().toLowerCase();
  const visible=filter?list.filter(item=>[item.url,item.title].some(value=>String(value).toLowerCase().includes(filter))):list;
  return '<div class="row">'+localInput('search','history-search',ctx.historyFilter,t('Szukaj w historii','Search history'))+
    textButton('confirm-clear-history',t('Wyczyść historię','Clear history'),'history','','danger')+'</div>'+
    (visible.length?visible.map(item=>'<div class="list-row">'+quickVisit(ctx,item,new Date(item.time).toLocaleString(ctx.locale()))+'</div>').join(''):
      message(t('Brak wpisów w historii','No history entries')));
}
function settingsPanel(ctx) {
  const search=ctx.search.trim().toLowerCase();
  const items=Object.entries(settingsSections).filter(([id,item])=>!search || (title(item)+' '+id).toLowerCase().includes(search));
  const body=search&&!items.some(([id])=>id===ctx.section)?'<div class="stack">'+
    (items.length?items.map(([id,item])=>ctx.textButton('settings-section',title(item),item[2],attr('section',id),'quiet')).join(''):
      message(t('Brak pasujących sekcji','No matching sections')))+'</div>':settingsBody(ctx);
  return localInput('search','settings-search',ctx.search,t('Szukaj w ustawieniach','Search settings'))+
    '<div class="settings-layout"><nav class="settings-nav">'+(search?items:Object.entries(settingsSections)).map(([id,item])=>
      ctx.textButton('settings-section',title(item),item[2],attr('section',id),'quiet'+(id===ctx.section?' active':''))).join('')+
    '</nav><div class="settings-body">'+body+'</div></div>';
}
function catalog(ctx) {
  return '<div class="stack"><p>'+t('Wybierz widżety, które mają się pojawić w nowej karcie.','Choose the widgets to show on your new tab.')+'</p><div class="catalog">'+
    Object.entries(WIDGETS).map(([id,item])=>'<label><input type="checkbox" data-widget-pick="'+id+'"'+(ctx.pickedWidgets.has(id)?' checked':'')+'>'+icon(item[2],16)+esc(title(item))+'</label>').join('')+
    '</div><div class="flow">'+ctx.textButton('catalog-save',t('Zapisz widżety','Save widgets'),'check','','primary')+
    ctx.textButton('catalog-edit',t('Zapisz i edytuj układ','Save and edit layout'),'drag')+'</div></div>';
}
function cityPanel(ctx) {
  const results=ctx.cityResults;
  return '<div class="stack compact"><p>'+t('Pogoda korzysta z nazwy wybranego miasta i danych Open-Meteo.','Weather uses your selected city and data from Open-Meteo.')+'</p><form class="row" id="city-form">'+
    localInput('search','city-query',ctx.cityQuery,t('Wpisz miasto','Enter a city'))+'<button type="submit" class="primary">'+t('Szukaj','Search')+'</button></form>'+
    (results?.length?results.map((city,index)=>ctx.textButton('city-select',city.name,'location',attr('index',index))).join(''):results?message(t('Nie znaleziono miasta','No city found')):'')+
    (ctx.state.settings.city?ctx.textButton('city-remove',t('Usuń miasto','Remove city'),'close'):'')+'</div>';
}
function accountPanel(ctx) {
  const {account,state,textButton}=ctx;
  const signUp=ctx.accountMode==='register';
  if (state.privateMode) return message(t('Otwórz zwykłe okno, aby użyć konta.','Open a regular window to use your account.'));
  const website=textButton('open-tab',t('Otwórz stronę Void Account','Open the Void Account website'),'external',attr('url','https://bened.pl/Void-Browser/#account'),'quiet');
  if (!account) return message(t('Sprawdzanie sesji…','Checking session…'));
  if (account.signedIn) return '<div class="stack compact"><h3>'+t('Zalogowano jako','Signed in as')+' '+esc(account.username)+'</h3><div class="flow">'+
    textButton('handoff',t('Karty między urządzeniami','Tabs across devices'),'phone')+
    textButton('account-logout',t('Wyloguj','Sign out'),'user')+website+'</div></div>';
  const errors={invalid_credentials:t('Nieprawidłowy login lub hasło.','The username or password is incorrect.'),
    invalid_registration:t('Login od 3 do 30 znaków oraz hasło od 12 do 72 bajtów.','Use a username of 3 to 30 characters and a password of 12 to 72 bytes.'),
    username_unavailable:t('Ta nazwa użytkownika jest zajęta.','That username is taken.'),
    rate_limited:t('Zbyt wiele prób. Spróbuj ponownie za kilka minut.','Too many attempts. Try again in a few minutes.'),
    busy:t('Poczekaj chwilę.','Please wait.')};
  return '<div class="stack compact"><div class="flow">'+textButton('account-mode',t('Zaloguj się','Sign in'),'user','data-mode="login"',!signUp?'primary':'secondary')+
    textButton('account-mode',t('Załóż konto','Create account'),'plus','data-mode="register"',signUp?'primary':'secondary')+'</div>'+
    (account.error?'<p class="warning" role="alert">'+esc(errors[account.error]||t('Usługa konta jest chwilowo niedostępna.','The account service is temporarily unavailable.'))+'</p>':'')+
    '<form class="stack" id="account-form"><label>'+t('Login','Username')+
    '<input class="form-field" name="username" id="account-name" autocomplete="username" minlength="3" maxlength="30" required></label>'+
    '<label>'+t('Hasło','Password')+'<input class="form-field" type="password" id="account-password" name="password" autocomplete="'+(signUp?'new-password':'current-password')+'"'+
    (signUp?' minlength="12"':'')+' maxlength="72" required></label><div class="flow"><button class="primary" type="submit">'+
    t(signUp?'Utwórz Void Account':'Zaloguj się',signUp?'Create Void Account':'Sign in')+'</button>'+website+'</div></form></div>';
}
const playbackLabel=seconds=>String(Math.floor(seconds/60))+':'+String(seconds%60).padStart(2,'0');
function handoffPanel(ctx) {
  const {handoff,textButton}=ctx;
  if (!handoff) return message(t('Pobieranie kart…','Loading tabs…'));
  if (handoff.error==='not_signed_in') return message(t('Zaloguj się do tego samego Void Account na obu urządzeniach.','Sign in to the same Void Account on both devices.'))+
    textButton('account','Void Account','user','','primary');
  if (handoff.error) return message(t('Nie udało się odczytać kart.','Could not load tabs.'))+
    textButton('handoff',t('Spróbuj ponownie','Try again'),'rerun');
  const result=(handoff.tabs||[]).map(item=>'<div class="list-row">'+
    textButton('handoff-open',String(item.title||item.url).slice(0,95)+(Number.isInteger(item.seconds)?' · '+playbackLabel(item.seconds):''),'external',attr('id',item.id),'quiet')+'</div>').join('');
  return '<div class="stack"><div class="flow">'+textButton('handoff-send',t('Wyślij aktywną kartę na Androida','Send active tab to Android'),'phone',ctx.tab()?.url?'':'disabled','primary')+
    textButton('handoff',t('Odśwież','Refresh'),'rerun')+'</div><h3>'+t('Odebrane z Androida','Received from Android')+'</h3>'+
    (result||message(t('Nie ma nowych kart.','No new tabs.')))+'</div>';
}
export function renderPanel(ctx) {
  const {state,textButton,here}=ctx;
  const s=state.settings;
  switch (ctx.panel) {
    case 'settings': return drawerHeader(ctx,t('Ustawienia','Settings'),'settings')+settingsPanel(ctx);
    case 'look': return drawerHeader(ctx,t('Szybka konfiguracja','Quick setup'),'sliders')+lookPanel(ctx);
    case 'migration': return drawerHeader(ctx,t('Przenieś dane przeglądania','Bring your browsing data'),'downloads')+importPanel(ctx);
    case 'account': return drawerHeader(ctx,'Void Account','user')+accountPanel(ctx);
    case 'handoff': return drawerHeader(ctx,t('Karty między urządzeniami','Tabs across devices'),'phone')+handoffPanel(ctx);
    case 'studio': return drawerHeader(ctx,'Void Studio','studio')+studio(ctx);
    case 'catalog': return drawerHeader(ctx,'Void Widgets','grid')+catalog(ctx);
    case 'gaming': return drawerHeader(ctx,'Gaming Hub','game')+performance(ctx)+'<h3>'+t('Zasoby','Resources')+'</h3>'+metrics(ctx)+
      '<h3>'+t('Skróty gamingowe','Gaming shortcuts')+'</h3><div class="flow">'+[['Discord','https://discord.com/app'],['Twitch','https://www.twitch.tv/'],['Steam','https://store.steampowered.com/'],['YouTube','https://www.youtube.com/']].map(([name,url])=>textButton('visit',name,name.toLowerCase(),attr('url',url))).join('')+
      '</div><h3>'+t('Motywy','Themes')+'</h3>'+themeGrid(ctx)+'<h3>'+t('Multimedia','Media')+'</h3>'+media(ctx);
    case 'bookmarks': return drawerHeader(ctx,t('Zakładki','Bookmarks'),'star')+bookmarkPanel(ctx);
    case 'history': return drawerHeader(ctx,t('Historia','History'),'history')+historyPanel(ctx);
    case 'downloads': return drawerHeader(ctx,t('Pobieranie','Downloads'),'downloads')+dlPanel(ctx);
    case 'shield': return drawerHeader(ctx,'Void Shield','shield')+shieldPanel(ctx);
    case 'city': return drawerHeader(ctx,t('Miasto i pogoda','City and weather'),'weather')+cityPanel(ctx);
    case 'site-info': return drawerHeader(ctx,t('Witryna i uprawnienia','Site and permissions'),'lock')+
      message(here()?.protocol==='https:'?t('Połączenie HTTPS zabezpieczone przez Chromium.','HTTPS connection secured by Chromium.'):t('Połączenie HTTP bez szyfrowania.','Unencrypted HTTP connection.'))+knownPermissions(ctx,true);
    case 'profile': return drawerHeader(ctx,t('Profile','Profiles'),'user')+
      state.profiles.map(item=>'<div class="list-row">'+textButton('profile-open',item.name,item.id===state.id?'check':'user',attr('id',item.id),'quiet')+'</div>').join('')+
      '<div class="row">'+localInput('text','profile-name','',t('Nazwa profilu','Profile name'))+textButton('profile-create',t('Utwórz','Create'),'plus')+'</div>'+
      '<div class="flow">'+textButton('private',t('Nowe okno prywatne','New private window'),'private')+
      (!state.privateMode?textButton('account','Void Account','lock'):'')+'</div>';
    case 'welcome': return drawerHeader(ctx,'Void Browser','studio')+
      '<div class="stack compact"><img src="/logo.svg" alt="" width="58" height="58"><h3>Beyond the ordinary.</h3><p>'+
      t('Wybierz język, styl przeglądarki i miasto do prognozy. Zmienisz te opcje w każdej chwili w ustawieniach.','Choose a language, a look, and a forecast city. These options are always available in Settings.')+'</p>'+
      select(t('Język','Language'),'language',[['pl','Polski'],['en','English']],s.language)+
      '<div class="flow">'+textButton('city',t('Wybierz miasto','Choose city'),'location')+textButton('studio','Void Studio','studio')+textButton('welcome-done',t('Zaczynamy','Get started'),'check','','primary')+'</div></div>';
    case 'shortcut': {
      const item=s.shortcuts[ctx.editingIndex];
      return drawerHeader(ctx,item?t('Edytuj skrót','Edit shortcut'):t('Dodaj skrót','Add shortcut'),'plus')+
        '<form id="quick-form" class="stack compact">'+localInput('text','shortcut-title',item?.title,t('Nazwa skrótu','Shortcut name'))+
        localInput('url','shortcut-url',item?.url,t('Adres HTTPS lub HTTP','HTTPS or HTTP address'))+
        '<div class="flow"><button type="submit" class="primary">'+t('Zapisz','Save')+'</button></div></form>';
    }
    case 'tab-group': return drawerHeader(ctx,t('Grupa kart','Tab group'),'folder')+
      '<div class="stack compact">'+localInput('text','tab-group-name',state.tabs.find(item=>item.id===ctx.editingId)?.group,t('Nazwa grupy','Group name'))+
      textButton('group-save',t('Zapisz grupę','Save group'),'check','','primary')+message(t('Pusta nazwa usuwa kartę z grupy.','An empty name removes the tab from its group.'))+'</div>';
    case 'bookmark-edit': {
      const item=state.bookmarks.find(item=>item.id===ctx.editingId);
      return drawerHeader(ctx,t('Edytuj zakładkę','Edit bookmark'),'star')+
        '<div class="stack compact">'+localInput('text','bookmark-title',item?.title,t('Nazwa','Name'))+
        localInput('text','bookmark-folder',item?.folder,t('Folder','Folder'))+'<div class="flow">'+textButton('bookmark-save',t('Zapisz','Save'),'check','','primary')+
        textButton('bookmark-remove',t('Usuń','Remove'),'close','','danger')+'</div></div>';
    }
    case 'decision': return drawerHeader(ctx,t('Potwierdź usunięcie','Confirm deletion'),'alert')+
      '<div class="stack compact">'+message(ctx.approval==='clear-history'?t('Historia tego profilu zostanie usunięta.','This profile’s history will be deleted.'):
        t('Usunięcie danych witryn może wylogować Cię ze stron.','Clearing site data may sign you out of websites.'))+'<div class="flow">'+
      textButton('clear-confirm',t('Usuń dane','Delete data'),'close','','danger')+textButton('panel-close',t('Anuluj','Cancel'))+'</div></div>';
    default: return drawerHeader(ctx,'Void Browser','globe');
  }
}

export function catalogTheme(ctx,element) {
  const key=element.dataset.theme;
  if (!ctx.editing) ctx.editing={...ctx.state.settings.theme};
  ctx.editing[key]=element.type==='checkbox'?element.checked:element.type==='range'?Number(element.value):element.value;
  applyTheme({...ctx.state.settings,theme:ctx.editing},ctx.state);
}
async function setPreset(ctx,name) {
  if (!Object.hasOwn(ctx.state.presets,name)) return;
  const next=ctx.state.presets[name];
  if (name==='Phantom Glass') await ctx.setting('glass','Glass');
  if (name==='Original Void') await ctx.setting('glass','Solid');
  return ctx.setting('theme',next);
}
export async function panelAction(ctx,name,data) {
  const {$,call,notice,openPanel,closePanel,drawPanel,drawHome,setting}=ctx;
  const s=ctx.state.settings;
  switch (name) {
    case 'settings-section': {
      ctx.search='';ctx.section=data.section;
      if (data.section==='updates') ctx.update=await call('update-status');
      drawPanel();return;
    }
    case 'go-glass': openPanel('settings','glass');return;
    case 'theme-direct': await setPreset(ctx,data.name);notice(t('Motyw zastosowany','Theme applied'));return;
    case 'theme-preset':
      if (!Object.hasOwn(ctx.state.presets,data.name)) return;
      ctx.editing={...ctx.state.presets[data.name]};
      ctx.previewGlass=data.name==='Phantom Glass'?'Glass':null;
      applyTheme({...s,theme:ctx.editing,glass:ctx.previewGlass||s.glass},ctx.state);drawPanel();return;
    case 'theme-load': ctx.editing={...s.themes[data.name]};applyTheme({...s,theme:ctx.editing},ctx.state);drawPanel();return;
    case 'theme-apply': {
      if (ctx.editing) await setting('theme',ctx.editing);
      if (ctx.previewGlass) await setting('glass',ctx.previewGlass);
      ctx.editing=null;ctx.previewGlass=null;
      notice(t('Zastosowano motyw','Theme applied'));return;
    }
    case 'theme-reset': await setPreset(ctx,'Original Void');ctx.editing=null;ctx.previewGlass=null;drawPanel();return;
    case 'theme-save': {
      const label=$('theme-name')?.value.trim().slice(0,40);
      if (!label || ['__proto__','constructor','prototype'].includes(label)) {notice(t('Wprowadź nazwę motywu','Enter a theme name'));return;}
      const next=ctx.editing||s.theme;
      await setting('themes',{...s.themes,[label]:next});
      await setting('theme',next);
      if (ctx.previewGlass) await setting('glass',ctx.previewGlass);
      ctx.editing=null;ctx.previewGlass=null;ctx.themeName=label;drawPanel();notice(t('Zapisano motyw','Theme saved'));return;
    }
    case 'theme-duplicate': {
      const item=s.themes[data.name];
      if (!item || Object.keys(s.themes).length>=30) return;
      let copy=data.name.slice(0,30)+' '+t('kopia','copy');
      let index=2;
      while (Object.hasOwn(s.themes,copy)) copy=data.name.slice(0,25)+' '+t('kopia','copy')+' '+index++;
      await setting('themes',{...s.themes,[copy]:item});drawPanel();return;
    }
    case 'theme-remove': {
      const themes={...s.themes};delete themes[data.name];await setting('themes',themes);drawPanel();return;
    }
    case 'theme-export': if(await call('export-theme',ctx.editing||s.theme)) notice(t('Zapisano plik motywu','Theme file saved'));return;
    case 'wallpaper-remove': {
      ctx.editing={...(ctx.editing||s.theme),wallpaper:''};
      applyTheme({...s,theme:ctx.editing},ctx.state);drawPanel();return;
    }
    case 'shortcut-add': ctx.editingIndex=-1;openPanel('shortcut');return;
    case 'shortcut-edit': ctx.editingIndex=Number(data.index);openPanel('shortcut');return;
    case 'shortcut-remove': await setting('shortcuts',s.shortcuts.filter((_,index)=>index!==Number(data.index)));drawHome();return;
    case 'shortcut-save': {
      const label=$('shortcut-title')?.value.trim(), raw=$('shortcut-url')?.value.trim();
      let url;
      try {url=new URL(raw);if(!['http:','https:'].includes(url.protocol)||url.username||url.password) throw new Error();}
      catch {notice(t('Wpisz poprawny adres HTTP lub HTTPS','Enter a valid HTTP or HTTPS address'));return;}
      if (!label) {notice(t('Wpisz nazwę skrótu','Enter a shortcut name'));return;}
      const next=[...s.shortcuts], index=ctx.editingIndex;
      if (index<0 && next.length>=16) {notice(t('Limit to 16 skrótów','Limit is 16 shortcuts'));return;}
      const item={url:url.href,title:label,icon:index>=0?next[index].icon:'globe'};
      if (index>=0) next[index]=item;
      else next.push(item);
      await setting('shortcuts',next);closePanel();drawHome();return;
    }
    case 'city-search': {
      const query=ctx.cityQuery.trim();
      if (query.length<2) {notice(t('Wpisz co najmniej dwa znaki','Enter at least two characters'));return;}
      const results=await call('cities',query);
      if (ctx.panel==='city' && ctx.cityQuery.trim()===query) {ctx.cityResults=results||[];drawPanel();}return;
    }
    case 'city-select': {
      const city=ctx.cityResults?.[Number(data.index)];
      if (!city) return;
      await setting('city',city);closePanel();drawHome();void ctx.refreshDynamic();return;
    }
    case 'city-remove': await setting('city',null);closePanel();drawHome();return;
    case 'profile-open': await call('profile',data.id);closePanel();return;
    case 'profile-create': await call('profile-create',$('profile-name')?.value);closePanel();return;
    case 'tab-group': ctx.editingId=data.id;openPanel('tab-group');return;
    case 'group-save': await call('group',{id:ctx.editingId,group:$('tab-group-name')?.value});closePanel();return;
    case 'bookmark-edit': ctx.editingId=data.id;openPanel('bookmark-edit');return;
    case 'bookmark-save': await call('bookmark-edit',{id:ctx.editingId,title:$('bookmark-title')?.value,folder:$('bookmark-folder')?.value});openPanel('bookmarks');return;
    case 'bookmark-remove': await call('bookmark-edit',{id:ctx.editingId,remove:true});openPanel('bookmarks');return;
    case 'bookmark-import': case 'bookmark-export': {
      const result=await call('bookmark-file',name==='bookmark-import'?'import':'export');
      if (result!==false && result!==undefined) notice(name==='bookmark-import'?t('Zaimportowano wpisy','Bookmarks imported')+' '+result:t('Zapisano plik zakładek','Bookmark file saved'));
      return;
    }
    case 'confirm-clear-history': openPanel('decision','clear-history');return;
    case 'confirm-clear-web': openPanel('decision','clear-web');return;
    case 'clear-confirm': await call(ctx.approval);closePanel();notice(t('Dane zostały wyczyszczone','Data cleared'));return;
    case 'exception-remove': {
      if (!['exceptions','nightExceptions'].includes(data.key)) return;
      await setting(data.key,s[data.key].filter(host=>host!==data.host));drawPanel();return;
    }
    case 'shield-update': {
      notice(t('Pobieranie list filtrów…','Downloading filter lists…'));
      const updated=await call('shield-update');
      notice(updated?t('Listy filtrów zaktualizowane','Filter lists updated'):t('Aktualizacja list nie powiodła się','Could not update filter lists'));
      return;
    }
    case 'download-command': await call('download',{id:data.id,command:data.command});return;
    case 'extensions-list': ctx.extensions=await call('extensions');drawPanel();return;
    case 'extension-install':
      if (await call('extension-install')) {ctx.extensions=await call('extensions');drawPanel();}
      return;
    case 'extension-remove': await call('extension-remove',data.id);ctx.extensions=await call('extensions');drawPanel();return;
    case 'account-mode': ctx.accountMode=data.mode==='register'?'register':'login';ctx.account={signedIn:false};drawPanel();return;
    case 'account-submit': {
      if (!$('account-form').reportValidity() || ctx.accountBusy) return;
      ctx.accountBusy=true;
      const current=ctx.accountVisit;
      const credentials={action:ctx.accountMode,username:$('account-name').value,password:$('account-password').value};
      $('account-password').value='';
      $('account-form').querySelector('[type=submit]').disabled=true;
      const result=await call('account-auth',credentials);
      ctx.accountBusy=false;
      if (ctx.panel==='account'&&ctx.accountVisit===current) {ctx.account=result||{signedIn:false,error:'service_unavailable'};drawPanel();}
      return;
    }
    case 'account-logout': ctx.account=await call('account-logout')||{signedIn:false};drawPanel();return;
    case 'handoff-send': {
      if (ctx.handoffBusy) return;
      ctx.handoffBusy=true;
      const result=await call('tabs-send');
      ctx.handoffBusy=false;
      if (result?.ok) notice(t('Karta wysłana na Androida','Tab sent to Android')+(Number.isInteger(result.seconds)?' · '+playbackLabel(result.seconds):''));
      else if (result?.error==='not_signed_in') openPanel('account');
      else notice(t('Nie udało się wysłać karty.','Could not send this tab.'));
      return;
    }
    case 'handoff-open': {
      const result=await call('tabs-open',data.id);
      if (result?.ok) closePanel();
      else notice(t('Nie udało się otworzyć odebranej karty.','Could not open this tab.'));
      return;
    }
    case 'update-check': {
      if (ctx.updateBusy) return;
      ctx.updateBusy=true;
      notice(t('Sprawdzam dostępność aktualizacji…','Checking for an update…'));
      ctx.update=await call('update-check');
      ctx.updateBusy=false;
      drawPanel();return;
    }
    case 'update-install': {
      const started=await call('update-install');
      if (!started) notice(t('Nie udało się rozpocząć aktualizacji. Zakończ pobieranie plików i spróbuj ponownie.','Could not start the update. Finish active downloads and try again.'));
      return;
    }
    case 'update-save': {
      const ok=await call('update-save');
      notice(ok?t('Zweryfikowano i zapisano aktualizację','Verified update saved'):t('Nie zapisano aktualizacji','Update not saved'));return;
    }
    case 'media-toggle': case 'media-mute': case 'media-pip': {
      const ok=await call('media',name.slice(6));
      if (ok && name==='media-pip') closePanel();
      if (!ok) notice(t('Funkcja jest niedostępna dla obecnej karty','Unavailable for this tab'));
      return;
    }
    case 'welcome-done': await setting('onboarding',true);closePanel();drawHome();return;
  }
}
export async function panelChange(ctx,el) {
  const s=ctx.state.settings;
  if (el.dataset.theme) {catalogTheme(ctx,el);return;}
  if (el.dataset.glassArea) {
    const next=new Set(s.glassAreas);
    el.checked?next.add(el.dataset.glassArea):next.delete(el.dataset.glassArea);
    await ctx.setting('glassAreas',[...next]);return;
  }
  if (el.dataset.permission) {
    await ctx.call('permission',{permission:el.dataset.permission,origin:el.dataset.origin,status:el.value});return;
  }
  if (el.dataset.widgetPick) {
    el.checked?ctx.pickedWidgets.add(el.dataset.widgetPick):ctx.pickedWidgets.delete(el.dataset.widgetPick);
    return;
  }
  const file=el.files?.[0];
  if (!file) return;
  if (el.id==='wallpaper-file') {
    if (file.size>3_650_000 || !['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)) {
      ctx.notice(t('Wybierz prawidłowy obraz poniżej 3,65 MB','Choose a supported image under 3.65 MB'));return;
    }
    const reader=new FileReader();
    reader.onload=async()=>{
      if (ctx.panel!=='studio') return;
      const next=await ctx.call('validate-theme',{...(ctx.editing||s.theme),wallpaper:reader.result});
      if (next) {ctx.editing=next;applyTheme({...s,theme:next},ctx.state);ctx.drawPanel();}
    };
    reader.readAsDataURL(file);
  }
  if (el.id==='theme-file') {
    try {
      if (file.size>5_100_000) throw new Error();
      const parsed=JSON.parse(await file.text());
      const theme=parsed.theme||parsed;
      if (!theme || typeof theme!=='object' || Array.isArray(theme)) throw new Error();
      const sanitized=await ctx.call('validate-theme',theme);
      if (sanitized && ctx.panel==='studio') {
        ctx.editing=sanitized;
        if (typeof parsed.name==='string') ctx.themeName=parsed.name.slice(0,40);
        applyTheme({...s,theme:sanitized},ctx.state);ctx.drawPanel();
      }
    } catch {ctx.notice(t('Nieprawidłowy plik motywu','Invalid theme file'));}
  }
}
