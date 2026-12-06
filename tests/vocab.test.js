const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../assets/core.js');

const word = { term: 'mitigate', pos: 'verb', vi: 'giảm nhẹ', example: 'Trees mitigate heat.' };

test('a new card is due the day after it was learned', () => {
  const c = C.srsNew(word, '2026-12-07', '2026-12-07-reading');
  assert.equal(c.term, 'mitigate');
  assert.equal(c.box, 0);
  assert.equal(c.due, '2026-12-08');
  assert.equal(c.learnedOn, '2026-12-07');
  assert.equal(c.lessonId, '2026-12-07-reading');
  assert.deepEqual(c.reviews, []);
});

test('each correct review moves the card up a box: 3, 7, 14, 30, 60 days, then mastered', () => {
  let c = C.srsNew(word, '2026-12-07', 'L');
  const gaps = [];
  let d = '2026-12-08';
  for (let i = 0; i < 6; i++) {
    c = C.srsRecord(c, { date: d, ok: true, lessonId: `R${i}` });
    if (c.due) { gaps.push(C.daysBetween(d, c.due)); d = c.due; }
  }
  assert.deepEqual(gaps, [3, 7, 14, 30, 60]);
  assert.equal(c.box, 6);
  assert.equal(c.due, null);
});

test('a wrong review sends the card back to tomorrow and counts a lapse', () => {
  let c = C.srsNew(word, '2026-12-07', 'L');
  c = C.srsRecord(c, { date: '2026-12-08', ok: true, lessonId: 'R1' });
  c = C.srsRecord(c, { date: '2026-12-11', ok: false, lessonId: 'R2' });
  assert.equal(c.box, 0);
  assert.equal(c.due, '2026-12-12');
  assert.equal(c.lapses, 1);
});

test('recording the same lesson again replaces that review (regrade is idempotent)', () => {
  let c = C.srsNew(word, '2026-12-07', 'L');
  c = C.srsRecord(c, { date: '2026-12-08', ok: false, lessonId: 'R1' });
  c = C.srsRecord(c, { date: '2026-12-08', ok: true, lessonId: 'R1' });
  assert.equal(c.reviews.length, 1);
  assert.equal(c.box, 1);
  assert.equal(c.due, '2026-12-11');
  assert.equal(c.lapses, 0);
});

test('srsDue lists overdue cards first, weakest first, up to the limit', () => {
  const mk = (term, due, box) => Object.assign(C.srsNew({ term, vi: 'x', example: 'y' }, '2026-12-01', 'L'), { due, box });
  const cards = [mk('a', '2026-12-10', 2), mk('b', '2026-12-08', 1), mk('c', '2026-12-08', 0), mk('d', '2026-12-20', 0), mk('e', null, 6)];
  assert.deepEqual(C.srsDue(cards, '2026-12-10', 10).map((c) => c.term), ['c', 'b', 'a']);
  assert.deepEqual(C.srsDue(cards, '2026-12-10', 2).map((c) => c.term), ['c', 'b']);
});

test('srsStats groups cards into learning / remembering / mastered and counts due', () => {
  const mk = (box, due) => Object.assign(C.srsNew({ term: 't' + box + due, vi: 'x', example: 'y' }, '2026-12-01', 'L'), { box, due });
  const s = C.srsStats([mk(0, '2026-12-05'), mk(2, '2026-12-30'), mk(4, '2027-01-30'), mk(6, null)], '2026-12-10');
  assert.deepEqual(s, { total: 4, learning: 2, remembering: 1, mastered: 1, due: 1 });
});
