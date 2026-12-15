import { esc, t, number } from './locale.js';
import { icon } from './icons.js';

const profiles=['Solid','Glass','Frosted','Mica','Performance'];
const swatches=['#8B5CF6','#A855F7','#477DFF','#21B5CF','#36BC89','#F05A69','#E8AB56'];
const areaLabels={chrome:['Paski','Browser chrome'],side:['Panel boczny','Sidebar'],panel:['Panele','Panels'],
  home:['Strona startowa','Home page'],widgets:['Widżety','Widgets'],toast:['Powiadomienia','Notifications']};
const attr=(key,value)=>'data-'+key+'="'+esc(value)+'"';
const disabled=value=>value?' disabled':'';
const checked=value=>value?' checked':'';
export function lookDraft(settings) {
  const {glass,blur,opacity,saturation,tint,glassAreas,sidebar,vertical,reduced,theme}=settings;
  const {accent,glow,radius,scale}=theme;
  return {glass,blur,opacity,saturation,tint,glassAreas:[...glassAreas],sidebar,vertical,reduced,theme:{accent,glow,radius,scale}};
}
export function lookSettings(ctx) {
  const settings=ctx.state.settings;
  return ctx.look?{...settings,...ctx.look,theme:{...settings.theme,...ctx.look.theme}}:settings;
}
export function refreshLook(ctx) {
  if (ctx.panel!=='look') return;
  ctx.applyTheme(lookSettings(ctx),ctx.state);
  const changed=JSON.stringify(ctx.look)!==JSON.stringify(lookDraft(ctx.state.settings));
  const save=ctx.$('look-apply');
  if (save) save.disabled=!changed||ctx.lookBusy;
}
export function lookPanel(ctx) {
  const {look,lookBusy,textButton}=ctx;
  const title=ctx.state.settings.profile;
  const isLowPower=['GAMING','ECO'].includes(title);
  const isOpaque=['Solid','Performance'].includes(look.glass);
  const range=(key,label,min,max,value,unit)=>'<label class="setup-range"><span>'+esc(label)+'</span><output id="look-value-'+key+'">'+value+unit+'</output><input type="range" min="'+min+'" max="'+max+'" value="'+value+'" data-look="'+key+'"></label>';
  const color=(key,label,value)=>'<label class="setup-color"><span>'+esc(label)+'</span><input type="color" value="'+esc(value)+'" data-look="'+key+'"></label>';
  const toggle=(key,label)=>'<label class="setup-toggle"><span>'+esc(label)+'</span><input type="checkbox" data-look="'+key+'"'+checked(look[key])+'></label>';
  const unchanged=JSON.stringify(look)===JSON.stringify(lookDraft(ctx.state.settings));
  return '<div class="setup"><div class="setup-preview" aria-hidden="true"><div class="setup-preview-orbit"></div><div class="setup-preview-window">'+
    '<div class="setup-preview-title"><img src="/logo.svg" alt=""><b>VOID</b><span></span></div><div class="setup-preview-bar">'+icon('search',15)+'<i></i>'+
    '</div><div class="setup-preview-bottom"><strong>Void UI</strong><i>'+icon('arrow',18)+'</i></div></div></div>'+
    '<section class="setup-section"><h3>'+t('Kolory interfejsu','Interface colors')+'</h3><div class="setup-swatches" role="group" aria-label="'+
    esc(t('Paleta akcentu','Accent palette'))+'">'+swatches.map(color=>'<button type="button" class="setup-swatch" style="--swatch:'+color+'" title="'+color+'" aria-label="'+color+
    '" aria-pressed="'+(look.theme.accent.toUpperCase()===color)+'" data-action="look-swatch" '+attr('color',color)+'></button>').join('')+
    '</div><div class="setup-grid">'+color('accent',t('Akcent','Accent'),look.theme.accent)+color('glow',t('Poświata','Glow'),look.theme.glow)+'</div></section>'+
    '<section class="setup-section"><h3>Void Glass</h3><div class="setup-material" role="group" aria-label="Void Glass">'+profiles.map(profile=>
      '<button type="button" class="secondary'+(look.glass===profile?' selected':'')+'" aria-pressed="'+(look.glass===profile)+'" data-action="look-material" '+attr('profile',profile)+'>'+profile+'</button>').join('')+
    '</div><p class="setup-help">'+(isLowPower?t('Profil '+title+' wstrzymuje rozmycie.','The '+title+' profile pauses blur.'):isOpaque?
      t('Wybierz Glass, Frosted lub Mica, aby zobaczyć rozmycie.','Select Glass, Frosted or Mica to preview blur.'):
      ctx.state.glassNative?t('Suwaki zmieniają warstwę aplikacji. Windows steruje rozmyciem pulpitu.','Sliders adjust the app layer. Windows controls desktop blur.'):
      t('Dostępny jest efekt rozmycia wewnątrz aplikacji.','In-app blur is available.'))+'</p><div class="setup-grid">'+
    range('blur',t('Rozmycie','Blur'),0,32,look.blur,' px')+range('opacity',t('Krycie paneli','Panel opacity'),45,100,look.opacity,'%')+
    range('saturation',t('Nasycenie','Saturation'),50,175,look.saturation,'%')+color('tint',t('Kolor szkła','Glass tint'),look.tint)+'</div>'+
    '<div class="setup-areas">'+Object.entries(areaLabels).map(([key,[pl,en]])=>'<label><input type="checkbox" data-look-area="'+key+'"'+checked(look.glassAreas.includes(key))+'>'+t(pl,en)+'</label>').join('')+'</div></section>'+
    '<section class="setup-section"><h3>'+t('Układ i ruch','Layout and motion')+'</h3><div class="setup-grid">'+
    range('radius',t('Zaokrąglenie','Rounding'),0,32,look.theme.radius,' px')+range('scale',t('Skala tekstu','Text scale'),85,130,look.theme.scale,'%')+'</div>'+
    '<div class="setup-areas">'+toggle('vertical',t('Pionowe karty','Vertical tabs'))+toggle('sidebar',t('Panel boczny','Sidebar'))+toggle('reduced',t('Ogranicz animacje','Reduce motion'))+'</div></section>'+
    '<div class="setup-bottom">'+textButton('look-reset',t('Ustawienia domyślne','Reset to defaults'),'rerun','','quiet')+
    textButton('studio','Void Studio','studio','','secondary')+
    textButton('look-save',t('Zapisz wygląd','Save appearance'),'check','id="look-apply"'+disabled(unchanged||lookBusy),'primary')+'</div></div>';
}
export function changeLook(ctx,element) {
  if (!ctx.look || ctx.lookBusy) return;
  const key=element.dataset.look;
  const area=element.dataset.lookArea;
  if (area) {
    const areas=new Set(ctx.look.glassAreas);
    if (element.checked) areas.add(area);else areas.delete(area);
    ctx.look.glassAreas=[...areas];
  } else {
    const value=element.type==='checkbox'?element.checked:element.type==='range'?Number(element.value):element.value;
    if (['accent','glow','radius','scale'].includes(key)) ctx.look.theme[key]=value;
    else ctx.look[key]=value;
    const output=ctx.$('look-value-'+key);
    if (output) output.value=value+(['blur','radius'].includes(key)?' px':'%');
    if (key==='accent') for (const button of ctx.$('drawer').querySelectorAll('[data-action="look-swatch"]')) {
      button.setAttribute('aria-pressed',String(button.dataset.color.toLowerCase()===value.toLowerCase()));
    }
  }
  refreshLook(ctx);
  ctx.drawChrome();
}
const activeSource=migration=>migration.sources?.find(item=>item.id===migration.source);
export function importPanel(ctx) {
  const {migration,textButton}=ctx;
  const source=activeSource(migration);
  const {pending,preview,result,sources}=migration;
  const status='<div class="setup-help" role="status">'+(migration.error?esc(migration.error):'')+'</div>';
  if (result) return '<div class="import-done"><span class="import-icon">'+icon('check',28)+'</span><h3>'+t('Import zakończony','Import complete')+'</h3>'+
    '<div class="import-stats">'+metrics(result)+'</div><div class="flow">'+
    textButton('bookmarks',t('Pokaż zakładki','View bookmarks'),'star')+textButton('history',t('Pokaż historię','View history'),'history')+
    textButton('import-rescan',t('Importuj z innego profilu','Import from another profile'),'plus')+'</div></div>';
  if (sources===null) return '<div class="import-done"><span class="import-icon">'+icon('downloads',25)+'</span><p>'+t('Wykrywanie lokalnych profili…','Finding local profiles…')+'</p></div>';
  if (!sources.length) return '<div class="stack"><p>'+t('Nie znaleziono lokalnych profili z zakładkami lub historią.','No local profiles with bookmarks or history were found.')+'</p>'+
    status+'<div class="flow">'+textButton('import-rescan',t('Sprawdź ponownie','Scan again'),'rerun',disabled(pending))+
    textButton('import-folder',t('Wybierz folder profilu','Choose profile folder'),'folder',disabled(pending))+
    textButton('bookmark-import',t('Importuj plik HTML','Import an HTML file'),'folder',disabled(pending))+'</div></div>';
  const missing=preview?.issues||{};
  const issueText=Object.entries(missing).map(([key,value])=>{
    const label=key==='history'?t('Historia','History'):t('Zakładki','Bookmarks');
    return label+' — '+(value==='busy'?t('plik używany przez przeglądarkę. Zamknij ją i ponów podgląd.','file in use. Close the other browser and retry.'):
      t('nie można odczytać tego formatu profilu.','this profile format could not be read.'));
  });
  return '<div class="setup"><p>'+t('Wybierz źródło i sprawdź, co trafi do aktywnego profilu Void.','Choose a source and preview what will be added to the active Void profile.')+'</p>'+
    '<section class="setup-section"><h3>'+t('Źródło danych','Data source')+'</h3><div class="import-sources">'+sources.map(item=>
    '<label class="import-source"><input type="radio" name="browser-source" id="source-'+esc(item.id)+'" data-import-source value="'+esc(item.id)+'"'+checked(item.id===migration.source)+disabled(pending)+
    '><span>'+icon('globe',18)+'</span><span><strong>'+esc(item.browser)+'</strong><small>'+esc(item.profile)+'</small></span></label>').join('')+'</div></section>'+
    '<section class="setup-section"><h3>'+t('Dane do przeniesienia','Data to bring over')+'</h3><div class="setup-grid">'+
    '<label class="setup-toggle"><span>'+t('Zakładki i foldery','Bookmarks and folders')+'</span><input type="checkbox" data-import-kind="bookmarks"'+checked(migration.bookmarks)+disabled(!source?.bookmarks||pending)+'></label>'+
    '<label class="setup-toggle"><span>'+t('Historia odwiedzin','Browsing history')+'</span><input type="checkbox" data-import-kind="history"'+checked(migration.history)+disabled(!source?.history||pending)+'></label></div>'+
    '<p class="setup-help">'+t('Import obejmuje zakładki oraz historię. Hasła, ciasteczka i sesje logowania pozostają w źródłowej przeglądarce.','Import covers bookmarks and history. Passwords, cookies and login sessions stay in the source browser.')+'</p></section>'+
    (preview?'<section class="setup-section"><h3>'+t('Podgląd importu','Import preview')+'</h3><div class="import-stats">'+metrics(preview)+'</div>'+
      issueText.map(text=>'<p class="setup-help">'+esc(text)+'</p>').join('')+'</section>':'')+status+
    '<div class="flow">'+textButton('import-rescan',t('Wykryj ponownie','Scan again'),'rerun',disabled(pending),'quiet')+
    textButton('import-folder',t('Wybierz folder profilu','Choose profile folder'),'folder',disabled(pending),'quiet')+'</div>'+
    '<div class="setup-bottom">'+
    textButton('bookmark-import',t('Plik HTML','HTML file'),'folder',disabled(pending))+
    textButton('import-preview',pending?t('Przetwarzanie…','Working…'):t('Podgląd','Preview'),'search',disabled(pending||(!migration.bookmarks&&!migration.history)))+
    (preview?textButton('import-save',t('Importuj dane','Import data'),'downloads',
      disabled(pending||(!preview.newBookmarks&&!preview.newHistory&&!preview.updatedHistory)),'primary'):'')+'</div></div>';
}
function metrics(results) {
  const values=[
    [t('Nowe zakładki','New bookmarks'),results.newBookmarks],
    [t('Nowe wpisy historii','New history entries'),results.newHistory],
    [t('Uaktualnione wpisy','Updated entries'),results.updatedHistory]
  ];
  return values.map(([label,count])=>'<span><strong>'+number(count)+'</strong>'+esc(label)+'</span>').join('')+
    (results.historyTrimmed?'<p class="setup-help">'+esc(t('Najstarsze wpisy poza limitem historii','Oldest entries beyond the history limit'))+' — '+number(results.historyTrimmed)+'</p>':'');
}
function selectSource(migration,id) {
  migration.source=id;
  const source=activeSource(migration);
  migration.bookmarks=!!source?.bookmarks;
  migration.history=!!source?.history;
  migration.preview=null;
  migration.error='';
}
export async function scanImports(ctx) {
  const migration={sources:null,source:'',bookmarks:false,history:false,pending:false,preview:null,result:null,error:''};
  ctx.migration=migration;
  const sources=await ctx.call('import-sources');
  if (ctx.panel!=='migration'||ctx.migration!==migration) return;
  migration.sources=sources||[];
  selectSource(migration,migration.sources[0]?.id||'');
  ctx.drawPanel();
}
export function changeImport(ctx,element) {
  const migration=ctx.migration;
  if (ctx.panel!=='migration'||migration.pending) return;
  if (element.hasAttribute('data-import-source')) selectSource(migration,element.value);
  else {
    migration[element.dataset.importKind]=element.checked;
    migration.preview=null;
    migration.error='';
  }
  ctx.drawPanel({preserve:true});
}
export async function setupAction(ctx,name,data) {
  if (name==='look-swatch' && ctx.look && !ctx.lookBusy) {
    ctx.look.theme.accent=data.color;
    ctx.look.theme.glow=data.color;
  } else if (name==='look-material' && ctx.look && !ctx.lookBusy) {
    ctx.look.glass=data.profile;
    void ctx.call('look-preview',data.profile);
  } else if (name==='look-reset' && ctx.look && !ctx.lookBusy) {
    ctx.look=lookDraft({...ctx.state.settings,glass:'Solid',blur:18,opacity:78,saturation:120,tint:'#12121A',
      sidebar:true,vertical:false,reduced:false,glassAreas:Object.keys(areaLabels),theme:ctx.state.presets['Original Void']});
    void ctx.call('look-preview','Solid');
  } else if (name==='look-save' && ctx.look && !ctx.lookBusy) {
    ctx.lookBusy=true;refreshLook(ctx);
    const saved=await ctx.call('look-save',ctx.look);
    ctx.lookBusy=false;
    if (saved) {
      ctx.state.settings=saved;
      ctx.notice(t('Zapisano wygląd','Appearance saved'));
      if (ctx.panel==='look') ctx.closePanel();
      return true;
    }
    refreshLook(ctx);
    return true;
  } else if (name==='import-rescan') {
    const promise=scanImports(ctx);
    ctx.drawPanel();
    await promise;
    return true;
  } else if (name==='import-folder') {
    const migration=ctx.migration;
    if (!migration||migration.pending) return true;
    migration.pending=true;migration.error='';
    ctx.drawPanel();
    const source=await ctx.call(name);
    if (ctx.migration!==migration || ctx.panel!=='migration') return true;
    migration.pending=false;
    if (source) {
      if (!migration.sources.some(item=>item.id===source.id)) migration.sources.push(source);
      selectSource(migration,source.id);
    } else migration.error=t('Nie wczytano folderu profilu.','No profile folder was loaded.');
    ctx.drawPanel();
    return true;
  } else if (name==='import-preview'||name==='import-save') {
    const migration=ctx.migration;
    if (!migration||migration.pending) return true;
    migration.pending=true;migration.error='';
    ctx.drawPanel();
    const result=name==='import-preview'?await ctx.call(name,{source:migration.source,bookmarks:migration.bookmarks,history:migration.history}):
      await ctx.call(name,migration.preview?.token);
    if (ctx.migration!==migration || ctx.panel!=='migration') return true;
    migration.pending=false;
    if (name==='import-preview') migration.preview=result||null;
    else if (result) migration.result=result;
    if (!result) migration.error=t('Nie udało się dokończyć operacji. Spróbuj ponownie.', 'The operation could not finish. Try again.');
    ctx.drawPanel();
    return true;
  } else return false;
  refreshLook(ctx);
  ctx.drawChrome();
  ctx.drawPanel();
  return true;
}
