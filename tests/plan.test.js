const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../assets/core.js');
const { loadData } = require('./helpers.js');
const plan = loadData('tests/fixtures/plan.js', 'PLAN');
const L = { listening: 6, reading: 6, writing: 5.5, speaking: 5.5 };

test('cloud UTC run maps to local Monday', () =>
  assert.equal(C.todayLocal('Asia/Ho_Chi_Minh', new Date('2026-12-06T22:00:00Z')), '2026-12-07'));

test('baseline overrides', () => {
  assert.deepEqual(C.planForDate(plan, '2026-12-07', L), { kind: 'assessment', part: 1, baseline: true, skills: ['listening', 'reading'], id: '2026-12-07-assessment-1' });
  assert.equal(C.planForDate(plan, '2026-12-08', L).id, '2026-12-08-assessment-2');
});

test('rotation', () => {
  assert.deepEqual(C.planForDate(plan, '2026-12-09', L), { kind: 'lesson', skill: 'writing', id: '2026-12-09-writing' });
  assert.equal(C.planForDate(plan, '2026-12-10', L).skill, 'speaking');
  assert.equal(C.planForDate(plan, '2026-12-11', L).skill, 'writing');
  assert.equal(C.planForDate(plan, '2026-12-14', L).skill, 'listening');
  assert.equal(C.planForDate(plan, '2026-12-21', L).skill, 'listening');
});

test('assessment days in week 2', () => {
  assert.equal(C.planForDate(plan, '2026-12-17', L).id, '2026-12-17-assessment-1');
  assert.equal(C.planForDate(plan, '2026-12-18', L).baseline, false);
  assert.equal(C.planForDate(plan, '2026-12-31', L).id, '2026-12-31-assessment-1');
  assert.equal(C.planForDate(plan, '2026-12-24', L).kind, 'lesson');
});

test('weekend is none', () => assert.deepEqual(C.planForDate(plan, '2026-12-12', L), { kind: 'none' }));

test('weakest tie order', () =>
  assert.equal(C.weakestSkill({ listening: 6, reading: 5, writing: 5, speaking: 7 }), 'reading'));

test('date helpers', () => {
  assert.equal(C.weekdayOf('2026-12-07'), 1);
  assert.equal(C.weekdayOf('2026-12-13'), 7);
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.daysBetween('2026-12-07', '2026-12-21'), 14);
});

test('weeklyReview puts a review on its day; without it weekends stay free', () => {
  const p = Object.assign({}, plan, { weeklyReview: { day: 6 } });
  assert.deepEqual(C.planForDate(p, '2026-12-12', L), { kind: 'review', id: '2026-12-12-review' });
  assert.equal(C.planForDate(p, '2026-12-13', L).kind, 'none');
  assert.equal(C.planForDate(plan, '2026-12-12', L).kind, 'none');
  assert.equal(C.planForDate(p, '2026-12-09', L).skill, 'writing');
});
