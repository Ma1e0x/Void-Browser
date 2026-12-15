import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSettings, defaults, navigation, setting, theme, webURL } from '../src/model.ts';

test('navigation separates queries, domains and HTTP(S) addresses',()=>{
  assert.equal(navigation('koty Warszawa','DuckDuckGo'),'https://duckduckgo.com/?q=koty%20Warszawa');
  assert.equal(navigation('example.com:8443/path','Bing'),'https://example.com:8443/path');
  assert.equal(navigation('http://127.0.0.1:8080/path','Google'),'http://127.0.0.1:8080/path');
  for (const raw of ['javascript:void(0)','file:///tmp/test','void-ui://browser/index.html','data:text/html,hi','https://user:pass@example.com/']) {
    assert.equal(navigation(raw,'Google'),null);
    assert.equal(webURL(raw),null);
  }
});
test('theme import accepts data and does not accept a CSS or remote URL payload',()=>{
  const parsed=theme({accent:'#AABBCC',text:'red;display:none',wallpaper:'https://example.com/wallpaper.png',radius:300,font:'External font'});
  assert.equal(parsed.accent,'#AABBCC');
  assert.equal(parsed.text,defaults.theme.text);
  assert.equal(parsed.wallpaper,'');
  assert.equal(parsed.radius,32);
  assert.equal(parsed.font,defaults.theme.font);
  assert.equal(theme({wallpaper:'data:image/svg+xml;base64,abc'}).wallpaper,'');
});
test('old settings receive defaults and invalid values are rejected',()=>{
  const parsed=cleanSettings({engine:'Brave',language:'xx',widgets:[{type:'notes',size:4},{type:'unknown'}],future:true});
  assert.equal(parsed.engine,'Brave');
  assert.equal(parsed.language,'pl');
  assert.deepEqual(parsed.widgets,[{type:'notes',size:3,opacity:90,blur:0,color:''}]);
  assert.equal(setting('nightFrom','31:90'),undefined);
  assert.equal(setting('city',{name:'Warsaw',latitude:91,longitude:10}),undefined);
});
