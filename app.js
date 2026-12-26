import { AUDIO_EXTENSIONS, analyzeDuplicates, buildPlan, escapeCsv, localPlan, parseChapter, planOperations, splitName, validRange } from './src/renaming.mjs';
import { renameFile } from './src/local-files.mjs';

const $ = (selector) => document.querySelector(selector);
const ui = {
  model: $('#model'), readOnlyButton: $('#readOnlyButton'), folderInput: $('#folderInput'), result: $('#renameResult'), resultTitle: $('#resultTitle'), resultList: $('#resultList'),
  folderButton: $('#folderButton'), folderButtonTitle: $('#folderButtonTitle'), folderButtonSub: $('#folderButtonSub'), folderStatus: $('#folderStatus'),
  referenceSelect: $('#referenceSelect'), rangeStart: $('#rangeStart'), rangeEnd: $('#rangeEnd'), emptyState: $('#emptyState'), previewContent: $('#previewContent'),
  previewActions: $('#previewActions'), previewRows: $('#previewRows'), statTotal: $('#statTotal'), statReady: $('#statReady'), statAlerts: $('#statAlerts'), statMissing: $('#statMissing'),
  missingStrip: $('#missingStrip'), missingNumbers: $('#missingNumbers'), noticeStrip: $('#noticeStrip'), listSubtitle: $('#listSubtitle'), tableFootnote: $('#tableFootnote'),
  applyButton: $('#applyButton'), applyLabel: $('#applyLabel'), applyHint: $('#applyHint'), csvButton: $('#csvButton'), toast: $('#toast'),
  statDuplicates: $('#statDuplicates'), duplicatesPanel: $('#duplicatesPanel'), duplicatesSummary: $('#duplicatesSummary'),
  duplicateGroups: $('#duplicateGroups'), duplicatesToggle: $('#duplicatesToggle'), filterButtons: [...document.querySelectorAll('[data-filter]')],
  filterAllCount: $('#filterAllCount'), filterDuplicateCount: $('#filterDuplicateCount'), filterReadyCount: $('#filterReadyCount'), filterAlertCount: $('#filterAlertCount'),
  loadMoreButton: $('#loadMoreButton'),
};
const STATUS = {
  trash: ['Doublon ancien', 'status-duplicate'],
  pending: ['En attente', 'status-current'],
  ready: ['Prêt', 'status-ready'], current: ['Déjà conforme', 'status-current'], reference: ['Référence', 'status-reference'],
  duplicate: ['Doublon à vérifier', 'status-duplicate'], collision: ['Collision', 'status-collision'], ambiguous: ['À vérifier', 'status-ambiguous'],
};
let directoryHandle = null;
let folderName = '';
let busy = false;
let nativeAvailable = false;
let nativePlatform = '';
let addedLabel = 'Ajouté au dossier';
let nativeFolder = null;
let nativeEntries = [];
const dates = new Map();
const dateFormat = new Intl.DateTimeFormat('fr', { dateStyle: 'short', timeStyle: 'medium' });
let audioFiles = [];
let directoryNames = [];
let latestPlan = null;
let toastTimer = 0;
let activeFilter = 'all';
let showAllDuplicates = false;
let visibleLimit = 60;
let duplicateCache = [];
let duplicateRenderKey = '';
let modelRenderTimer = 0;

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
  ui.referenceSelect.disabled = busy || audioFiles.length === 0;
  if (previous && audioFiles.some((item) => item.name === previous)) ui.referenceSelect.value = previous;
}

function setBusy(value) {
  busy = value;
  ui.folderButton.classList.toggle('is-busy', value);
  ui.folderButton.disabled = value;
  ui.folderInput.disabled = value;
  ui.model.disabled = value;
  ui.readOnlyButton.disabled = value;
  ui.referenceSelect.disabled = value || audioFiles.length === 0;
  ui.rangeStart.disabled = value;
  ui.rangeEnd.disabled = value;
  if (value) {
    ui.applyButton.disabled = true;
    ui.csvButton.disabled = true;
  }
}

async function readDirectory(directory) {
  const found = [];
  for await (const [name, handle] of directory.entries()) found.push({ name, handle });
  return found;
}

function updateDirectory(entries) {
  dates.clear();
  for (const { name, added, modified } of entries) dates.set(name, { added, modified });
  directoryNames = entries.map(({ name }) => name);
  audioFiles = entries
    .filter(({ name, handle }) => handle?.kind !== 'directory' && AUDIO_EXTENSIONS.has(splitName(name).extension.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' }));
  duplicateCache = analyzeDuplicates(audioFiles.map(({ name }) => ({ name, ...(dates.get(name) ?? {}) })));
  duplicateRenderKey = '';
  fillReferenceOptions();
  ui.folderButtonTitle.textContent = folderName;
  const count = audioFiles.length;
  ui.folderButtonSub.textContent = `${count} fichier${count === 1 ? '' : 's'} audio · Changer de dossier`;
  if (!count) ui.folderStatus.textContent = 'Aucun fichier audio reconnu à la racine de ce dossier.';
  else if (directoryHandle || nativeFolder) {
    const nested = entries.filter(({kind,handle}) => kind === 'directory' || (!kind && handle?.kind === 'directory')).length;
    const other = entries.length - count - nested;
    ui.folderStatus.textContent = `${count} fichier(s) reconnu(s) à la racine.${nested ? ` ${nested} sous-dossier(s) non parcouru(s).` : ''}${other ? ` ${other} élément(s) non audio ou inaccessible(s).` : ''} Vérifie l’aperçu avant de renommer.`;
  }
  else ui.folderStatus.textContent = 'Mode aperçu et CSV. Ouvre AudioNorm dans Chrome ou Edge pour renommer directement.';
}

function selectDirectory(name, entries, handle = null, localId = null) {
  nativeFolder = localId;
  nativeEntries = localId ? entries : [];
  directoryHandle = handle;
  folderName = name;
  ui.referenceSelect.value = '';
  ui.result.hidden = true;
  activeFilter = 'all';
  showAllDuplicates = false;
  visibleLimit = 60;
  updateDirectory(localId ? nativeDisplayEntries(entries) : entries);
}

async function api(action, data = {}) {
  const response = await fetch(`/api/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Accès local impossible.');
  return result;
}

async function chooseFolder() {
  if (busy) return;
  if (!nativeAvailable && typeof window.showDirectoryPicker !== 'function') {
    ui.folderInput.click();
    return;
  }
  const previousSubtitle = ui.folderButtonSub.textContent;
  setBusy(true);
  ui.folderButtonSub.textContent = 'Sélection et lecture en cours…';
  try {
    if (nativeAvailable) {
      const selected = await api('pick');
      if (!selected.cancelled) {
        selectDirectory(selected.name, selected.entries, null, selected.id);
        window.webkit?.messageHandlers?.folderSelected?.postMessage({});
      }
      return;
    }
    const selected = await window.showDirectoryPicker({ mode: 'readwrite' });
    const entries = await readDirectory(selected);
    selectDirectory(selected.name, entries, selected);
  } catch (error) {
    if (error.name !== 'AbortError') {
      const message = `Impossible d’ouvrir ce dossier : ${error.message || 'accès refusé'}`;
      ui.folderStatus.textContent = message;
      showToast(message, true);
    }
  } finally {
    setBusy(false);
    if (ui.folderButtonSub.textContent === 'Sélection et lecture en cours…') ui.folderButtonSub.textContent = previousSubtitle;
    render();
  }
}

function nativeDisplayEntries(entries) {
  return entries.map((entry) => ({ ...entry, handle: { kind: entry.kind === 'file' ? 'file' : 'directory' } }));
}

function openReadOnlyFolder() {
  const files = Array.from(ui.folderInput.files);
  ui.folderInput.value = '';
  if (!files.length) return;

  const entries = new Map();
  for (const file of files) {
    const [, name, ...children] = file.webkitRelativePath.split('/');
    if (name) entries.set(name, { name, modified: children.length ? null : file.lastModified, handle: { kind: children.length ? 'directory' : 'file' } });
  }
  selectDirectory(files[0].webkitRelativePath.split('/')[0], [...entries.values()]);
  render();
}

function getPlan() {
  const model = ui.model.value.trim();
  if (!folderName || !model) return null;
  if (nativePlatform === 'win32' && /[<>:"|?*]/.test(model)) {
    return { error: 'Le modèle contient un caractère interdit dans un nom de fichier Windows.', rows: [], missing: [] };
  }
  const start = ui.rangeStart.valueAsNumber;
  const end = ui.rangeEnd.valueAsNumber;
  if (nativeFolder) return localPlan(nativeEntries, model, start, end);
  return buildPlan(audioFiles.map(({ name }) => name), model, start, end, directoryNames, null, true);
}

function displayDate(value) {
  return Number.isFinite(value) ? dateFormat.format(value) : '—';
}

function statusCounts(plan) {
  const rows = plan?.rows ?? [];
  return {
    total: audioFiles.length,
    trash: rows.filter((row) => row.status === 'trash').length,
    ready: rows.filter((row) => row.status === 'ready').length,
    alerts: rows.filter((row) => ['duplicate', 'collision', 'ambiguous'].includes(row.status)).length,
    missing: plan?.missing?.length ?? 0,
  };
}

function duplicateReport() {
  return duplicateCache;
}

function renderDuplicates(groups) {
  ui.duplicatesPanel.hidden = groups.length === 0;
  if (!groups.length) return;
  const key = `${folderName}:${groups.length}:${showAllDuplicates}`;
  if (key === duplicateRenderKey) return;
  duplicateRenderKey = key;
  const extra = groups.reduce((count, group) => count + group.files.length - 1, 0);
  const unresolved = groups.filter(({ winner }) => !winner).length;
  ui.duplicatesSummary.textContent = `${groups.length} chapitre${groups.length > 1 ? 's' : ''} · ${extra} version${extra > 1 ? 's' : ''} supplémentaire${extra > 1 ? 's' : ''}${unresolved ? ` · ${unresolved} groupe${unresolved > 1 ? 's' : ''} à vérifier` : ''}`;
  const visible = showAllDuplicates ? groups : groups.slice(0, 2);
  ui.duplicateGroups.replaceChildren(...visible.map((group) => {
    const card = document.createElement('article');
    card.className = 'duplicate-card';
    const title = document.createElement('div');
    title.className = 'duplicate-card-title';
    const chapter = document.createElement('strong');
    chapter.textContent = `Chapitre ${group.chapter}`;
    const count = document.createElement('span');
    count.textContent = `${group.files.length} versions`;
    title.append(chapter, count);
    card.append(title);
    for (const file of group.files) {
      const line = document.createElement('div');
      line.className = `duplicate-file ${group.winner === file.name ? 'is-kept' : group.winner ? 'is-older' : 'is-unresolved'}`;
      const label = document.createElement('span');
      label.className = 'duplicate-decision';
      label.textContent = group.winner === file.name ? 'À garder' : group.winner ? 'Plus ancien' : 'À vérifier';
      const details = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = file.name;
      const date = document.createElement('small');
      date.textContent = `Modifié : ${displayDate(file.modified)} · ${addedLabel} : ${displayDate(file.added)}`;
      details.append(name, date);
      line.append(label, details);
      card.append(line);
    }
    return card;
  }));
  ui.duplicatesToggle.hidden = groups.length <= 2;
  ui.duplicatesToggle.textContent = showAllDuplicates ? 'Réduire ↑' : `Voir les ${groups.length} groupes ↓`;
  ui.duplicatesToggle.setAttribute('aria-expanded', String(showAllDuplicates));
}

function visibleRows(rows, duplicateNames) {
  if (activeFilter === 'duplicates') return rows.filter(({ name }) => duplicateNames.has(name));
  if (activeFilter === 'ready') return rows.filter(({ status }) => status === 'ready');
  if (activeFilter === 'alerts') return rows.filter(({ status }) => ['duplicate', 'collision', 'ambiguous'].includes(status));
  return rows;
}

function renderRows(rows, duplicateLookup = new Map()) {
  const fragment = document.createDocumentFragment();
  for (const row of rows.slice(0, visibleLimit)) {
    const tr = document.createElement('tr');
    const group = duplicateLookup.get(row.name);
    if (group) tr.className = group.winner === row.name ? 'row-kept' : group.winner ? 'row-older' : 'row-unresolved';
    const nameCell = createCell(row.name, 'file-name');
    if (group) {
      const note = document.createElement('small');
      note.className = 'version-note';
      note.textContent = group.winner === row.name ? 'Version gardée' : group.winner ? 'Doublon plus ancien' : 'Doublon à vérifier';
      nameCell.append(note);
    }
    tr.append(nameCell);
    const arrow = createCell(row.status === 'ready' ? '→' : '·', 'row-arrow');
    arrow.setAttribute('aria-hidden', 'true');
    tr.append(arrow);
    tr.append(createCell(row.target || '—', 'file-target'));
    const { added, modified } = dates.get(row.name) ?? {};
    tr.append(createCell(displayDate(added), 'file-date'), createCell(displayDate(modified), 'file-date'));
    const statusCell = document.createElement('td');
    const [label, className] = STATUS[row.status] ?? ['À vérifier', 'status-ambiguous'];
    const pill = document.createElement('span');
    pill.className = `status-pill ${className}`;
    pill.textContent = label;
    pill.title = row.detail;
    statusCell.append(pill);
    tr.append(statusCell);
    fragment.append(tr);
  }
  ui.previewRows.replaceChildren(fragment);
  ui.loadMoreButton.hidden = rows.length <= visibleLimit;
  ui.loadMoreButton.textContent = `Afficher plus de fichiers (${Math.min(60, rows.length - visibleLimit)} suivants) ↓`;
}

function render() {
  const hasFolder = Boolean(folderName);
  ui.emptyState.hidden = hasFolder;
  ui.previewContent.hidden = !hasFolder;
  ui.previewActions.hidden = !hasFolder;
  if (!hasFolder) return;

  ui.applyLabel.textContent = 'Appliquer les renommages';
  latestPlan = getPlan();
  const duplicates = duplicateReport();
  const duplicateLookup = new Map(duplicates.flatMap((group) => group.files.map(({ name }) => [name, group])));
  renderDuplicates(duplicates);
  ui.csvButton.disabled = busy || !latestPlan || Boolean(latestPlan.error);
  const counts = statusCounts(latestPlan);
  ui.statTotal.textContent = String(counts.total);
  ui.statReady.textContent = String(counts.ready);
  ui.statDuplicates.textContent = String(duplicates.length);
  ui.statAlerts.textContent = String(counts.alerts);
  ui.statMissing.textContent = String(counts.missing);
  ui.filterAllCount.textContent = String(audioFiles.length);
  ui.filterDuplicateCount.textContent = String(duplicateLookup.size);
  ui.filterReadyCount.textContent = String(counts.ready);
  ui.filterAlertCount.textContent = String(counts.alerts);
  for (const button of ui.filterButtons) {
    const active = button.dataset.filter === activeFilter;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  ui.missingStrip.hidden = counts.missing === 0;
  if (counts.missing) {
    const list = latestPlan.missing.slice(0, 20).join(', ');
    ui.missingNumbers.textContent = latestPlan.missing.length > 20 ? `${list}… (+${latestPlan.missing.length - 20})` : list;
  }

  if (!ui.model.value.trim()) {
    ui.noticeStrip.hidden = false;
    ui.noticeStrip.textContent = 'Saisis un exemple ou choisis un fichier pour calculer les noms proposés.';
    ui.listSubtitle.textContent = 'Aucune modification avant ta validation.';
    const rows = audioFiles.map(({ name }) => ({ name, status: parseChapter(name) ? 'pending' : 'ambiguous', detail: 'Saisis un modèle pour calculer le nom proposé.' }));
    renderRows(visibleRows(rows, duplicateLookup), duplicateLookup);
    const shown = visibleRows(rows, duplicateLookup);
    ui.tableFootnote.textContent = `${Math.min(shown.length, visibleLimit)} fichier${shown.length === 1 ? '' : 's'} affiché${shown.length === 1 ? '' : 's'} sur ${audioFiles.length}.`;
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
  const shown = visibleRows(latestPlan?.rows ?? [], duplicateLookup);
  renderRows(shown, duplicateLookup);
  const end = ui.rangeEnd.valueAsNumber;
  const start = ui.rangeStart.valueAsNumber;
  ui.listSubtitle.textContent = `Modèle : ${ui.model.value.trim()}`;
  ui.tableFootnote.textContent = `${Math.min(shown.length, visibleLimit)} fichier${shown.length === 1 ? '' : 's'} affiché${shown.length === 1 ? '' : 's'} sur ${audioFiles.length}. ${validRange(start, end) ? `Contrôle des chapitres ${start} à ${end}.` : 'Renseigne les deux bornes entre 1 et 9999 pour vérifier les chapitres manquants.'}`;
  ui.applyButton.disabled = busy || (!directoryHandle && !nativeFolder) || !latestPlan || Boolean(latestPlan.error) || counts.ready + counts.trash === 0;
  ui.applyHint.textContent = !directoryHandle && !nativeFolder
    ? 'Aperçu et CSV en lecture seule.'
    : counts.ready + counts.trash
      ? `${counts.ready} à renommer · ${counts.trash} à la Corbeille.`
      : 'Aucun changement à appliquer.';
  ui.applyLabel.textContent = counts.trash ? 'Appliquer les changements' : 'Appliquer les renommages';
}

function exportCsv() {
  if (busy || !latestPlan || latestPlan.error) {
    showToast('Choisis d’abord un fichier de référence.', true);
    return;
  }
  const header = ['Nom actuel', 'Nom proposé', 'Chapitre', addedLabel, 'Modifié le', 'Statut', 'Détail'];
  const body = latestPlan.rows.map((row) => {
    const { added, modified } = dates.get(row.name) ?? {};
    return [row.name, row.target, row.chapter ?? '', displayDate(added), displayDate(modified), STATUS[row.status]?.[0] ?? row.status, row.detail];
  });
  for (const number of latestPlan.missing) body.push(['', '', number, '', '', 'Manquant', 'Absent dans la plage choisie']);
  const csv = `\uFEFF${[header, ...body].map((line) => line.map(escapeCsv).join(';')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'audionorm-rapport.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Rapport CSV téléchargé.');
}

async function applyPlan(ready, reference, renamed, failed) {
  const entries = await readDirectory(directoryHandle);
  const sources = new Map(entries.filter(({ handle }) => handle.kind === 'file').map((entry) => [entry.name, entry]));

  const names = entries.map(({ name }) => name);
  const audioNames = [...sources.keys()].filter((name) => AUDIO_EXTENSIONS.has(splitName(name).extension.toLowerCase()));
  const current = buildPlan(audioNames, reference, NaN, NaN, names);
  const rows = new Map(current.rows.map((row) => [row.name, row]));

  for (const [index, row] of ready.entries()) {
    ui.applyLabel.textContent = `Renommage ${index + 1}/${ready.length}…`;
    try {
      const fresh = rows.get(row.name);
      if (!fresh) throw new Error('Le fichier source a disparu du dossier.');
      if (fresh.status !== 'ready' || fresh.target !== row.target) throw new Error(fresh.detail);
      await renameFile(directoryHandle, sources.get(row.name), row.target);
      renamed.push(row);
    } catch (error) {
      failed.push({ name: row.name, message: error.message || 'Échec du renommage.' });
    }
  }
}

function renderResult(renamed, failed, trashed = []) {
  const lines = [
    ...trashed.map(({ name }) => `${name} → Corbeille`),
    ...renamed.map(({ name, target }) => `${name} → ${target}`),
    ...failed.map(({ name, message }) => `${name} — ${message}`),
  ];
  ui.resultTitle.textContent = `${renamed.length} renommé(s) · ${trashed.length} à la Corbeille · ${failed.length} échec(s)`;
  ui.resultList.replaceChildren(...lines.map((line) => {
    const item = document.createElement('li');
    item.textContent = line;
    return item;
  }));
  ui.result.hidden = false;
  showToast(ui.resultTitle.textContent, failed.length > 0);
}

async function applyRenames() {
  if (busy || !latestPlan || ui.applyButton.disabled) return;
  const ready = latestPlan.rows.filter((row) => row.status === 'ready');
  const reference = ui.model.value.trim();
  const operations = planOperations(latestPlan);
  const trashCount = operations.length - ready.length;
  const trashMessage = trashCount ? `\n\n${trashCount} version(s) plus ancienne(s) seront déplacées vers la Corbeille du Mac.` : '';
  if (!window.confirm(`Renommer ${ready.length} fichier(s) selon « ${reference} » ?${trashMessage}`)) return;

  if (nativeFolder) {
    await applyNative(reference, operations);
    return;
  }

  setBusy(true);
  ui.applyLabel.textContent = 'Vérification des accès…';
  const renamed = [];
  const failed = [];
  try {
    // Ask for permission during the click, before waiting for a tab lock.
    if (await directoryHandle.requestPermission({ mode: 'readwrite' }) !== 'granted') {
      throw new Error('La permission d’écriture sur le dossier n’a pas été accordée.');
    }
    await navigator.locks.request('audionorm-renaming', { ifAvailable: true }, async (lock) => {
      if (!lock) throw new Error('Un autre onglet AudioNorm applique déjà des renommages.');
      await applyPlan(ready, reference, renamed, failed);
    });
  } catch (error) {
    failed.push({ name: 'Dossier', message: error.message || 'Accès impossible.' });
  }
  try {
    updateDirectory(await readDirectory(directoryHandle));
  } catch {
    selectDirectory('', []);
    ui.folderButtonTitle.textContent = 'Sélectionner un dossier';
    ui.folderButtonSub.textContent = 'Choisis le dossier à organiser';
    ui.folderStatus.textContent = 'Sélectionne de nouveau le dossier pour actualiser l’aperçu.';
    failed.push({ name: 'Dossier', message: 'Actualisation de l’aperçu impossible.' });
  } finally {
    setBusy(false);
    render();
  }
  renderResult(renamed, failed);
}

async function applyNative(model, operations) {
  setBusy(true);
  ui.applyLabel.textContent = 'Traitement en cours…';
  const started = Date.now();
  const progressTimer = window.setInterval(() => {
    ui.applyLabel.textContent = `Traitement en cours… ${Math.floor((Date.now() - started) / 1000)} s`;
  }, 1000);
  const renamed = [];
  const trashed = [];
  const failed = [];
  const id = nativeFolder;
  try {
    const { results } = await api('apply', { id, model, operations, entries: nativeEntries });
    for (const row of results) {
      if (row.status === 'ready') renamed.push(row);
      else if (row.status === 'trash') trashed.push(row);
      else failed.push(row);
    }
  } catch (error) {
    failed.push({ name: 'Dossier', message: error.message });
  }
  try {
    const { entries } = await api('scan', { id });
    nativeEntries = entries;
    updateDirectory(nativeDisplayEntries(entries));
  } catch (error) {
    selectDirectory('', []);
    ui.folderButtonTitle.textContent = 'Sélectionner un dossier';
    ui.folderButtonSub.textContent = 'Choisis le dossier à organiser';
    ui.folderStatus.textContent = 'Sélectionne de nouveau le dossier pour actualiser l’aperçu.';
    failed.push({ name: 'Actualisation', message: error.message });
  } finally {
    window.clearInterval(progressTimer);
    setBusy(false);
    render();
  }
  renderResult(renamed, failed, trashed);
}

ui.folderButton.addEventListener('click', chooseFolder);
ui.folderInput.addEventListener('change', openReadOnlyFolder);
ui.readOnlyButton.addEventListener('click', () => { if (!busy) ui.folderInput.click(); });
ui.referenceSelect.addEventListener('change', () => {
  if (ui.referenceSelect.value) ui.model.value = ui.referenceSelect.value;
  render();
});
ui.model.addEventListener('input', () => {
  ui.referenceSelect.value = '';
  window.clearTimeout(modelRenderTimer);
  modelRenderTimer = window.setTimeout(render, 140);
});
ui.rangeStart.addEventListener('input', render);
ui.rangeEnd.addEventListener('input', render);
ui.csvButton.addEventListener('click', exportCsv);
ui.applyButton.addEventListener('click', applyRenames);
ui.duplicatesToggle.addEventListener('click', () => {
  showAllDuplicates = !showAllDuplicates;
  render();
});
for (const button of ui.filterButtons) button.addEventListener('click', () => {
  activeFilter = button.dataset.filter;
  visibleLimit = 60;
  render();
});
ui.loadMoreButton.addEventListener('click', () => {
  visibleLimit += 60;
  render();
});

if (typeof window.showDirectoryPicker !== 'function') {
  ui.folderButtonSub.textContent = 'Ouvrir en lecture seule pour l’aperçu et le CSV';
  ui.readOnlyButton.hidden = true;
}

fetch('./api/status')
  .then((response) => response.ok ? response.json() : null)
  .then((status) => {
    if (!status?.native && !status?.mac) return;
    nativeAvailable = true;
    nativePlatform = status.platform;
    if (nativePlatform === 'win32') {
      addedLabel = 'Créé le';
      $('#addedHeading').textContent = 'CRÉÉ LE';
    }
    if (!folderName) ui.folderButtonSub.textContent = 'Choisis le dossier à organiser';
    if (!folderName) ui.folderStatus.textContent = 'L’accès au dossier reste sur ce Mac.';
    ui.readOnlyButton.hidden = false;
  })
  .catch(() => {});
