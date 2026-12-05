#!/usr/bin/env node
// Prints what the daily run should do today, as JSON.
const fs = require('fs');
const path = require('path');
const Core = require('../assets/core.js');
const { readData, readFeedback, parseArgs, paths } = require('./datafile.js');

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

console.log(JSON.stringify({
  date,
  plan: today,
  levels: progress.levels,
  targetBand,
  lessonExists: today.id ? fs.existsSync(P.lessonFile(today.id)) : false,
  pendingGrading,
}, null, 2));
