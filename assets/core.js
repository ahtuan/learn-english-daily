/* Shared pure logic for the browser (window.Core) and Node scripts (module.exports). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const SKILLS = ['listening', 'reading', 'writing', 'speaking'];
  const DAY_MS = 86400000;

  // ---------- dates (date-only ISO strings, UTC arithmetic) ----------
  function parseIso(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }
  function toIso(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }
  function todayLocal(tz, now) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now || new Date());
  }
  function weekdayOf(iso) {
    const d = new Date(parseIso(iso)).getUTCDay();
    return d === 0 ? 7 : d;
  }
  function addDays(iso, n) {
    return toIso(parseIso(iso) + n * DAY_MS);
  }
  function daysBetween(a, b) {
    return Math.round((parseIso(b) - parseIso(a)) / DAY_MS);
  }

  // ---------- plan ----------
  function weakestSkill(levels) {
    let best = SKILLS[0];
    for (const s of SKILLS) if (levels[s] < levels[best]) best = s;
    return best;
  }
  function assessmentPlan(plan, iso, part, baseline) {
    return {
      kind: 'assessment', part, baseline,
      skills: plan.assessmentSkills[String(part)].slice(),
      id: `${iso}-assessment-${part}`,
    };
  }
  function planForDate(plan, iso, levels) {
    const o = plan.overrides && plan.overrides[iso];
    if (o) {
      if (o.kind === 'assessment') return assessmentPlan(plan, iso, o.part, !!o.baseline);
      if (o.kind === 'lesson') return { kind: 'lesson', skill: o.skill, id: `${iso}-${o.skill}` };
      return { kind: 'none' };
    }
    const wd = weekdayOf(iso);
    // Weekly review: one session on its day (plan.weeklyReview.day, 6 = Saturday) over the week's words and grammar.
    if (wd > 5) return plan.weeklyReview && plan.weeklyReview.day === wd ? { kind: 'review', id: `${iso}-review` } : { kind: 'none' };
    const offset = daysBetween(plan.cycleStart, iso);
    if (offset >= 0) {
      const week = (Math.floor(offset / 7) % plan.cycleWeeks) + 1;
      const part = plan.assessment.days[String(wd)];
      if (week === plan.assessment.week && part) return assessmentPlan(plan, iso, part, false);
    }
    let skill = plan.rotation[String(wd)];
    if (skill === 'weakest') skill = weakestSkill(levels);
    return { kind: 'lesson', skill, id: `${iso}-${skill}` };
  }

  // ---------- scoring ----------
  function normalizeAnswer(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/(\d),(?=\d{3}\b)/g, '$1')
      .replace(/[-–—/]/g, ' ')
      .replace(/[.,;:!?"'()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(a|an|the) /, '');
  }
  function normalizeTfng(s) {
    const n = normalizeAnswer(s);
    if (n === 'ng' || n === 'not given') return 'not given';
    if (n === 't') return 'true';
    if (n === 'f') return 'false';
    return n;
  }
  function isCorrect(question, given) {
    const accepted = Array.isArray(question.answer) ? question.answer : [question.answer];
    const norm = question.type === 'tfng' ? normalizeTfng : normalizeAnswer;
    const g = norm(given);
    if (!g) return false;
    return accepted.some((a) => norm(a) === g);
  }
  function scoreObjective(questions, responses) {
    const items = questions.map((q) => {
      const given = (responses && responses[q.id]) || '';
      return { id: q.id, given, correct: isCorrect(q, given), expected: q.answer };
    });
    return { correct: items.filter((i) => i.correct).length, total: items.length, items };
  }

  const BAND_TABLES = {
    listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
    reading: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]],
  };
  function rawToBand(correct, total, skill) {
    if (!total) return null;
    const raw = Math.round((correct / total) * 40);
    for (const [min, band] of BAND_TABLES[skill] || BAND_TABLES.reading) if (raw >= min) return band;
    return 2;
  }

  // ---------- levels ----------
  const roundHalf = (b) => Math.round(b * 2) / 2;
  const targetBand = (level) => Math.min(level + 0.5, 9);
  function bandToCefr(band) {
    if (band < 4) return 'A2';
    if (band <= 5) return 'B1';
    if (band <= 6.5) return 'B2';
    if (band <= 8) return 'C1';
    return 'C2';
  }
  function applyAssessment(levels, bands, baseline) {
    const out = Object.assign({}, levels);
    for (const s of Object.keys(bands)) {
      const b = roundHalf(bands[s]);
      const prev = levels[s];
      out[s] = baseline || prev == null ? b : Math.min(prev + 1, Math.max(prev - 1, b));
    }
    return out;
  }
  function maybeRaiseLevel(level, results) {
    if (results.length < 3) return level;
    const strong = (r) => (r.pct != null && r.pct >= 0.8) || (r.band != null && r.band >= level + 0.5);
    return results.slice(-3).every(strong) ? Math.min(level + 0.5, 9) : level;
  }

  // ---------- countdown timer (plain data, wall-clock based: survives reloads and background tabs) ----------
  const timerNew = (totalSec) => ({ totalSec, elapsedMs: 0, startedAt: null });
  const runMs = (t, now) => t.elapsedMs + (t.startedAt == null ? 0 : now - t.startedAt);
  const timerStart = (t, now) => (t.startedAt != null ? t : Object.assign({}, t, { startedAt: now }));
  const timerPause = (t, now) => (t.startedAt == null ? t : Object.assign({}, t, { elapsedMs: runMs(t, now), startedAt: null }));
  function timerRead(t, now) {
    const elapsedSec = Math.floor(runMs(t, now) / 1000);
    const leftSec = t.totalSec - elapsedSec;
    return { leftSec, elapsedSec, running: t.startedAt != null, over: leftSec < 0, started: runMs(t, now) > 0 || t.startedAt != null };
  }
  function formatClock(sec) {
    const a = Math.abs(sec);
    return `${sec < 0 ? '+' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
  }

  // ---------- vocabulary spaced repetition (Leitner boxes) ----------
  // Box 0 = just learned / just forgotten (review tomorrow). Each correct recall moves the card up
  // one box and waits longer; box 6 = mastered (no more reviews). A miss sends it back to box 0.
  const SRS_DAYS = [1, 3, 7, 14, 30, 60];
  const SRS_MASTERED = SRS_DAYS.length;
  function srsReplay(card) {
    let box = 0;
    let due = addDays(card.learnedOn, SRS_DAYS[0]);
    let lapses = 0;
    for (const r of card.reviews) {
      if (r.ok) box = Math.min(box + 1, SRS_MASTERED); else { box = 0; lapses++; }
      due = box >= SRS_MASTERED ? null : addDays(r.date, SRS_DAYS[box]);
    }
    return Object.assign({}, card, { box, due, lapses });
  }
  function srsNew(word, learnedOn, lessonId) {
    const card = { term: word.term, pos: word.pos || null, ipa: word.ipa || null, vi: word.vi, example: word.example, lessonId, learnedOn, reviews: [] };
    return srsReplay(card);
  }
  // review: { date, ok, lessonId }. A second review from the same lesson replaces the first.
  function srsRecord(card, review) {
    const reviews = card.reviews.filter((r) => r.lessonId !== review.lessonId).concat([review])
      .sort((a, b) => a.date.localeCompare(b.date));
    return srsReplay(Object.assign({}, card, { reviews }));
  }
  function srsDue(cards, date, limit) {
    return cards.filter((c) => c.due && c.due <= date)
      .sort((a, b) => a.due.localeCompare(b.due) || a.box - b.box || a.term.localeCompare(b.term))
      .slice(0, limit == null ? Infinity : limit);
  }
  function srsStats(cards, date) {
    return {
      total: cards.length,
      learning: cards.filter((c) => c.box <= 2).length,
      remembering: cards.filter((c) => c.box > 2 && c.box < SRS_MASTERED).length,
      mastered: cards.filter((c) => c.box >= SRS_MASTERED).length,
      due: cards.filter((c) => c.due && c.due <= date).length,
    };
  }

  // ---------- finding a word (or a form of it) in text ----------
  // Strip one common suffix so reluctant/reluctance, distraction/distracted, recommend/recommends match.
  const SUFFIX = /(ation|tion|sion|ment|ness|ance|ence|ity|ant|ent|ive|ous|ful|able|ible|ing|ed|es|al|ly|s|e|y)$/;
  function stem(word) {
    const w = word.toLowerCase();
    const s = w.replace(SUFFIX, '');
    return s.length >= 4 ? s : w;
  }
  function wordRegex(term, flags) {
    const parts = term.trim().split(/\s+/).map((w) => stem(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(`\\b${parts.join('[\\w\'-]*\\s+')}[\\w\'-]*`, flags);
  }
  const usesWord = (text, term) => wordRegex(term, 'i').test(text || '');
  // Hide the word (any form) in text: { text with ____, answers: the forms that were hidden } or null.
  function blankWord(text, term) {
    const answers = [];
    const out = String(text || '').replace(wordRegex(term, 'gi'), (m) => { if (!answers.includes(m)) answers.push(m); return '____'; });
    return answers.length ? { text: out, answers } : null;
  }

  // ---------- thinking in English ----------
  // 1 = bilingual instructions, 2 = English instructions and feedback, 3 = also English gist summaries.
  function languageStage(levels) {
    const v = Object.values(levels || {}).filter((x) => typeof x === 'number');
    const avg = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    return avg >= 7 ? 3 : avg >= 6.5 ? 2 : 1;
  }
  const countWords = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;
  const wpm = (text, seconds) => (seconds > 0 ? Math.round(countWords(text) / (seconds / 60)) : 0);
  const VI_LETTERS = /[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
  const hasVietnamese = (text) => VI_LETTERS.test(String(text || ''));
  const englishShare = (items) => (items && items.length ? items.filter((it) => !hasVietnamese(it.prompt)).length / items.length : null);

  return {
    usesWord, blankWord, languageStage, countWords, wpm, hasVietnamese, englishShare,
    SRS_DAYS, srsNew, srsRecord, srsDue, srsStats,
    timerNew, timerStart, timerPause, timerRead, formatClock,
    SKILLS, todayLocal, weekdayOf, addDays, daysBetween, weakestSkill, planForDate,
    normalizeAnswer, isCorrect, scoreObjective, rawToBand,
    targetBand, bandToCefr, applyAssessment, maybeRaiseLevel,
  };
});
