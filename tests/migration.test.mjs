import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { detectBrowsers, mergeMigration } from '../src/migration.ts';
import { readBrowser } from '../src/import-worker.ts';

test('detects Opera GX and Firefox profiles, preserves folders and reads both history formats',async t=>{
  const fixture=await mkdtemp(join(tmpdir(),'void-migration-tests-'));
  t.after(()=>rm(fixture,{recursive:true,force:true}));
  const roaming=join(fixture,'roaming'),local=join(fixture,'local');
  const opera=join(roaming,'Opera Software','Opera GX Stable');
  const firefox=join(roaming,'Mozilla','Firefox','Profiles','test.default-release');
  await Promise.all([mkdir(opera,{recursive:true}),mkdir(firefox,{recursive:true}),mkdir(local)]);
  await writeFile(join(opera,'Bookmarks'),JSON.stringify({roots:{bookmark_bar:{name:'Bookmarks bar',children:[
    {type:'folder',name:'Games',children:[{type:'url',name:'Game',url:'https://example.test/game'}]},
    {type:'url',name:'Local',url:'file:///test'}]}}}));
  const chrome=new DatabaseSync(join(opera,'History'));
  const now=Date.now()-4000;
  chrome.exec('PRAGMA journal_mode = WAL; CREATE TABLE urls (url TEXT, title TEXT, last_visit_time INTEGER, visit_count INTEGER, hidden INTEGER)');
  chrome.prepare('INSERT INTO urls VALUES (?,?,?,?,?)').run('https://example.test/game','Game',(now+11644473600000)*1000,1,0);
  chrome.prepare('INSERT INTO urls VALUES (?,?,?,?,?)').run('https://example.test/hidden','Hidden',(now+11644473600000)*1000,1,1);
  const gecko=new DatabaseSync(join(firefox,'places.sqlite'));
  gecko.exec(`CREATE TABLE moz_bookmarks (id INTEGER, parent INTEGER, title TEXT, guid TEXT, type INTEGER, fk INTEGER, position INTEGER);
    CREATE TABLE moz_places (id INTEGER, url TEXT, title TEXT, last_visit_date INTEGER, visit_count INTEGER, hidden INTEGER);
    INSERT INTO moz_bookmarks VALUES (1,0,'','root________',2,NULL,0),(2,1,'Menu','menu________',2,NULL,0),(3,2,'Recipes','testfolder__',2,NULL,0),(4,3,NULL,'recipe______',1,1,0)`);
  gecko.prepare('INSERT INTO moz_places VALUES (?,?,?,?,?,?)').run(1,'https://example.test/recipes','Recipes',now*1000,1,0);
  try {
    const sources=await detectBrowsers(local,roaming);
    assert.deepEqual(sources.map(source=>source.browser),['Opera GX','Mozilla Firefox']);
    const operaData=await readBrowser(sources[0],{bookmarks:true,history:true});
    assert.deepEqual(operaData.issues,{});
    assert.deepEqual(operaData.bookmarks,[{url:'https://example.test/game',title:'Game',folder:'Bookmarks bar / Games'}]);
    assert.deepEqual(operaData.history,[{url:'https://example.test/game',title:'Game',time:now}]);
    const firefoxData=await readBrowser(sources[1],{bookmarks:true,history:true});
    assert.deepEqual(firefoxData.issues,{});
    assert.deepEqual(firefoxData.bookmarks,[{url:'https://example.test/recipes',title:'Recipes',folder:'Menu / Recipes'}]);
    assert.equal(firefoxData.history[0].time,now);
    assert.equal((await readBrowser(sources[0],{bookmarks:true,history:false})).history.length,0);
  } finally {chrome.close();gecko.close();}
});

test('merges repeated imports without overwriting existing bookmarks or newer visits',()=>{
  const existing=[{id:'one',url:'https://one.test/',title:'My title',folder:'Games'}];
  const recent=[{url:'https://one.test/',title:'Old visit',time:100}];
  const importData={bookmarks:[
    {url:'https://one.test/',title:'Other title',folder:'Games'},{url:'https://one.test/',title:'Same site',folder:'Work'}],
    history:[{url:'https://one.test/',title:'New visit',time:102},{url:'https://two.test/',title:'Two',time:95}],issues:{}};
  const merged=mergeMigration(existing,recent,importData);
  assert.equal(merged.newBookmarks,1);
  assert.equal(merged.newHistory,1);
  assert.equal(merged.updatedHistory,1);
  assert.equal(merged.bookmarks[0].title,'My title');
  assert.equal(merged.history[0].title,'New visit');
  const repeated=mergeMigration(merged.bookmarks,merged.history,importData);
  assert.equal(repeated.newBookmarks+repeated.newHistory+repeated.updatedHistory,0);
});
