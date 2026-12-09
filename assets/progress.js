/* Progress page: current level per skill, band chart over assessments, stats, recent feedback. */
(function () {
  const C = window.Core;
  const P = window.PROGRESS;
  const LESSONS = window.LESSONS || [];
  const root = document.getElementById('progress');
  const SKILLS = C.SKILLS;
  const SKILL_VI = { listening: 'Nghe', reading: 'Đọc', writing: 'Viết', speaking: 'Nói' };
  const TODAY = C.todayLocal(window.PLAN.timezone);
  const SVGNS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v);
    }
    for (const k of kids.flat(Infinity)) if (k != null && k !== false) n.append(k);
    return n;
  }
  function svg(tag, attrs, text) {
    const n = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    if (text != null) n.textContent = text;
    return n;
  }
  const fmt = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const target = P.target || 8;

  // ---------- skill cards ----------
  function cards() {
    return el('div', { class: 'levels' }, SKILLS.map((s) => {
      const lv = P.levels[s];
      const pct = Math.max(0, Math.min(1, (lv - 4) / (target - 4)));
      return el('div', { class: 'level', 'data-skill': s },
        el('div', { class: 'lv-name', text: SKILL_VI[s] }),
        el('div', { class: 'lv-band' }, el('span', { class: 'big', text: lv.toFixed(1) }), el('span', { class: 'muted', text: ` ${C.bandToCefr(lv)}` })),
        el('div', { class: 'bar', role: 'img', 'aria-label': `${SKILL_VI[s]}: band ${lv} trên mục tiêu ${target}` }, el('span', { style: `width:${Math.round(pct * 100)}%` })),
        el('div', { class: 'muted small', text: lv >= target ? 'Đã đạt mục tiêu' : `Còn ${(target - lv).toFixed(1)} band tới ${target.toFixed(1)}` }));
    }));
  }

  // ---------- chart ----------
  function chart() {
    const A = P.assessments || [];
    if (!A.length) return el('p', { class: 'empty', text: 'Chưa có bài đánh giá — hãy làm 2 phần bài đánh giá đầu vào (Nghe + Đọc, Viết + Nói) trên trang Lịch học.' });
    const W = 760, H = 280, padL = 40, padR = 20, padT = 16, padB = 36;
    const y = (b) => padT + (9 - b) / 5 * (H - padT - padB);
    const x = (i) => A.length === 1 ? (padL + W - padR) / 2 : padL + i * (W - padL - padR) / (A.length - 1);
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Band theo từng lần đánh giá' });
    for (let b = 4; b <= 9; b += 1) {
      s.append(svg('line', { x1: padL, x2: W - padR, y1: y(b), y2: y(b), class: 'grid' }), svg('text', { x: padL - 10, y: y(b) + 4, class: 'axis', 'text-anchor': 'end' }, String(b)));
    }
    s.append(svg('line', { x1: padL, x2: W - padR, y1: y(target), y2: y(target), class: 'target' }),
      svg('text', { x: W - padR, y: y(target) - 6, class: 'axis', 'text-anchor': 'end' }, `Mục tiêu ${target.toFixed(1)}`));
    A.forEach((a, i) => s.append(svg('text', { x: x(i), y: H - 12, class: 'axis', 'text-anchor': 'middle' }, fmt(a.date))));
    for (const sk of SKILLS) {
      // Use levelsAfter so skills not assessed that day still carry a point.
      const pts = A.map((a, i) => [x(i), y((a.bands && a.bands[sk] != null) ? a.bands[sk] : (a.levelsAfter || {})[sk])]).filter(([, py]) => Number.isFinite(py));
      if (pts.length > 1) s.append(svg('polyline', { points: pts.map((p) => p.join(',')).join(' '), class: 'series', 'data-skill': sk }));
      pts.forEach(([px, py]) => s.append(svg('circle', { cx: px, cy: py, r: 4, class: 'dot', 'data-skill': sk })));
    }
    const legend = el('div', { class: 'legend' }, SKILLS.map((sk) => el('span', { class: 'chip', 'data-skill': sk, text: SKILL_VI[sk] })));
    return el('div', {}, s, legend);
  }

  // ---------- stats ----------
  function submittedDates() {
    const dates = new Set();
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('submitted:')) dates.add(k.slice(10, 20));
      }
    } catch (_) { /* storage off */ }
    for (const e of LESSONS) if (e.gradedAt) dates.add(e.date);
    return dates;
  }
  function streak(dates) {
    let d = TODAY;
    // Today still counts as "in progress": start from the last weekday if today isn't done yet.
    if (!dates.has(d)) d = C.addDays(d, -1);
    let n = 0;
    for (let i = 0; i < 400; i++, d = C.addDays(d, -1)) {
      if (C.weekdayOf(d) > 5) continue;
      if (!dates.has(d)) break;
      n++;
    }
    return n;
  }
  function stats() {
    const dates = submittedDates();
    const graded = LESSONS.filter((e) => e.gradedAt).length;
    return el('div', { class: 'stats' },
      el('div', {}, el('span', { class: 'big', text: String(streak(dates)) }), el('span', { class: 'muted', text: 'ngày học liên tiếp' })),
      el('div', {}, el('span', { class: 'big', text: String(dates.size) }), el('span', { class: 'muted', text: 'bài đã nộp' })),
      el('div', {}, el('span', { class: 'big', text: String(graded) }), el('span', { class: 'muted', text: 'bài đã chấm' })),
      el('div', {}, el('span', { class: 'big', text: String(LESSONS.length) }), el('span', { class: 'muted', text: 'bài đã có' })));
  }

  // ---------- tables ----------
  function assessmentsTable() {
    const A = (P.assessments || []).slice().reverse();
    if (!A.length) return null;
    const byId = Object.fromEntries(LESSONS.map((e) => [e.id, e]));
    return el('table', { class: 'atable' },
      el('thead', {}, el('tr', {}, el('th', { text: 'Ngày' }), el('th', { text: 'Bài' }), SKILLS.map((s) => el('th', { text: SKILL_VI[s] })))),
      el('tbody', {}, A.map((a) => el('tr', {},
        el('td', { text: fmt(a.date) + '/' + a.date.slice(0, 4) }),
        el('td', {}, byId[a.id] ? el('a', { href: byId[a.id].file, text: a.baseline ? 'Đầu vào' : 'Định kỳ' }) : el('span', { text: a.baseline ? 'Đầu vào' : 'Định kỳ' })),
        SKILLS.map((s) => el('td', { text: a.bands[s] != null ? a.bands[s].toFixed(1) : '—' }))))));
  }
  function recentFeedback() {
    const items = LESSONS.filter((e) => e.gradedAt).sort((a, b) => b.gradedAt.localeCompare(a.gradedAt)).slice(0, 5);
    if (!items.length) return el('p', { class: 'muted', text: 'Chưa có bài nào được chấm.' });
    const hist = P.history || [];
    return el('ul', { class: 'list' }, items.map((e) => {
      const h = hist.filter((x) => x.lessonId === e.id);
      const res = h.map((x) => x.band != null ? `band ${x.band}` : x.pct != null ? `${Math.round(x.pct * 100)}%` : '').filter(Boolean).join(' · ');
      return el('li', { class: 'recent' },
        el('span', { class: 'date', text: fmt(e.date) }),
        el('span', {}, el('span', { class: 'chip', 'data-skill': e.skill, text: e.skill === 'assessment' ? 'Đánh giá' : SKILL_VI[e.skill] })),
        el('span', {}, el('a', { class: 't', href: e.file, text: e.title })),
        el('span', { class: 'band', text: res }));
    }));
  }

  // ---------- vocabulary deck ----------
  function vocab() {
    const cards = (window.VOCAB && window.VOCAB.cards) || [];
    if (!cards.length) return el('p', { class: 'muted', text: 'Chưa có từ nào. Từ của mỗi bài vào danh sách ôn sau khi bài được chấm, rồi quay lại sau 1, 3, 7, 14, 30, 60 ngày.' });
    const st = C.srsStats(cards, TODAY);
    const soon = cards.filter((c) => c.due).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 12);
    return el('div', {},
      el('div', { class: 'stats' },
        el('div', {}, el('span', { class: 'big', text: String(st.total) }), el('span', { class: 'muted', text: 'từ đã học' })),
        el('div', {}, el('span', { class: 'big', text: String(st.learning) }), el('span', { class: 'muted', text: 'đang học (ôn ≤ 7 ngày)' })),
        el('div', {}, el('span', { class: 'big', text: String(st.remembering) }), el('span', { class: 'muted', text: 'đang nhớ (14–60 ngày)' })),
        el('div', {}, el('span', { class: 'big', text: String(st.mastered) }), el('span', { class: 'muted', text: 'đã thuộc' }))),
      soon.length ? el('table', { class: 'atable' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Từ' }), el('th', { text: 'Nghĩa' }), el('th', { text: 'Ôn lại' }), el('th', { text: 'Lần quên' }))),
        el('tbody', {}, soon.map((c) => el('tr', {},
          el('td', { text: c.term }), el('td', { text: c.vi }),
          el('td', { text: c.due <= TODAY ? 'hôm nay' : fmt(c.due) }), el('td', { text: String(c.lapses || 0) }))))) : null);
  }

  // ---------- thinking in English ----------
  // Speed of unprepared speaking and writing, and how much of the practice was English-only.
  function fluency() {
    const F = (P.fluency || []).slice();
    const STAGE = { 1: 'Song ngữ (hướng dẫn Việt + Anh)', 2: 'Hướng dẫn và nhận xét bằng tiếng Anh', 3: 'Tiếng Anh + tóm tắt ý chính bằng tiếng Anh' };
    const stage = el('p', { class: 'muted', text: `Giai đoạn ngôn ngữ hiện tại: ${STAGE[C.languageStage(P.levels)]}.` });
    if (!F.length) return el('div', {}, stage, el('p', { class: 'muted', text: 'Chưa có số liệu. Mỗi bài có 90 giây Think aloud và 5 phút viết tự do; sau khi chấm, tốc độ nói / viết hiện ở đây để thấy bạn nghĩ bằng tiếng Anh nhanh dần.' }));
    const last = (k) => { const x = F.filter((f) => f[k] != null); return x.length ? x[x.length - 1][k] : null; };
    const first = (k) => { const x = F.filter((f) => f[k] != null); return x.length ? x[0][k] : null; };
    const trend = (k) => { const a = first(k), b = last(k); return a != null && b != null && F.filter((f) => f[k] != null).length > 1 ? ` (${b - a >= 0 ? '+' : ''}${b - a} từ lần đầu)` : ''; };
    const recent = F.slice(-5).filter((f) => f.englishShare != null);
    const share = recent.length ? Math.round(100 * recent.reduce((a, f) => a + f.englishShare, 0) / recent.length) : null;
    const cell = (v, unit) => (v == null ? '—' : `${v}${unit || ''}`);
    return el('div', {}, stage,
      el('div', { class: 'stats' },
        el('div', {}, el('span', { class: 'big', text: cell(last('speakWpm')) }), el('span', { class: 'muted', text: `từ/phút khi nói${trend('speakWpm')}` })),
        el('div', {}, el('span', { class: 'big', text: cell(last('writeWpm')) }), el('span', { class: 'muted', text: `từ/phút khi viết tự do${trend('writeWpm')}` })),
        el('div', {}, el('span', { class: 'big', text: cell(last('writeWords')) }), el('span', { class: 'muted', text: 'từ trong 5 phút viết' })),
        el('div', {}, el('span', { class: 'big', text: cell(share, '%') }), el('span', { class: 'muted', text: 'bài luyện hoàn toàn bằng tiếng Anh (5 bài gần nhất)' }))),
      el('table', { class: 'atable' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Ngày' }), el('th', { text: 'Nói (từ/phút)' }), el('th', { text: 'Viết (từ/phút)' }), el('th', { text: 'Số từ viết' }), el('th', { text: 'Luyện bằng tiếng Anh' }))),
        el('tbody', {}, F.slice(-10).reverse().map((f) => el('tr', {},
          el('td', { text: fmt(f.date) }), el('td', { text: cell(f.speakWpm) }), el('td', { text: cell(f.writeWpm) }),
          el('td', { text: cell(f.writeWords) }), el('td', { text: f.englishShare == null ? '—' : `${Math.round(f.englishShare * 100)}%` }))))));
  }

  root.append(
    el('section', { class: 'today' }, el('div', {}, el('div', { class: 'when', text: `Mục tiêu: IELTS ${target.toFixed(1)} mỗi kỹ năng` }), el('h1', { text: 'Tiến độ' }))),
    cards(),
    el('h2', { class: 'sec', text: 'Band qua các lần đánh giá' }), chart(),
    stats(),
    el('h2', { class: 'sec', text: 'Từ vựng — lịch ôn' }), vocab(),
    el('h2', { class: 'sec', text: 'Thinking in English' }), fluency(),
    el('h2', { class: 'sec', text: 'Các lần đánh giá' }), assessmentsTable() || el('p', { class: 'muted', text: 'Chưa có.' }),
    el('h2', { class: 'sec', text: 'Nhận xét gần đây' }), recentFeedback());
})();
