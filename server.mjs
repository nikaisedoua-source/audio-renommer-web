import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as pause } from 'node:timers/promises';
import { localPlan, planOperations } from './src/renaming.mjs';
import { applyWindows, pickWindowsFolder, scanWindows } from './src/windows-files.mjs';

const port = Number(process.env.AUDIONORM_PORT ?? 4173);
let host = `127.0.0.1:${port}`;
let origin = `http://${host}`;
const project = process.env.AUDIONORM_ASSETS || fileURLToPath(new URL('.', import.meta.url));
const build = await mkdtemp(join(tmpdir(), 'audionorm-'));
const pickerApp = process.env.AUDIONORM_PICKER_APP || join(build, 'AudioNorm.app');
const helper = join(pickerApp, 'Contents', 'MacOS', 'audio-files');
const run = promisify(execFile);
const mac = process.platform === 'darwin';
const windows = process.platform === 'win32';
const folders = new Map();
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/download.html', ['download.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/src/renaming.mjs', ['src/renaming.mjs', 'text/javascript']],
  ['/src/local-files.mjs', ['src/local-files.mjs', 'text/javascript']],
]);

if (mac && !process.env.AUDIONORM_PICKER_APP) {
  try {
    console.log('Préparation des outils macOS…');
    await mkdir(join(pickerApp, 'Contents', 'MacOS'), { recursive: true });
    await writeFile(join(pickerApp, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.audionorm.folderpicker</string>
<key>CFBundleName</key><string>AudioNorm</string>
<key>CFBundleExecutable</key><string>audio-files</string>
<key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>`);
    await run('/usr/bin/swiftc', ['-module-cache-path', build, join(project, 'src/mac-files.swift'), '-o', helper]);
  } catch (error) {
    await rm(build, { recursive: true, force: true });
    throw new Error(error.stderr || error.message);
  }
}

function send(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readResponse(file, timeout, message) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const result = JSON.parse(await readFile(file, 'utf8'));
      if (result.error) throw new Error(result.error);
      return result;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await pause(125);
  }
  throw new Error(message);
}

function native(folder, action, batch) {
  if (windows) {
    const operation = folder.tail.then(() => action === 'scan' ? scanWindows(folder.path) : applyWindows(folder.path, batch));
    folder.tail = operation.catch(() => {});
    return operation;
  }
  const execute = async () => {
    const pending = join(folder.session, 'pending.json');
    const request = join(folder.session, 'request.json');
    const response = join(folder.session, 'response.json');
    await rm(response, { force: true });
    await writeFile(pending, JSON.stringify({ action, batch }), { mode: 0o600 });
    await rename(pending, request);
    const timeout = action === 'apply' ? 600_000 : 120_000;
    return readResponse(response, timeout, 'Le traitement a pris trop de temps. Vérifie le dossier avant de recommencer.');
  };
  const operation = folder.tail.then(execute);
  folder.tail = operation.catch(() => {});
  return operation;
}

async function body(request) {
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > 2 * 1024 * 1024) throw new Error('Le plan dépasse la taille acceptée.');
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}');
}

let applying = false;
let picking = false;
const server = createServer(async (request, response) => {
  try {
    if (request.headers.host !== host) return send(response, 403, {});
    const asset = assets.get(request.url);
    if (request.method === 'GET' && asset) {
      const [file, type] = asset;
      const contents = await readFile(join(project, file));
      response.writeHead(200, {
        'Content-Type': `${type}; charset=utf-8`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-ancestors 'none'",
      });
      return response.end(contents);
    }
    if (request.method === 'GET' && request.url === '/api/status') return send(response, 200, { mac, native: mac || windows, platform: process.platform });

    if ((!mac && !windows) || request.method !== 'POST') return send(response, 404, {});
    if (request.headers.origin !== origin || request.headers['content-type'] !== 'application/json') {
      return send(response, 403, {});
    }
    const data = await body(request);

    if (request.url === '/api/pick') {
      if (picking) return send(response, 409, { error: 'Une fenêtre de sélection est déjà ouverte.' });
      picking = true;
      const id = randomUUID();
      if (windows) {
        try {
          const path = await pickWindowsFolder();
          if (!path) return send(response, 200, { cancelled: true });
          const entries = await scanWindows(path);
          folders.set(id, { path, tail: Promise.resolve() });
          return send(response, 200, { id, name: path.split(/[\\/]/).filter(Boolean).at(-1), entries });
        } finally {
          picking = false;
        }
      }
      const session = join(build, id);
      try {
        await mkdir(session, { mode: 0o700 });
        await run('/usr/bin/open', ['-n', '-a', pickerApp, '--args', 'pick', session]);
        const selected = await readResponse(join(session, 'selection.json'), 300_000, 'La sélection du dossier a expiré.');
        if (selected.cancelled) return send(response, 200, { cancelled: true });
        if (folders.size >= 8) {
          const [oldId, oldFolder] = folders.entries().next().value;
          folders.delete(oldId);
          await oldFolder.tail;
          if (oldFolder.session) await rm(oldFolder.session, { recursive: true, force: true });
        }
        folders.set(id, { session, tail: Promise.resolve() });
        return send(response, 200, { id, name: selected.name, entries: selected.entries });
      } finally {
        if (!folders.has(id)) await rm(session, { recursive: true, force: true });
        picking = false;
      }
    }

    const folder = folders.get(data.id);
    if (!folder) return send(response, 409, { error: 'Sélectionne de nouveau le dossier.' });
    if (request.url === '/api/scan') return send(response, 200, { entries: await native(folder, 'scan') });
    if (request.url !== '/api/apply') return send(response, 404, {});
    if (applying) return send(response, 409, { error: 'Un traitement est déjà en cours.' });
    applying = true;
    try {
      const entries = await native(folder, 'scan');
      const model = typeof data.model === 'string' ? data.model : '';
      const operations = planOperations(localPlan(entries, model));
      if (!isDeepStrictEqual(entries, data.entries) || !isDeepStrictEqual(operations, data.operations)) {
        return send(response, 409, { error: 'Le dossier ou le plan a changé. Vérifie le nouvel aperçu.' });
      }
      const results = await native(folder, 'apply', { entries, operations });
      return send(response, 200, { results });
    } finally {
      applying = false;
    }
  } catch (error) {
    if (!response.destroyed) send(response, 400, { error: error.message });
  }
});

server.on('error', async (error) => {
  await rm(build, { recursive: true, force: true });
  console.error(error.message);
  process.exitCode = 1;
});
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  server.closeAllConnections();
  server.close(async () => {
    await rm(build, { recursive: true, force: true });
    process.exit(0);
  });
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, stop);
}
const parentPid = Number(process.env.AUDIONORM_PARENT_PID);
if (Number.isInteger(parentPid) && parentPid > 1) {
  setInterval(() => {
    try { process.kill(parentPid, 0); } catch { stop(); }
  }, 2000).unref();
}
server.listen(port, '127.0.0.1', () => {
  host = `127.0.0.1:${server.address().port}`;
  origin = `http://${host}`;
  console.log(`AudioNorm · ${origin}/`);
});
