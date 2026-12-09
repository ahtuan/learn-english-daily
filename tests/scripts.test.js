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
  fs.writeFileSync(path.join(root, 'data/vocab.js'), 'window.VOCAB = {"schemaVersion":1,"cards":[]};\n');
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

// ---------- vocabulary: rich entries, practice, review, spaced repetition ----------
function richLesson() {
  const l = fixture('lesson-reading.json');
  const s = l.sections[0];
  s.vocab = [{
    term: 'mitigate', ipa: '/ˈmɪtɪɡeɪt/', pos: 'verb', vi: 'giảm nhẹ', example: 'Trees mitigate heat.',
    examples: ['Cities can mitigate flooding by restoring wetlands.', 'In my view, remote work helps mitigate traffic.'],
    collocations: ['mitigate the impact of', 'mitigate risks'],
    family: [{ term: 'mitigation', pos: 'noun' }, { term: 'mitigating', pos: 'adjective' }],
    phrasal: [{ term: 'cut down on', vi: 'cắt giảm', example: 'We should cut down on plastic.' }],
    idioms: [{ term: 'nip something in the bud', vi: 'ngăn từ trong trứng nước', example: 'Nip the problem in the bud.' }],
    note: 'Không dùng "mitigate" với người: mitigate a problem, không phải mitigate somebody.',
  }];
  s.practice = [
    { id: 'v1', term: 'mitigate', type: 'cloze', prompt: 'Planting trees can ___ the effects of heatwaves.', answer: 'mitigate' },
    { id: 'v2', term: 'mitigate', type: 'wordform', prompt: 'Flood ___ (MITIGATE) costs money.', answer: ['mitigation'] },
    { id: 'v3', term: 'mitigate', type: 'sentence', prompt: 'Viết 1 câu về thành phố của bạn có dùng "mitigate".' },
  ];
  return l;
}

test('validateLesson accepts rich vocab, practice and review items', () => {
  const l = richLesson();
  l.review = [{ id: 'rv1', term: 'curb', type: 'cloze', prompt: 'The law aims to c___ pollution.', answer: 'curb', hint: 'hạn chế' }];
  assert.deepEqual(validateLesson(l), []);
});

test('validateLesson rejects bad practice and review items', () => {
  const l = richLesson();
  l.sections[0].practice.push(
    { id: 'v4', term: 'mitigate', type: 'cloze', prompt: 'no answer' },
    { id: 'v5', term: 'unknownword', type: 'sentence', prompt: 'x' },
    { id: 'r1', term: 'mitigate', type: 'sentence', prompt: 'id clash with a question' },
    { id: 'v6', term: 'mitigate', type: 'essay', prompt: 'x' });
  l.review = [{ id: 'rv1', type: 'cloze', prompt: 'x', answer: 'y' }];
  const errs = validateLesson(l).join('\n');
  assert.match(errs, /practice\[3\]\.answer/);
  assert.match(errs, /practice\[4\]\.term .*not in this section's vocab/);
  assert.match(errs, /"r1" duplicated/);
  assert.match(errs, /practice\[6\]\.type/);
  assert.match(errs, /review\[0\]\.term/);
});

test('validateFeedback checks vocab results', () => {
  const f = fixture('feedback-writing.json');
  f.vocab = [{ term: 'mitigate', kind: 'practice', ok: true, comment: 'Good' }];
  assert.deepEqual(validateFeedback(f), []);
  f.vocab.push({ term: 'x', kind: 'quiz', ok: 'yes' });
  const errs = validateFeedback(f).join('\n');
  assert.match(errs, /vocab\[1\]\.kind/);
  assert.match(errs, /vocab\[1\]\.ok/);
});

test('validateFeedback checks per-item results', () => {
  const f = fixture('feedback-writing.json');
  f.items = { v13: { ok: false, comment: 'Sai dạng từ', better: 'Line one\nLine two' }, 'ws-mitigate': { ok: true, comment: 'Đúng' } };
  f.fluency = { thinkAloud: { wpm: 90, comment: 'ok', errors: [{ wrong: 'a', right: 'b' }] } };
  assert.deepEqual(validateFeedback(f), []);
  f.items.v14 = { ok: 'yes' };
  f.fluency.thinkAloud.errors = [{ wrong: 'a' }];
  const errs = validateFeedback(f).join('\n');
  assert.match(errs, /items\.v14\.ok/);
  assert.match(errs, /items\.v14\.comment/);
  assert.match(errs, /thinkAloud\.errors/);
  f.items = [];
  assert.match(validateFeedback(f).join('\n'), /items must be an object/);
});

function gradeReading(root, lessonId, vocab) {
  const fb = fixture('feedback-writing.json');
  fb.lessonId = lessonId;
  fb.sections = [{ skill: 'reading', band: 6.5, criteria: null, pct: 0.7, summary: 's', corrections: [], vocabUpgrades: [], rewrite: null }];
  if (vocab) fb.vocab = vocab;
  return run('add-feedback.js', [tmpJson(root, `f-${lessonId}.json`, fb)], root);
}
const deck = (root) => readData(path.join(root, 'data/vocab.js'), 'VOCAB').cards;

test('grading a lesson adds its words to the deck, due the next day', () => {
  const root = makeRoot();
  assert.equal(run('add-lesson.js', [tmpJson(root, 'l.json', richLesson())], root).status, 0);
  const r = gradeReading(root, '2026-12-10-reading', [{ term: 'mitigate', kind: 'practice', ok: true }]);
  assert.equal(r.status, 0, r.stderr);
  const cards = deck(root);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].term, 'mitigate');
  assert.equal(cards[0].learnedOn, '2026-12-10');
  assert.equal(cards[0].due, '2026-12-11');
  gradeReading(root, '2026-12-10-reading', [{ term: 'mitigate', kind: 'practice', ok: true }]);
  assert.equal(deck(root).length, 1);
  assert.deepEqual(today(root, '2026-12-11').vocabDue.map((c) => c.term), ['mitigate']);
  assert.deepEqual(today(root, '2026-12-10').vocabDue, []);
});

test('review results move cards through the schedule; regrade replaces, not repeats', () => {
  const root = makeRoot();
  assert.equal(run('add-lesson.js', [tmpJson(root, 'l.json', richLesson())], root).status, 0);
  gradeReading(root, '2026-12-10-reading', []);
  const next = fixture('lesson-reading.json');
  Object.assign(next, { id: '2026-12-11-reading', date: '2026-12-11' });
  next.sections[0].vocab = [{ term: 'curb', vi: 'hạn chế', example: 'Curb emissions.' }];
  next.review = [{ id: 'rv1', term: 'mitigate', type: 'cloze', prompt: 'Trees m___ heat.', answer: 'mitigate' }];
  const added = run('add-lesson.js', [tmpJson(root, 'l2.json', next)], root);
  assert.equal(added.status, 0, added.stderr);
  gradeReading(root, '2026-12-11-reading', [{ term: 'mitigate', kind: 'review', ok: true }]);
  gradeReading(root, '2026-12-11-reading', [{ term: 'mitigate', kind: 'review', ok: true }]);
  const m = deck(root).find((c) => c.term === 'mitigate');
  assert.equal(m.box, 1);
  assert.equal(m.due, '2026-12-14');
  assert.equal(m.reviews.length, 1);
  assert.ok(deck(root).some((c) => c.term === 'curb'));
});

test('add-lesson refuses review words that are not in the deck', () => {
  const root = makeRoot();
  const l = richLesson();
  l.review = [{ id: 'rv1', term: 'curb', type: 'cloze', prompt: 'c___', answer: 'curb' }];
  const r = run('add-lesson.js', [tmpJson(root, 'l.json', l)], root);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /curb/);
});

test('validateLesson accepts word patterns and recall / translate items', () => {
  const l = richLesson();
  l.sections[0].vocab[0].pattern = { form: 'mitigate the impact of + N', vi: 'giảm nhẹ tác động của…', examples: ['Trees mitigate the impact of heat.'] };
  l.sections[0].practice.push(
    { id: 'v7', term: 'mitigate', type: 'recall', prompt: 'giảm nhẹ — ____ the impact of + N', answer: 'mitigate' },
    { id: 'v8', term: 'mitigate', type: 'translate', prompt: 'Cây xanh giúp giảm nhẹ tác động của nắng nóng.', model: ['Trees help (to) mitigate the impact of heat.'] });
  assert.deepEqual(validateLesson(l), []);
  l.sections[0].vocab[0].pattern = { vi: 'no form' };
  l.sections[0].practice.push({ id: 'v9', term: 'mitigate', type: 'translate', prompt: 'x' }, { id: 'v10', term: 'mitigate', type: 'recall', prompt: 'x' });
  const errs = validateLesson(l).join('\n');
  assert.match(errs, /vocab\[0\]\.pattern\.form/);
  assert.match(errs, /practice\[5\]\.model/);
  assert.match(errs, /practice\[6\]\.answer/);
});

test('validateLesson accepts Vietnamese glosses on examples and collocations, and grammar tags on items', () => {
  const l = richLesson();
  const w = l.sections[0].vocab[0];
  w.exampleVi = 'Cây xanh làm giảm nhiệt.';
  w.examples = [{ en: 'Cities can mitigate flooding.', vi: 'Thành phố có thể giảm lũ.' }, 'In my view, remote work helps mitigate traffic.'];
  w.collocations = [{ en: 'mitigate the impact of', vi: 'giảm nhẹ tác động của' }, 'mitigate risks'];
  w.pattern = { form: 'mitigate the impact of + N', vi: 'giảm tác động của…', examples: [{ en: 'Trees mitigate the impact of heat.', vi: 'Cây giảm tác động của nắng nóng.' }] };
  l.sections[0].practice.push({ id: 'v4', term: 'mitigate', type: 'translate', prompt: 'Mặc dù tốn kém, cây xanh giúp giảm tác động của nắng nóng.',
    model: 'Although it is costly, trees help mitigate the impact of heat.', grammar: 'Although + clause' });
  assert.deepEqual(validateLesson(l), []);
  w.examples = [{ vi: 'no english' }];
  l.sections[0].practice[3].grammar = 5;
  const errs = validateLesson(l).join('\n');
  assert.match(errs, /examples/);
  assert.match(errs, /practice\[3\]\.grammar/);
});

test('validateAnswers-style vocab kinds include the per-word "use" sentences', () => {
  const { VKINDS } = require('../scripts/validate.js');
  assert.ok(VKINDS.includes('use'));
});

test('today lists recent grammar points to recycle, newest first', () => {
  const root = makeRoot();
  const l = richLesson();
  l.sections[0].grammar = { title: 'Passive voice in reports', explanationVi: 'x', examples: ['It is said that…'] };
  assert.equal(run('add-lesson.js', [tmpJson(root, 'l.json', l)], root).status, 0);
  assert.deepEqual(today(root, '2026-12-11').grammarHistory, [{ lessonId: '2026-12-10-reading', title: 'Passive voice in reports' }]);
});

test('validateLesson accepts English definitions, English-only items, fluency blocks and gist', () => {
  const l = richLesson();
  l.sections[0].vocab[0].def = 'to make something bad less harmful or serious';
  l.sections[0].practice.push(
    { id: 'v4', term: 'mitigate', type: 'define', prompt: 'to make something bad less serious → ?', answer: 'mitigate' },
    { id: 'v5', term: 'mitigate', type: 'respond', prompt: 'A friend says nothing can be done about floods. Reply in one sentence with "mitigate".', model: 'We can mitigate floods by restoring wetlands.' },
    { id: 'v6', term: 'mitigate', type: 'paraphrase', prompt: 'Say it another way with "mitigate": Trees make the heat less serious.', model: 'Trees mitigate the heat.' });
  l.fluency = { thinkAloud: { prompt: 'How do you get to work? Talk for 90 seconds.', seconds: 90 }, freeWrite: { prompt: 'Should cities ban cars?', minutes: 5 } };
  l.sections[0].gist = { prompt: 'In one English sentence: what is the passage mainly about?' };
  assert.deepEqual(validateLesson(l), []);
  l.sections[0].practice.push({ id: 'v7', term: 'mitigate', type: 'paraphrase', prompt: 'x' }, { id: 'v8', term: 'mitigate', type: 'define', prompt: 'x' });
  l.fluency = { thinkAloud: { seconds: 90 }, freeWrite: { prompt: 'x', minutes: 'five' } };
  l.sections[0].gist = { prompt: 3 };
  const errs = validateLesson(l).join('\n');
  assert.match(errs, /practice\[6\]\.model/);
  assert.match(errs, /practice\[7\]\.answer/);
  assert.match(errs, /fluency\.thinkAloud\.prompt/);
  assert.match(errs, /fluency\.freeWrite\.minutes/);
  assert.match(errs, /gist\.prompt/);
});

test('validateFeedback accepts an English summary and fluency results', () => {
  const fb = fixture('feedback-writing.json');
  delete fb.overall.summaryVi;
  fb.overall.summaryEn = 'Clear position; work on articles.';
  fb.fluency = { thinkAloud: { wpm: 92, comment: 'Steady, few long pauses.' }, freeWrite: { wpm: 14, wordCount: 70, comment: 'Kept going.', errors: [{ wrong: 'must to', right: 'must', why: 'modal + bare verb' }] } };
  assert.deepEqual(validateFeedback(fb), []);
  fb.fluency.freeWrite.wpm = 'fast';
  delete fb.overall.summaryEn;
  const errs = validateFeedback(fb).join('\n');
  assert.match(errs, /fluency\.freeWrite\.wpm/);
  assert.match(errs, /summary/);
});

test('grading records fluency and English-only share in progress', () => {
  const root = makeRoot();
  const l = richLesson();
  l.sections[0].practice.push({ id: 'v4', term: 'mitigate', type: 'define', prompt: 'to make something less serious → ?', answer: 'mitigate' });
  assert.equal(run('add-lesson.js', [tmpJson(root, 'l.json', l)], root).status, 0);
  const fb = fixture('feedback-writing.json');
  fb.lessonId = '2026-12-10-reading';
  fb.sections = [{ skill: 'reading', band: 6.5, criteria: null, pct: 0.7, summary: 's', corrections: [], vocabUpgrades: [], rewrite: null }];
  fb.fluency = { thinkAloud: { wpm: 88, comment: 'ok' }, freeWrite: { wpm: 12, wordCount: 60, comment: 'ok', errors: [] } };
  assert.equal(run('add-feedback.js', [tmpJson(root, 'f.json', fb)], root).status, 0);
  const prog = readData(path.join(root, 'data/progress.js'), 'PROGRESS');
  // practice prompts: v1 v2 v4 are English, v3 is Vietnamese
  assert.deepEqual(prog.fluency, [{ lessonId: '2026-12-10-reading', date: '2026-12-10', speakWpm: 88, writeWpm: 12, writeWords: 60, englishShare: 0.75 }]);
});

test('today reports the language stage from the levels', () => {
  const root = makeRoot();
  assert.ok([1, 2, 3].includes(today(root, '2026-12-09').languageStage));
});

test('validateLesson accepts morning / evening sessions that add up to minutes', () => {
  const l = richLesson();
  l.minutes = 85; l.sessions = { morning: 40, evening: 45 };
  assert.deepEqual(validateLesson(l), []);
  l.sessions.evening = 30;
  assert.match(validateLesson(l).join('\n'), /sessions/);
});

function weeklyReview() {
  return {
    schemaVersion: 1, id: '2026-12-12-review', date: '2026-12-12', type: 'review', title: 'Week 1 review', band: 6, cefr: 'B2',
    minutes: 50, focus: 'Words and grammar of the week', sections: [],
    weekly: {
      lessons: ['2026-12-10-reading'],
      grammar: [{ title: 'Although + clause', explanationVi: 'x', examples: ['Although it rained, we went.'] }],
      mistakes: [{ original: 'must to go', better: 'must go', why: 'modal + bare verb' }],
    },
    review: [{ id: 'r1', term: 'mitigate', type: 'define', prompt: 'make less serious → ?', answer: 'mitigate' }],
    fluency: { thinkAloud: { prompt: 'What did you learn this week?', seconds: 90 }, freeWrite: { prompt: 'x', minutes: 5 } },
  };
}

test('a weekly review lesson needs no skill section but needs review items', () => {
  const l = weeklyReview();
  assert.deepEqual(validateLesson(l), []);
  l.review = [];
  l.weekly.mistakes = [{ original: 'x' }];
  const errs = validateLesson(l).join('\n');
  assert.match(errs, /review/);
  assert.match(errs, /mistakes\[0\]/);
});

test('weekly review: add-lesson lists it as skill review; grading with no sections updates the deck', () => {
  const root = makeRoot();
  assert.equal(run('add-lesson.js', [tmpJson(root, 'l.json', richLesson())], root).status, 0);
  gradeReading(root, '2026-12-10-reading', [{ term: 'mitigate', kind: 'practice', ok: true }]);
  const t = today(root, '2026-12-12');
  assert.deepEqual(t.week, { from: '2026-12-07', lessons: ['2026-12-10-reading'], words: ['mitigate'] });
  const r = run('add-lesson.js', [tmpJson(root, 'r.json', weeklyReview())], root);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readData(path.join(root, 'data/lessons.js'), 'LESSONS').find((e) => e.id === '2026-12-12-review').skill, 'review');
  const fb = fixture('feedback-writing.json');
  fb.lessonId = '2026-12-12-review'; fb.sections = [];
  fb.vocab = [{ term: 'mitigate', kind: 'review', ok: true }];
  const g = run('add-feedback.js', [tmpJson(root, 'f.json', fb)], root);
  assert.equal(g.status, 0, g.stderr);
  assert.equal(deck(root)[0].reviews.length, 1);
});
