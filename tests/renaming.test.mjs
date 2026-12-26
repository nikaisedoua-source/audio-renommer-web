import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDuplicates, buildPlan, localPlan, makeTemplate, nameForChapter, parseChapter, planOperations } from '../src/renaming.mjs';

test('recognizes chapter numbers and ignores timestamp suffixes', () => {
  assert.equal(parseChapter('Kacou_37_Allemand_20250202T194723.637938_mixage final.mp3')?.number, 37);
  assert.equal(parseChapter('Allemand 83_mixage final.mp3')?.number, 83);
  assert.equal(parseChapter('plain recording.mp3'), null);
});

test('reproduces the exact reference shape and extension', () => {
  const template = makeTemplate('Kacou 151 - Deutsch version.mp3');
  assert.equal(nameForChapter(template, 12), 'Kacou 12 - Deutsch version.mp3');
  assert.equal(nameForChapter(makeTemplate('Kacou_9_VERSION.ogg'), 10), 'Kacou_10_VERSION.ogg');
  assert.equal(buildPlan(['Kacou 12 - ancien nom.wav'], 'Kacou 151 - Deutsch version.mp3', 12, 12).rows[0].target, 'Kacou 12 - Deutsch version.wav');
});

test('accepts the requested model without an extension and keeps each audio format', () => {
  const plan = buildPlan(['Kacou_1_old.mp3', 'Kacou_2_old.wav'], 'Kacou 1 - Version Dan');
  assert.equal(plan.error, '');
  assert.deepEqual(plan.rows.map(({ target }) => target), [
    'Kacou 1 - Version Dan.mp3',
    'Kacou 2 - Version Dan.wav',
  ]);
});

test('shows every duplicate version and identifies a winner only when dates settle it', () => {
  const groups = analyzeDuplicates([
    { name: 'Kacou 2 ancien.mp3', modified: 100, added: 10 },
    { name: 'Kacou 2 récent.mp3', modified: 200, added: 20 },
    { name: 'Kacou 3 copie A.wav', modified: 300, added: 30 },
    { name: 'Kacou 3 copie B.mp3', modified: 300, added: 30 },
  ]);
  assert.deepEqual(groups.map(({ chapter, winner, files }) => [chapter, winner, files.length]), [
    [2, 'Kacou 2 récent.mp3', 2], [3, null, 2],
  ]);
});

test('does not rename duplicate chapter numbers and reports missing numbers in selected range', () => {
  const plan = buildPlan(['Kacou 1 - old.mp3', 'Kacou 1 - second.mp3', 'Kacou 3 - old.mp3'], 'Kacou 151 - Deutsch version.mp3', 1, 3);
  assert.deepEqual(plan.rows.map((row) => row.status), ['duplicate', 'duplicate', 'ready']);
  assert.deepEqual(plan.missing, [2]);
  assert.equal(plan.rows[2].target, 'Kacou 3 - Deutsch version.mp3');
});

test('flags an existing destination and rejects an ambiguous reference', () => {
  const plan = buildPlan(['Kacou 1 - autre.mp3'], 'Kacou 151 - Deutsch version.mp3', 1, 1, ['Kacou 1 - autre.mp3', 'Kacou 1 - Deutsch version.mp3']);
  assert.equal(plan.rows[0].status, 'collision');
  assert.match(buildPlan(['audio.mp3'], 'audio.mp3', 1, 1).error, /référence/i);
});

test('keeps reference padding, rejects competing chapter labels and ignores date prefixes', () => {
  assert.equal(nameForChapter(makeTemplate('Kacou 007 - Deutsch.mp3'), 12), 'Kacou 012 - Deutsch.mp3');
  assert.equal(parseChapter('Kacou 7 - Chapitre 8.mp3'), null);
  assert.equal(parseChapter('2025-02-02 enregistrement.mp3'), null);
  assert.equal(parseChapter('20250202T194723.mp3'), null);
});

test('finds a Unicode-equivalent destination and only audits an explicit valid range', () => {
  const source = 'Kacou 1 - ancien.wav';
  const reference = 'Kacou 2 - Écoute.mp3';
  const target = 'kacou 1 - E\u0301coute.WAV';
  const plan = buildPlan([source, reference], reference, NaN, NaN, [source, reference, target]);
  assert.equal(plan.rows[0].status, 'collision');
  assert.deepEqual(plan.missing, []);
  assert.deepEqual(buildPlan([source, reference], reference, 1, 3).missing, [3]);
  assert.deepEqual(buildPlan([source, reference], reference, 9999, 10000).missing, []);
});

test('sorts by chapter and frees a target occupied by the older duplicate', () => {
  const entries = [
    { name: 'Kacou 12 - Brut.mp3', kind: 'file', modified: 3000 },
    { name: 'Kacou 007 - Deutsch.wav', kind: 'file', modified: 1000 },
    { name: 'Kacou 7 - Recente.wav', kind: 'file', modified: 2000 },
  ];
  const plan = localPlan(entries, 'Kacou 007 - Deutsch', 7, 12);
  assert.deepEqual(plan.rows.map(({ chapter }) => chapter), [7, 7, 12]);
  assert.deepEqual(planOperations(plan), [
    { name: 'Kacou 007 - Deutsch.wav', target: '', status: 'trash' },
    { name: 'Kacou 7 - Recente.wav', target: 'Kacou 007 - Deutsch.wav', status: 'ready' },
    { name: 'Kacou 12 - Brut.mp3', target: 'Kacou 012 - Deutsch.mp3', status: 'ready' },
  ]);
});

test('uses date added only to break a modification tie and preserves unresolved duplicates', () => {
  const entries = [
    { name: 'Kacou 7 - A.wav', kind: 'file', modified: 1000, added: 3200 },
    { name: 'Kacou 7 - B.wav', kind: 'file', modified: 1000, added: 4200 },
    { name: 'Kacou 8 - A.wav', kind: 'file', modified: 1000, added: 3200 },
    { name: 'Kacou 8 - B.wav', kind: 'file', modified: 1000, added: 3200 },
    { name: 'Kacou 9 - A.wav', kind: 'file', added: 3200 },
    { name: 'Kacou 9 - B.wav', kind: 'file', modified: 1000, added: 4200 },
  ];
  const plan = localPlan(entries, 'Kacou 007 - Deutsch.wav', 7, 9);
  assert.deepEqual(plan.rows.map(({ status }) => status), ['trash', 'ready', 'duplicate', 'duplicate', 'duplicate', 'duplicate']);
});

test('recognizes translated names and localized decimal digits without Kacou', () => {
  for (const name of ['Somo37.mp3', 'Ẹ̀kọ́37.mp3', 'Somo la 37 - Kiswahili.mp3', 'Ẹ̀kọ́ 37 - Yorùbá.mp3', 'Predigt_37_Deutsch.aiff', 'رسالة ٣٧ - العربية.m4a', 'संदेश ३७ हिंदी.mp3', '全角 ３７ 日本語.mp3']) {
    assert.equal(parseChapter(name)?.number, 37, name);
  }
  const names = ['Somo 12 Kiswahili.mp3', 'Ẹ̀kọ́ 13 Yorùbá.aiff'];
  assert.deepEqual(buildPlan(names, 'Ujumbe 001 - Kiswahili').rows.map(({ target }) => target), ['Ujumbe 012 - Kiswahili.mp3', 'Ujumbe 013 - Kiswahili.aiff']);
  assert.equal(nameForChapter(makeTemplate('رسالة ٠٠١ - العربية'), 12), 'رسالة 012 - العربية');
});

test('ignores version numbers and dates but preserves competing chapter ambiguity', () => {
  assert.equal(parseChapter('Somo 37 - version 2.mp3')?.number, 37);
  assert.equal(parseChapter('2025-02-02 Somo 37.mp3')?.number, 37);
  assert.equal(parseChapter('20250202T194723.637938 Somo 37.mp3')?.number, 37);
  for (const name of ['Somo 7 et 8.mp3', '2025-02-02 enregistrement.mp3', 'enregistrement 12:45.mp3', 'version 2.mp3']) assert.equal(parseChapter(name), null, name);
});

test('translated duplicate names participate in the same safe plan', () => {
  const entries = [{name:'Somo 37 ancienne.mp3',kind:'file',modified:100}, {name:'Somo 37 version 2.mp3',kind:'file',modified:200}];
  assert.deepEqual(localPlan(entries,'Ujumbe 001').rows.map(({status})=>status), ['trash','ready']);
});
