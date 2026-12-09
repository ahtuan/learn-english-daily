/* Lesson page: renders window.LESSON, scores objective questions, keeps drafts, submits answers. */
(function () {
  const C = window.Core;
  const L = window.LESSON;
  const root = document.getElementById('lesson');
  if (!L || !root) return;
  // Lesson pages rendered before the theme switch existed don't load theme.js in <head>.
  if (!window.Theme) document.head.append(Object.assign(document.createElement('script'), { src: '../assets/theme.js' }));

  const SKILL_VI = { listening: 'Nghe', reading: 'Đọc', writing: 'Viết', speaking: 'Nói', review: 'Ôn tuần' };
  const LEVEL_VI = { easy: 'Dễ', medium: 'Vừa', hard: 'Khó' };
  const DAY_VI = ['', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
  const DRAFT_KEY = 'draft:' + L.id;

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
    for (const k of kids.flat(Infinity)) if (k != null && k !== false) n.append(k);
    return n;
  }
  const countWords = (t) => (t || '').trim().split(/\s+/).filter(Boolean).length;
  const clipName = (qid, n) => `${qid}-${n}.webm`;
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const storage = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* full or disabled */ } },
  };

  // ---------- draft state ----------
  const state = Object.assign({
    responses: {},      // qid -> string (questions and vocab practice/review items)
    vocabChecked: {},   // vocab item id -> true once checked
    firstTry: {},       // vocab item id -> what was typed the first time it was checked (graded on this)
    objective: {},      // skill -> scoreObjective result + band
    selfReported: {},   // skill -> number correct
    writing: {},        // section index -> text
    speaking: {},       // qid -> { transcript, durationSec }
    timeSpentSec: 0,
  }, storage.get(DRAFT_KEY) || {});
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => storage.set(DRAFT_KEY, state), 500);
  }
  window.addEventListener('beforeunload', () => { clearTimeout(saveTimer); storage.set(DRAFT_KEY, state); });
  setInterval(() => { if (document.visibilityState === 'visible') { state.timeSpentSec += 10; save(); } }, 10000);

  // ---------- morning / evening ----------
  // Long lessons come in two sittings (L.sessions = { morning, evening } minutes): words, grammar and
  // practice in the morning; the skill work, free writing and the end-of-day recall in the evening.
  // One submission, at the end of the evening.
  const SESSION_VI = { morning: 'Buổi sáng', evening: 'Buổi tối' };
  const hourNow = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hour12: false }).format(new Date()));
  let curSession = L.sessions ? (state.session || (hourNow < 14 ? 'morning' : 'evening')) : null;

  // ---------- sticky study clock ----------
  // One countdown per sitting (the session's minutes, or L.minutes), stored per lesson so a reload or a
  // trip to a TED tab does not lose it. Running section timers (writing, Part 2) show beside it.
  const timerKey = () => 'timer:' + L.id + (curSession ? ':' + curSession : '');
  const totalMin = () => (curSession ? L.sessions[curSession] : L.minutes);
  const BASE_TITLE = document.title;
  const sectionClocks = new Set(); // { label, left: number|null }
  let lessonTimer = storage.get(timerKey()) || C.timerNew(totalMin() * 60);
  const clock = (() => {
    const label = el('span', { class: 'sb-label' });
    const out = el('span', { class: 'sb-clock' });
    const extra = el('span', { class: 'sb-extra' });
    const toggle = el('button', { class: 'btn btn-primary sb-toggle', type: 'button' });
    const reset = el('button', { class: 'btn sb-reset', type: 'button', text: 'Đặt lại' });
    const fill = el('span');
    const bar = el('div', { class: 'studybar', role: 'timer', 'aria-label': 'Đồng hồ làm bài' },
      el('div', { class: 'sb-inner' }, label, out, extra, el('span', { class: 'sb-spacer' }), reset, toggle),
      el('div', { class: 'sb-progress' }, fill));
    function set(t) { lessonTimer = t; storage.set(timerKey(), t); tick(); }
    function tick() {
      const r = C.timerRead(lessonTimer, Date.now());
      out.textContent = C.formatClock(r.leftSec);
      bar.dataset.state = r.over ? 'over' : !r.running ? (r.started ? 'paused' : 'idle') : r.leftSec <= 300 ? 'low' : 'running';
      label.textContent = r.over ? 'Quá giờ' : r.running ? 'Còn lại' : r.started ? 'Tạm dừng' : 'Thời gian làm bài';
      toggle.textContent = r.running ? 'Tạm dừng' : r.started ? 'Tiếp tục' : 'Bắt đầu tính giờ';
      reset.hidden = !r.started;
      fill.style.width = `${Math.min(100, (r.elapsedSec / lessonTimer.totalSec) * 100)}%`;
      const active = [...sectionClocks].filter((c) => c.left != null);
      extra.replaceChildren(...active.map((c) => el('span', { class: 'sb-sub', 'data-over': String(c.left <= 0) },
        el('span', { class: 'muted', text: c.label }), ` ${C.formatClock(Math.max(0, c.left))}`)));
      document.title = r.running ? `${C.formatClock(r.leftSec)} · ${BASE_TITLE}` : BASE_TITLE;
    }
    toggle.addEventListener('click', () => {
      const now = Date.now();
      set(C.timerRead(lessonTimer, now).running ? C.timerPause(lessonTimer, now) : C.timerStart(lessonTimer, now));
    });
    reset.addEventListener('click', () => {
      if (confirm(`Đặt lại đồng hồ về ${totalMin()} phút?`)) set(C.timerNew(totalMin() * 60));
    });
    tick();
    setInterval(tick, 500);
    return {
      bar, tick,
      start() { if (!C.timerRead(lessonTimer, Date.now()).running) set(C.timerStart(lessonTimer, Date.now())); },
      pause() { set(C.timerPause(lessonTimer, Date.now())); },
      track(label) { const c = { label, left: null }; sectionClocks.add(c); return c; },
      // switching sitting: pause this one's clock, load the other's
      swap() { if (C.timerRead(lessonTimer, Date.now()).running) storage.set(timerKey.prev, C.timerPause(lessonTimer, Date.now())); lessonTimer = storage.get(timerKey()) || C.timerNew(totalMin() * 60); tick(); },
    };
  })();

  // ---------- TTS ----------
  function speak(text) {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices();
    const v = voices.find((x) => x.lang === 'en-GB') || voices.find((x) => x.lang === 'en-US') || voices.find((x) => /^en/.test(x.lang));
    if (v) u.voice = v;
    u.lang = v ? v.lang : 'en-GB';
    u.rate = 0.9;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
  if ('speechSynthesis' in window) speechSynthesis.getVoices();

  // ---------- header ----------
  function renderHeader() {
    const skills = L.sections.map((s) => s.skill);
    const wd = C.weekdayOf(L.date);
    return el('header', { class: 'lesson-head' },
      el('div', { class: 'when', text: `${DAY_VI[wd]}, ${L.date.slice(8)}/${L.date.slice(5, 7)}/${L.date.slice(0, 4)}${L.type === 'assessment' ? ` · Bài đánh giá phần ${L.part}` : ''}` }),
      el('h1', { text: L.title }),
      el('div', { class: 'meta' },
        L.type === 'assessment' ? el('span', { class: 'chip', 'data-skill': 'assessment', text: 'Đánh giá' }) : null,
        L.type === 'review' ? el('span', { class: 'chip', 'data-skill': 'review', text: 'Ôn tuần' }) : null,
        skills.map((s) => el('span', { class: 'chip', 'data-skill': s, text: SKILL_VI[s] })),
        el('span', { text: `Band mục tiêu ${L.band} (${L.cefr})` }),
        el('span', { text: L.sessions ? `${L.minutes} phút: sáng ${L.sessions.morning}′ + tối ${L.sessions.evening}′` : `${L.minutes} phút` }),
        el('span', { id: 'folder-slot' })),
      el('p', { class: 'focus', text: L.focus }));
  }

  // ---------- feedback ----------
  // The box at the top holds only the overall summary. Everything else is shown where the work was
  // done: each part leaves an empty slot (fbSlot) that renderFeedback fills once feedback loads.
  const feedbackBox = el('section', { class: 'feedback', id: 'feedback', hidden: true });
  const fbSlots = new Map(); // key -> [node]
  function fbSlot(key) {
    const n = el('div', { class: 'fb-inline', hidden: true, 'data-fb': key });
    fbSlots.set(key, [...(fbSlots.get(key) || []), n]);
    return n;
  }
  const fill = (key, ...kids) => {
    const k = kids.flat(Infinity).filter(Boolean);
    if (!k.length) return;
    for (const n of fbSlots.get(key) || []) { n.replaceChildren(...k.map((x) => (fbSlots.get(key).length > 1 ? x.cloneNode(true) : x))); n.hidden = false; }
  };
  const fbHead = (text) => el('p', { class: 'fb-label', text });
  const corrList = (list, a, b) => el('ul', { class: 'corrections' }, list.map((c) =>
    el('li', {}, el('del', { text: c[a] }), el('ins', { text: c[b] }), c.why ? el('span', { class: 'why', text: c.why }) : null)));
  // { ok, comment, better } for one written answer (or one word); better may hold one sentence per line
  const verdict = (x, title) => el('div', { class: 'fb-verdict', 'data-ok': x.ok == null ? null : String(x.ok) },
    el('strong', { text: `${x.ok === true ? '✓' : x.ok === false ? '✗' : '•'} ${title || (x.ok === false ? 'Cần sửa' : 'Agent nhận xét')}` }),
    x.comment ? el('span', { class: 'why', text: ` ${x.comment}` }) : null,
    x.better ? el('div', { class: 'fb-better' }, el('span', { class: 'muted small', text: 'Câu tốt hơn:' }),
      String(x.better).split('\n').filter((s) => s.trim()).map((s) => el('p', {}, sayBtn(s, 'Nghe câu sửa'), el('em', { text: s })))) : null);
  function renderFeedback(fb) {
    feedbackBox.hidden = false;
    feedbackBox.replaceChildren(el('h2', { text: 'Nhận xét chung' }));
    if (fb.overall) feedbackBox.append(el('p', { class: 'fb-overall', text: fb.overall.summaryEn || fb.overall.summaryVi }),
      fb.overall.summaryEn && fb.overall.summaryVi ? el('p', { class: 'muted', text: fb.overall.summaryVi }) : null,
      fb.overall.nextFocus ? el('p', { class: 'muted', text: `Tập trung tiếp theo: ${fb.overall.nextFocus}` }) : null);
    const bands = fb.sections.filter((s) => s.band != null || s.pct != null);
    if (bands.length) feedbackBox.append(el('p', { class: 'fb-bands' }, bands.map((s) => el('span', {},
      el('span', { class: 'chip', 'data-skill': s.skill, text: SKILL_VI[s.skill] }),
      s.band != null ? el('span', { class: 'fb-band', text: `Band ${s.band}` }) : null,
      s.pct != null ? el('span', { class: 'muted', text: ` ${Math.round(s.pct * 100)}% đúng` }) : null))));
    feedbackBox.append(el('p', { class: 'muted small', text: L.sessions
      ? 'Nhận xét chi tiết nằm ngay dưới từng phần: buổi sáng có ôn từ, think aloud, câu đặt với từ mới và luyện dùng từ; buổi tối có bài kỹ năng, viết tự do và phần nhớ lại.'
      : 'Nhận xét chi tiết nằm ngay dưới từng phần của bài.' }));

    // skill work: band, criteria, corrections, rewrite
    fb.sections.forEach((s, idx) => {
      fill(`section:${idx}`, fbHead('Agent chấm'),
        el('h3', {}, s.band != null ? el('span', { class: 'fb-band', text: `Band ${s.band}` }) : null,
          s.pct != null ? el('span', { class: 'muted', text: ` ${Math.round(s.pct * 100)}% đúng` }) : null),
        s.criteria ? el('dl', { class: 'criteria' }, Object.entries(s.criteria).map(([k, v]) => [el('dt', { text: k }), el('dd', { text: String(v) })])) : null,
        s.summary ? el('p', { text: s.summary }) : null,
        s.corrections && s.corrections.length ? [el('h4', { text: 'Sửa lỗi' }), corrList(s.corrections, 'original', 'better')] : null,
        s.vocabUpgrades && s.vocabUpgrades.length ? [el('h4', { text: 'Nâng cấp từ vựng' }), el('ul', { class: 'upgrades' }, s.vocabUpgrades.map((u) =>
          el('li', {}, el('span', { text: u.from }), el('span', { class: 'arrow', 'aria-hidden': 'true', text: '›' }), el('strong', { text: u.to }))))] : null,
        s.rewrite ? el('details', {}, el('summary', { text: 'Bài viết lại từ bài của bạn' }), el('div', { class: 'rewrite', text: s.rewrite })) : null);
    });

    // every written answer, under the item itself (fb.items, keyed by item id)
    for (const [id, x] of Object.entries(fb.items || {})) if (x) fill(`item:${id}`, verdict(x));

    // per-word results, under the block they came from
    const words = (kind, title) => {
      const list = (fb.vocab || []).filter((v) => v.kind === kind || (kind === 'practice' && v.kind === 'use'));
      if (!list.length) return;
      fill(`words:${kind}`, fbHead(title), el('ul', { class: 'fb-vocab' }, list.map((v) => el('li', { 'data-ok': String(v.ok) },
        el('strong', { text: `${v.ok ? '✓' : '✗'} ${v.term}` }),
        v.comment ? el('span', { class: 'why', text: v.comment }) : null,
        // with per-item feedback the corrected sentences are already under each answer
        v.better && !fb.items ? el('span', { class: 'why' }, 'Câu tốt hơn: ', el('em', { text: v.better })) : null))));
    };
    words('review', 'Kết quả ôn từ cũ');
    words('practice', 'Kết quả từng từ mới');

    const fl = fb.fluency || {};
    if (fl.thinkAloud) fill('thinkAloud', fbHead('Agent nhận xét'),
      fl.thinkAloud.wpm != null ? el('p', { class: 'muted', text: `${fl.thinkAloud.wpm} từ/phút` }) : null,
      el('p', { text: fl.thinkAloud.comment }),
      fl.thinkAloud.errors && fl.thinkAloud.errors.length ? corrList(fl.thinkAloud.errors, 'wrong', 'right') : null,
      fl.thinkAloud.better ? verdict({ better: fl.thinkAloud.better }, 'Nói lại tự nhiên hơn') : null);
    if (fl.freeWrite) fill('freeWrite', fbHead('Agent nhận xét'),
      el('p', { class: 'muted', text: [fl.freeWrite.wpm != null ? `${fl.freeWrite.wpm} từ/phút` : null, fl.freeWrite.wordCount != null ? `${fl.freeWrite.wordCount} từ` : null].filter(Boolean).join(' · ') }),
      el('p', { text: fl.freeWrite.comment }),
      fl.freeWrite.errors && fl.freeWrite.errors.length ? corrList(fl.freeWrite.errors, 'wrong', 'right') : null);
  }
  function loadFeedback() {
    const s = document.createElement('script');
    s.src = `../data/feedback/${L.id}.js`;
    s.onload = () => { const fb = window.FEEDBACK && window.FEEDBACK[L.id]; if (fb) renderFeedback(fb); };
    s.onerror = () => {
      if (storage.get('submitted:' + L.id) || localStorage.getItem('submitted:' + L.id)) {
        feedbackBox.hidden = false;
        feedbackBox.replaceChildren(el('p', { class: 'muted', text: 'Đã nộp — chưa chấm. Nhận xét sẽ có sau lần chạy 05:00 kế tiếp (nhớ chạy ./sync.sh).' }));
      }
    };
    document.head.append(s);
  }
  const hasFeedback = () => !!(window.FEEDBACK && window.FEEDBACK[L.id]);

  // ---------- shared blocks ----------
  const sayBtn = (text, label) => el('button', { class: 'say', type: 'button', 'aria-label': label, title: label, onclick: () => speak(text), text: '🔊' });
  // Vietnamese glosses: shown faint under the English, or hidden. One preference for every lesson.
  const VI_KEY = 'showVi';
  const viPref = () => { try { return localStorage.getItem(VI_KEY) !== 'off'; } catch (_) { return true; } };
  const vn = (text, cls) => (text ? el('span', { class: `vn ${cls || ''}`.trim(), text }) : null);
  // examples / collocations are "English" or { en, vi }
  const enOf = (x) => (typeof x === 'string' ? x : x.en);
  const viOf = (x) => (typeof x === 'string' ? null : x.vi);
  const exItem = (x, label) => el('li', { class: 'ex' }, sayBtn(enOf(x), label), enOf(x), vn(viOf(x), 'ex-vi'));
  const useId = (term) => `ws-${term.replace(/\W+/g, '-')}`;
  function renderWord(v) {
    const examples = [{ en: v.example, vi: v.exampleVi }, ...(v.examples || [])];
    const extras = [];
    if (v.collocations && v.collocations.length) extras.push(el('div', { class: 'wf-row' }, el('span', { class: 'wf-label', text: 'Đi với' }),
      el('ul', { class: 'wf-list' }, v.collocations.map((c) => el('li', {}, el('span', { class: 'colloc', text: enOf(c) }), ' ', vn(viOf(c)))))));
    if (v.family && v.family.length) extras.push(el('div', { class: 'wf-row' }, el('span', { class: 'wf-label', text: 'Họ từ' }),
      el('span', { class: 'wf-items' }, v.family.map((f) => el('span', { class: 'family' }, el('strong', { text: f.term }), f.pos ? el('span', { class: 'pos', text: ` ${f.pos}` }) : null, ' ', vn(f.vi))))));
    for (const [key, label] of [['phrasal', 'Cụm động từ'], ['idioms', 'Thành ngữ']]) {
      if (!v[key] || !v[key].length) continue;
      extras.push(el('div', { class: 'wf-row' }, el('span', { class: 'wf-label', text: label }),
        el('ul', { class: 'wf-list' }, v[key].map((x) => el('li', {}, el('strong', { text: x.term }), ' ', vn(x.vi),
          x.example ? el('span', { class: 'ex' }, sayBtn(x.example, 'Nghe câu ví dụ'), x.example, vn(x.exampleVi, 'ex-vi')) : null)))));
    }
    const pat = v.pattern ? el('div', { class: 'pattern' },
      el('p', { class: 'pattern-form' }, el('span', { class: 'wf-label', text: 'Mẫu câu' }), ' ', v.pattern.form),
      v.pattern.vi ? el('p', { class: 'small' }, vn(v.pattern.vi)) : null,
      v.pattern.examples && v.pattern.examples.length ? el('ul', { class: 'word-ex' }, v.pattern.examples.map((x) => exItem(x, 'Nghe câu mẫu'))) : null) : null;
    // Use it straight away: a few sentences of the learner's own under every word (graded by the agent).
    const id = useId(v.term);
    const ta = el('textarea', { class: 'vsentence word-use-input', rows: 3, spellcheck: 'false', 'aria-label': `Đặt câu với ${v.term}`,
      placeholder: `Viết 1–3 câu của bạn có dùng "${v.term}"${v.pattern ? ` theo mẫu ${v.pattern.form}` : ''}. Mỗi câu một dòng.` });
    ta.value = state.responses[id] || '';
    const tip = el('p', { class: 'vtip muted small', 'aria-live': 'polite' });
    const upd = () => { state.responses[id] = ta.value; save(); tip.textContent = usedTip(ta.value, v.term, 'Đã dùng từ này — agent sẽ chấm và sửa câu cho bạn.'); };
    ta.addEventListener('input', upd); upd();
    const use = el('div', { class: 'word-use' }, el('p', { class: 'wf-label', text: 'Dùng ngay: đặt câu của bạn' }), ta, tip, fbSlot(`item:${id}`));
    return el('li', { class: 'word' },
      el('div', { class: 'word-head' }, sayBtn(v.term, `Nghe phát âm ${v.term}`),
        el('strong', { class: 'word-term', text: v.term }),
        v.ipa ? el('span', { class: 'ipa', text: v.ipa }) : null, v.pos ? el('span', { class: 'pos', text: v.pos }) : null,
        v.def ? el('span', { class: 'word-def', text: v.def }) : null,
        vn(v.vi, 'vi')),
      pat,
      el('ul', { class: 'word-ex' }, examples.map((x) => exItem(x, 'Nghe câu ví dụ'))),
      extras,
      v.note ? el('p', { class: 'word-note', text: v.note }) : null,
      use);
  }
  function renderVocab(vocab) {
    if (!vocab || !vocab.length) return null;
    const box = el('div', { class: 'vocab' });
    const btn = el('button', { class: 'btn btn-quiet vi-toggle', type: 'button' });
    const sync = () => {
      const on = viPref();
      box.dataset.vi = on ? 'on' : 'off';
      btn.textContent = on ? 'Ẩn tiếng Việt' : 'Hiện tiếng Việt';
      btn.setAttribute('aria-pressed', String(!on));
    };
    btn.addEventListener('click', () => { try { localStorage.setItem(VI_KEY, viPref() ? 'off' : 'on'); } catch (_) {} document.querySelectorAll('.vocab').forEach((b) => b.dispatchEvent(new Event('vi-sync'))); });
    box.addEventListener('vi-sync', sync);
    box.append(el('h3', {}, `Từ vựng (${vocab.length} từ)`, btn),
      el('p', { class: 'muted small', text: 'Đọc tiếng Anh trước: định nghĩa tiếng Anh, mẫu câu, ví dụ. Chỉ nhìn tiếng Việt để kiểm tra khi chưa chắc. Học xong từ nào thì viết ngay vài câu của bạn bên dưới từ đó.' }),
      el('ol', { class: 'words' }, vocab.map(renderWord)));
    sync();
    return box;
  }

  // ---------- vocab practice (new words) and review (older words) ----------
  const TYPE_VI = { recall: 'Nhớ lại', define: 'Định nghĩa', cloze: 'Điền từ', wordform: 'Dạng từ', respond: 'Phản xạ',
    paraphrase: 'Nói cách khác', translate: 'Dịch câu', sentence: 'Tự đặt câu' };
  const MODELLED = ['respond', 'paraphrase', 'translate'];
  const usedTip = (text, term, okMsg) => (!text.trim() ? '' : C.usesWord(text, term) ? okMsg : `Chưa thấy "${term}" (hoặc dạng của nó) trong câu.`);
  function renderVocabItem(item, n) {
    const cur = state.responses[item.id] || '';
    const result = el('div', { class: 'result', hidden: true });
    const li = el('li', { class: 'question vitem', 'data-qid': item.id, 'data-type': item.type },
      el('p', { class: 'prompt' }, el('span', { class: 'qn', text: `${n}.` }),
        el('span', {}, el('span', { class: 'vtype', text: TYPE_VI[item.type] }),
          item.grammar ? el('span', { class: 'vtype vgrammar', text: item.grammar }) : null, ' ', item.prompt,
          item.hint ? el('span', { class: 'muted', text: ` (${item.hint})` }) : null)));
    if (item.type === 'sentence' || MODELLED.includes(item.type)) {
      const tr = MODELLED.includes(item.type);
      const ta = el('textarea', { class: 'vsentence', rows: 2, spellcheck: 'false', 'aria-label': `Câu ${n}`,
        placeholder: tr ? `Viết câu tiếng Anh, dùng "${item.term}"…` : `Câu của bạn có dùng "${item.term}"…` });
      ta.value = cur;
      const tip = el('p', { class: 'vtip muted small', 'aria-live': 'polite' });
      const upd = () => {
        state.responses[item.id] = ta.value; save();
        tip.textContent = usedTip(ta.value, item.term, tr ? 'Có dùng từ. Viết xong thì so với câu mẫu.' : 'Đã dùng từ này — agent sẽ chấm xem dùng đúng chưa.');
      };
      ta.addEventListener('input', upd);
      upd();
      li.append(ta, tip);
      if (tr) {
        const models = Array.isArray(item.model) ? item.model : [item.model];
        const reveal = () => {
          if (state.firstTry[item.id] == null) state.firstTry[item.id] = state.responses[item.id] || '';
          state.vocabChecked[item.id] = true; save();
          result.hidden = false;
          result.replaceChildren(el('span', { class: 'muted small', text: 'Câu mẫu: ' }),
            ...models.map((m) => el('span', { class: 'ex' }, sayBtn(m, 'Nghe câu mẫu'), m)),
            el('span', { class: 'muted small', text: 'Tự so với câu mẫu: câu của bạn đã đúng mẫu câu và dạng từ chưa? Bạn có thể sửa lại, nhưng agent chấm câu viết lần đầu.' }));
          btn.disabled = true;
        };
        const btn = el('button', { class: 'btn', type: 'button', text: 'So với câu mẫu', onclick: () => { if ((state.responses[item.id] || '').trim() || confirm('Bạn chưa viết gì. Vẫn xem câu mẫu?')) reveal(); } });
        li.append(el('div', { class: 'vrow' }, btn), result);
        if (state.vocabChecked[item.id]) setTimeout(reveal, 0);
      }
      li.append(fbSlot(`item:${item.id}`));
      return li;
    }
    const input = el('input', { type: 'text', class: 'completion', 'aria-label': `Câu ${n}`, value: cur, autocomplete: 'off', spellcheck: 'false',
      oninput: (e) => { state.responses[item.id] = e.target.value; save(); } });
    // Graded on the first check. A miss shows the answer and asks for it to be typed again:
    // writing the right form once, straight after the mistake, is what fixes spelling and word form.
    const show = () => {
      const given = state.responses[item.id] || '';
      if (state.firstTry[item.id] == null) state.firstTry[item.id] = given;
      const first = C.isCorrect({ type: 'completion', answer: item.answer }, state.firstTry[item.id]);
      const now = C.isCorrect({ type: 'completion', answer: item.answer }, given);
      const ans = Array.isArray(item.answer) ? item.answer[0] : item.answer;
      li.dataset.correct = String(first || now);
      result.hidden = false;
      result.replaceChildren(el('strong', { text: first ? '✓ Đúng' : now ? `✓ Đã sửa: ${ans}` : `✗ Đáp án: ${ans} — gõ lại cho đúng rồi bấm Kiểm tra` }),
        ...(item.why && !first ? [el('span', { class: 'muted small', text: ` ${item.why}` })] : []));
      state.vocabChecked[item.id] = true; save();
      if (!first && !now) { input.select(); }
    };
    li.append(el('div', { class: 'vrow' }, input, el('button', { class: 'btn', type: 'button', text: 'Kiểm tra', onclick: show })), result);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); show(); } });
    if (state.vocabChecked[item.id]) setTimeout(show, 0);
    li.append(fbSlot(`item:${item.id}`));
    return li;
  }
  function renderVocabItems(items, title, lead, slotKey) {
    if (!items || !items.length) return null;
    return el('div', { class: 'vpractice' }, title ? el('h3', { text: title }) : null, lead ? el('p', { class: 'muted small', text: lead }) : null,
      el('ol', { class: 'qlist' }, items.map((it, i) => renderVocabItem(it, i + 1))), slotKey ? fbSlot(slotKey) : null);
  }
  // End-of-lesson recall, built from the lesson's own words: the same patterns, asked again
  // after the skill work, with nothing on screen to copy from.
  function recapItems() {
    if (L.type === 'assessment') return [];
    return L.sections.flatMap((sec) => sec.vocab || []).map((v) => {
      const source = (v.pattern && v.pattern.examples && v.pattern.examples[0] && enOf(v.pattern.examples[0])) || v.example;
      const b = C.blankWord(source, v.term) || (v.pattern && C.blankWord(v.pattern.form, v.term));
      return b && { id: `rc-${v.term.replace(/\W+/g, '-')}`, term: v.term, type: 'recall', prompt: b.text, answer: b.answers, hint: v.vi };
    }).filter(Boolean);
  }
  function renderRecap() {
    const items = recapItems();
    if (!items.length) return null;
    return el('section', { class: 'lesson-section recap', 'data-skill': 'assessment' },
      el('h2', {}, el('span', { class: 'chip', 'data-skill': 'assessment', text: 'Nhớ lại cuối buổi' }), el('span', { class: 'muted', text: ` ${items.length} từ hôm nay` })),
      el('p', { class: 'intro', text: 'Làm phần này sau khi xong bài và đừng cuộn lên xem lại. Cố nhớ lại sau một khoảng nghỉ là cách giúp nhớ từ lâu nhất. Ngày mai các từ này sẽ xuất hiện lại trong phần ôn.' }),
      renderVocabItems(items, null, null));
  }
  function renderReview(items) {
    if (!items || !items.length) return null;
    const weekly = L.type === 'review';
    const ink = weekly ? 'review' : 'assessment';
    return el('section', { class: 'lesson-section review', 'data-skill': ink },
      el('h2', {}, el('span', { class: 'chip', 'data-skill': ink, text: weekly ? 'Từ vựng cả tuần' : 'Ôn từ cũ' }), el('span', { class: 'muted', text: ` ${new Set(items.map((x) => x.term)).size} từ` })),
      el('p', { class: 'intro', text: weekly
        ? 'Dùng các từ của cả tuần trong những câu mới, kèm ngữ pháp đã học. Đừng mở lại bài cũ; từ nào sai sẽ được ôn lại sớm.'
        : 'Khởi động 5 phút: nhớ lại các từ đã học, đừng mở bài cũ. Từ nào nhớ được sẽ được giãn lịch ôn (3 → 7 → 14 → 30 → 60 ngày); từ nào quên sẽ ôn lại vào ngày mai.' }),
      renderVocabItems(items, null, null, 'words:review'));
  }
  // Weekly review: the week's grammar points and the learner's own recurring mistakes, read before the drills.
  function renderWeekly(w) {
    if (!w) return null;
    return el('section', { class: 'lesson-section', 'data-skill': 'review' },
      el('h2', {}, el('span', { class: 'chip', 'data-skill': 'review', text: 'Tuần này' }), el('span', { class: 'muted', text: ` ${(w.lessons || []).length} bài` })),
      el('p', { class: 'intro', text: 'Đọc lại các điểm ngữ pháp của tuần và đọc to từng câu đúng trong phần lỗi của bạn, rồi làm bài ôn bên dưới.' }),
      (w.grammar || []).map(renderGrammar),
      w.mistakes && w.mistakes.length ? [el('h3', { text: 'Lỗi của bạn trong tuần' }), el('ul', { class: 'corrections' }, w.mistakes.map((m) =>
        el('li', {}, el('del', { text: m.original }), el('ins', {}, sayBtn(m.better, 'Nghe câu đúng'), m.better), m.why ? el('span', { class: 'why', text: m.why }) : null)))] : null);
  }

  // ---------- thinking in English ----------
  // Think aloud: speak at once about the day's topic, no notes. Same recorder as Speaking (id "ta").
  function renderThinkAloud(t) {
    if (!t) return null;
    const secs = t.seconds || 90;
    const st = () => state.speaking.ta || {};
    const out = el('p', { class: 'muted small', 'aria-live': 'polite' });
    const show = () => {
      const s = st();
      out.textContent = s.durationSec ? `${C.countWords(s.transcript)} từ trong ${mmss(s.durationSec)} · khoảng ${C.wpm(s.transcript, s.durationSec)} từ/phút` : '';
    };
    const sp = speakingItem('ta', 0, t.prompt, { onStop: show });
    show();
    return el('section', { class: 'lesson-section fluency', 'data-skill': 'speaking' },
      el('h2', {}, el('span', { class: 'chip', 'data-skill': 'speaking', text: 'Think aloud' }), el('span', { class: 'muted', text: ` ${secs} giây · không chuẩn bị` })),
      el('p', { class: 'intro', text: `Đọc câu hỏi, bấm Ghi âm và nói ngay khoảng ${secs} giây. Không viết nháp, không dịch trong đầu: thiếu từ thì nói vòng ("the thing you use to…"), cứ nói tiếp. Agent chấm độ trôi chảy, không chấm điểm IELTS.` }),
      el('ol', { class: 'speak-list' }, sp.item), out, fbSlot('thinkAloud'));
  }
  // Free writing: timed, no going back. Deleting is blocked while the clock runs.
  function renderFreeWrite(f) {
    if (!f) return null;
    const total = (f.minutes || 5) * 60;
    const fw = state.freeWrite = state.freeWrite || { text: '', secondsUsed: 0 };
    const ta = el('textarea', { class: 'essay free-write', rows: 8, spellcheck: 'false', 'aria-label': 'Viết tự do', readonly: '', placeholder: 'Bấm Bắt đầu rồi viết liên tục bằng tiếng Anh…' });
    ta.value = fw.text;
    const clockOut = el('span', { class: 'clock', text: mmss(Math.max(0, total - fw.secondsUsed)) });
    const msg = el('span', { class: 'muted small', 'aria-live': 'polite' });
    const btn = el('button', { class: 'btn', type: 'button', text: fw.secondsUsed >= total ? 'Hết giờ' : fw.secondsUsed ? 'Viết tiếp' : 'Bắt đầu' });
    const stats = () => { msg.textContent = fw.secondsUsed ? `${C.countWords(fw.text)} từ · ${C.wpm(fw.text, fw.secondsUsed)} từ/phút` : ''; };
    let handle = null;
    const finish = () => { clearInterval(handle); handle = null; ta.readOnly = true; btn.textContent = 'Hết giờ'; btn.disabled = true; clockOut.dataset.over = 'true'; stats(); save(); };
    if (fw.secondsUsed >= total) { btn.disabled = true; clockOut.dataset.over = 'true'; }
    btn.addEventListener('click', () => {
      if (handle) return;
      ta.readOnly = false; ta.focus(); btn.disabled = true; btn.textContent = 'Đang viết';
      handle = setInterval(() => { fw.secondsUsed += 1; clockOut.textContent = mmss(Math.max(0, total - fw.secondsUsed)); if (fw.secondsUsed >= total) finish(); else if (fw.secondsUsed % 5 === 0) save(); }, 1000);
    });
    ta.addEventListener('keydown', (e) => {
      if (handle && (e.key === 'Backspace' || e.key === 'Delete')) { e.preventDefault(); msg.textContent = 'Đừng xoá — sai cũng cứ viết tiếp.'; }
    });
    ta.addEventListener('input', () => { fw.text = ta.value; save(); });
    stats();
    return el('section', { class: 'lesson-section fluency', 'data-skill': 'writing' },
      el('h2', {}, el('span', { class: 'chip', 'data-skill': 'writing', text: 'Viết tự do' }), el('span', { class: 'muted', text: ` ${total / 60} phút · không tra từ, không xoá` })),
      el('p', { class: 'intro', text: 'Viết liên tục bằng tiếng Anh cho đến hết giờ. Không tra từ, không dịch, không xoá (phím xoá bị khoá khi đồng hồ chạy). Thiếu từ thì diễn đạt cách khác. Mục tiêu là số từ tăng dần qua từng tuần.' }),
      el('div', { class: 'prompt-box', text: f.prompt }),
      el('div', { class: 'writebar' }, el('span', { class: 'timer' }, el('span', { class: 'muted', text: 'Còn' }), clockOut, btn), msg),
      ta, fbSlot('freeWrite'));
  }
  // Gist: one English sentence about what was read or heard.
  function renderGist(g, idx) {
    if (!g) return null;
    const id = `gist-${idx}`;
    const ta = el('textarea', { class: 'vsentence gist-input', rows: 2, spellcheck: 'false', 'aria-label': 'Ý chính bằng một câu tiếng Anh', placeholder: 'One sentence, in your own words…' });
    ta.value = state.responses[id] || '';
    ta.addEventListener('input', () => { state.responses[id] = ta.value; save(); });
    return el('div', { class: 'gist' }, el('h3', { text: 'Gist' }), el('p', { class: 'prompt', text: g.prompt }), ta);
  }

  function renderGrammar(g) {
    if (!g) return null;
    return el('aside', { class: 'grammar' }, el('h3', { text: g.title }), el('p', { text: g.explanationVi }),
      g.examples && g.examples.length ? el('ul', {}, g.examples.map((x) => el('li', { text: x }))) : null);
  }

  // ---------- questions ----------
  function renderQuestion(q, n) {
    const name = `q-${q.id}`;
    const set = (v) => { state.responses[q.id] = v; save(); };
    const cur = state.responses[q.id] || '';
    let input;
    if (q.type === 'tfng' || q.type === 'mcq') {
      const opts = q.type === 'tfng' ? ['True', 'False', 'Not Given'] : q.options;
      input = el('div', { class: 'opts', role: 'radiogroup', 'aria-label': `Câu ${n}` }, opts.map((o) => el('label', { class: 'opt' },
        el('input', { type: 'radio', name, value: o, checked: cur.toLowerCase() === o.toLowerCase(), onchange: () => set(o) }), el('span', { text: o }))));
    } else if (q.type === 'matching') {
      const sel = el('select', { 'aria-label': `Câu ${n}`, onchange: (e) => set(e.target.value) },
        el('option', { value: '', text: '— chọn —' }), q.options.map((o) => el('option', { value: o, text: o, selected: cur === o })));
      input = sel;
    } else {
      input = el('input', { type: 'text', class: 'completion', 'aria-label': `Câu ${n}`, value: cur, autocomplete: 'off', spellcheck: 'false', oninput: (e) => set(e.target.value) });
    }
    return el('li', { class: 'question', 'data-qid': q.id },
      el('p', { class: 'prompt' }, el('span', { class: 'qn', text: `${n}.` }), el('span', { text: q.prompt })),
      input, el('div', { class: 'result', hidden: true }));
  }
  function renderQuestions(questions, skill) {
    if (!questions || !questions.length) return null;
    const box = el('div', { class: 'questions' });
    let n = 0;
    for (const level of ['easy', 'medium', 'hard']) {
      const qs = questions.filter((q) => q.level === level);
      if (!qs.length) continue;
      box.append(el('h4', { class: 'level', text: LEVEL_VI[level] }), el('ol', { class: 'qlist' }, qs.map((q) => renderQuestion(q, ++n))));
    }
    // Paper can't open a dropdown: print each distinct matching option list once, above the questions.
    const seen = new Set();
    for (const q of questions.filter((x) => x.type === 'matching')) {
      const k = JSON.stringify(q.options);
      if (seen.has(k)) continue;
      seen.add(k);
      box.prepend(el('div', { class: 'print-only print-options' }, el('p', { class: 'task-label', text: 'Lựa chọn cho câu nối (chọn từ danh sách)' }),
        el('ul', {}, q.options.map((o) => el('li', { text: o })))));
    }
    const summary = el('p', { class: 'score', 'aria-live': 'polite' });
    const btn = el('button', { class: 'btn', type: 'button', text: 'Kiểm tra', onclick: () => { check(questions, skill, box, summary); } });
    box.append(el('div', { class: 'checkrow' }, btn, summary));
    if (state.objective[skill]) setTimeout(() => check(questions, skill, box, summary), 0);
    return box;
  }
  function check(questions, skill, box, summary) {
    const r = C.scoreObjective(questions, state.responses);
    r.band = C.rawToBand(r.correct, r.total, skill === 'listening' ? 'listening' : 'reading');
    state.objective[skill] = r;
    save();
    for (const item of r.items) {
      const q = questions.find((x) => x.id === item.id);
      const li = box.querySelector(`[data-qid="${CSS.escape(item.id)}"]`);
      li.dataset.correct = String(item.correct);
      const res = li.querySelector('.result');
      res.hidden = false;
      const exp = Array.isArray(q.answer) ? q.answer[0] : q.answer;
      res.replaceChildren(
        el('strong', { text: item.correct ? '✓ Đúng' : `✗ Đáp án: ${exp}` }),
        q.explanation ? el('span', { text: ` — ${q.explanation}` }) : null);
    }
    summary.textContent = `${r.correct}/${r.total} câu đúng · ≈ band ${r.band}`;
  }

  // ---------- bodies ----------
  function renderListening(b, skill) {
    return el('div', { class: 'body listening' },
      el('div', { class: 'resources' }, b.resources.map((r) => el('a', { class: 'resource', href: r.url, target: '_blank', rel: 'noopener' },
        el('strong', { text: r.title }),
        el('span', { class: 'muted', text: [r.source, r.durationMin ? `${r.durationMin} phút` : null, r.transcriptAvailable ? 'có transcript' : null].filter(Boolean).join(' · ') })))),
      b.tasks && b.tasks.length ? el('div', { class: 'tasks' }, el('h3', { text: 'Cách nghe' }), el('ol', {}, b.tasks.map((t) => el('li', { text: t })))) : null,
      renderQuestions(b.questions, skill),
      b.selfReport ? el('label', { class: 'selfreport' }, el('span', { text: 'Số câu đúng trong bài tập của trang nguồn:' }),
        el('input', { type: 'number', min: 0, max: b.selfReport.total, value: state.selfReported[skill] != null ? state.selfReported[skill] : '',
          oninput: (e) => { state.selfReported[skill] = e.target.value === '' ? null : Number(e.target.value); save(); } }),
        el('span', { text: `/ ${b.selfReport.total}` })) : null);
  }
  function renderReading(b, skill) {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return el('div', { class: 'body reading' },
      el('article', { class: 'passage' }, el('h3', { text: b.passageTitle }),
        b.paragraphs.map((p, i) => el('p', {}, el('span', { class: 'plabel', text: letters[i] }), el('span', { text: p })))),
      renderQuestions(b.questions, skill));
  }
  function renderWriting(b, idx) {
    const ta = el('textarea', { class: 'essay', rows: 18, spellcheck: 'false', 'aria-label': 'Bài viết', placeholder: 'Viết bài ở đây…' });
    ta.value = state.writing[idx] || '';
    const wc = el('span', { class: 'wc' });
    const updateWc = () => {
      const n = countWords(ta.value);
      wc.textContent = `${n} từ${n < b.minWords ? ` · cần ít nhất ${b.minWords}` : ''}`;
      wc.dataset.under = String(n < b.minWords);
    };
    ta.addEventListener('input', () => { state.writing[idx] = ta.value; updateWc(); save(); });
    updateWc();
    const visual = b.visual ? el('div', { class: 'visual' }) : null;
    if (visual) visual.innerHTML = b.visual; // trusted, agent-authored SVG/HTML (docs/schema.md)
    return el('div', { class: 'body writing' },
      el('p', { class: 'task-label', text: b.task === 'task1' ? 'IELTS Writing Task 1' : 'IELTS Writing Task 2' }),
      el('div', { class: 'prompt-box', text: b.prompt }),
      visual,
      b.tips && b.tips.length ? el('ul', { class: 'tips' }, b.tips.map((t) => el('li', { text: t }))) : null,
      el('div', { class: 'writebar' }, timer(b.timeLimitMin * 60, 'Đồng hồ', 'Bài viết'), wc),
      ta);
  }
  function timer(total, label, barLabel) {
    let left = total, handle = null;
    const tracked = clock.track(barLabel || label);
    const out = el('span', { class: 'clock', text: mmss(left) });
    const btn = el('button', { class: 'btn', type: 'button', text: 'Bắt đầu' });
    btn.addEventListener('click', () => {
      if (handle) { clearInterval(handle); handle = null; tracked.left = null; btn.textContent = 'Tiếp tục'; clock.tick(); return; }
      btn.textContent = 'Tạm dừng';
      clock.start();
      tracked.left = left;
      handle = setInterval(() => {
        left = Math.max(0, left - 1);
        out.textContent = mmss(left);
        tracked.left = left;
        if (left === 0) { clearInterval(handle); handle = null; tracked.left = null; btn.textContent = 'Hết giờ'; btn.disabled = true; out.dataset.over = 'true'; }
      }, 1000);
    });
    return el('span', { class: 'timer' }, el('span', { class: 'muted', text: label }), out, btn);
  }

  // Speaking: one recorder per question; transcript editable; duration summed.
  function speakingItem(id, part, prompt, opts) {
    const st = state.speaking[id] = state.speaking[id] || { transcript: '', durationSec: 0 };
    st.part = part; st.prompt = prompt;
    const ta = el('textarea', { class: 'transcript', rows: 4, 'aria-label': 'Lời nói của bạn (transcript)', placeholder: 'Bấm Ghi âm và nói — chữ sẽ hiện ở đây. Bạn có thể sửa lỗi nhận dạng, nhưng đừng sửa câu cho hay hơn.' });
    ta.value = st.transcript;
    ta.addEventListener('input', () => { st.transcript = ta.value; save(); });
    const dur = el('span', { class: 'muted dur', text: st.durationSec ? `Đã nói ${mmss(st.durationSec)}` : '' });
    const controls = el('div', { class: 'rec' });
    const clipsBox = el('div', { class: 'clips' });
    const item = el('li', { class: 'speak-item', 'data-qid': id }, el('p', { class: 'prompt', text: prompt }), controls, ta, clipsBox, dur);
    if (!window.Speech || !window.Speech.isSupported()) {
      controls.append(el('span', { class: 'muted', text: 'Trình duyệt không hỗ trợ nhận giọng nói — hãy gõ câu trả lời.' }));
      return { item, start() {}, stop() {} };
    }
    // Real audio (kept on this computer; ./sync.sh turns it into text + timing with Whisper).
    const A = window.AudioClips && window.AudioClips.isSupported() ? window.AudioClips : null;
    let audioRec = null;
    const urls = [];
    async function renderClips() {
      urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
      const n = st.clips || 0;
      const players = [];
      for (let i = 1; i <= n; i++) {
        const c = A && await A.get(L.id, id, i).catch(() => null);
        if (!c) continue;
        const u = URL.createObjectURL(c.blob);
        urls.push(u);
        players.push(el('audio', { controls: '', preload: 'none', src: u, 'aria-label': `Bản ghi ${i}` }));
      }
      const redo = n ? el('button', { class: 'btn btn-quiet', type: 'button', text: 'Xoá bản ghi và nói lại' }) : null;
      if (redo) redo.addEventListener('click', async () => {
        if (!confirm('Xoá bản ghi âm và transcript của câu này để nói lại?')) return;
        if (A) await A.remove(L.id, id, n).catch(() => {});
        st.clips = 0; st.transcript = ''; st.durationSec = 0;
        ta.value = ''; dur.textContent = '';
        save(); renderClips();
      });
      clipsBox.replaceChildren(...players, ...(redo ? [redo] : []));
    }
    renderClips();
    let base = '';
    let rec = null;
    const btn = el('button', { class: 'btn rec-btn', type: 'button', text: 'Ghi âm' });
    const stateLabel = el('span', { class: 'muted rec-state', 'aria-live': 'polite' });
    const start = () => {
      if (rec) return;
      base = ta.value.trim();
      rec = window.Speech.createRecorder({
        lang: 'en-US',
        onUpdate(finalText, interim) {
          ta.value = [base, finalText, interim].filter(Boolean).join(' ');
          st.transcript = [base, finalText].filter(Boolean).join(' ');
          save();
        },
        onState(s) {
          stateLabel.textContent = s === 'recording' ? '● Đang ghi' : s === 'error' ? 'Lỗi micro — kiểm tra quyền truy cập micro' : '';
          item.dataset.recording = String(s === 'recording');
        },
      });
      rec.start();
      if (A) {
        audioRec = A.createAudioRecorder();
        audioRec.start().catch((e) => { console.warn('Audio recording unavailable:', e); audioRec = null; });
      }
      btn.textContent = 'Dừng';
      if (opts && opts.onStart) opts.onStart();
    };
    const stop = () => {
      if (!rec) return;
      if (audioRec) {
        const ar = audioRec;
        audioRec = null;
        ar.stop().then(async (clip) => {
          if (!clip || !clip.blob.size) return;
          const n = (st.clips || 0) + 1;
          await A.save(L.id, id, n, clip.blob, clip.durationMs);
          st.clips = n;
          save();
          renderClips();
        }).catch((e) => console.warn('Could not keep the recording:', e));
      }
      rec.stop();
      st.durationSec += rec.getDurationSec();
      st.transcript = [base, rec.getTranscript()].filter(Boolean).join(' ');
      ta.value = st.transcript;
      dur.textContent = `Đã nói ${mmss(st.durationSec)}`;
      rec = null;
      btn.textContent = 'Ghi âm';
      save();
      if (opts && opts.onStop) opts.onStop();
    };
    btn.addEventListener('click', () => (rec ? stop() : start()));
    controls.append(btn, stateLabel);
    return { item, start, stop };
  }
  function renderSpeaking(b) {
    const p2 = b.part2;
    const prepOut = el('span', { class: 'clock', text: mmss(p2.prepSec || 60) });
    const talkOut = el('span', { class: 'clock', text: mmss(p2.talkSec || 120) });
    let talkHandle = null;
    const prepClock = clock.track('Chuẩn bị Part 2');
    const talkClock = clock.track('Nói Part 2');
    const p2item = speakingItem(p2.id, 2, p2.cue, {
      onStart() {
        let left = p2.talkSec || 120;
        clearInterval(talkHandle);
        clock.start();
        talkClock.left = left;
        talkHandle = setInterval(() => {
          left -= 1; talkOut.textContent = mmss(Math.max(0, left)); talkClock.left = left;
          if (left <= 0) { clearInterval(talkHandle); talkClock.left = null; p2item.stop(); }
        }, 1000);
      },
      onStop() { clearInterval(talkHandle); talkClock.left = null; clock.tick(); },
    });
    const prepBtn = el('button', { class: 'btn', type: 'button', text: `Chuẩn bị ${p2.prepSec || 60}s rồi tự ghi âm` });
    prepBtn.addEventListener('click', () => {
      prepBtn.disabled = true;
      let left = p2.prepSec || 60;
      clock.start();
      prepClock.left = left;
      const h = setInterval(() => {
        left -= 1; prepOut.textContent = mmss(Math.max(0, left)); prepClock.left = left;
        if (left <= 0) { clearInterval(h); prepClock.left = null; prepBtn.disabled = false; p2item.start(); }
      }, 1000);
    });
    return el('div', { class: 'body speaking' },
      el('h3', { text: 'Part 1' }), el('ol', { class: 'speak-list' }, b.part1.map((q) => speakingItem(q.id, 1, q.q).item)),
      el('h3', { text: 'Part 2' }),
      el('div', { class: 'cue' }, el('p', { class: 'cue-title', text: p2.cue }), el('ul', {}, (p2.bullets || []).map((x) => el('li', { text: x }))),
        el('div', { class: 'cue-timers' }, prepBtn, el('span', { class: 'muted', text: 'Chuẩn bị' }), prepOut, el('span', { class: 'muted', text: 'Nói' }), talkOut)),
      el('ol', { class: 'speak-list' }, p2item.item),
      el('h3', { text: 'Part 3' }), el('ol', { class: 'speak-list' }, b.part3.map((q) => speakingItem(q.id, 3, q.q).item)));
  }

  // part: 'all' (one sitting), 'study' (words, grammar, practice) or 'work' (the skill itself)
  function renderSection(s, idx, part) {
    const study = part !== 'work';
    const work = part !== 'study';
    const body = !work ? null : s.skill === 'listening' ? renderListening(s.listening, s.skill)
      : s.skill === 'reading' ? renderReading(s.reading, s.skill)
        : s.skill === 'writing' ? renderWriting(s.writing, idx)
          : renderSpeaking(s.speaking);
    return el('section', { class: 'lesson-section', 'data-skill': s.skill },
      el('h2', {}, el('span', { class: 'chip', 'data-skill': s.skill, text: SKILL_VI[s.skill] }),
        L.type === 'assessment' ? el('span', { text: ` Phần ${idx + 1}` }) : null,
        part === 'study' ? el('span', { class: 'muted', text: ' Từ vựng & ngữ pháp' }) : null),
      work && s.intro ? el('p', { class: 'intro', text: s.intro }) : null,
      study ? renderVocab(s.vocab) : null,
      study ? renderGrammar(s.grammar) : null,
      study ? renderVocabItems(s.practice, 'Luyện dùng từ', 'Cố làm mà không cuộn lên xem lại thẻ từ. Bài đi từ dễ đến khó: nhớ lại → điền vào câu → đổi dạng từ → trả lời và nói lại bằng tiếng Anh → dịch câu theo ngữ pháp → tự viết câu. Sai thì gõ lại cho đúng ngay.', 'words:practice') : null,
      body,
      work ? renderGist(s.gist, idx) : null,
      work ? fbSlot(`section:${idx}`) : null);
  }

  // Tabs for the two sittings; blocks carry data-session and are hidden when not in the current one.
  function renderSessionTabs() {
    if (!L.sessions) return null;
    const tabs = el('div', { class: 'session-tabs', role: 'tablist', 'aria-label': 'Buổi học' });
    const sync = () => {
      tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.session === curSession)));
      root.querySelectorAll('[data-session]:not(button)').forEach((n) => { n.hidden = n.dataset.session !== curSession; });
    };
    for (const k of ['morning', 'evening']) {
      tabs.append(el('button', { type: 'button', role: 'tab', 'data-session': k, onclick: () => {
        if (k === curSession) return;
        timerKey.prev = timerKey();
        curSession = k; state.session = k; save(); clock.swap(); sync(); window.scrollTo(0, 0);
      } }, el('strong', { text: SESSION_VI[k] }), el('span', { class: 'muted', text: ` ${L.sessions[k]} phút` })));
    }
    setTimeout(sync, 0);
    return el('div', { class: 'sessions' }, tabs,
      el('p', { class: 'muted small', text: 'Sáng: ôn từ cũ, nói 90 giây, học từ mới và luyện dùng từ. Tối: làm bài kỹ năng, viết tự do 5 phút, rồi nhớ lại từ của buổi sáng và nộp bài. Làm cả hai buổi trên cùng một thiết bị (bài làm lưu trên máy này cho đến khi nộp).' }));
  }
  function morningDone() {
    return el('section', { class: 'lesson-section session-end', 'data-skill': 'assessment' },
      el('h2', { text: 'Xong buổi sáng' }),
      el('p', { class: 'intro', text: 'Bài làm đã được lưu trên máy này. Tối nay quay lại làm phần còn lại rồi nộp bài. Trong ngày, thử dùng 1–2 từ mới khi nói hoặc nhắn tin bằng tiếng Anh.' }),
      el('button', { class: 'btn', type: 'button', text: 'Sang buổi tối', onclick: () => root.querySelector('.session-tabs [data-session="evening"]').click() }));
  }
  const inSession = (node, k) => { if (node && L.sessions) node.dataset.session = k; return node; };
  // On paper both sittings print one after the other, each under its own heading.
  const printTitle = (k) => inSession(el('h2', { class: 'print-only session-title' },
    `${SESSION_VI[k]} · ${L.sessions[k]} phút`), k);

  // ---------- answers ----------
  function collectVocab() {
    const uses = L.sections.flatMap((sec) => sec.vocab || []).map((v) => ({ id: useId(v.term), term: v.term, type: 'sentence',
      prompt: `Đặt câu với "${v.term}"${v.pattern ? ` (${v.pattern.form})` : ''}` })).filter((u) => (state.responses[u.id] || '').trim());
    const items = [
      ...uses.map((it) => ['use', it]),
      ...(L.review || []).map((it) => ['review', it]),
      ...L.sections.flatMap((sec) => (sec.practice || []).map((it) => ['practice', it])),
      ...recapItems().map((it) => ['recap', it]),
    ];
    if (!items.length) return null;
    return items.map(([kind, it]) => {
      const given = state.firstTry[it.id] != null ? state.firstTry[it.id] : (state.responses[it.id] || '');
      const auto = it.type !== 'sentence' && it.type !== 'translate';
      const out = { id: it.id, kind, term: it.term, type: it.type, prompt: it.prompt, given,
        correct: auto ? C.isCorrect({ type: 'completion', answer: it.answer }, given) : null,
        expected: auto ? it.answer : it.type === 'translate' ? it.model : null };
      const fixed = state.responses[it.id] || '';
      if (state.firstTry[it.id] != null && fixed !== given) out.revised = fixed;
      return out;
    });
  }
  function collectFluency() {
    const f = L.fluency;
    if (!f) return null;
    const out = {};
    if (f.thinkAloud) {
      const st = state.speaking.ta || {};
      out.thinkAloud = { id: 'ta', prompt: f.thinkAloud.prompt, transcript: st.transcript || '', durationSec: st.durationSec || 0,
        audio: Array.from({ length: st.clips || 0 }, (_, i) => `recordings/${L.id}/${clipName('ta', i + 1)}`),
        wpm: C.wpm(st.transcript, st.durationSec) };
    }
    if (f.freeWrite) {
      const fw = state.freeWrite || { text: '', secondsUsed: 0 };
      out.freeWrite = { prompt: f.freeWrite.prompt, text: fw.text, wordCount: C.countWords(fw.text), secondsUsed: fw.secondsUsed,
        wpm: C.wpm(fw.text, fw.secondsUsed) };
    }
    return out;
  }
  function collectAnswers() {
    return {
      schemaVersion: 1,
      lessonId: L.id,
      submittedAt: new Date().toISOString(),
      timeSpentSec: state.timeSpentSec,
      vocab: collectVocab(),
      fluency: collectFluency(),
      sections: L.sections.map((s, idx) => {
        const b = s[s.skill];
        let objective = null;
        if ((s.skill === 'reading' || s.skill === 'listening') && b.questions && b.questions.length) {
          const r = C.scoreObjective(b.questions, state.responses);
          r.band = C.rawToBand(r.correct, r.total, s.skill);
          objective = r;
        }
        const sr = s.skill === 'listening' && b.selfReport && state.selfReported[s.skill] != null
          ? { correct: state.selfReported[s.skill], total: b.selfReport.total } : null;
        const writing = s.skill === 'writing' ? { task: b.task, text: state.writing[idx] || '', wordCount: countWords(state.writing[idx]) } : null;
        let speaking = null;
        if (s.skill === 'speaking') {
          const items = [...b.part1.map((q) => [q.id, 1, q.q]), [b.part2.id, 2, b.part2.cue], ...b.part3.map((q) => [q.id, 3, q.q])];
          speaking = items.map(([id, part, prompt]) => {
            const st = state.speaking[id] || {};
            const audio = Array.from({ length: st.clips || 0 }, (_, i) => `recordings/${L.id}/${clipName(id, i + 1)}`);
            return { id, part, prompt, transcript: st.transcript || '', durationSec: st.durationSec || 0, audio };
          });
        }
        const gist = s.gist ? (state.responses[`gist-${idx}`] || '') : null;
        return { skill: s.skill, objective, selfReported: sr, writing, speaking, gist };
      }),
    };
  }

  function renderSubmit() {
    const msg = el('p', { class: 'submit-msg', 'aria-live': 'polite' });
    const btn = el('button', { class: 'btn btn-primary', type: 'button', text: 'Nộp bài' });
    btn.addEventListener('click', async () => {
      if (hasFeedback() && !confirm('Bài này đã được chấm. Nộp lại sẽ được chấm lại vào sáng mai. Tiếp tục?')) return;
      const answers = collectAnswers();
      if (!window.Submit) { msg.textContent = 'Không tải được submit.js.'; return; }
      btn.disabled = true;
      try {
        const files = [];
        const ta = answers.fluency && answers.fluency.thinkAloud;
        for (const items of [...answers.sections.map((sec) => sec.speaking || []), ta ? [ta] : []]) {
          for (const it of items) {
            for (let n = 1; n <= it.audio.length; n++) {
              const c = window.AudioClips && await window.AudioClips.get(L.id, it.id, n).catch(() => null);
              if (c) files.push({ path: it.audio[n - 1], blob: c.blob });
            }
          }
        }
        const how = await window.Submit.submit(answers, files);
        clock.pause();
        msg.dataset.ok = 'true';
        const audioNote = files.length
          ? (how === 'written' ? ` và ${files.length} bản ghi âm (chỉ lưu trên máy)` : '. Bản ghi âm chỉ lưu được khi đã kết nối thư mục — kết nối rồi nộp lại')
          : '';
        msg.textContent = how === 'written'
          ? `Đã lưu answers/${L.id}.json${audioNote} — nhớ chạy ./sync.sh`
          : `Đã tải file ${L.id}.json — chép vào thư mục answers/ rồi chạy ./sync.sh${audioNote}`;
        if (window.Submit.showSyncDialog) {
          window.Submit.showSyncDialog({
            title: 'Đã lưu bài — giờ hãy chạy sync',
            lead: how === 'written'
              ? `Bài làm đã nằm trong answers/${L.id}.json${audioNote}, nhưng chưa lên GitHub. Chạy sync để đẩy lên cho agent chấm:`
              : `Trình duyệt đã tải về file ${L.id}.json (thư mục Downloads).`,
            steps: how === 'written' ? [] : [`Chép file ${L.id}.json từ Downloads vào thư mục answers/ của thư mục học.`],
            note: 'Hạn: trước 05:00 sáng mai thì sáng mai có điểm và nhận xét. Bài Nói: sync cũng chạy Whisper trên máy bạn.',
          });
        }
      } catch (e) {
        msg.dataset.ok = 'false';
        msg.textContent = `Chưa nộp được: ${e.message}`;
      } finally {
        btn.disabled = false;
      }
    });
    return el('footer', { class: 'submit' }, btn, msg);
  }

  // ---------- mount ----------
  (document.querySelector('.site-header') || root).after(clock.bar);
  const flu = L.fluency || {};
  const blocks = L.sessions ? [
    renderHeader(), renderSessionTabs(), feedbackBox,
    printTitle('morning'),
    inSession(renderReview(L.review), 'morning'), inSession(renderThinkAloud(flu.thinkAloud), 'morning'),
    ...L.sections.map((s, i) => inSession(renderSection(s, i, 'study'), 'morning')), inSession(morningDone(), 'morning'),
    printTitle('evening'),
    ...L.sections.map((s, i) => inSession(renderSection(s, i, 'work'), 'evening')),
    inSession(renderFreeWrite(flu.freeWrite), 'evening'), inSession(renderRecap(), 'evening'), inSession(renderSubmit(), 'evening'),
  ] : [
    renderHeader(), feedbackBox, renderThinkAloud(flu.thinkAloud), renderWeekly(L.weekly), renderReview(L.review),
    ...L.sections.map((s, i) => renderSection(s, i, 'all')), renderFreeWrite(flu.freeWrite), renderRecap(), renderSubmit(),
  ];
  root.append(...blocks.filter(Boolean));
  loadFeedback();
  if (window.Submit && window.Submit.mountFolderPill) window.Submit.mountFolderPill(document.getElementById('folder-slot'));

  window.LessonPage = { collectAnswers, state, renderFeedback };
})();
