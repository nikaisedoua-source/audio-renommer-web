import test from 'node:test';
import assert from 'node:assert/strict';
import { renameFile } from '../src/local-files.mjs';

function fixture({ copyFails = false, collision = false } = {}) {
  const sourceName = 'Kacou 8 - ancien.wav';
  const target = 'Kacou 8 - Deutsch.wav';
  const files = new Map([[sourceName, { size: 10, lastModified: 1 }]]);
  if (collision) files.set(target.toUpperCase(), { size: 5, lastModified: 1 });

  const source = {
    name: sourceName,
    handle: {
      async move() { throw new DOMException('Unsupported move', 'NotSupportedError'); },
      async getFile() { return files.get(sourceName); },
    },
  };
  const directory = {
    async *entries() { yield* files; },
    async getFileHandle(name) {
      files.set(name, { size: 0, lastModified: 2 });
      return {
        async getFile() { return files.get(name); },
        async createWritable() {
          let pending;
          return {
            async write(file) {
              if (copyFails) throw new Error('Espace disque insuffisant.');
              pending = file;
            },
            async close() { files.set(name, { size: pending.size, lastModified: 3 }); },
            async abort() {},
          };
        },
      };
    },
    async removeEntry(name) { files.delete(name); },
  };
  return { source, target, files, directory };
}

test('copies and checks the destination when the browser rejects native moves', async () => {
  const { source, target, files, directory } = fixture();
  await renameFile(directory, source, target);
  assert.equal(files.get(target).size, 10);
  assert.equal(files.has(source.name), false);
});

test('preserves the source and removes the empty destination if writing fails', async () => {
  const { source, target, files, directory } = fixture({ copyFails: true });
  await assert.rejects(renameFile(directory, source, target), /Espace disque/);
  assert.equal(files.get(source.name).size, 10);
  assert.equal(files.has(target), false);
});

test('rejects a destination that appeared after the preview', async () => {
  const { source, target, files, directory } = fixture({ collision: true });
  await assert.rejects(renameFile(directory, source, target), /existe désormais/);
  assert.equal(files.get(target.toUpperCase()).size, 5);
  assert.equal(files.get(source.name).size, 10);
});
