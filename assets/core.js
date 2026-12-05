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
    if (wd > 5) return { kind: 'none' };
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

  return { SKILLS, todayLocal, weekdayOf, addDays, daysBetween, weakestSkill, planForDate };
});
