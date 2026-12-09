#!/usr/bin/env node
// Prints what the daily run should do today, as JSON.
const fs = require('fs');
const path = require('path');
const Core = require('../assets/core.js');
const { readData, readFeedback, readDeck, readLesson, parseArgs, paths } = require('./datafile.js');

const args = parseArgs(process.argv.slice(2));
const P = paths(args.root);
const plan = readData(P.plan, 'PLAN');
const progress = readData(P.progress, 'PROGRESS');
const date = args.date || Core.todayLocal(plan.timezone);
const today = Core.planForDate(plan, date, progress.levels);

let targetBand = null;
if (today.kind === 'lesson') targetBand = Core.targetBand(progress.levels[today.skill]);
if (today.kind === 'assessment') targetBand = Object.fromEntries(today.skills.map((s) => [s, Core.targetBand(progress.levels[s])]));

const pendingGrading = [];
if (fs.existsSync(P.answers)) {
  for (const f of fs.readdirSync(P.answers).filter((n) => n.endsWith('.json')).sort()) {
    const id = f.slice(0, -5);
    let ans;
    try { ans = JSON.parse(fs.readFileSync(path.join(P.answers, f), 'utf8')); } catch (e) { console.error(`skip unreadable ${f}: ${e.message}`); continue; }
    const fb = readFeedback(args.root, id);
    if (!fb || (ans.submittedAt && fb.answersSubmittedAt && ans.submittedAt > fb.answersSubmittedAt)) pendingGrading.push(id);
  }
}

// This week so far (Monday up to yesterday): what the weekly review covers.
const monday = Core.addDays(date, 1 - Core.weekdayOf(date));
const week = {
  from: monday,
  lessons: readData(P.lessons, 'LESSONS').filter((e) => e.date >= monday && e.date < date && e.type !== 'review').map((e) => e.id),
  words: readDeck(args.root).cards.filter((c) => c.learnedOn >= monday && c.learnedOn < date).map((c) => c.term),
};

// Grammar points taught before today, newest first: practice recycles them in translations.
const grammarHistory = [];
for (const e of [...readData(P.lessons, 'LESSONS')].filter((x) => x.date < date).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10)) {
  const l = fs.existsSync(P.lessonFile(e.id)) ? readLesson(args.root, e.id) : null;
  for (const s of (l && l.sections) || []) if (s.grammar && s.grammar.title) grammarHistory.push({ lessonId: e.id, title: s.grammar.title });
}

console.log(JSON.stringify({
  date,
  plan: today,
  levels: progress.levels,
  // 1 bilingual, 2 English instructions + feedback, 3 also English gist summaries (see AGENT.md)
  languageStage: Core.languageStage(progress.levels),
  targetBand,
  lessonExists: today.id ? fs.existsSync(P.lessonFile(today.id)) : false,
  pendingGrading,
  // Words to review in today's lesson (spaced repetition), most overdue and weakest first.
  vocabDue: Core.srsDue(readDeck(args.root).cards, date, 8)
    .map((c) => ({ term: c.term, pos: c.pos, vi: c.vi, example: c.example, box: c.box, lapses: c.lapses, due: c.due })),
  vocabStats: Core.srsStats(readDeck(args.root).cards, date),
  // Every word already taught: do not teach these again as new words.
  knownTerms: readDeck(args.root).cards.map((c) => c.term),
  grammarHistory,
  week,
}, null, 2));
