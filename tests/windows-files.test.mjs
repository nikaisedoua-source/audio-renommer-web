import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanWindows } from '../src/windows-files.mjs';

test('the Windows scan lists audio files only at the selected folder root', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'audionorm-windows-scan-'));
  try {
    await writeFile(join(folder, 'Kacou 1.mp3'), 'fixture');
    await mkdir(join(folder, 'nested'));
    await writeFile(join(folder, 'nested', 'Kacou 2.mp3'), 'fixture');
    const entries = await scanWindows(folder);
    assert.deepEqual(entries.map(({ name, kind }) => [name, kind]), [
      ['Kacou 1.mp3', 'file'], ['nested', 'directory'],
    ]);
    assert.equal(Number.isFinite(entries[0].modified), true);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('detects additional audio formats regardless of extension case', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'audionorm-formats-'));
  try {
    for (const extension of ['AIFF','aif','m4b','oga','caf','mp4','webm','amr']) await writeFile(join(folder, `Somo 37.${extension}`), 'fixture');
    await writeFile(join(folder,'notes.txt'),'fixture');
    const entries = await scanWindows(folder);
    assert.equal(entries.filter(({kind})=>kind==='file').length, 8);
    assert.equal(entries.find(({name})=>name==='notes.txt').kind,'other');
  } finally { await rm(folder,{recursive:true,force:true}); }
});
