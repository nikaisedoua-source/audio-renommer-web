import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
const helper = resolve('dist/AudioNorm.app/Contents/Resources/AudioNormPicker.app/Contents/MacOS/audio-files');

test('Mac helper detects formats, renames a translated filename and recycles only the test fixture', {
  skip: process.platform !== 'darwin' || process.env.AUDIONORM_NATIVE_TESTS !== '1',
}, async () => {
  const folder = await mkdtemp(join(process.env.AUDIONORM_TEST_ROOT || tmpdir(), 'audionorm-native-test-'));
  try {
    await writeFile(join(folder, 'Somo 37.aiff'), 'AudioNorm test fixture — not audio');
    await writeFile(join(folder, 'AudioNorm-test-trash.mp3'), 'AudioNorm disposable test fixture');
    await mkdir(join(folder,'nested'));
    await writeFile(join(folder,'Collision.aiff'),'preserve source');
    await writeFile(join(folder,'protected.txt'),'preserve destination');
    const {stdout} = await run(helper,['scan',folder]);
    const entries = JSON.parse(stdout);
    assert.equal(entries.filter(e=>e.kind==='file').length,3);
    assert.equal(entries.find(e=>e.name==='nested').kind,'directory');
    const child = execFile(helper,['apply',folder],{timeout:30000},(error,stdout,stderr)=>{
      if(error) complete.reject(new Error(stderr||error.message));else complete.resolve(JSON.parse(stdout));
    });
    let complete;
    const finished = new Promise((resolve,reject)=>{complete={resolve,reject}});
    child.stdin.end(JSON.stringify({entries,operations:[
      {name:'AudioNorm-test-trash.mp3',status:'trash'},
      {name:'Somo 37.aiff',target:'Ujumbe 037.aiff',status:'ready'},
      {name:'Collision.aiff',target:'protected.txt',status:'ready'},
    ]}));
    const results = await finished;
    assert.deepEqual(results.map(r=>r.status),['trash','ready','failed'],JSON.stringify(results));
    assert.equal(await readFile(join(folder,'Ujumbe 037.aiff'),'utf8'),'AudioNorm test fixture — not audio');
    assert.equal(await readFile(join(folder,'Collision.aiff'),'utf8'),'preserve source');
    assert.equal(await readFile(join(folder,'protected.txt'),'utf8'),'preserve destination');
    await assert.rejects(readFile(join(folder,'AudioNorm-test-trash.mp3')), {code:'ENOENT'});
  } finally { await rm(folder,{recursive:true,force:true}); }
});
