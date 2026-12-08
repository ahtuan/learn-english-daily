/* Lesson page: renders window.LESSON, scores objective questions, keeps drafts, submits answers. */
(function () {
  const C = window.Core;
  const L = window.LESSON;
  const root = document.getElementById('lesson');
  if (!L || !root) return;
  // Lesson pages rendered before the theme switch existed don't load theme.js in <head>.
  if (!window.Theme) document.head.append(Object.assign(document.createElement('script'), { src: '../assets/theme.js' }));

  const SKILL_VI = { listening: 'Nghe', reading: 'Đọc', writing: 'Viết', speaking: 'Nói' };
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

  // ---------- sticky study clock ----------
  // One countdown for the whole post (L.minutes), stored per lesson so a reload or a
  // trip to a TED tab does not lose it. Running section timers (writing, Part 2) show beside it.
  const TIMER_KEY = 'timer:' + L.id;
  const BASE_TITLE = document.title;
  const sectionClocks = new Set(); // { label, left: number|null }
  let lessonTimer = storage.get(TIMER_KEY) || C.timerNew(L.minutes * 60);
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
    function set(t) { lessonTimer = t; storage.set(TIMER_KEY, t); tick(); }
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
      if (confirm(`Đặt lại đồng hồ về ${L.minutes} phút?`)) set(C.timerNew(L.minutes * 60));
    });
    tick();
    setInterval(tick, 500);
    return {
      bar, tick,
      start() { if (!C.timerRead(lessonTimer, Date.now()).running) set(C.timerStart(lessonTimer, Date.now())); },
      pause() { set(C.timerPause(lessonTimer, Date.now())); },
      track(label) { const c = { label, left: null }; sectionClocks.add(c); return c; },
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
        skills.map((s) => el('span', { class: 'chip', 'data-skill': s, text: SKILL_VI[s] })),
        el('span', { text: `Band mục tiêu ${L.band} (${L.cefr})` }),
        el('span', { text: `${L.minutes} phút` }),
        el('span', { id: 'folder-slot' })),
      el('p', { class: 'focus', text: L.focus }));
  }

  // ---------- feedback ----------
  const feedbackBox = el('section', { class: 'feedback', id: 'feedback', hidden: true });
  function renderFeedback(fb) {
    feedbackBox.hidden = false;
    feedbackBox.replaceChildren(el('h2', { text: 'Nhận xét' }));
    if (fb.overall) feedbackBox.append(el('p', { class: 'fb-overall', text: fb.overall.summaryVi }),
      fb.overall.nextFocus ? el('p', { class: 'muted', text: `Tập trung tiếp theo: ${fb.overall.nextFocus}` }) : null);
    for (const s of fb.sections) {
      const box = el('div', { class: 'fb-section', 'data-skill': s.skill },
        el('h3', {}, el('span', { class: 'chip', 'data-skill': s.skill, text: SKILL_VI[s.skill] }),
          s.band != null ? el('span', { class: 'fb-band', text: `Band ${s.band}` }) : null,
          s.pct != null ? el('span', { class: 'muted', text: `${Math.round(s.pct * 100)}% đúng` }) : null));
      if (s.criteria) box.append(el('dl', { class: 'criteria' }, Object.entries(s.criteria).map(([k, v]) => [el('dt', { text: k }), el('dd', { text: String(v) })])));
      if (s.summary) box.append(el('p', { text: s.summary }));
      if (s.corrections && s.corrections.length) box.append(el('h4', { text: 'Sửa lỗi' }), el('ul', { class: 'corrections' }, s.corrections.map((c) =>
        el('li', {}, el('del', { text: c.original }), el('ins', { text: c.better }), c.why ? el('span', { class: 'why', text: c.why }) : null))));
      if (s.vocabUpgrades && s.vocabUpgrades.length) box.append(el('h4', { text: 'Nâng cấp từ vựng' }), el('ul', { class: 'upgrades' }, s.vocabUpgrades.map((u) =>
        el('li', {}, el('span', { text: u.from }), el('span', { class: 'arrow', 'aria-hidden': 'true', text: '›' }), el('strong', { text: u.to })))));
      if (s.rewrite) box.append(el('details', {}, el('summary', { text: 'Bài viết lại từ bài của bạn' }), el('div', { class: 'rewrite', text: s.rewrite })));
      feedbackBox.append(box);
    }
    if (fb.vocab && fb.vocab.length) {
      feedbackBox.append(el('div', { class: 'fb-section' }, el('h3', { text: 'Từ vựng' }),
        el('ul', { class: 'fb-vocab' }, fb.vocab.map((v) => el('li', { 'data-ok': String(v.ok) },
          el('strong', { text: `${v.ok ? '✓' : '✗'} ${v.term}` }),
          el('span', { class: 'muted', text: v.kind === 'review' ? ' ôn lại' : ' từ mới' }),
          v.comment ? el('span', { class: 'why', text: v.comment }) : null,
          v.better ? el('span', { class: 'why' }, 'Câu tốt hơn: ', el('em', { text: v.better })) : null)))));
    }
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
  function renderWord(v) {
    const examples = [v.example, ...(v.examples || [])].filter(Boolean);
    const extras = [];
    if (v.collocations && v.collocations.length) extras.push(el('div', { class: 'wf-row' }, el('span', { class: 'wf-label', text: 'Đi với' }),
      el('span', { class: 'wf-items' }, v.collocations.map((c) => el('span', { class: 'colloc', text: c })))));
    if (v.family && v.family.length) extras.push(el('div', { class: 'wf-row' }, el('span', { class: 'wf-label', text: 'Họ từ' }),
      el('span', { class: 'wf-items' }, v.family.map((f) => el('span', { class: 'family' }, el('strong', { text: f.term }), f.pos ? el('span', { class: 'pos', text: ` ${f.pos}` }) : null, f.vi ? el('span', { class: 'muted', text: ` ${f.vi}` }) : null)))));
    for (const [key, label] of [['phrasal', 'Cụm động từ'], ['idioms', 'Thành ngữ']]) {
      if (!v[key] || !v[key].length) continue;
      extras.push(el('div', { class: 'wf-row' }, el('span', { class: 'wf-label', text: label }),
        el('ul', { class: 'wf-list' }, v[key].map((x) => el('li', {}, el('strong', { text: x.term }), el('span', { class: 'muted', text: ` — ${x.vi}` }),
          x.example ? el('span', { class: 'ex' }, sayBtn(x.example, 'Nghe câu ví dụ'), x.example) : null)))));
    }
    return el('li', { class: 'word' },
      el('div', { class: 'word-head' }, sayBtn(v.term, `Nghe phát âm ${v.term}`),
        el('strong', { class: 'word-term', text: v.term }),
        v.ipa ? el('span', { class: 'ipa', text: v.ipa }) : null, v.pos ? el('span', { class: 'pos', text: v.pos }) : null,
        el('span', { class: 'vi', text: v.vi })),
      el('ul', { class: 'word-ex' }, examples.map((x) => el('li', { class: 'ex' }, sayBtn(x, 'Nghe câu ví dụ'), x))),
      extras,
      v.note ? el('p', { class: 'word-note', text: v.note }) : null);
  }
  function renderVocab(vocab) {
    if (!vocab || !vocab.length) return null;
    return el('div', { class: 'vocab' }, el('h3', { text: `Từ vựng (${vocab.length} từ)` }),
      el('p', { class: 'muted small', text: 'Đọc to từng ví dụ, để ý từ đi với giới từ / danh từ nào. Học ít mà dùng được, rồi làm phần luyện bên dưới.' }),
      el('ol', { class: 'words' }, vocab.map(renderWord)));
  }

  // ---------- vocab practice (new words) and review (older words) ----------
  const TYPE_VI = { cloze: 'Điền từ', wordform: 'Dạng từ', sentence: 'Tự đặt câu' };
  function stemOf(term) { const t = term.toLowerCase().split(' ')[0]; return t.length > 5 ? t.slice(0, t.length - 2) : t; }
  function renderVocabItem(item, n) {
    const cur = state.responses[item.id] || '';
    const result = el('div', { class: 'result', hidden: true });
    const li = el('li', { class: 'question vitem', 'data-qid': item.id, 'data-type': item.type },
      el('p', { class: 'prompt' }, el('span', { class: 'qn', text: `${n}.` }),
        el('span', {}, el('span', { class: 'vtype', text: TYPE_VI[item.type] }), ' ', item.prompt,
          item.hint ? el('span', { class: 'muted', text: ` (${item.hint})` }) : null)));
    if (item.type === 'sentence') {
      const ta = el('textarea', { class: 'vsentence', rows: 2, spellcheck: 'true', 'aria-label': `Câu ${n}`, placeholder: `Câu của bạn có dùng "${item.term}"…` });
      ta.value = cur;
      const tip = el('p', { class: 'vtip muted small', 'aria-live': 'polite' });
      const upd = () => {
        state.responses[item.id] = ta.value; save();
        const t = ta.value.trim();
        tip.textContent = !t ? '' : t.toLowerCase().includes(stemOf(item.term)) ? 'Có dùng từ — agent sẽ chấm xem dùng đúng chưa.' : `Chưa thấy "${item.term}" (hoặc dạng của nó) trong câu.`;
      };
      ta.addEventListener('input', upd);
      upd();
      li.append(ta, tip);
      return li;
    }
    const input = el('input', { type: 'text', class: 'completion', 'aria-label': `Câu ${n}`, value: cur, autocomplete: 'off', spellcheck: 'false',
      oninput: (e) => { state.responses[item.id] = e.target.value; save(); } });
    const show = () => {
      const ok = C.isCorrect({ type: 'completion', answer: item.answer }, state.responses[item.id]);
      li.dataset.correct = String(ok);
      result.hidden = false;
      result.replaceChildren(el('strong', { text: ok ? '✓ Đúng' : `✗ Đáp án: ${Array.isArray(item.answer) ? item.answer[0] : item.answer}` }));
      state.vocabChecked[item.id] = true; save();
    };
    li.append(el('div', { class: 'vrow' }, input, el('button', { class: 'btn', type: 'button', text: 'Kiểm tra', onclick: show })), result);
    if (state.vocabChecked[item.id]) setTimeout(show, 0);
    return li;
  }
  function renderVocabItems(items, title, lead) {
    if (!items || !items.length) return null;
    return el('div', { class: 'vpractice' }, title ? el('h3', { text: title }) : null, lead ? el('p', { class: 'muted small', text: lead }) : null,
      el('ol', { class: 'qlist' }, items.map((it, i) => renderVocabItem(it, i + 1))));
  }
  function renderReview(items) {
    if (!items || !items.length) return null;
    return el('section', { class: 'lesson-section review', 'data-skill': 'assessment' },
      el('h2', {}, el('span', { class: 'chip', 'data-skill': 'assessment', text: 'Ôn từ cũ' }), el('span', { class: 'muted', text: ` ${new Set(items.map((x) => x.term)).size} từ đến hạn ôn` })),
      el('p', { class: 'intro', text: 'Khởi động 5 phút: nhớ lại từ đã học mà không xem lại bài cũ. Nhớ ra được thì từ sẽ quay lại sau lâu hơn (3 → 7 → 14 → 30 → 60 ngày); quên thì ôn lại vào ngày mai.' }),
      renderVocabItems(items, null, null));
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

  function renderSection(s, idx) {
    const body = s.skill === 'listening' ? renderListening(s.listening, s.skill)
      : s.skill === 'reading' ? renderReading(s.reading, s.skill)
        : s.skill === 'writing' ? renderWriting(s.writing, idx)
          : renderSpeaking(s.speaking);
    return el('section', { class: 'lesson-section', 'data-skill': s.skill },
      el('h2', {}, el('span', { class: 'chip', 'data-skill': s.skill, text: SKILL_VI[s.skill] }), L.type === 'assessment' ? el('span', { text: ` Phần ${idx + 1}` }) : null),
      s.intro ? el('p', { class: 'intro', text: s.intro }) : null,
      renderVocab(s.vocab),
      renderVocabItems(s.practice, 'Luyện dùng từ', 'Ưu tiên dùng đúng hơn là thuộc nhiều: điền từ, đổi dạng từ, rồi tự đặt câu về chính bạn.'),
      renderGrammar(s.grammar), body);
  }

  // ---------- answers ----------
  function collectVocab() {
    const items = [
      ...(L.review || []).map((it) => ['review', it]),
      ...L.sections.flatMap((sec) => (sec.practice || []).map((it) => ['practice', it])),
    ];
    if (!items.length) return null;
    return items.map(([kind, it]) => {
      const given = state.responses[it.id] || '';
      const auto = it.type !== 'sentence';
      return { id: it.id, kind, term: it.term, type: it.type, prompt: it.prompt, given,
        correct: auto ? C.isCorrect({ type: 'completion', answer: it.answer }, given) : null, expected: auto ? it.answer : null };
    });
  }
  function collectAnswers() {
    return {
      schemaVersion: 1,
      lessonId: L.id,
      submittedAt: new Date().toISOString(),
      timeSpentSec: state.timeSpentSec,
      vocab: collectVocab(),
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
        return { skill: s.skill, objective, selfReported: sr, writing, speaking };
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
        for (const sec of answers.sections) {
          for (const it of sec.speaking || []) {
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
  root.append(renderHeader(), feedbackBox, renderReview(L.review), ...L.sections.map(renderSection), renderSubmit());
  loadFeedback();
  if (window.Submit && window.Submit.mountFolderPill) window.Submit.mountFolderPill(document.getElementById('folder-slot'));

  window.LessonPage = { collectAnswers, state };
})();
