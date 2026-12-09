#!/usr/bin/env node
// Validates a LESSON JSON, writes lessons/<id>.html and updates data/lessons.js.
const fs = require('fs');
const { readData, writeData, readDeck, toJson, parseArgs, paths } = require('./datafile.js');
const { validateLesson } = require('./validate.js');

const args = parseArgs(process.argv.slice(2));
const P = paths(args.root);
if (!args._[0]) { console.error('usage: add-lesson.js <lesson.json> [--force] [--root dir]'); process.exit(2); }
const lesson = JSON.parse(fs.readFileSync(args._[0], 'utf8'));
const errs = validateLesson(lesson);
const known = new Set(readDeck(args.root).cards.map((c) => c.term.trim().toLowerCase()));
for (const r of lesson.review || []) {
  if (r.term && !known.has(r.term.trim().toLowerCase())) errs.push(`review term "${r.term}" is not in data/vocab.js (review only words from vocabDue)`);
}
if (errs.length) { console.error('Invalid lesson:\n- ' + errs.join('\n- ')); process.exit(1); }
for (const s of lesson.sections) for (const v of s.vocab || []) {
  if (known.has(v.term.trim().toLowerCase())) console.error(`warning: "${v.term}" was already taught — put it in review instead of vocab`);
}

const out = P.lessonFile(lesson.id);
if (fs.existsSync(out) && !args.force) { console.error(`${out} already exists (use --force to replace)`); process.exit(1); }

const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const html = fs.readFileSync(P.template, 'utf8')
  .replace('{{TITLE}}', () => escHtml(lesson.title))
  .replace('{{LESSON_JSON}}', () => toJson(lesson));
fs.mkdirSync(require('path').dirname(out), { recursive: true });
fs.writeFileSync(out, html);

const manifest = readData(P.lessons, 'LESSONS').filter((e) => e.id !== lesson.id);
const prev = readData(P.lessons, 'LESSONS').find((e) => e.id === lesson.id);
manifest.push({
  id: lesson.id,
  date: lesson.date,
  type: lesson.type,
  skill: lesson.type === 'assessment' ? 'assessment' : lesson.type === 'review' ? 'review' : lesson.sections[0].skill,
  part: lesson.part || null,
  title: lesson.title,
  band: lesson.band,
  minutes: lesson.minutes,
  summary: lesson.focus,
  file: `lessons/${lesson.id}.html`,
  gradedAt: (args.force && prev && prev.gradedAt) || null,
});
manifest.sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
writeData(P.lessons, 'LESSONS', manifest);
console.log(out);
