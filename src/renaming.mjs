export const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.wma', '.aif', '.aiff', '.aifc', '.m4b', '.m4p', '.mp4', '.webm', '.caf', '.amr', '.3gp', '.oga', '.mka', '.ac3', '.ape', '.wv', '.mp2', '.m4r']);

export function splitName(name) {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return { stem: name, extension: '' };
  return { stem: name.slice(0, dot), extension: name.slice(dot) };
}

// Preserve original character offsets so translated reference names remain intact.
function decimalDigit(character) {
  const code = character.codePointAt(0);
  const zeroes = [0x30, 0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6,
    0xc66, 0xce6, 0xd66, 0xde6, 0xe50, 0xed0, 0xf20, 0x1040, 0x1090, 0x17e0,
    0x1810, 0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50, 0x1bb0, 0x1c40, 0x1c50, 0xa620,
    0xa8d0, 0xa900, 0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10];
  for (const zero of zeroes) if (code >= zero && code < zero + 10) return String(code - zero);
  return character;
}

export function parseChapter(name) {
  const { extension } = splitName(name);
  const original = AUDIO_EXTENSIONS.has(extension.toLowerCase()) ? name.slice(0, -extension.length) : name;
  const stem = [...original].map(decimalDigit).join('');
  const marked = [...stem.matchAll(/(?:^|[^\p{L}\p{N}])(?:kacou|kc|chapter|chapitre|chap)[\s_.-]*(\d{1,4})(?!\d)/giu)];
  if (marked.length > 1) return null;
  let match = marked[0];
  if (!match) {
    // Dates, recording timestamps, durations and copy/version suffixes aren't chapters.
    const mask = (value) => ' '.repeat(value.length);
    const clean = stem
      .replace(/\d{8}T\d{6}(?:[.,]\d+)?/gi, mask)
      .replace(/\b\d{4}[-_.]\d{1,2}[-_.]\d{1,2}\b/g, mask)
      .replace(/\b\d{1,2}[-_.]\d{1,2}[-_.]\d{4}\b/g, mask)
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, mask)
      .replace(/(?:^|[^\p{L}\p{N}])(?:version|versión|versão|versao|v|copy|copie|copia|نسخة)[\s_.-]*\d+/giu, mask);
    const candidates = [...clean.matchAll(/(?<!\p{N})(\d{1,4})(?!\p{N})/gu)];
    if (candidates.length !== 1) return null;
    match = candidates[0];
  }
  const start = match.index + match[0].lastIndexOf(match[1]);
  const number = Number(match[1]);
  return number > 0 ? { number, start, end: start + match[1].length } : null;
}

export function nameKey(name) {
  return name.normalize('NFC').toLowerCase().normalize('NFC');
}

export function validRange(start, end) {
  return Number.isInteger(start) && Number.isInteger(end) && start >= 1 && end >= start && end <= 9999;
}

export function analyzeDuplicates(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const chapter = parseChapter(entry.name)?.number;
    if (!chapter) continue;
    if (!groups.has(chapter)) groups.set(chapter, []);
    groups.get(chapter).push(entry);
  }
  return [...groups.entries()]
    .filter(([, files]) => files.length > 1)
    .sort(([left], [right]) => left - right)
    .map(([chapter, files]) => {
      let candidates = files;
      if (files.every(({ modified }) => Number.isFinite(modified))) {
        const latest = Math.max(...files.map(({ modified }) => modified));
        candidates = files.filter(({ modified }) => modified === latest);
        if (candidates.length > 1 && candidates.every(({ added }) => Number.isFinite(added))) {
          const latestAdded = Math.max(...candidates.map(({ added }) => added));
          candidates = candidates.filter(({ added }) => added === latestAdded);
        }
      }
      const winner = candidates.length === 1 && files.every(({ modified }) => Number.isFinite(modified))
        ? candidates[0].name : null;
      return { chapter, files, winner };
    });
}

export function makeTemplate(referenceName) {
  const parsed = parseChapter(referenceName);
  if (!parsed) return null;
  const parts = splitName(referenceName);
  const { stem, extension } = AUDIO_EXTENSIONS.has(parts.extension.toLowerCase()) ? parts : { stem: referenceName, extension: '' };
  return {
    referenceName,
    referenceChapter: parsed.number,
    prefix: stem.slice(0, parsed.start),
    suffix: stem.slice(parsed.end),
    extension,
    padding: decimalDigit(stem[parsed.start]) === '0' ? parsed.end - parsed.start : 0,
  };
}

export function nameForChapter(template, chapter, extension = template.extension) {
  const number = String(chapter).padStart(template.padding, '0');
  return `${template.prefix}${number}${template.suffix}${extension}`;
}

export function buildPlan(names, referenceName, rangeStart, rangeEnd, occupiedNames = names, dates = null, orderByChapter = false) {
  const template = makeTemplate(referenceName);
  if (!template || /[\u0000-\u001f/\\]/.test(referenceName)) return { error: 'Le numéro de chapitre du fichier de référence n’a pas pu être identifié.', template: null, rows: [], missing: [] };
  const parsed = names.map((name) => ({ name, parsed: parseChapter(name) }));
  const groups = new Map();
  for (const { name, parsed: chapter } of parsed) {
    if (!chapter) continue;
    if (!groups.has(chapter.number)) groups.set(chapter.number, []);
    groups.get(chapter.number).push(name);
  }
  const keep = new Map();
  const older = new Set();
  if (dates) for (const duplicate of analyzeDuplicates(parsed.map(({ name }) => ({ name, ...dates.get(name) })))) {
    if (!duplicate.winner) continue;
    keep.set(duplicate.chapter, duplicate.winner);
    for (const { name } of duplicate.files) if (name !== duplicate.winner) older.add(name);
  }
  const existing = new Map();
  for (const name of occupiedNames) {
    const key = nameKey(name);
    if (!existing.has(key)) existing.set(key, []);
    existing.get(key).push(name);
  }
  const rows = parsed.map(({ name, parsed: chapter }) => {
    if (!chapter) return { name, chapter: null, target: '', status: 'ambiguous', detail: 'Numéro non reconnu sans ambiguïté' };
    const target = nameForChapter(template, chapter.number, splitName(name).extension);
    if (older.has(name)) return { name, chapter: chapter.number, target: '', status: 'trash', detail: `Version plus ancienne. Version conservée : ${keep.get(chapter.number)}` };
    if (groups.get(chapter.number).length > 1 && !keep.has(chapter.number)) {
      return { name, chapter: chapter.number, target, status: 'duplicate', detail: dates ? 'Dates de modification manquantes ou identiques. Vérification nécessaire.' : 'Plusieurs fichiers portent ce numéro' };
    }
    if (target === name) return { name, chapter: chapter.number, target, status: name === referenceName ? 'reference' : 'current', detail: name === referenceName ? 'Fichier de référence' : 'Déjà au bon format' };
    const occupant = existing.get(nameKey(target))?.find((occupant) => occupant !== name && !older.has(occupant));
    if (occupant) return { name, chapter: chapter.number, target, status: 'collision', detail: `Le nom cible existe déjà : ${occupant}` };
    return { name, chapter: chapter.number, target, status: 'ready', detail: 'Renommage sûr' };
  });
  if (orderByChapter) rows.sort((a, b) => (a.chapter ?? Infinity) - (b.chapter ?? Infinity) || a.name.localeCompare(b.name, 'fr', { numeric: true }));
  const start = Number(rangeStart);
  const end = Number(rangeEnd);
  const known = new Set(parsed.filter((item) => item.parsed).map((item) => item.parsed.number));
  const missing = validRange(start, end)
    ? Array.from({ length: end - start + 1 }, (_, index) => start + index).filter((number) => !known.has(number))
    : [];
  return { error: '', template, rows, missing };
}

export function escapeCsv(value) {
  const text = String(value ?? '');
  return `"${text.replaceAll('"', '""')}"`;
}

export function audioEntries(entries) {
  return entries.filter(({ name, kind }) => kind === 'file' && AUDIO_EXTENSIONS.has(splitName(name).extension.toLowerCase()));
}

export function localPlan(entries, model, start, end) {
  const audio = audioEntries(entries);
  return buildPlan(audio.map(({ name }) => name), model, start, end, entries.map(({ name }) => name),
    new Map(audio.map((entry) => [entry.name, entry])), true);
}

export function planOperations(plan) {
  const rows = plan.rows.filter(({ status }) => status === 'trash' || status === 'ready');
  return rows.sort((left, right) => Number(right.status === 'trash') - Number(left.status === 'trash'))
    .map(({ name, target, status }) => ({ name, target, status }));
}
