import { execFile } from 'node:child_process';
import { mkdtemp, lstat, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';
import { AUDIO_EXTENSIONS, splitName } from './renaming.mjs';

const run = promisify(execFile);

async function powershell(script, environment = {}, timeout = 600_000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand', encoded], {
    env: { ...process.env, ...environment }, encoding: 'utf8', timeout, maxBuffer: 8 * 1024 * 1024,
  });
  return stdout.replace(/^\uFEFF/, '').trim();
}

export async function pickWindowsFolder() {
  const selected = await powershell(`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = 'AudioNorm — Choisir un dossier audio'
$dialog.ShowNewFolderButton = $false
if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  [Console]::WriteLine($dialog.SelectedPath)
}
`);
  return selected || null;
}

export async function scanWindows(folder) {
  const items = await readdir(folder, { withFileTypes: true });
  const scanItem = async (item) => {
    const name = item.name;
    if (!item.isFile() || !AUDIO_EXTENSIONS.has(splitName(name).extension.toLowerCase())) {
      return { name, kind: item.isDirectory() ? 'directory' : 'other', added: null, modified: null, identity: '' };
    }
    const stats = await lstat(join(folder, name));
    if (!stats.isFile() || stats.isSymbolicLink()) {
      return { name, kind: 'other', added: null, modified: null, identity: '' };
    }
    return {
      name, kind: 'file',
      added: Number.isFinite(stats.birthtimeMs) ? stats.birthtimeMs : null,
      modified: Number.isFinite(stats.mtimeMs) ? stats.mtimeMs : null,
      identity: `${stats.dev}/${stats.ino}/${stats.size}/${stats.ctimeMs}`,
    };
  };
  const entries = [];
  for (let offset = 0; offset < items.length; offset += 8) {
    entries.push(...await Promise.all(items.slice(offset, offset + 8).map(scanItem)));
  }
  return entries.sort((a, b) => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name)));
}

function validWindowsName(name) {
  return typeof name === 'string' && name.length > 0 && name !== '.' && name !== '..' &&
    !/[<>:"/\\|?*\u0000-\u001f]/.test(name) && !/[. ]$/.test(name) &&
    !/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name);
}

export async function applyWindows(folder, batch) {
  const entries = await scanWindows(folder);
  if (!isDeepStrictEqual(entries, batch.entries)) throw new Error('Le dossier a changé depuis l’aperçu. Vérifie le nouveau plan.');
  const regularNames = new Set(entries.filter(({ kind }) => kind === 'file').map(({ name }) => name));
  if (!batch.operations.every(({ name, target, status }) => validWindowsName(name) && regularNames.has(name) &&
      (status === 'trash' || (status === 'ready' && validWindowsName(target))))) {
    throw new Error('Le plan contient un nom de fichier invalide pour Windows.');
  }
  const temporary = await mkdtemp(join(tmpdir(), 'audionorm-windows-'));
  const planFile = join(temporary, 'operations.json');
  try {
    await writeFile(planFile, JSON.stringify(batch.operations), { mode: 0o600 });
    const output = await powershell(`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName Microsoft.VisualBasic
$operations = @(Get-Content -LiteralPath $env:AUDIONORM_PLAN -Encoding UTF8 -Raw | ConvertFrom-Json)
$results = New-Object 'System.Collections.Generic.List[object]'
foreach ($operation in $operations) {
  $source = Join-Path $env:AUDIONORM_FOLDER $operation.name
  try {
    if ($operation.status -eq 'trash') {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($source, [Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs, [Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin)
    } else {
      $destination = Join-Path $env:AUDIONORM_FOLDER $operation.target
      [System.IO.File]::Move($source, $destination)
    }
    $results.Add([pscustomobject]@{ name=$operation.name; target=$operation.target; status=$operation.status; message=$null })
  } catch {
    $results.Add([pscustomobject]@{ name=$operation.name; target=$operation.target; status='failed'; message=$_.Exception.Message })
  }
}
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::WriteLine((ConvertTo-Json -InputObject @($results.ToArray()) -Depth 4 -Compress))
`, { AUDIONORM_FOLDER: folder, AUDIONORM_PLAN: planFile });
    const results = JSON.parse(output);
    if (!Array.isArray(results) || results.length !== batch.operations.length) throw new Error('Le journal Windows est incomplet. Vérifie le dossier.');
    return results;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
