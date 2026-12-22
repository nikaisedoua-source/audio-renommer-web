import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, makeTemplate, nameForChapter, parseChapter } from '../src/renaming.mjs';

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
