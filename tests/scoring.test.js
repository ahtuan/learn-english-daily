const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../assets/core.js');

test('completion answers ignore case, spaces, punctuation and articles', () => {
  assert.ok(C.isCorrect({ type: 'completion', answer: 'harbour' }, '  The Harbour. '));
  assert.ok(C.isCorrect({ type: 'completion', answer: ['10%', 'ten percent'] }, 'Ten percent'));
  assert.ok(!C.isCorrect({ type: 'completion', answer: 'harbour' }, ''));
});

test('tfng accepts NG shorthand', () => {
  assert.ok(C.isCorrect({ type: 'tfng', answer: 'not given' }, 'NG'));
  assert.ok(C.isCorrect({ type: 'tfng', answer: 'True' }, 'true'));
  assert.ok(!C.isCorrect({ type: 'tfng', answer: 'false' }, 'not given'));
});

test('mcq mismatch is wrong', () => assert.ok(!C.isCorrect({ type: 'mcq', answer: 'B' }, 'C')));

test('scoreObjective counts and itemises', () => {
  const r = C.scoreObjective([{ id: 'q1', type: 'mcq', answer: 'A' }, { id: 'q2', type: 'mcq', answer: 'B' }], { q1: 'A' });
  assert.equal(r.correct, 1);
  assert.equal(r.total, 2);
  assert.deepEqual(r.items[1], { id: 'q2', given: '', correct: false, expected: 'B' });
});

test('rawToBand scales to 40 and uses IELTS tables', () => {
  assert.equal(C.rawToBand(13, 13, 'reading'), 9);
  assert.equal(C.rawToBand(10, 13, 'listening'), 7);
  assert.equal(C.rawToBand(9, 13, 'reading'), 6.5);
  assert.equal(C.rawToBand(0, 10, 'reading'), 2);
  assert.equal(C.rawToBand(0, 0, 'reading'), null);
});

test('targetBand and bandToCefr', () => {
  assert.equal(C.targetBand(8.5), 9);
  assert.equal(C.targetBand(6), 6.5);
  assert.equal(C.bandToCefr(6), 'B2');
  assert.equal(C.bandToCefr(3.5), 'A2');
  assert.equal(C.bandToCefr(4.5), 'B1');
  assert.equal(C.bandToCefr(7.5), 'C1');
  assert.equal(C.bandToCefr(8.5), 'C2');
});

test('applyAssessment clamps to ±1 after baseline', () => {
  assert.deepEqual(
    C.applyAssessment({ listening: 6, reading: 6, writing: 5.5, speaking: 5.5 }, { listening: 7, reading: 6, writing: 7.5, speaking: 4 }, false),
    { listening: 7, reading: 6, writing: 6.5, speaking: 4.5 });
  assert.equal(C.applyAssessment({ writing: 5.5 }, { writing: 7.5 }, true).writing, 7.5);
  assert.equal(C.applyAssessment({ writing: 5.5, reading: 6 }, { writing: 6.3 }, false).reading, 6);
});

test('maybeRaiseLevel needs three strong in a row', () => {
  assert.equal(C.maybeRaiseLevel(6, [{ pct: 0.9 }, { band: 6.5 }, { pct: 0.8 }]), 6.5);
  assert.equal(C.maybeRaiseLevel(6, [{ pct: 0.9 }, { pct: 0.5 }, { pct: 0.8 }]), 6);
  assert.equal(C.maybeRaiseLevel(6, [{ pct: 0.9 }, { pct: 0.9 }]), 6);
  assert.equal(C.maybeRaiseLevel(9, [{ pct: 1 }, { pct: 1 }, { pct: 1 }]), 9);
});

test('completion tolerates thousands commas, curly quotes and hyphens', () => {
  assert.ok(C.isCorrect({ type: 'completion', answer: '1,000' }, '1000'));
  assert.ok(C.isCorrect({ type: 'completion', answer: '1000' }, '1,000'));
  assert.ok(C.isCorrect({ type: 'completion', answer: "children's park" }, 'children’s park'));
  assert.ok(C.isCorrect({ type: 'completion', answer: 'well-known' }, 'well known'));
  assert.ok(!C.isCorrect({ type: 'completion', answer: '1,000' }, '100'));
});
