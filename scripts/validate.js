// Validation for LESSON and FEEDBACK objects (see docs/schema.md).
const SKILLS = ['listening', 'reading', 'writing', 'speaking'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LEVELS = ['easy', 'medium', 'hard'];
const QTYPES = ['tfng', 'mcq', 'completion', 'matching'];
const TFNG = ['true', 'false', 'not given'];
const VTYPES = ['cloze', 'wordform', 'sentence'];   // cloze/wordform are auto-checked; sentence is graded by the agent
const VKINDS = ['practice', 'review'];

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function expectedId(l) {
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
    if (v.type === 'cloze' || v.type === 'wordform') {
      const a = Array.isArray(v.answer) ? v.answer : [v.answer];
      if (v.answer == null || a.length === 0 || !a.every(isStr)) errs.push(`${w}.answer missing`);
    }
  });
}

function validateWord(v, w, errs) {
  ['term', 'vi', 'example'].forEach((k) => { if (!isStr(v[k])) errs.push(`${w}.${k} missing`); });
  for (const k of ['examples', 'collocations']) if (v[k] != null && !(Array.isArray(v[k]) && v[k].every(isStr))) errs.push(`${w}.${k} must be an array of strings`);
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
  if (!['lesson', 'assessment'].includes(l.type)) errs.push('type must be lesson|assessment');
  if (l.type === 'assessment' && ![1, 2].includes(l.part)) errs.push('assessment needs part 1|2');
  ['title', 'cefr', 'focus'].forEach((k) => { if (!isStr(l[k])) errs.push(`${k} missing`); });
  if (!isNum(l.band) || !isNum(l.minutes)) errs.push('band and minutes must be numbers');
  if (!Array.isArray(l.sections) || l.sections.length === 0) errs.push('sections must be non-empty');
  else {
    if (l.type === 'lesson' && l.sections.length !== 1) errs.push('a lesson has exactly 1 section');
    const ids = new Set();
    l.sections.forEach((s, i) => validateSection(s, i, errs, ids));
    l.sections.forEach((s, i) => validatePractice(s, i, errs, ids));
    validateVocabItems(l.review, 'review', errs, ids, null);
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
  if (!f.overall || !isStr(f.overall.summaryVi)) errs.push('overall.summaryVi missing');
  if (!Array.isArray(f.sections) || f.sections.length === 0) errs.push('sections must be non-empty');
  else f.sections.forEach((s, i) => {
    if (!SKILLS.includes(s.skill)) errs.push(`sections[${i}].skill invalid`);
    if (s.band != null && !isNum(s.band)) errs.push(`sections[${i}].band must be a number`);
    if (s.pct != null && !(isNum(s.pct) && s.pct >= 0 && s.pct <= 1)) errs.push(`sections[${i}].pct must be 0..1`);
    if (s.band == null && s.pct == null) errs.push(`sections[${i}] needs band or pct`);
    if (!Array.isArray(s.corrections)) errs.push(`sections[${i}].corrections must be an array`);
  });
  if (f.vocab != null) {
    if (!Array.isArray(f.vocab)) errs.push('vocab must be an array');
    else f.vocab.forEach((v, i) => {
      if (!v || !isStr(v.term)) errs.push(`vocab[${i}].term missing`);
      if (!v || !VKINDS.includes(v.kind)) errs.push(`vocab[${i}].kind must be practice|review`);
      if (!v || typeof v.ok !== 'boolean') errs.push(`vocab[${i}].ok must be true|false`);
    });
  }
  return errs;
}

module.exports = { validateLesson, validateFeedback };
