const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { serialize, readData, writeData } = require('../scripts/datafile.js');
const { validateLesson, validateFeedback } = require('../scripts/validate.js');

const REPO = path.join(__dirname, '..');
const fixture = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8'));

function makeRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eng-'));
  for (const d of ['data', 'templates']) fs.cpSync(path.join(REPO, d), path.join(root, d), { recursive: true });
  // Tests must not depend on the live, agent-updated data: use fixed fixtures.
  fs.writeFileSync(path.join(root, 'data/lessons.js'), 'window.LESSONS = [];\n');
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'plan.js'), path.join(root, 'data/plan.js'));
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'progress.js'), path.join(root, 'data/progress.js'));
  fs.rmSync(path.join(root, 'data/feedback'), { recursive: true, force: true });
  fs.mkdirSync(path.join(root, 'data/feedback'));
  fs.mkdirSync(path.join(root, 'lessons'));
  fs.mkdirSync(path.join(root, 'answers'), { recursive: true });
  return root;
}
function run(script, args, root) {
  return spawnSync('node', [path.join(REPO, 'scripts', script), ...args, '--root', root], { encoding: 'utf8' });
}
function tmpJson(root, name, obj) {
  const p = path.join(root, name);
  fs.writeFileSync(p, JSON.stringify(obj));
  return p;
}
const today = (root, date) => JSON.parse(run('today.js', ['--date', date], root).stdout);

test('serialize escapes < and round-trips', () => {
  const s = serialize('X', { t: '</script>' });
  assert.ok(!s.includes('</script>'));
  assert.match(s, /^window\.X = .*;\n$/s);
  const root = makeRoot();
  writeData(path.join(root, 'x.js'), 'X', { t: '</script>' });
  assert.deepEqual(readData(path.join(root, 'x.js'), 'X'), { t: '</script>' });
});

test('validateLesson accepts fixture and rejects missing answer', () => {
  const l = fixture('lesson-reading.json');
  assert.deepEqual(validateLesson(l), []);
  delete l.sections[0].reading.questions[0].answer;
  assert.ok(validateLesson(l).length > 0);
});

test('validateLesson rejects mcq answer not in options and id/date mismatch', () => {
  const l = fixture('lesson-reading.json');
  l.sections[0].reading.questions[1].answer = 'C';
  l.id = '2026-12-11-reading';
  const errs = validateLesson(l);
  assert.ok(errs.some((e) => /options/.test(e)));
  assert.ok(errs.some((e) => /id/.test(e)));
});

test('validateFeedback accepts fixture', () => assert.deepEqual(validateFeedback(fixture('feedback-writing.json')), []));

test('add-lesson writes page and manifest, refuses duplicate, --force replaces', () => {
  const root = makeRoot();
  const f = tmpJson(root, 'l.json', fixture('lesson-reading.json'));
  const r1 = run('add-lesson.js', [f], root);
  assert.equal(r1.status, 0, r1.stderr);
  const html = fs.readFileSync(path.join(root, 'lessons/2026-12-10-reading.html'), 'utf8');
  assert.match(html, /window\.LESSON = /);
  assert.equal((html.match(/<\/script>/g) || []).length, html.split('<script').length - 1);
  assert.equal(readData(path.join(root, 'data/lessons.js'), 'LESSONS').length, 1);
  assert.notEqual(run('add-lesson.js', [f], root).status, 0);
  assert.equal(run('add-lesson.js', [f, '--force'], root).status, 0);
  const m = readData(path.join(root, 'data/lessons.js'), 'LESSONS');
  assert.equal(m.length, 1);
  assert.equal(m[0].file, 'lessons/2026-12-10-reading.html');
  assert.equal(m[0].skill, 'reading');
});

test('add-lesson rejects invalid lesson', () => {
  const root = makeRoot();
  const l = fixture('lesson-reading.json');
  l.sections[0].skill = 'cooking';
  const r = run('add-lesson.js', [tmpJson(root, 'l.json', l)], root);
  assert.notEqual(r.status, 0);
  assert.ok(!fs.existsSync(path.join(root, 'lessons/2026-12-10-reading.html')));
});

test('today reports plan, existence and pending grading', () => {
  const root = makeRoot();
  let t = today(root, '2026-12-09');
  assert.equal(t.plan.id, '2026-12-09-writing');
  assert.equal(t.lessonExists, false);
  assert.equal(t.targetBand, 6);
  fs.writeFileSync(path.join(root, 'answers/2026-12-09-writing.json'), JSON.stringify(fixture('answers-writing.json')));
  t = today(root, '2026-12-09');
  assert.deepEqual(t.pendingGrading, ['2026-12-09-writing']);
});

test('add-feedback grades, updates manifest and history idempotently; resubmit re-queues', () => {
  const root = makeRoot();
  const lesson = fixture('lesson-reading.json');
  Object.assign(lesson, { id: '2026-12-09-writing', date: '2026-12-09' });
  lesson.sections = [{ skill: 'writing', intro: 'x', vocab: [], grammar: null, writing: { task: 'task2', prompt: 'p', visual: null, minWords: 250, timeLimitMin: 40, tips: [] } }];
  assert.equal(run('add-lesson.js', [tmpJson(root, 'l.json', lesson)], root).status, 0);
  const ans = fixture('answers-writing.json');
  fs.writeFileSync(path.join(root, 'answers/2026-12-09-writing.json'), JSON.stringify(ans));
  const fb = tmpJson(root, 'f.json', fixture('feedback-writing.json'));
  const r = run('add-feedback.js', [fb], root);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(today(root, '2026-12-09').pendingGrading, []);
  assert.ok(fs.readFileSync(path.join(root, 'data/feedback/2026-12-09-writing.js'), 'utf8').includes('window.FEEDBACK["2026-12-09-writing"]'));
  assert.ok(readData(path.join(root, 'data/lessons.js'), 'LESSONS')[0].gradedAt);
  run('add-feedback.js', [fb], root);
  const prog = readData(path.join(root, 'data/progress.js'), 'PROGRESS');
  assert.equal(prog.history.length, 1);
  assert.deepEqual(prog.history[0], { lessonId: '2026-12-09-writing', skill: 'writing', date: '2026-12-09', pct: null, band: 6.5 });
  ans.submittedAt = '2026-12-10T01:00:00.000Z';
  fs.writeFileSync(path.join(root, 'answers/2026-12-09-writing.json'), JSON.stringify(ans));
  assert.deepEqual(today(root, '2026-12-10').pendingGrading, ['2026-12-09-writing']);
});

function assessmentFeedback(id, writingBand) {
  return {
    schemaVersion: 1, lessonId: id, gradedAt: '2026-12-18T22:00:00.000Z', answersSubmittedAt: '2026-12-18T01:00:00.000Z',
    overall: { summaryVi: 'x', nextFocus: 'y' },
    sections: [
      { skill: 'writing', band: writingBand, criteria: { TR: 7, CC: 7, LR: 7, GRA: 7 }, pct: null, summary: 's', corrections: [], vocabUpgrades: [], rewrite: null },
      { skill: 'speaking', band: 6, criteria: { FC: 6, LR: 6, GRA: 6, P: 6 }, pct: null, summary: 's', corrections: [], vocabUpgrades: [], rewrite: null },
    ],
  };
}

test('assessment feedback sets baseline levels then clamps', () => {
  const root = makeRoot();
  assert.equal(run('add-feedback.js', [tmpJson(root, 'a.json', assessmentFeedback('2026-12-08-assessment-2', 7.5))], root).status, 0);
  let p = readData(path.join(root, 'data/progress.js'), 'PROGRESS');
  assert.equal(p.levels.writing, 7.5);
  assert.equal(p.levels.speaking, 6);
  assert.equal(p.assessments.length, 1);
  assert.equal(p.assessments[0].baseline, true);
  assert.equal(p.levelsSetAt.writing, '2026-12-08');
  assert.equal(run('add-feedback.js', [tmpJson(root, 'b.json', assessmentFeedback('2026-12-18-assessment-2', 9))], root).status, 0);
  p = readData(path.join(root, 'data/progress.js'), 'PROGRESS');
  assert.equal(p.levels.writing, 8.5);
  assert.equal(p.assessments.length, 2);
});

test('three strong lessons raise the level', () => {
  const root = makeRoot();
  for (const d of ['2026-12-09', '2026-12-16', '2026-12-23']) {
    const fb = fixture('feedback-writing.json');
    fb.lessonId = `${d}-writing`;
    fb.sections[0].band = 6.5;
    assert.equal(run('add-feedback.js', [tmpJson(root, `${d}.json`, fb)], root).status, 0);
  }
  const p = readData(path.join(root, 'data/progress.js'), 'PROGRESS');
  assert.equal(p.levels.writing, 6);
  assert.equal(p.levelsSetAt.writing, '2026-12-23');
});

test('regrading a later assessment clamps against levels before that assessment', () => {
  const root = makeRoot();
  assert.equal(run('add-feedback.js', [tmpJson(root, 'a.json', assessmentFeedback('2026-12-08-assessment-2', 5.5))], root).status, 0);
  assert.equal(run('add-feedback.js', [tmpJson(root, 'b.json', assessmentFeedback('2026-12-18-assessment-2', 7))], root).status, 0);
  let p = readData(path.join(root, 'data/progress.js'), 'PROGRESS');
  assert.equal(p.levels.writing, 6.5);
  assert.equal(run('add-feedback.js', [tmpJson(root, 'c.json', assessmentFeedback('2026-12-18-assessment-2', 7))], root).status, 0);
  p = readData(path.join(root, 'data/progress.js'), 'PROGRESS');
  assert.equal(p.levels.writing, 6.5);
  assert.equal(p.assessments.length, 2);
});
