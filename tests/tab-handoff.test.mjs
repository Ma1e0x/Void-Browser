import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isYoutubeVideo,youtubeResume} from '../src/tab-handoff.ts';

test('preserves the whole playback second across supported YouTube links',()=>{
  const id='aqz-KE-bpKQ';
  for (const url of [
    'https://www.youtube.com/watch?v='+id+'&t=12s',
    'https://youtu.be/'+id,
    'https://m.youtube.com/shorts/'+id,
    'https://www.youtube.com/live/'+id
  ]) {
    assert.equal(isYoutubeVideo(url),true);
    assert.equal(youtubeResume(url,173),'https://www.youtube.com/watch?v='+id+'&t=173s');
  }
});
test('leaves other web links alone and rejects unsupported schemes',()=>{
  assert.equal(isYoutubeVideo('https://youtube.com.example.org/watch?v=aqz-KE-bpKQ'),false);
  assert.equal(youtubeResume('https://example.org/a?x=1',173),'https://example.org/a?x=1');
  assert.equal(youtubeResume('javascript:alert(1)',173),null);
  assert.equal(youtubeResume('https://youtu.be/aqz-KE-bpKQ',null),'https://youtu.be/aqz-KE-bpKQ');
});
