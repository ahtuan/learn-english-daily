// Validation for LESSON and FEEDBACK objects (see docs/schema.md).
const SKILLS = ['listening', 'reading', 'writing', 'speaking'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LEVELS = ['easy', 'medium', 'hard'];
const QTYPES = ['tfng', 'mcq', 'completion', 'matching'];
const TFNG = ['true', 'false', 'not given'];
// recall/define/cloze/wordform are auto-checked; translate/respond/paraphrase show a model answer
// after the attempt; sentence has none. The agent grades everything that is not auto-checked.
const VTYPES = ['recall', 'define', 'cloze', 'wordform', 'respond', 'paraphrase', 'translate', 'sentence'];
const CHECKED = ['recall', 'define', 'cloze', 'wordform'];
const MODELLED = ['respond', 'paraphrase', 'translate'];
// use = the sentences written under each new word, straight after studying it
const VKINDS = ['use', 'practice', 'review', 'recap'];

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function expectedId(l) {
  if (l.type === 'review') return `${l.date}-review`;
  return l.type === 'assessment' ? `${l.date}-assessment-${l.part}` : `${l.date}-${l.sections && l.sections[0] && l.sections[0].skill}`;
}

function validateQuestions(qs, where, errs, ids) {
  if (!Array.isArray(qs)) return errs.push(`${where}.questions must be an array`);
  qs.forEach((q, i) => {
    const w = `${where}.questions[${i}]`;
    if (!isStr(q.id)) errs.push(`${w}.id missing`);
    else if (ids.has(q.id)) errs.push(`${w}.id "${q.id}" duplicated`);
    else ids.add(q.id);
    if (!LEVELS.includes(q.level)) errs.push(`${w}.level must be easy|medium|hard`);
    if (!QTYPES.includes(q.type)) errs.push(`${w}.type invalid`);
    if (!isStr(q.prompt)) errs.push(`${w}.prompt missing`);
    const answers = Array.isArray(q.answer) ? q.answer : [q.answer];
    if (q.answer == null || answers.length === 0 || !answers.every(isStr)) { errs.push(`${w}.answer missing`); return; }
    if (q.type === 'tfng' && !answers.every((a) => TFNG.includes(a.toLowerCase()))) errs.push(`${w}.answer must be true|false|not given`);
    if (q.type === 'mcq' || q.type === 'matching') {
      if (!Array.isArray(q.options) || q.options.length < 2) errs.push(`${w}.options needs 2+ entries`);
      else if (!answers.every((a) => q.options.includes(a))) errs.push(`${w}.answer must be one of options`);
    }
  });
}

// Practice (this lesson's words) and review (older words from data/vocab.js) items.
function validateVocabItems(items, where, errs, ids, terms) {
  if (items == null) return;
  if (!Array.isArray(items)) return errs.push(`${where} must be an array`);
  items.forEach((v, i) => {
    const w = `${where}[${i}]`;
    if (!isStr(v.id)) errs.push(`${w}.id missing`);
    else if (ids.has(v.id)) errs.push(`${w}.id "${v.id}" duplicated`);
    else ids.add(v.id);
    if (!isStr(v.term)) errs.push(`${w}.term missing`);
    else if (terms && !terms.has(v.term.toLowerCase())) errs.push(`${w}.term "${v.term}" is not in this section's vocab`);
    if (!VTYPES.includes(v.type)) errs.push(`${w}.type must be ${VTYPES.join('|')}`);
    if (!isStr(v.prompt)) errs.push(`${w}.prompt missing`);
    const list = (x) => (Array.isArray(x) ? x : [x]);
    if (CHECKED.includes(v.type) && (v.answer == null || !list(v.answer).length || !list(v.answer).every(isStr))) errs.push(`${w}.answer missing`);
    if (v.grammar != null && !isStr(v.grammar)) errs.push(`${w}.grammar must be a string (the grammar point drilled)`);
    if (MODELLED.includes(v.type) && (v.model == null || !list(v.model).length || !list(v.model).every(isStr))) errs.push(`${w}.model missing (model English sentence)`);
  });
}

function validateWeekly(w, errs) {
  if (!w || typeof w !== 'object') return errs.push('weekly missing ({ lessons, grammar, mistakes })');
  if (w.lessons != null && !(Array.isArray(w.lessons) && w.lessons.every(isStr))) errs.push('weekly.lessons must be lesson ids');
  if (!Array.isArray(w.grammar)) errs.push('weekly.grammar must be an array');
  else w.grammar.forEach((g, i) => { if (!g || !isStr(g.title)) errs.push(`weekly.grammar[${i}].title missing`); });
  if (!Array.isArray(w.mistakes)) errs.push('weekly.mistakes must be an array');
  else w.mistakes.forEach((m, i) => { if (!m || !isStr(m.original) || !isStr(m.better)) errs.push(`weekly.mistakes[${i}] needs original and better`); });
}

// Daily thinking-in-English blocks: unprepared speaking, then timed free writing.
function validateFluency(f, errs) {
  if (f == null) return;
  if (typeof f !== 'object') return errs.push('fluency must be an object');
  if (f.thinkAloud != null) {
    if (!isStr(f.thinkAloud.prompt)) errs.push('fluency.thinkAloud.prompt missing');
    if (f.thinkAloud.seconds != null && !isNum(f.thinkAloud.seconds)) errs.push('fluency.thinkAloud.seconds must be a number');
  }
  if (f.freeWrite != null) {
    if (!isStr(f.freeWrite.prompt)) errs.push('fluency.freeWrite.prompt missing');
    if (f.freeWrite.minutes != null && !isNum(f.freeWrite.minutes)) errs.push('fluency.freeWrite.minutes must be a number');
  }
}

function validateWord(v, w, errs) {
  ['term', 'vi', 'example'].forEach((k) => { if (!isStr(v[k])) errs.push(`${w}.${k} missing`); });
  if (v.def != null && !isStr(v.def)) errs.push(`${w}.def must be a string (English definition)`);
  // examples, collocations and pattern examples: "English" or { en, vi } (vi = Vietnamese gloss)
  const glossed = (x) => isStr(x) || (x && isStr(x.en) && (x.vi == null || isStr(x.vi)));
  const glossList = (a) => Array.isArray(a) && a.every(glossed);
  if (v.exampleVi != null && !isStr(v.exampleVi)) errs.push(`${w}.exampleVi must be a string`);
  if (v.pattern != null && !(v.pattern && isStr(v.pattern.form) && (v.pattern.examples == null || glossList(v.pattern.examples)))) {
    errs.push(`${w}.pattern.form missing (pattern = { form, vi, examples })`);
  }
  for (const k of ['examples', 'collocations']) if (v[k] != null && !glossList(v[k])) errs.push(`${w}.${k} must be an array of strings or { en, vi }`);
  if (v.family != null && !(Array.isArray(v.family) && v.family.every((f) => f && isStr(f.term)))) errs.push(`${w}.family items need term`);
  for (const k of ['phrasal', 'idioms']) {
    if (v[k] != null && !(Array.isArray(v[k]) && v[k].every((x) => x && isStr(x.term) && isStr(x.vi)))) errs.push(`${w}.${k} items need term and vi`);
  }
}

function validateSection(s, i, errs, ids) {
  const w = `sections[${i}]`;
  if (!SKILLS.includes(s.skill)) return errs.push(`${w}.skill invalid: ${s.skill}`);
  if (typeof s.intro !== 'string') errs.push(`${w}.intro missing`);
  if (!Array.isArray(s.vocab)) errs.push(`${w}.vocab must be an array`);
  else s.vocab.forEach((v, j) => validateWord(v || {}, `${w}.vocab[${j}]`, errs));
  if (s.grammar != null && (!isStr(s.grammar.title) || !isStr(s.grammar.explanationVi))) errs.push(`${w}.grammar needs title and explanationVi`);
  const b = s[s.skill];
  if (!b || typeof b !== 'object') return errs.push(`${w}.${s.skill} body missing`);
  const bw = `${w}.${s.skill}`;
  if (s.skill === 'listening') {
    if (!Array.isArray(b.resources) || b.resources.length === 0) errs.push(`${bw}.resources must be non-empty`);
    else b.resources.forEach((r, j) => { if (!isStr(r.title) || !/^https?:\/\//.test(r.url || '')) errs.push(`${bw}.resources[${j}] needs title and http(s) url`); });
    validateQuestions(b.questions || [], bw, errs, ids);
    if ((!b.questions || b.questions.length === 0) && !(b.selfReport && isNum(b.selfReport.total))) errs.push(`${bw} needs questions or selfReport.total`);
  } else if (s.skill === 'reading') {
    if (!isStr(b.passageTitle)) errs.push(`${bw}.passageTitle missing`);
    if (!Array.isArray(b.paragraphs) || b.paragraphs.length === 0 || !b.paragraphs.every(isStr)) errs.push(`${bw}.paragraphs must be non-empty strings`);
    validateQuestions(b.questions, bw, errs, ids);
    if (Array.isArray(b.questions) && b.questions.length === 0) errs.push(`${bw}.questions must be non-empty`);
  } else if (s.skill === 'writing') {
    if (!['task1', 'task2'].includes(b.task)) errs.push(`${bw}.task must be task1|task2`);
    if (!isStr(b.prompt)) errs.push(`${bw}.prompt missing`);
    if (!isNum(b.minWords) || !isNum(b.timeLimitMin)) errs.push(`${bw}.minWords and timeLimitMin required`);
  } else if (s.skill === 'speaking') {
    const qs = [...(b.part1 || []), ...(b.part3 || [])];
    if (!Array.isArray(b.part1) || !Array.isArray(b.part3)) errs.push(`${bw}.part1 and part3 must be arrays`);
    qs.forEach((q, j) => { if (!isStr(q.id) || !isStr(q.q)) errs.push(`${bw} question ${j} needs id and q`); else if (ids.has(q.id)) errs.push(`${bw} id "${q.id}" duplicated`); else ids.add(q.id); });
    if (!b.part2 || !isStr(b.part2.id) || !isStr(b.part2.cue)) errs.push(`${bw}.part2 needs id and cue`);
    else if (ids.has(b.part2.id)) errs.push(`${bw}.part2 id duplicated`); else ids.add(b.part2.id);
  }
}
function validatePractice(s, i, errs, ids) {
  const terms = new Set((Array.isArray(s.vocab) ? s.vocab : []).filter((v) => v && isStr(v.term)).map((v) => v.term.toLowerCase()));
  validateVocabItems(s.practice, `sections[${i}].practice`, errs, ids, terms);
}

function validateLesson(l) {
  const errs = [];
  if (!l || typeof l !== 'object') return ['lesson must be an object'];
  if (l.schemaVersion !== 1) errs.push('schemaVersion must be 1');
  if (!DATE.test(l.date || '')) errs.push('date must be YYYY-MM-DD');
  if (!['lesson', 'assessment', 'review'].includes(l.type)) errs.push('type must be lesson|assessment|review');
  if (l.type === 'assessment' && ![1, 2].includes(l.part)) errs.push('assessment needs part 1|2');
  ['title', 'cefr', 'focus'].forEach((k) => { if (!isStr(l[k])) errs.push(`${k} missing`); });
  if (!isNum(l.band) || !isNum(l.minutes)) errs.push('band and minutes must be numbers');
  if (l.sessions != null && !(l.sessions && isNum(l.sessions.morning) && isNum(l.sessions.evening) && l.sessions.morning + l.sessions.evening === l.minutes)) {
    errs.push('sessions must be { morning, evening } minutes adding up to minutes');
  }
  if (l.type === 'review') {
    // Weekly review: no skill section, the week's words and grammar instead.
    if (!Array.isArray(l.sections) || l.sections.length) errs.push('a review has sections: []');
    if (!Array.isArray(l.review) || !l.review.length) errs.push('a review needs review items');
    validateVocabItems(l.review, 'review', errs, new Set(), null);
    validateWeekly(l.weekly, errs);
    validateFluency(l.fluency, errs);
  } else if (!Array.isArray(l.sections) || l.sections.length === 0) errs.push('sections must be non-empty');
  else {
    if (l.type === 'lesson' && l.sections.length !== 1) errs.push('a lesson has exactly 1 section');
    const ids = new Set();
    l.sections.forEach((s, i) => validateSection(s, i, errs, ids));
    l.sections.forEach((s, i) => validatePractice(s, i, errs, ids));
    validateVocabItems(l.review, 'review', errs, ids, null);
    l.sections.forEach((s, i) => { if (s.gist != null && !(s.gist && isStr(s.gist.prompt))) errs.push(`sections[${i}].gist.prompt missing`); });
    validateFluency(l.fluency, errs);
  }
  if (l.id !== expectedId(l)) errs.push(`id must be ${expectedId(l)}`);
  return errs;
}

function validateFeedback(f) {
  const errs = [];
  if (!f || typeof f !== 'object') return ['feedback must be an object'];
  if (f.schemaVersion !== 1) errs.push('schemaVersion must be 1');
  if (!/^\d{4}-\d{2}-\d{2}-/.test(f.lessonId || '')) errs.push('lessonId invalid');
  if (!isStr(f.gradedAt)) errs.push('gradedAt missing');
  if (!f.overall || !(isStr(f.overall.summaryVi) || isStr(f.overall.summaryEn))) errs.push('overall.summaryVi or overall.summaryEn missing');
  if (f.fluency != null) {
    const fl = f.fluency;
    const num = (x) => x == null || isNum(x);
    if (fl.thinkAloud != null && !(num(fl.thinkAloud.wpm) && isStr(fl.thinkAloud.comment))) errs.push('fluency.thinkAloud needs wpm (number or null) and comment');
    if (fl.thinkAloud && fl.thinkAloud.errors != null && !(Array.isArray(fl.thinkAloud.errors) && fl.thinkAloud.errors.every((e) => e && isStr(e.wrong) && isStr(e.right)))) errs.push('fluency.thinkAloud.errors items need wrong and right');
    if (fl.freeWrite != null) {
      if (!num(fl.freeWrite.wpm)) errs.push('fluency.freeWrite.wpm must be a number or null');
      if (!num(fl.freeWrite.wordCount)) errs.push('fluency.freeWrite.wordCount must be a number or null');
      if (!isStr(fl.freeWrite.comment)) errs.push('fluency.freeWrite.comment missing');
      if (fl.freeWrite.errors != null && !(Array.isArray(fl.freeWrite.errors) && fl.freeWrite.errors.every((e) => e && isStr(e.wrong) && isStr(e.right)))) errs.push('fluency.freeWrite.errors items need wrong and right');
    }
  }
  const isReview = /-review$/.test(f.lessonId || '');
  if (!Array.isArray(f.sections) || (f.sections.length === 0 && !isReview)) errs.push('sections must be non-empty');
  else f.sections.forEach((s, i) => {
    if (!SKILLS.includes(s.skill)) errs.push(`sections[${i}].skill invalid`);
    if (s.band != null && !isNum(s.band)) errs.push(`sections[${i}].band must be a number`);
    if (s.pct != null && !(isNum(s.pct) && s.pct >= 0 && s.pct <= 1)) errs.push(`sections[${i}].pct must be 0..1`);
    if (s.band == null && s.pct == null) errs.push(`sections[${i}] needs band or pct`);
    if (!Array.isArray(s.corrections)) errs.push(`sections[${i}].corrections must be an array`);
  });
  if (f.items != null) {
    if (typeof f.items !== 'object' || Array.isArray(f.items)) errs.push('items must be an object keyed by item id');
    else for (const [id, x] of Object.entries(f.items)) {
      if (!x || typeof x !== 'object') { errs.push(`items.${id} must be an object`); continue; }
      if (x.ok != null && typeof x.ok !== 'boolean') errs.push(`items.${id}.ok must be true|false|null`);
      if (!isStr(x.comment)) errs.push(`items.${id}.comment missing`);
      if (x.better != null && !isStr(x.better)) errs.push(`items.${id}.better must be a string`);
    }
  }
  if (f.vocab != null) {
    if (!Array.isArray(f.vocab)) errs.push('vocab must be an array');
    else f.vocab.forEach((v, i) => {
      if (!v || !isStr(v.term)) errs.push(`vocab[${i}].term missing`);
      if (!v || !VKINDS.includes(v.kind)) errs.push(`vocab[${i}].kind must be ${VKINDS.join('|')}`);
      if (!v || typeof v.ok !== 'boolean') errs.push(`vocab[${i}].ok must be true|false`);
    });
  }
  return errs;
}

module.exports = { validateLesson, validateFeedback, VKINDS };
