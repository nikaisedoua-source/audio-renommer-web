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
      ['Kacou 1.mp3', 'file'], ['nested', 'other'],
    ]);
    assert.equal(Number.isFinite(entries[0].modified), true);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
