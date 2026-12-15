import { createServer } from 'node:http';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { join, dirname } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { app } from 'electron';

async function until(test: ()=>any, timeout=10000) {
  const end=Date.now()+timeout;
  while (Date.now()<end) {
    const result=await test();
    if(result) return result;
    await delay(80);
  }
  throw new Error('Timed out waiting for state');
}
export async function runSmoke(owner: any,{request,shield,showWorkspace,output,live}: any) {
  const checks=[];
  let failures=0;
  const check=async(name: string,fn: ()=>Promise<unknown>)=>{
    try { await fn();checks.push({name,pass:true});console.log('PASS',name); }
    catch(error) {failures++;checks.push({name,pass:false,error:String(error)});console.error('FAIL',name,error);}
  };
  const server=createServer((req,res)=>{
    if (req.url==='/download') {
      res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename=void-smoke.txt'});
      res.end('Void download fixture');
      return;
    }
    if (req.url==='/pdf') {
      const body=['%PDF-1.4','1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj','2 0 obj <</Type/Pages/Count 1/Kids[3 0 R]>> endobj','3 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 4 0 R>> endobj','4 0 obj <</Length 0>> stream\n\nendstream endobj'];
      const offsets=body.map((_,i)=>body.slice(0,i).join('\n').length+1);
      const start=body.join('\n').length+1;
      const xref=['xref','0 5','0000000000 65535 f ',...offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n '),'trailer <</Size 5/Root 1 0 R>>','startxref',String(start),'%%EOF'];
      res.writeHead(200,{'Content-Type':'application/pdf'});
      res.end([...body,...xref].join('\n'));return;
    }
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    res.end('<!doctype html><meta charset=utf-8><title>Void fixture</title><body>Browser smoke fixture <a href="/two">Next</a><script src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script></body>');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const testPage=owner.win.webContents;
  const js=(code: string)=>testPage.executeJavaScript(code);
  const capture=async (filename:string)=>{
    if (!output) return;
    try {
      await delay(180);
      const image=await testPage.capturePage();
      if (!image.isEmpty()) await writeFile(join(dirname(output),filename),image.toPNG());
    } catch { /* headless Windows sessions may lack a capturable compositor surface */ }
  };
  await check('Void UI loads and preload is available',async()=>{
    await until(()=>js("document.querySelector('#greeting')?.textContent && !!window.voidBrowser").catch(()=>false));
    assert.equal(await js("getComputedStyle(document.documentElement).getPropertyValue('--void-background').trim()"),'#08080C');
    assert.equal(await js("document.querySelectorAll('#quick-links .shortcut').length"),4);
  });
  await capture('VoidHome.png');
  await check('Settings navigation is available in the Void UI',async()=>{
    await js("document.querySelector('#rail button[data-action=settings]').click()");
    await until(()=>js("!document.querySelector('#overlay').hidden && !!document.querySelector('#settings-search')"));
    await js("document.querySelector('#drawer button[data-action=panel-close]').click()");
    await until(()=>js("document.querySelector('#overlay').hidden"));
  });
  await check('Quick setup previews accent and blur, cancels and saves changes',async()=>{
    await js("document.querySelector('#toolbar-end button[data-action=look]').click()");
    await until(()=>js("!!document.querySelector('[data-action=look-material]')"));
    await capture('VoidSetup.png');
    await js("document.querySelector('[data-action=look-swatch][data-color=\"#21B5CF\"]').click(); document.querySelector('[data-action=look-material][data-profile=Glass]').click()");
    await js("const s=document.querySelector('[data-look=blur]');s.value='26';s.dispatchEvent(new Event('input',{bubbles:true}));");
    await until(()=>js("getComputedStyle(document.documentElement).getPropertyValue('--void-accent').trim()==='#21B5CF' && getComputedStyle(document.documentElement).getPropertyValue('--blur').trim()==='26px'"));
    assert.equal(owner.s.theme.accent,'#8B5CF6');
    await js("document.querySelector('#drawer button[data-action=panel-close]').click()");
    await until(()=>js("getComputedStyle(document.documentElement).getPropertyValue('--void-accent').trim()==='#8B5CF6'"));
    await js("document.querySelector('#toolbar-end button[data-action=look]').click(); document.querySelector('[data-action=look-swatch][data-color=\"#36BC89\"]').click()");
    await until(()=>js("!document.querySelector('#look-apply')?.disabled"));
    await js("document.querySelector('#look-apply').click()");
    await until(()=>owner.s.theme.accent==='#36BC89');
    assert.match(await readFile(join(app.getPath('userData'),'profiles','default.json'),'utf8'),/#36BC89/);
  });
  await check('Browser migration detects profiles, previews without writing and merges once',async()=>{
    const folder=join(app.getPath('userData'),'migration-fixtures','Local','Thorium','User Data','Default');
    await mkdir(folder,{recursive:true});
    await writeFile(join(folder,'Bookmarks'),JSON.stringify({roots:{bookmark_bar:{name:'Bookmarks bar',children:[
      {type:'folder',name:'Testing',children:[{type:'url',url:'https://example.test/import-bookmark',name:'Imported bookmark'}]}]}}}));
    const db=new DatabaseSync(join(folder,'History'));
    try {
      db.exec('CREATE TABLE urls (url TEXT, title TEXT, last_visit_time INTEGER, visit_count INTEGER, hidden INTEGER)');
      db.prepare('INSERT INTO urls VALUES (?,?,?,?,?)').run('https://example.test/import-history','Imported history',(Date.now()+11644473600000)*1000,1,0);
    } finally {db.close();}
    await js("document.querySelector('#toolbar-end button[data-action=main-menu]').click();document.querySelector('#context button[data-action=migration]').click()");
    await until(()=>js("document.querySelector('#drawer').textContent.includes('Thorium')"));
    await js("document.querySelector('#drawer button[data-action=import-preview]').click()");
    await until(()=>js("!!document.querySelector('#drawer button[data-action=import-save]:not(:disabled)')"),16000);
    await capture('VoidImport.png');
    assert.equal(owner.data.bookmarks.length,0);
    assert.equal(owner.data.history.length,0);
    await js("document.querySelector('#drawer button[data-action=import-save]').click()");
    await until(()=>owner.data.bookmarks.length===1&&owner.data.history.length===1);
    assert.equal(owner.data.bookmarks[0].folder,'Bookmarks bar / Testing');
    await js("document.querySelector('#drawer button[data-action=import-rescan]').click()");
    await until(()=>js("document.querySelector('#drawer').textContent.includes('Thorium') && !!document.querySelector('[data-action=import-preview]')"));
    await js("document.querySelector('#drawer button[data-action=import-preview]').click()");
    await until(()=>js("!!document.querySelector('#drawer button[data-action=import-save]:disabled')"),16000);
    await js("document.querySelector('#drawer button[data-action=panel-close]').click()");
  });
  await check('Chromium navigation, sandbox and Shield request counting',async()=>{
    assert.equal(shield.status,'ready');
    owner.navigate(base+'/one');
    await until(()=>owner.tab.title==='Void fixture'&&!owner.tab.loading);
    assert.deepEqual(await owner.contents.executeJavaScript("[typeof window.voidBrowser,typeof process,typeof require,location.pathname]"),['undefined','undefined','undefined','/one']);
    assert.equal(owner.contents.getLastWebPreferences().sandbox,true);
    assert.equal(owner.contents.getLastWebPreferences().contextIsolation,true);
    assert.equal(owner.contents.getLastWebPreferences().nodeIntegration,false);
    await until(()=>owner.count>0);
    owner.navigate('file:///C:/Windows/win.ini');
    assert.equal(owner.tab.url,base+'/one');
  });
  await check('Tabs, pin, group, close, reopen and history',async()=>{
    const first=owner.tab.id;
    await request(owner,'pin',{id:first});
    await request(owner,'group',{id:first,group:'Smoke suite'});
    assert.equal(owner.tab.pinned,true);
    assert.equal(owner.tab.group,'Smoke suite');
    owner.open(base+'/two');
    const second=owner.tab.id;
    await until(()=>owner.tab.title==='Void fixture');
    owner.close(second);
    assert.equal(owner.tab.id,first);
    owner.reopen();
    await until(()=>owner.tab.title==='Void fixture');
    assert.equal(owner.tab.url,base+'/two');
    assert.ok(owner.data.history.length>=2);
  });
  await check('Settings persistence and Theme Creator',async()=>{
    await request(owner,'setting',{key:'language',value:'en'});
    await request(owner,'setting',{key:'theme',value:{accent:'#AABBCC',wallpaper:'https://example.com/image.jpg'}});
    await until(()=>js("getComputedStyle(document.documentElement).getPropertyValue('--void-accent').trim()==='#AABBCC'"));
    owner.save(true);
    const profile=JSON.parse(await readFile(join(app.getPath('userData'),'profiles','default.json'),'utf8'));
    assert.equal(profile.settings.language,'en');
    assert.equal(profile.settings.theme.wallpaper,'');
    assert.ok(profile.tabs.length>=2);
  });
  await check('Widget catalog renders multiple persisted widgets',async()=>{
    owner.open();
    await request(owner,'setting',{key:'widgets',value:[{type:'clock',size:1},{type:'notes',size:2},{type:'calculator',size:1}]});
    await until(()=>js("document.querySelectorAll('#widgets article').length===3 && !!document.querySelector('#widget-digital').textContent"));
    assert.equal(await js("document.querySelector('#widget-notes').tagName"),'TEXTAREA');
  });
  await check('Private partition isolates cookies and history',async()=>{
    owner.navigate(base+'/normal');
    await until(()=>owner.tab.title==='Void fixture'&&!owner.tab.loading);
    await owner.contents.executeJavaScript("document.cookie='voidSmoke=yes; SameSite=Lax'");
    const other=showWorkspace(owner.id,true);
    await until(()=>other.win.webContents.executeJavaScript("document.querySelector('#greeting')?.textContent.includes('Private')").catch(()=>false));
    other.navigate(base+'/private');
    await until(()=>other.tab.title==='Void fixture'&&!other.tab.loading);
    assert.equal(await other.contents.executeJavaScript('document.cookie'),'');
    assert.equal(other.data.history.length,0);
    other.win.close();
    assert.match(await owner.contents.executeJavaScript('document.cookie'),/voidSmoke=yes/);
  });
  await check('Void Night applies and removes page styles',async()=>{
    await request(owner,'setting',{key:'night',value:'on'});
    await until(()=>!!owner.tab.nightStyle);
    const active=await owner.contents.executeJavaScript("getComputedStyle(document.body).backgroundColor");
    assert.notEqual(active,'rgba(0, 0, 0, 0)');
    await request(owner,'setting',{key:'night',value:'off'});
    await until(async()=>await owner.contents.executeJavaScript("getComputedStyle(document.body).backgroundColor")==='rgba(0, 0, 0, 0)');
  });
  await check('File download completes and contents match',async()=>{
    owner.contents.downloadURL(base+'/download');
    const result=await until(()=>owner.data.downloads.find(item=>item.state==='completed'));
    assert.equal(await readFile(result.path,'utf8'),'Void download fixture');
  });
  await check('Chromium PDF renders without becoming a file download',async()=>{
    owner.open(base+'/pdf');
    await until(()=>owner.tab.url===base+'/pdf'&&!owner.tab.loading);
    assert.match(await owner.contents.executeJavaScript('document.contentType'),/application\/pdf/);
    assert.ok(!owner.tab.error);
  });
  await check('24 tabs retain state and an opted-in tab wakes after sleeping',async()=>{
    const fixtures=[];
    for (let index=0;index<24;index++) {
      const fixture=owner.open(base+'/many?tab='+index);
      fixtures.push(fixture);
      try {await until(()=>fixture.view && fixture.title==='Void fixture'&&!fixture.loading);}
      catch {throw new Error('Tab '+index+' did not finish loading | '+fixture.error);}
    }
    assert.equal(fixtures.filter(tab=>tab.view&&!tab.error).length,24);
    const sample=fixtures[7];
    owner.select(sample.id);
    await until(()=>sample.title==='Void fixture'&&!sample.loading);
    owner.open();
    sample.sleepAllowed=true;
    assert.equal(owner.sleep(sample),true);
    owner.select(sample.id);
    await until(()=>!!sample.view && sample.sleeping===false);
  });
  let performance=null;
  await check('System and tab resource sampling is available',async()=>{
    const data=await request(owner,'resources');
    performance={
      tabCount:data.tabs.length,loadedTabs:data.tabs.filter(tab=>tab.pid).length,
      appWorkingSetMiB:data.metrics.reduce((sum,item)=>sum+item.ram,0),systemRAMMiB:data.ram,totalRAMMiB:data.total,
      systemCPUPercent:data.cpu,gpuEnginePercent:data.gpuUsage,gpuCompositing:data.gpu.gpu_compositing,videoDecode:data.gpu.video_decode
    };
    assert.ok(performance.appWorkingSetMiB>0&&performance.tabCount>=24);
  });
  await check('Void Glass switches profile without crashing',async()=>{
    owner.open();
    await request(owner,'setting',{key:'glass',value:'Frosted'});
    await until(()=>js("document.body.classList.contains('fx')"));
    await request(owner,'setting',{key:'profile',value:'GAMING'});
    await until(()=>js("!document.body.classList.contains('fx')"));
  });
  const external: Record<string,any>={};
  if (live) {
    try {
      const available=await request(owner,'cities','Warszawa');
      const city=available.find(item=>item.name.includes('Warszawa')||item.name.includes('Warsaw')) || available[0];
      await request(owner,'setting',{key:'city',value:city});
      const weather=await request(owner,'forecast');
      external.weather={loaded:typeof weather?.current?.temperature_2m==='number',forecastDays:weather?.daily?.time?.length||0};
    } catch (error) {external.weather={loaded:false,error:String(error)};}
    try {
      await request(owner,'setting',{key:'profile',value:'BALANCED'});
      const yt=owner.open('https://www.youtube.com/watch?v=aqz-KE-bpKQ');
      await until(()=>!yt.loading&&(yt.title||yt.error),22000);
      external.youtube={url:yt.url,title:yt.title,error:yt.error};
      if (!yt.error && yt.view) {
        await delay(2500);
        const wc=yt.view.webContents;
        const read=()=>wc.executeJavaScript(`(() => {
          const video=document.querySelector('video');
          return {
            publicPage:location.hostname.endsWith('youtube.com'),
            player:!!video, seconds:video?.currentTime||0, width:video?.videoWidth||0,
            height:video?.videoHeight||0, ready:video?.readyState||0, paused:video?.paused??null,
            av1:!!document.createElement('video').canPlayType('video/mp4; codecs="av01.0.08M.08"'),
            vp9:!!document.createElement('video').canPlayType('video/webm; codecs="vp9"'),
            h264:!!document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"')
          };
        })()`);
        const before=await read();
        if (before.player && before.paused) {
          await wc.executeJavaScript("document.querySelector('video').play().then(()=>true,()=>false)",true).catch(()=>false);
        }
        await delay(2000);
        external.youtube={...external.youtube,...await read()};
      }
    } catch(error) {external.youtube={...external.youtube,error:String(error)};}
  }
  const report={version:app.getVersion(),electron:process.versions.electron,chromium:process.versions.chrome,checks,failures,performance,external};
  if (output) await writeFile(output,JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  server.closeAllConnections();
  server.close();
  app.exit(failures?1:0);
}
