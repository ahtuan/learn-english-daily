/* Home page: today card, week / month / list views, skill filter. */
(function () {
  const C = window.Core;
  const PLAN = window.PLAN;
  const LEVELS = (window.PROGRESS && window.PROGRESS.levels) || {};
  const LESSONS = window.LESSONS || [];
  const TODAY = C.todayLocal(PLAN.timezone);
  // On Sunday the calendar opens on the coming week (Saturday still shows this week's review).
  const HOME_D = C.weekdayOf(TODAY) === 7 ? C.addDays(TODAY, 1) : TODAY;

  const SKILL_VI = { listening: 'Nghe', reading: 'Đọc', writing: 'Viết', speaking: 'Nói', assessment: 'Đánh giá', review: 'Ôn tuần' };
  const DAY_VI = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  const STATUS_VI = { todo: 'Chưa làm', submitted: 'Đã nộp', graded: 'Đã chấm' };
  const FILTERS = ['all', 'listening', 'reading', 'writing', 'speaking', 'assessment', 'review'];
  const VIEWS = { week: 'Tuần', month: 'Tháng', list: 'Danh sách' };

  const byDate = {};
  for (const e of LESSONS) (byDate[e.date] = byDate[e.date] || []).push(e);

  // ---------- state in location.hash ----------
  function readState() {
    const p = new URLSearchParams(location.hash.slice(1));
    return {
      view: VIEWS[p.get('view')] ? p.get('view') : 'week',
      skill: FILTERS.includes(p.get('skill')) ? p.get('skill') : 'all',
      d: /^\d{4}-\d{2}-\d{2}$/.test(p.get('d') || '') ? p.get('d') : HOME_D,
    };
  }
  let state = readState();
  function setState(patch) {
    state = Object.assign({}, state, patch);
    const p = new URLSearchParams({ view: state.view, skill: state.skill });
    if (state.d !== HOME_D) p.set('d', state.d);
    history.replaceState(null, '', '#' + p.toString());
    render();
  }
  window.addEventListener('hashchange', () => { state = readState(); render(); });

  // ---------- helpers ----------
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat(Infinity)) if (k != null) n.append(k);
    return n;
  }
  const fmt = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const fmtFull = (iso) => `${DAY_VI[C.weekdayOf(iso)]}, ${fmt(iso)}/${iso.slice(0, 4)}`;
  const mondayOf = (iso) => C.addDays(iso, 1 - C.weekdayOf(iso));
  function statusOf(e) {
    if (e.gradedAt) return 'graded';
    try { if (localStorage.getItem('submitted:' + e.id)) return 'submitted'; } catch (_) { /* storage off */ }
    return 'todo';
  }
  const skillOf = (item) => item.skill;
  const matches = (item) => state.skill === 'all' || skillOf(item) === state.skill;

  // Items for a date: real entries, else the planned item (today or future only).
  function itemsFor(iso) {
    if (byDate[iso]) return byDate[iso];
    if (iso < TODAY) return [];
    const p = C.planForDate(PLAN, iso, LEVELS);
    if (p.kind === 'none') return [];
    return [{
      id: p.id, date: iso, planned: true, type: p.kind,
      skill: p.kind === 'assessment' ? 'assessment' : p.kind === 'review' ? 'review' : p.skill,
      title: p.kind === 'assessment' ? `Đánh giá phần ${p.part}${p.baseline ? ' (đầu vào)' : ''}: ${p.skills.map((s) => SKILL_VI[s]).join(' + ')}`
        : p.kind === 'review' ? 'Ôn lại cả tuần: từ vựng, ngữ pháp, lỗi hay gặp' : `Bài ${SKILL_VI[p.skill].toLowerCase()}`,
    }];
  }

  // ---------- today card ----------
  function renderToday() {
    const box = document.getElementById('today');
    box.replaceChildren();
    const wd = C.weekdayOf(TODAY);
    const reals = byDate[TODAY] || [];
    // Several posts today (e.g. both baseline parts): start with the first one not yet done.
    const real = reals.find((e) => statusOf(e) === 'todo') || reals[0];
    if (real) box.dataset.skill = real.skill; else box.removeAttribute('data-skill');
    const left = el('div', {}, el('div', { class: 'when', text: `Hôm nay · ${fmtFull(TODAY)}` }));
    if (real) {
      if (reals.length > 1) {
        left.append(el('div', { class: 'meta', text: `Hôm nay có ${reals.length} bài — làm lần lượt: ` },
          ...reals.map((e, i) => [i ? ', ' : '', el('a', { href: e.file, text: `phần ${e.part || i + 1}` }), ` (${STATUS_VI[statusOf(e)].toLowerCase()})`])));
      }
      left.append(
        el('h1', {}, el('a', { href: real.file, text: real.title })),
        el('div', { class: 'meta' },
          el('span', { class: 'chip', 'data-skill': real.skill, text: SKILL_VI[real.skill] }),
          el('span', { text: `Band ${real.band}` }),
          el('span', { text: `${real.minutes} phút` }),
          el('span', { class: 'badge-status', 'data-status': statusOf(real), text: STATUS_VI[statusOf(real)] })));
      box.append(left, el('a', { class: 'btn btn-primary', href: real.file, text: statusOf(real) === 'todo' ? 'Bắt đầu học' : 'Mở bài' }));
    } else if (C.planForDate(PLAN, TODAY, LEVELS).kind === 'none' && wd > 5) {
      left.append(el('h1', { text: 'Chủ nhật — nghỉ' }),
        el('div', { class: 'meta', text: 'Bài tiếp theo có lúc 05:00 sáng thứ Hai.' }));
      box.append(left);
    } else {
      const p = itemsFor(TODAY)[0];
      left.append(el('h1', { text: p ? p.title : 'Không có bài hôm nay' }),
        el('div', { class: 'meta', text: 'Bài hôm nay được tạo lúc 05:00 trên GitHub — chạy ./sync.sh để tải về máy.' }));
      box.append(left);
    }
  }

  // ---------- toolbar ----------
  function renderToolbar() {
    const tabs = document.getElementById('tabs');
    tabs.replaceChildren(...Object.entries(VIEWS).map(([k, label]) =>
      el('button', { type: 'button', 'aria-pressed': String(state.view === k), onclick: () => setState({ view: k }), text: label })));
    const filters = document.getElementById('filters');
    filters.replaceChildren(...FILTERS.map((k) =>
      el('button', { type: 'button', 'data-skill': k === 'all' ? null : k, 'aria-pressed': String(state.skill === k), onclick: () => setState({ skill: k }), text: k === 'all' ? 'Tất cả' : SKILL_VI[k] })));
    const nav = document.getElementById('nav-range');
    nav.replaceChildren();
    if (state.view === 'list') return;
    const step = (dir) => {
      if (state.view === 'week') return C.addDays(state.d, dir * 7);
      const [y, m] = state.d.split('-').map(Number);
      const nm = new Date(Date.UTC(y, m - 1 + dir, 1));
      return nm.toISOString().slice(0, 10);
    };
    let label;
    if (state.view === 'week') {
      const mon = mondayOf(state.d);
      label = `${fmt(mon)} – ${fmt(C.addDays(mon, 6))}/${C.addDays(mon, 6).slice(0, 4)}`;
    } else {
      label = `Tháng ${Number(state.d.slice(5, 7))}/${state.d.slice(0, 4)}`;
    }
    nav.append(
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Trước', onclick: () => setState({ d: step(-1) }), text: '‹' }),
      el('span', { class: 'label', text: label }),
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Sau', onclick: () => setState({ d: step(1) }), text: '›' }),
      el('button', { class: 'btn', type: 'button', onclick: () => setState({ d: HOME_D }), text: 'Hôm nay' }));
  }

  // ---------- views ----------
  function renderWeek(view) {
    const mon = mondayOf(state.d);
    const grid = el('div', { class: 'week' });
    for (let i = 0; i < 6; i++) {
      const iso = C.addDays(mon, i);
      const item = itemsFor(iso)[0];
      const tag = item && !item.planned ? 'a' : 'div';
      const cls = ['day', item && item.planned ? 'planned' : '', iso === TODAY ? 'is-today' : '', item && !matches(item) ? 'dimmed' : ''].join(' ');
      const day = el(tag, { class: cls, href: tag === 'a' ? item.file : null, 'data-skill': item ? item.skill : null },
        el('div', { class: 'dname', text: DAY_VI[i + 1] }),
        el('div', { class: 'ddate', text: fmt(iso) }));
      if (item) {
        day.append(el('div', { class: 'skillname', text: SKILL_VI[item.skill] }), el('div', { class: 'title', text: item.title }));
        if (!item.planned) day.append(el('span', { class: 'badge-status', 'data-status': statusOf(item), text: STATUS_VI[statusOf(item)] }));
      } else {
        day.append(el('div', { class: 'title muted', text: iso < TODAY ? 'Không có bài' : '' }));
      }
      grid.append(day);
    }
    grid.append(el('div', { class: 'day weekend' }, el('div', { class: 'dname', text: 'CN' }), el('div', { class: 'title', text: 'Nghỉ' })));
    view.append(grid);
  }

  function renderMonth(view) {
    const first = state.d.slice(0, 8) + '01';
    const start = mondayOf(first);
    const month = state.d.slice(0, 7);
    const grid = el('div', { class: 'month' });
    for (let i = 1; i <= 7; i++) grid.append(el('div', { class: 'head', text: DAY_VI[i] }));
    let iso = start;
    do {
      for (let i = 0; i < 7; i++, iso = C.addDays(iso, 1)) {
        const cell = el('div', { class: ['cell', iso.slice(0, 7) !== month ? 'out' : '', iso === TODAY ? 'is-today' : ''].join(' ') },
          el('span', { class: 'n', text: String(Number(iso.slice(8))) }));
        for (const item of itemsFor(iso).filter(matches)) {
          cell.append(item.planned
            ? el('span', { class: 'item planned', 'data-skill': item.skill, text: SKILL_VI[item.skill] })
            : el('a', { class: 'item', href: item.file, 'data-skill': item.skill, title: item.title, text: `${SKILL_VI[item.skill]} · ${STATUS_VI[statusOf(item)]}` }));
        }
        grid.append(cell);
      }
    } while (iso.slice(0, 7) === month);
    view.append(grid);
  }

  function renderList(view) {
    const items = LESSONS.filter(matches).slice().sort((a, b) => b.date.localeCompare(a.date));
    if (!items.length) {
      view.append(el('p', { class: 'empty', text: LESSONS.length ? 'Không có bài nào cho kỹ năng này.' : 'Chưa có bài nào. Bài đầu tiên là bài đánh giá đầu vào.' }));
      return;
    }
    view.append(el('ul', { class: 'list' }, items.map((e) => el('li', {},
      el('span', { class: 'date', text: fmtFull(e.date) }),
      el('span', {}, el('span', { class: 'chip', 'data-skill': e.skill, text: SKILL_VI[e.skill] })),
      el('span', {}, el('a', { class: 't', href: e.file, text: e.title }), el('span', { class: 'sum', text: e.summary || '' })),
      el('span', { class: 'band', text: `Band ${e.band} · ${e.minutes}′` }),
      el('span', { class: 'badge-status', 'data-status': statusOf(e), text: STATUS_VI[statusOf(e)] })))));
  }

  function render() {
    renderToday();
    renderToolbar();
    const view = document.getElementById('view');
    view.replaceChildren();
    ({ week: renderWeek, month: renderMonth, list: renderList })[state.view](view);
  }

  render();
  if (window.Submit && window.Submit.mountFolderPill) window.Submit.mountFolderPill(document.getElementById('folder-slot'));

  // Today's lesson is due but not on this computer yet: ask for ./sync.sh.
  const due = C.planForDate(PLAN, TODAY, LEVELS);
  if (due.kind !== 'none' && !byDate[TODAY] && window.Submit && window.Submit.showSyncDialog) {
    const hm = new Intl.DateTimeFormat('en-GB', { timeZone: PLAN.timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    const early = hm < '05:15';
    window.Submit.showSyncDialog({
      title: 'Chưa có bài hôm nay trên máy',
      lead: early
        ? `Bây giờ là ${hm}. Agent tạo bài lúc khoảng 05:00–05:15 — nếu chạy sync mà vẫn chưa có bài, đợi thêm vài phút rồi chạy lại.`
        : 'Bài hôm nay đã được tạo trên GitHub. Chạy sync để tải bài (và nhận xét bài cũ) về máy:',
    });
  }
})();
