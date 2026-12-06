const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../assets/core.js');

const T0 = 1_000_000;

test('a new timer has the full time left and is not running', () => {
  const t = C.timerNew(600);
  assert.deepEqual(C.timerRead(t, T0), { leftSec: 600, elapsedSec: 0, running: false, over: false, started: false });
});

test('a running timer counts down from wall-clock time', () => {
  const t = C.timerStart(C.timerNew(600), T0);
  assert.equal(C.timerRead(t, T0 + 90_500).leftSec, 510);
  assert.equal(C.timerRead(t, T0 + 90_500).running, true);
});

test('pausing freezes the time; resuming continues from there', () => {
  let t = C.timerStart(C.timerNew(600), T0);
  t = C.timerPause(t, T0 + 60_000);
  assert.equal(C.timerRead(t, T0 + 500_000).leftSec, 540);
  t = C.timerStart(t, T0 + 500_000);
  assert.equal(C.timerRead(t, T0 + 530_000).leftSec, 510);
});

test('starting twice or pausing a paused timer changes nothing', () => {
  const t = C.timerStart(C.timerNew(600), T0);
  assert.deepEqual(C.timerStart(t, T0 + 10_000), t);
  const p = C.timerPause(t, T0 + 10_000);
  assert.deepEqual(C.timerPause(p, T0 + 20_000), p);
});

test('past zero it reports overtime as negative left and over=true', () => {
  const t = C.timerStart(C.timerNew(60), T0);
  const r = C.timerRead(t, T0 + 75_000);
  assert.equal(r.leftSec, -15);
  assert.equal(r.over, true);
});

test('a timer state survives a JSON round trip (reload)', () => {
  const t = C.timerStart(C.timerNew(600), T0);
  assert.equal(C.timerRead(JSON.parse(JSON.stringify(t)), T0 + 30_000).leftSec, 570);
});

test('formatClock shows m:ss and a leading + for overtime', () => {
  assert.equal(C.formatClock(3600), '60:00');
  assert.equal(C.formatClock(65), '1:05');
  assert.equal(C.formatClock(0), '0:00');
  assert.equal(C.formatClock(-15), '+0:15');
});
