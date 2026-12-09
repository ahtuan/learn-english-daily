const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { planJobs } = require('../scripts/transcribe.js');

function root() {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'tx-'));
  fs.mkdirSync(path.join(r, 'answers'));
  fs.mkdirSync(path.join(r, 'recordings', 'L1'), { recursive: true });
  fs.writeFileSync(path.join(r, 'recordings', 'L1', 's1-1.webm'), 'x');
  fs.writeFileSync(path.join(r, 'recordings', 'L1', 's5-1.webm'), 'x');
  const answers = {
    schemaVersion: 1, lessonId: 'L1', submittedAt: '2026-12-06T10:00:00.000Z',
    sections: [
      { skill: 'writing', speaking: null },
      { skill: 'speaking', speaking: [
        { id: 's1', part: 1, audio: ['recordings/L1/s1-1.webm'] },
        { id: 's2', part: 1, audio: [] },
        { id: 's5', part: 2, audio: ['recordings/L1/s5-1.webm', 'recordings/L1/s5-2.webm'] },
      ] },
    ],
  };
  fs.writeFileSync(path.join(r, 'answers', 'L1.json'), JSON.stringify(answers));
  fs.writeFileSync(path.join(r, 'answers', 'L2.json'), JSON.stringify({ lessonId: 'L2', submittedAt: 'x', sections: [{ skill: 'reading' }] }));
  return r;
}

test('plans one job per answers file that has recordings on disk, skipping missing clips', () => {
  const r = root();
  const jobs = planJobs(r);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].id, 'L1');
  assert.equal(jobs[0].outPath, path.join(r, 'answers', 'speech', 'L1.json'));
  assert.deepEqual(jobs[0].items.map((i) => [i.id, i.part, i.clips.map((c) => path.basename(c))]),
    [['s1', 1, ['s1-1.webm']], ['s5', 2, ['s5-1.webm']]]);
  assert.deepEqual(jobs[0].missing, ['recordings/L1/s5-2.webm']);
});

test('skips answers already transcribed for the same submission; redoes after a resubmit', () => {
  const r = root();
  fs.mkdirSync(path.join(r, 'answers', 'speech'));
  const out = path.join(r, 'answers', 'speech', 'L1.json');
  fs.writeFileSync(out, JSON.stringify({ answersSubmittedAt: '2026-12-06T10:00:00.000Z' }));
  assert.equal(planJobs(r).length, 0);
  assert.equal(planJobs(r, { force: true }).length, 1);
  fs.writeFileSync(out, JSON.stringify({ answersSubmittedAt: '2026-12-05T10:00:00.000Z' }));
  assert.equal(planJobs(r).length, 1);
});

test('also transcribes the daily think-aloud recording (part 0)', () => {
  const r = root();
  fs.writeFileSync(path.join(r, 'recordings', 'L1', 'ta-1.webm'), 'x');
  const p = path.join(r, 'answers', 'L2.json');
  fs.writeFileSync(p, JSON.stringify({ lessonId: 'L2', submittedAt: 'x', sections: [{ skill: 'reading' }],
    fluency: { thinkAloud: { id: 'ta', audio: ['recordings/L1/ta-1.webm'] } } }));
  const job = planJobs(r).find((j) => j.id === 'L2');
  assert.deepEqual(job.items.map((i) => [i.id, i.part]), [['ta', 0]]);
});
