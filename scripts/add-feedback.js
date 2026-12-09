#!/usr/bin/env node
// Validates a FEEDBACK JSON, writes data/feedback/<id>.js, updates the manifest and progress.
const fs = require('fs');
const Core = require('../assets/core.js');
const { readData, writeData, writeFeedback, readDeck, writeDeck, readLesson, parseArgs, paths } = require('./datafile.js');
const { validateFeedback } = require('./validate.js');

const args = parseArgs(process.argv.slice(2));
const P = paths(args.root);
if (!args._[0]) { console.error('usage: add-feedback.js <feedback.json> [--root dir]'); process.exit(2); }
const fb = JSON.parse(fs.readFileSync(args._[0], 'utf8'));
const errs = validateFeedback(fb);
if (errs.length) { console.error('Invalid feedback:\n- ' + errs.join('\n- ')); process.exit(1); }

writeFeedback(args.root, fb);

const id = fb.lessonId;
const date = id.slice(0, 10);
const isAssessment = /-assessment-\d$/.test(id);

const manifest = readData(P.lessons, 'LESSONS');
const entry = manifest.find((e) => e.id === id);
if (entry) { entry.gradedAt = fb.gradedAt; writeData(P.lessons, 'LESSONS', manifest); }

const plan = readData(P.plan, 'PLAN');
const progress = readData(P.progress, 'PROGRESS');
progress.history = progress.history.filter((h) => h.lessonId !== id);
for (const s of fb.sections) progress.history.push({ lessonId: id, skill: s.skill, date, pct: s.pct == null ? null : s.pct, band: s.band == null ? null : s.band });
progress.history.sort((a, b) => a.date.localeCompare(b.date));

if (isAssessment) {
  const p = Core.planForDate(plan, date, progress.levels);
  const baseline = p.kind === 'assessment' && p.baseline;
  const bands = {};
  for (const s of fb.sections) if (s.band != null) bands[s.skill] = s.band;
  // On a regrade, clamp against the levels from before this assessment, not after it.
  const previous = progress.assessments.find((a) => a.id === id);
  const levelsBefore = Object.assign({}, progress.levels, previous && previous.levelsBefore);
  progress.assessments = progress.assessments.filter((a) => a.id !== id);
  progress.levels = Object.assign({}, progress.levels, Core.applyAssessment(levelsBefore, bands, baseline));
  for (const s of Object.keys(bands)) progress.levelsSetAt[s] = date;
  progress.assessments.push({ id, date, baseline, bands, levelsBefore, levelsAfter: Object.assign({}, progress.levels) });
  progress.assessments.sort((a, b) => a.date.localeCompare(b.date));
} else {
  for (const s of fb.sections) {
    const since = progress.levelsSetAt[s.skill];
    const results = progress.history.filter((h) => h.skill === s.skill && !/-assessment-/.test(h.lessonId) && (!since || h.date > since));
    const next = Core.maybeRaiseLevel(progress.levels[s.skill], results);
    if (next !== progress.levels[s.skill]) { progress.levels[s.skill] = next; progress.levelsSetAt[s.skill] = date; }
  }
}
// ---------- thinking in English: speed of unprepared speaking / writing, English-only practice ----------
const lesson = readLesson(args.root, id);
if (fb.fluency || (lesson && lesson.type !== 'assessment')) {
  const fl = fb.fluency || {};
  const items = lesson ? [...(lesson.review || []), ...lesson.sections.flatMap((s) => s.practice || [])] : [];
  const share = Core.englishShare(items);
  progress.fluency = (progress.fluency || []).filter((x) => x.lessonId !== id);
  progress.fluency.push({ lessonId: id, date,
    speakWpm: fl.thinkAloud && fl.thinkAloud.wpm != null ? fl.thinkAloud.wpm : null,
    writeWpm: fl.freeWrite && fl.freeWrite.wpm != null ? fl.freeWrite.wpm : null,
    writeWords: fl.freeWrite && fl.freeWrite.wordCount != null ? fl.freeWrite.wordCount : null,
    englishShare: share == null ? null : Math.round(share * 100) / 100 });
  progress.fluency.sort((a, b) => a.date.localeCompare(b.date));
}
writeData(P.progress, 'PROGRESS', progress);
console.log(`graded ${id}`);

// ---------- vocabulary deck ----------
// Every word taught in a graded (non-assessment) lesson joins the deck, due the next day.
// Review results move older words through the spaced-repetition schedule.
const deck = readDeck(args.root);
const key = (t) => t.trim().toLowerCase();
const byTerm = new Map(deck.cards.map((c) => [key(c.term), c]));
let added = 0;
if (lesson && lesson.type !== 'assessment') {
  for (const s of lesson.sections) for (const v of s.vocab || []) {
    if (!byTerm.has(key(v.term))) { byTerm.set(key(v.term), Core.srsNew(v, date, id)); added++; }
  }
}
let reviewed = 0;
for (const r of fb.vocab || []) {
  if (r.kind !== 'review') continue;
  const c = byTerm.get(key(r.term));
  if (!c) { console.error(`warning: review word "${r.term}" is not in data/vocab.js — ignored`); continue; }
  byTerm.set(key(r.term), Core.srsRecord(c, { date, ok: r.ok, lessonId: id }));
  reviewed++;
}
if (added || reviewed || fs.existsSync(P.vocab)) {
  deck.cards = [...byTerm.values()].sort((a, b) => a.learnedOn.localeCompare(b.learnedOn) || a.term.localeCompare(b.term));
  writeDeck(args.root, deck);
  console.log(`vocab: ${added} new, ${reviewed} reviewed, ${deck.cards.length} in deck`);
}
