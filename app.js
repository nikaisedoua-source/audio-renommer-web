import { AUDIO_EXTENSIONS, buildPlan, parseChapter, splitName } from './src/renaming.mjs';

const $ = (selector) => document.querySelector(selector);
const ui = {
  folderButton: $('#folderButton'), folderButtonTitle: $('#folderButtonTitle'), folderButtonSub: $('#folderButtonSub'), folderStatus: $('#folderStatus'),
  referenceSelect: $('#referenceSelect'), rangeStart: $('#rangeStart'), rangeEnd: $('#rangeEnd'), emptyState: $('#emptyState'), previewContent: $('#previewContent'),
  previewActions: $('#previewActions'), previewRows: $('#previewRows'), statTotal: $('#statTotal'), statReady: $('#statReady'), statAlerts: $('#statAlerts'), statMissing: $('#statMissing'),
  missingStrip: $('#missingStrip'), missingNumbers: $('#missingNumbers'), noticeStrip: $('#noticeStrip'), listSubtitle: $('#listSubtitle'), tableFootnote: $('#tableFootnote'),
  applyButton: $('#applyButton'), applyLabel: $('#applyLabel'), applyHint: $('#applyHint'), csvButton: $('#csvButton'), toast: $('#toast'),
};
const STATUS = {
  ready: ['Prêt', 'status-ready'], current: ['Déjà conforme', 'status-current'], reference: ['Référence', 'status-reference'],
  duplicate: ['Doublon', 'status-duplicate'], collision: ['Collision', 'status-collision'], ambiguous: ['À vérifier', 'status-ambiguous'],
};
let directoryHandle = null;
let audioFiles = [];
let directoryNames = [];
let latestPlan = null;
let toastTimer = 0;

function showToast(message, isError = false) {
  ui.toast.textContent = message;
  ui.toast.classList.toggle('error', isError);
  ui.toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => ui.toast.classList.remove('show'), 4200);
}

function createCell(text, className = '') {
  const cell = document.createElement('td');
  if (className) cell.className = className;
  cell.textContent = text;
  return cell;
}

function fillReferenceOptions() {
  const previous = ui.referenceSelect.value;
  ui.referenceSelect.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = audioFiles.length ? 'Choisir le modèle de nommage…' : 'Aucun fichier audio trouvé';
  ui.referenceSelect.append(placeholder);
  for (const item of audioFiles) {
    const option = document.createElement('option');
    option.value = item.name;
    option.textContent = item.name;
    ui.referenceSelect.append(option);
  }
  ui.referenceSelect.disabled = audioFiles.length === 0;
  if (previous && audioFiles.some((item) => item.name === previous)) ui.referenceSelect.value = previous;
}

async function scanDirectory() {
  const found = [];
  const allNames = [];
  for await (const [name, handle] of directoryHandle.entries()) {
    allNames.push(name);
    if (handle.kind !== 'file') continue;
    const { extension } = splitName(name);
    if (!AUDIO_EXTENSIONS.has(extension.toLowerCase())) continue;
    found.push({ name, handle });
  }
  found.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' }));
  audioFiles = found;
  directoryNames = allNames;
  fillReferenceOptions();
  ui.folderButtonTitle.textContent = directoryHandle.name;
  ui.folderButtonSub.textContent = `${audioFiles.length} fichier${audioFiles.length > 1 ? 's' : ''} audio détecté${audioFiles.length > 1 ? 's' : ''}`;
  ui.folderStatus.textContent = audioFiles.length ? 'Dossier ouvert dans ton navigateur. Aucun fichier n’a encore été modifié.' : 'Aucun fichier audio reconnu dans ce dossier.';
  const numbers = audioFiles.map((file) => parseChapter(file.name)?.number).filter(Number.isInteger);
  if (numbers.length) ui.rangeEnd.value = String(Math.max(...numbers));
  render();
}

async function chooseFolder() {
  if (typeof window.showDirectoryPicker !== 'function') {
    showToast('La sélection de dossier avec écriture directe n’est pas disponible dans ce navigateur. Essaie Chrome ou Edge sur ordinateur.', true);
    return;
  }
  try {
    const selected = await window.showDirectoryPicker({ mode: 'readwrite' });
    directoryHandle = selected;
    audioFiles = [];
    ui.referenceSelect.value = '';
    await scanDirectory();
    if (!audioFiles.length) showToast('Aucun fichier audio reconnu (MP3, WAV, M4A, AAC, FLAC, OGG, OPUS ou WMA).');
  } catch (error) {
    if (error?.name !== 'AbortError') showToast(`Impossible d’ouvrir ce dossier : ${error.message || 'accès refusé'}`, true);
  }
}

function getPlan() {
  if (!directoryHandle || !ui.referenceSelect.value) return null;
  return buildPlan(audioFiles.map((file) => file.name), ui.referenceSelect.value, Number(ui.rangeStart.value), Number(ui.rangeEnd.value), directoryNames);
}

function statusCounts(plan) {
  const rows = plan?.rows ?? [];
  return {
    total: audioFiles.length,
    ready: rows.filter((row) => row.status === 'ready').length,
    alerts: rows.filter((row) => ['duplicate', 'collision', 'ambiguous'].includes(row.status)).length,
    missing: plan?.missing?.length ?? 0,
  };
}

function renderRows(rows) {
  ui.previewRows.replaceChildren();
  for (const row of rows) {
    const tr = document.createElement('tr');
    tr.append(createCell(row.name, 'file-name'));
    const arrow = createCell(row.status === 'ready' ? '→' : '·', 'row-arrow');
    arrow.setAttribute('aria-hidden', 'true');
    tr.append(arrow);
    tr.append(createCell(row.target || '—', 'file-target'));
    const statusCell = document.createElement('td');
    const [label, className] = STATUS[row.status] ?? ['À vérifier', 'status-ambiguous'];
    const pill = document.createElement('span');
    pill.className = `status-pill ${className}`;
    pill.textContent = label;
    pill.title = row.detail;
    statusCell.append(pill);
    tr.append(statusCell);
    ui.previewRows.append(tr);
  }
}

function render() {
  const hasFolder = Boolean(directoryHandle);
  ui.emptyState.hidden = hasFolder;
  ui.previewContent.hidden = !hasFolder;
  ui.previewActions.hidden = !hasFolder;
  if (!hasFolder) return;

  ui.applyLabel.textContent = 'Appliquer les renommages';
  latestPlan = getPlan();
  const counts = statusCounts(latestPlan);
  ui.statTotal.textContent = String(counts.total);
  ui.statReady.textContent = String(counts.ready);
  ui.statAlerts.textContent = String(counts.alerts);
  ui.statMissing.textContent = String(counts.missing);
  ui.missingStrip.hidden = counts.missing === 0;
  if (counts.missing) {
    const list = latestPlan.missing.slice(0, 20).join(', ');
    ui.missingNumbers.textContent = latestPlan.missing.length > 20 ? `${list}… (+${latestPlan.missing.length - 20})` : list;
  }

  if (!ui.referenceSelect.value) {
    ui.noticeStrip.hidden = false;
    ui.noticeStrip.textContent = 'Choisis un fichier de référence pour calculer les noms proposés.';
    ui.listSubtitle.textContent = 'Aucune modification avant ta validation.';
    renderRows([]);
    ui.tableFootnote.textContent = `${audioFiles.length} fichier${audioFiles.length === 1 ? '' : 's'} audio dans le dossier.`;
    ui.applyButton.disabled = true;
    ui.applyHint.textContent = 'Choisis une référence pour afficher les changements.';
    return;
  }

  if (latestPlan?.error) {
    ui.noticeStrip.hidden = false;
    ui.noticeStrip.textContent = latestPlan.error;
  } else {
    ui.noticeStrip.hidden = counts.alerts === 0;
    if (counts.alerts) ui.noticeStrip.textContent = `${counts.alerts} ligne${counts.alerts === 1 ? '' : 's'} demande${counts.alerts === 1 ? '' : 'nt'} une vérification : doublon, collision ou nom ambigu. Ces fichiers resteront inchangés.`;
  }
  renderRows(latestPlan?.rows ?? []);
  const end = Number(ui.rangeEnd.value);
  const start = Number(ui.rangeStart.value);
  ui.listSubtitle.textContent = `Modèle : ${ui.referenceSelect.value}`;
  ui.tableFootnote.textContent = Number.isInteger(start) && Number.isInteger(end) && start > 0 && end >= start
    ? `Contrôle des chapitres ${start} à ${end}. Les lignes doublon, collision et « à vérifier » ne seront pas renommées.`
    : 'Corrige la plage de chapitres pour vérifier les numéros manquants.';
  ui.applyButton.disabled = !latestPlan || Boolean(latestPlan.error) || counts.ready === 0 || !Number.isInteger(start) || !Number.isInteger(end) || end < start;
  ui.applyHint.textContent = counts.ready ? `${counts.ready} changement${counts.ready > 1 ? 's' : ''} sûr${counts.ready > 1 ? 's' : ''} à appliquer.` : 'Aucun renommage sûr à appliquer pour le moment.';
}

function exportCsv() {
  if (!latestPlan) {
    showToast('Choisis d’abord un fichier de référence.', true);
    return;
  }
  const header = ['Nom actuel', 'Nom proposé', 'Chapitre', 'Statut', 'Détail'];
  const body = latestPlan.rows.map((row) => [row.name, row.target, row.chapter ?? '', STATUS[row.status]?.[0] ?? row.status, row.detail]);
  for (const number of latestPlan.missing) body.push(['', '', number, 'Manquant', 'Absent dans la plage choisie']);
  const csv = `\uFEFF${[header, ...body].map((line) => line.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(';')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'audionorm-rapport.csv';
  link.click();
  URL.revokeObjectURL(url);
  showToast('Rapport CSV téléchargé.');
}

async function getCurrentNames() {
  const names = new Set();
  for await (const [name] of directoryHandle.entries()) names.add(name.toLocaleLowerCase('fr'));
  return names;
}

async function renameOne(item, target) {
  if (typeof item.handle.move === 'function') {
    await item.handle.move(target);
    return 'renamed';
  }
  // Compatibility fallback: make a copy, close it, verify its reported size, then remove the source.
  const original = await item.handle.getFile();
  let targetCreated = false;
  try {
    const targetHandle = await directoryHandle.getFileHandle(target, { create: true });
    targetCreated = true;
    const writer = await targetHandle.createWritable({ keepExistingData: false });
    await writer.write(original);
    await writer.close();
    const copy = await targetHandle.getFile();
    if (copy.size !== original.size) throw new Error('La copie vérifiée n’a pas la même taille que l’original.');
    await directoryHandle.removeEntry(item.name);
    return 'renamed';
  } catch (error) {
    if (targetCreated) {
      try { await directoryHandle.removeEntry(target); } catch { /* Preserve the original; report if cleanup is impossible. */ }
    }
    throw error;
  }
}

async function applyRenames() {
  if (!latestPlan || ui.applyButton.disabled) return;
  const ready = latestPlan.rows.filter((row) => row.status === 'ready');
  const confirmed = window.confirm(`Renommer ${ready.length} fichier${ready.length > 1 ? 's' : ''} selon « ${ui.referenceSelect.value} » ?\n\nLes ${latestPlan.rows.filter((row) => ['duplicate', 'collision', 'ambiguous'].includes(row.status)).length} fichier(s) signalé(s) resteront inchangés. Aucune variante en doublon ne sera supprimée.`);
  if (!confirmed) return;
  ui.applyButton.disabled = true;
  ui.applyLabel.textContent = 'Vérification des accès…';
  const renamed = [];
  const failed = [];
  try {
    const permission = await directoryHandle.queryPermission({ mode: 'readwrite' });
    const granted = permission === 'granted' || await directoryHandle.requestPermission({ mode: 'readwrite' }) === 'granted';
    if (!granted) throw new Error('La permission d’écriture sur le dossier n’a pas été accordée.');

    const currentNames = await getCurrentNames();
    const fileMap = new Map(audioFiles.map((file) => [file.name, file]));
    const valid = [];
    for (const row of ready) {
      if (!fileMap.has(row.name)) { failed.push({ name: row.name, message: 'Le fichier source n’est plus présent.' }); continue; }
      if (currentNames.has(row.target.toLocaleLowerCase('fr'))) { failed.push({ name: row.name, message: `Le nom cible existe désormais : ${row.target}` }); continue; }
      valid.push(row);
    }
    for (let i = 0; i < valid.length; i++) {
      const row = valid[i];
      ui.applyLabel.textContent = `Renommage ${i + 1}/${valid.length}…`;
      const source = fileMap.get(row.name);
      try {
        await renameOne(source, row.target);
        renamed.push({ oldName: row.name, newName: row.target });
      } catch (error) {
        failed.push({ name: row.name, message: error.message || 'Échec du renommage.' });
      }
    }
  } catch (error) {
    failed.push({ name: 'Dossier', message: error.message || 'Accès impossible.' });
  }
  await scanDirectory();
  if (renamed.length && failed.length) showToast(`${renamed.length} renommé(s), ${failed.length} échec(s). Les fichiers en échec sont listés ci-dessous.`, true);
  else if (renamed.length) showToast(`${renamed.length} fichier${renamed.length > 1 ? 's' : ''} renommé${renamed.length > 1 ? 's' : ''}. Aucun doublon supprimé.`);
  else if (failed.length) showToast(failed[0].message, true);
  if (failed.length) {
    ui.noticeStrip.hidden = false;
    ui.noticeStrip.textContent = `À reprendre — ${failed.map((item) => `${item.name} : ${item.message}`).join(' · ')}`;
  }
  if (renamed.length) {
    ui.folderStatus.textContent = `${renamed.length} renommage${renamed.length > 1 ? 's effectués' : ' effectué'}. Les audios n’ont pas été modifiés.`;
  }
}

ui.folderButton.addEventListener('click', chooseFolder);
ui.referenceSelect.addEventListener('change', render);
ui.rangeStart.addEventListener('input', render);
ui.rangeEnd.addEventListener('input', render);
ui.csvButton.addEventListener('click', exportCsv);
ui.applyButton.addEventListener('click', applyRenames);

if (typeof window.showDirectoryPicker !== 'function') {
  ui.folderButtonSub.textContent = 'Chrome ou Edge sur ordinateur recommandé';
}
