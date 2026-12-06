const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../scripts/speechmetrics.js');

const sample = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/whisper-sample.json'), 'utf8'));

test('wordsFromWhisper merges tokens into words, drops special and punctuation tokens', () => {
  const w = M.wordsFromWhisper(sample);
  assert.equal(w.length, 25);
  assert.deepEqual(w.slice(0, 3).map((x) => x.w), ['Well', 'um', 'I']);
  assert.deepEqual(w[0], { w: 'Well', start: 0.01, end: 0.32, p: 0.958 });
  assert.equal(w[13].w, 'Because');
  assert.equal(w[13].start, 7.36);
});

test('wordsFromWhisper joins sub-word tokens and keeps the lowest confidence', () => {
  const j = { transcription: [{ tokens: [
    { text: ' commun', offsets: { from: 0, to: 300 }, p: 0.9 },
    { text: 'ication', offsets: { from: 300, to: 700 }, p: 0.4 },
    { text: '.', offsets: { from: 700, to: 700 }, p: 0.1 },
  ] }] };
  assert.deepEqual(M.wordsFromWhisper(j), [{ w: 'communication', start: 0, end: 0.7, p: 0.4 }]);
});

test('analyze measures rate, pauses, fillers, repetitions and unclear words', () => {
  const r = M.analyze([{ words: M.wordsFromWhisper(sample), durationSec: 12 }]);
  assert.equal(r.wordCount, 25);
  assert.equal(r.durationSec, 12);
  assert.equal(r.wpm, 125);
  assert.deepEqual(r.pauses, { count: 1, long: 1, longestSec: 2.4, totalSec: 2.4 });
  assert.deepEqual(r.fillers, { count: 2, words: ['um', 'uh'] });
  assert.deepEqual(r.repetitions, { count: 1, examples: ['is is'] });
  assert.deepEqual(r.lowConfidence, []);
  assert.equal(r.transcript.startsWith('Well, um, I think that, uh, working'), false);
  assert.equal(r.transcript.startsWith('Well um I think that uh working from home is is quite useful'), true);
});

test('gaps between separate takes are not counted as pauses', () => {
  const take = (t0) => [{ w: 'yes', start: t0, end: t0 + 0.3, p: 0.9 }, { w: 'right', start: t0 + 0.4, end: t0 + 0.7, p: 0.9 }];
  const r = M.analyze([{ words: take(0), durationSec: 1 }, { words: take(0), durationSec: 1 }]);
  assert.equal(r.pauses.count, 0);
  assert.equal(r.wordCount, 4);
  assert.equal(r.wpm, 120);
});

test('low-confidence words are listed (fillers excluded), lowest first, with the take time', () => {
  const words = [
    { w: 'sheep', start: 1, end: 1.3, p: 0.31 },
    { w: 'uh', start: 1.4, end: 1.5, p: 0.2 },
    { w: 'thought', start: 2, end: 2.3, p: 0.45 },
    { w: 'good', start: 3, end: 3.2, p: 0.95 },
  ];
  const r = M.analyze([{ words, durationSec: 4 }]);
  assert.deepEqual(r.lowConfidence, [{ word: 'sheep', p: 0.31, at: 1 }, { word: 'thought', p: 0.45, at: 2 }]);
  assert.equal(r.meanConfidence, 0.57);
});

test('an empty recording gives zeros, not NaN', () => {
  const r = M.analyze([{ words: [], durationSec: 0 }]);
  assert.equal(r.wordCount, 0);
  assert.equal(r.wpm, 0);
  assert.equal(r.meanConfidence, null);
});

const SILENCE_LOG = `
[Parsed_silencedetect_0 @ 0x1] silence_start: 0
[Parsed_silencedetect_0 @ 0x1] silence_end: 0.81 | silence_duration: 0.81
[Parsed_silencedetect_0 @ 0x1] silence_start: 4.423563
[Parsed_silencedetect_0 @ 0x1] silence_end: 6.1925 | silence_duration: 1.768938
[Parsed_silencedetect_0 @ 0x1] silence_start: 6.9
[Parsed_silencedetect_0 @ 0x1] silence_end: 7.6 | silence_duration: 0.7
[Parsed_silencedetect_0 @ 0x1] silence_start: 7.9
`;

test('parseSilences keeps interior silences only (not the lead-in or the trailing silence)', () => {
  assert.deepEqual(M.parseSilences(SILENCE_LOG, 8.3), [1.769, 0.7]);
});

test('analyze uses measured silences for pauses when a take has them', () => {
  const words = [{ w: 'a', start: 0, end: 1, p: 0.9 }, { w: 'b', start: 1.1, end: 2, p: 0.9 }];
  const r = M.analyze([{ words, durationSec: 8.3, silences: [1.769, 0.7, 2.5] }]);
  assert.deepEqual(r.pauses, { count: 2, long: 1, longestSec: 2.5, totalSec: 4.3 });
});
