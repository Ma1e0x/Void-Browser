let current='pl';
export const language=value=>{current=value==='en'?'en':'pl';document.documentElement.lang=current;};
export const t=(pl,en)=>current==='pl'?pl:en;
export const locale=()=>current==='pl'?'pl-PL':'en-GB';
export const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const number=value=>new Intl.NumberFormat(locale(),{maximumFractionDigits:1}).format(value);
export const SHORTCUTS=[
  ['Ctrl+Shift+U','Szybka konfiguracja','Quick setup'],
  ['Ctrl+L','Pasek adresu','Address bar'],['Ctrl+T','Nowa karta','New tab'],['Ctrl+W','Zamknij kartę','Close tab'],
  ['Ctrl+Shift+T','Przywróć kartę','Reopen tab'],['Ctrl+Tab','Następna karta','Next tab'],['Ctrl+1…9','Wybierz kartę','Select tab'],
  ['Ctrl+Shift+N','Okno prywatne','Private window'],['Ctrl+F','Znajdź w witrynie','Find on page'],['Ctrl+D','Zakładka','Bookmark'],
  ['Ctrl+J','Pobieranie','Downloads'],['Ctrl+H','Historia','History'],['Ctrl+P','Drukuj','Print'],
  ['Ctrl+ + / − / 0','Powiększenie','Zoom'],['Alt+← / →','Wstecz / Dalej','Back / Forward'],['F11','Pełny ekran','Full screen']
];
export const WIDGETS={
  clock:['Zegar cyfrowy','Digital clock','clock'],analog:['Zegar analogowy','Analog clock','clock'],
  weather:['Pogoda','Weather','weather'],forecast:['Prognoza','Forecast','weather'],calendar:['Kalendarz','Calendar','grid'],
  notes:['Notatnik','Notes','edit'],tasks:['Lista zadań','Tasks','check'],bookmarks:['Zakładki','Bookmarks','star'],
  history:['Ostatnio odwiedzane','Recent sites','history'],resources:['CPU, GPU i RAM','CPU, GPU and RAM','chip'],
  connection:['Połączenie','Connection','connection'],timer:['Minutnik','Timer','clock'],stopwatch:['Stoper','Stopwatch','clock'],
  calculator:['Kalkulator','Calculator','grid'],countdown:['Odliczanie','Countdown','clock'],shield:['Statystyki Shield','Shield statistics','shield'],
  media:['Multimedia','Media','play'],gaming:['Skróty gamingowe','Gaming shortcuts','game'],battery:['Bateria','Battery','bolt'],
  usage:['Czas korzystania','Usage time','history']
};
export function weatherName(code) {
  if (code===0) return t('Bezchmurnie','Clear sky');
  if (code<=3) return t('Zachmurzenie','Cloudy');
  if (code<=48) return t('Mgła','Fog');
  if (code<=57) return t('Mżawka','Drizzle');
  if (code<=67 || (code>=80 && code<=82)) return t('Deszcz','Rain');
  if (code<=77 || code<=86) return t('Śnieg','Snow');
  return t('Burze','Thunderstorms');
}
export function timeElapsed(milliseconds) {
  const seconds=Math.max(0,Math.floor(milliseconds/1000));
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(value=>String(value).padStart(2,'0')).join(':');
}
