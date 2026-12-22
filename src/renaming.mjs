export const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.wma']);

export function splitName(name) {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return { stem: name, extension: '' };
  return { stem: name.slice(0, dot), extension: name.slice(dot) };
}

/** Extract a chapter only when a recognizable label or a leading chapter token exists. */
export function parseChapter(name) {
  const { stem } = splitName(name);
  const patterns = [
    /(?:^|[^a-z0-9])(?:kacou|kc|chapter|chapitre|chap)[\s_-]*(\d{1,4})(?!\d)/i,
    /^(?:allemand|deutsch)[\s_-]*(\d{1,4})(?!\d)/i,
    /^(\d{1,4})(?=$|[\s_-])/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(stem);
    if (!match) continue;
    const offset = match.index + match[0].lastIndexOf(match[1]);
    const number = Number(match[1]);
    if (!Number.isSafeInteger(number) || number < 1) return null;
    return { number, start: offset, end: offset + match[1].length };
  }
  return null;
}

export function makeTemplate(referenceName) {
  const parsed = parseChapter(referenceName);
  if (!parsed) return null;
  const { stem, extension } = splitName(referenceName);
  return {
    referenceName,
    referenceChapter: parsed.number,
    prefix: stem.slice(0, parsed.start),
    suffix: stem.slice(parsed.end),
    extension,
  };
}

export function nameForChapter(template, chapter, extension = template.extension) {
	return `${template.prefix}${chapter}${template.suffix}${extension}`;
}

export function buildPlan(names, referenceName, rangeStart, rangeEnd, occupiedNames = names) {
  const template = makeTemplate(referenceName);
  if (!template) return { error: 'Le numéro de chapitre du fichier de référence n’a pas pu être identifié.', template: null, rows: [], missing: [] };
  const parsed = names.map((name) => ({ name, parsed: parseChapter(name) }));
  const counts = new Map();
  for (const item of parsed) if (item.parsed) counts.set(item.parsed.number, (counts.get(item.parsed.number) ?? 0) + 1);
  const existing = new Map(occupiedNames.map((name) => [name.toLocaleLowerCase('fr'), name]));
  const rows = parsed.map(({ name, parsed: chapter }) => {
    if (!chapter) return { name, chapter: null, target: '', status: 'ambiguous', detail: 'Numéro non reconnu sans ambiguïté' };
    const target = nameForChapter(template, chapter.number, splitName(name).extension);
    if (counts.get(chapter.number) > 1) return { name, chapter: chapter.number, target, status: 'duplicate', detail: 'Plusieurs fichiers portent ce numéro' };
    if (target === name) return { name, chapter: chapter.number, target, status: name === referenceName ? 'reference' : 'current', detail: name === referenceName ? 'Fichier de référence' : 'Déjà au bon format' };
    const occupant = existing.get(target.toLocaleLowerCase('fr'));
    if (occupant && occupant !== name) return { name, chapter: chapter.number, target, status: 'collision', detail: `Le nom cible existe déjà : ${occupant}` };
    return { name, chapter: chapter.number, target, status: 'ready', detail: 'Renommage sûr' };
  });
  const start = Number(rangeStart);
  const end = Number(rangeEnd);
  const known = new Set(parsed.filter((item) => item.parsed).map((item) => item.parsed.number));
  const missing = Number.isInteger(start) && Number.isInteger(end) && start > 0 && end >= start && end - start <= 9999
    ? Array.from({ length: end - start + 1 }, (_, index) => start + index).filter((number) => !known.has(number))
    : [];
  return { error: '', template, rows, missing };
}

export function escapeCsv(value) {
  const text = String(value ?? '');
  return `"${text.replaceAll('"', '""')}"`;
}
