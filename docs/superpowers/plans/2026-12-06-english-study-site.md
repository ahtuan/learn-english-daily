# English Study Site + Daily Lesson Agent — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a static, double-click-to-open English study site (calendar, list, progress, interactive lessons with on-page submission) and a cloud scheduled agent that grades submissions and generates one IELTS-oriented lesson every weekday at 05:00 Asia/Ho_Chi_Minh.

**Architecture:** Vanilla HTML/CSS/JS loaded from `file://`. All data lives in `data/*.js` files of the exact form `window.NAME = <JSON>;\n`, so pages load them with `<script>` and Node scripts parse them. Pure logic sits in one UMD module, `assets/core.js`, which both the browser and the Node CLI scripts share. The agent never hand-edits HTML or manifests: it writes JSON and runs `scripts/*.js`, and those scripts validate the JSON and write the files.

**Tech Stack:** HTML/CSS/vanilla JS (no build step, no dependencies). Node ≥20 runs the CLI scripts and tests with `node --test`. The browser APIs are Chrome's File System Access API, IndexedDB, Web Speech API (recognition and `speechSynthesis`), and localStorage. git and GitHub host the repo, and a Claude cloud scheduled task runs the agent.

**Spec:** `docs/superpowers/specs/2026-12-05-english-study-site-design.md`

## Global Constraints

- Opens from disk in Chrome via `file://`. There is no server, no `fetch()` of local files, no npm dependencies, and no build step.
- Data file format is exactly `window.<NAME> = <JSON>;\n`, and `<` inside the JSON is serialized as `<`.
- Skill ids are `listening`, `reading`, `writing` and `speaking`. Ties are broken in the order L→R→W→S.
- Lesson id is `YYYY-MM-DD-<skill>` or `YYYY-MM-DD-assessment-<1|2>`. Lesson file is `lessons/<id>.html`. Answers file is `answers/<id>.json`. Feedback file is `data/feedback/<id>.js`.
- Timezone is `Asia/Ho_Chi_Minh`. Cron is `0 22 * * 0-4` UTC (= 05:00 Mon–Fri local).
- Initial levels are L 6.0, R 6.0, W 5.5, S 5.5. The target band for a lesson is level + 0.5, capped at 9.0. Bands move in 0.5 steps.
- An assessment after the baseline moves a skill by at most ±1.0. The level rises by 0.5 between assessments after 3 consecutive strong lessons (≥80% objective, or band ≥ level+0.5). The level never drops between assessments.
- Plan: the cycle starts on Mon 2026-12-07 and lasts 2 weeks. The rotation is Mon listening, Tue reading, Wed writing, Thu speaking, Fri weakest. In week 2 of each cycle, Thu = assessment part 1 (listening + reading) and Fri = assessment part 2 (writing + speaking). 2026-12-07 is baseline part 1, and 2026-12-08 is baseline part 2.
- The UI is in Vietnamese. Lesson content is in English, with Vietnamese meanings and explanations.
- No copyrighted passages are copied into lessons. Listening uses links only.
- `answers/` is written only by the browser/user and is never written by the agent.
- Every commit ends with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **The cloud run executes in UTC.** At 22:00 UTC Sunday the local date is already Monday. `todayLocal()` must return the Asia/Ho_Chi_Minh date (pinned in Task 1).
2. **Agent-written text containing `<`, `&` or `</script>`** must not break the lesson page or inject markup. Serialization escapes `<`, and the renderer uses `textContent`. The only exception is `writing.visual`, which is trusted agent-authored SVG/HTML (pinned in Tasks 3 and 5).
3. **Completion answers that differ in case, surrounding spaces, punctuation or articles** ("The harbour." vs "harbour") must be marked correct (pinned in Task 2).
4. **Chrome speech recognition stops by itself** after silence or about 60 s. While recording is on, the recorder must restart, and the transcript collected so far must be kept (pinned in Task 6).
5. **A reload or closed tab mid-lesson** must not lose a half-written essay or transcripts. Drafts autosave to localStorage and are restored (pinned in Task 5). Picking the wrong folder in "Kết nối thư mục" must be refused (pinned in Task 6).

---

## File Map

```
.gitignore  package.json  README.md  AGENT.md  sync.sh
index.html  progress.html
assets/core.js        pure logic (UMD: window.Core / module.exports)
assets/style.css
assets/app.js         index page: week/month/list, filters, today card
assets/lesson.js      lesson renderer, scoring UI, TTS, drafts, feedback display
assets/submit.js      folder connect (FS Access + IndexedDB), write answers, download fallback
assets/speech.js      speech recognition recorder
assets/progress.js    progress page
templates/lesson.html lesson shell with {{TITLE}} and {{LESSON_JSON}} placeholders
data/plan.js  data/progress.js  data/lessons.js  data/listening-sources.js
data/feedback/.gitkeep  answers/.gitkeep  lessons/
scripts/datafile.js   read/write data/*.js
scripts/validate.js   validateLesson / validateFeedback (also exported)
scripts/today.js      CLI: what to do today
scripts/add-lesson.js CLI: lesson JSON → lessons/<id>.html + manifest
scripts/add-feedback.js CLI: feedback JSON → data/feedback/<id>.js + progress + manifest
docs/schema.md
tests/*.test.js  tests/fixtures/*.json
```

---

### Task 1: Repo scaffold, data files, date/plan logic

**Files:**
- Create: `.gitignore` (`node_modules/`, `.DS_Store`, `tmp/`), `package.json` (`{"name":"english-study","private":true,"scripts":{"test":"node --test tests/"}}`), `answers/.gitkeep`, `data/feedback/.gitkeep`
- Create: `data/plan.js`, `data/progress.js`, `data/lessons.js` (`window.LESSONS = [];`)
- Create: `assets/core.js`
- Test: `tests/plan.test.js`

**Interfaces:**
- Produces in `assets/core.js` (UMD: `module.exports` in Node, `window.Core` in browser):
  - `SKILLS = ['listening','reading','writing','speaking']`
  - `todayLocal(tz: string, now?: Date) -> 'YYYY-MM-DD'` (via `Intl.DateTimeFormat('en-CA',{timeZone})`)
  - `weekdayOf(iso) -> 1..7` (Mon=1), `addDays(iso, n) -> iso`, `daysBetween(a, b) -> int` (all in UTC arithmetic on date-only strings)
  - `weakestSkill(levels: {listening,reading,writing,speaking}) -> skill`
  - `planForDate(plan, iso, levels) -> {kind:'none'} | {kind:'lesson', skill, id} | {kind:'assessment', part:1|2, baseline:boolean, skills:[...], id}`
- `data/plan.js`:
  ```json
  {"schemaVersion":1,"timezone":"Asia/Ho_Chi_Minh","cycleStart":"2026-12-07","cycleWeeks":2,
   "rotation":{"1":"listening","2":"reading","3":"writing","4":"speaking","5":"weakest"},
   "assessment":{"week":2,"days":{"4":1,"5":2}},
   "assessmentSkills":{"1":["listening","reading"],"2":["writing","speaking"]},
   "overrides":{"2026-12-07":{"kind":"assessment","part":1,"baseline":true},
                "2026-12-08":{"kind":"assessment","part":2,"baseline":true}}}
  ```
- `data/progress.js`: `{"schemaVersion":1,"target":8.0,"levels":{"listening":6.0,"reading":6.0,"writing":5.5,"speaking":5.5},"levelsSetAt":{"listening":null,"reading":null,"writing":null,"speaking":null},"assessments":[],"history":[]}`

- [ ] **Step 1: `git init`, then create the scaffold files and the three data files above.**
- [ ] **Step 2: Write failing tests in `tests/plan.test.js`:**
  ```js
  const C = require('../assets/core.js');
  const plan = /* parse data/plan.js: strip prefix "window.PLAN = " and trailing ";" */;
  const L = {listening:6,reading:6,writing:5.5,speaking:5.5};
  test('cloud UTC run maps to local Monday', () =>
    assert.equal(C.todayLocal('Asia/Ho_Chi_Minh', new Date('2026-12-06T22:00:00Z')), '2026-12-07'));
  test('baseline overrides', () => {
    assert.deepEqual(C.planForDate(plan,'2026-12-07',L), {kind:'assessment',part:1,baseline:true,skills:['listening','reading'],id:'2026-12-07-assessment-1'});
    assert.equal(C.planForDate(plan,'2026-12-08',L).id, '2026-12-08-assessment-2'); });
  test('rotation', () => {
    assert.deepEqual(C.planForDate(plan,'2026-12-09',L), {kind:'lesson',skill:'writing',id:'2026-12-09-writing'});
    assert.equal(C.planForDate(plan,'2026-12-10',L).skill, 'speaking');
    assert.equal(C.planForDate(plan,'2026-12-11',L).skill, 'writing');   // weakest: W5.5 ties S5.5 → writing
    assert.equal(C.planForDate(plan,'2026-12-14',L).skill, 'listening');
    assert.equal(C.planForDate(plan,'2026-12-21',L).skill, 'listening'); });
  test('assessment days in week 2', () => {
    assert.equal(C.planForDate(plan,'2026-12-17',L).id, '2026-12-17-assessment-1');
    assert.equal(C.planForDate(plan,'2026-12-18',L).baseline, false);
    assert.equal(C.planForDate(plan,'2026-12-31',L).id, '2026-12-31-assessment-1');
    assert.equal(C.planForDate(plan,'2026-12-24',L).kind, 'lesson'); });
  test('weekend is none', () => assert.deepEqual(C.planForDate(plan,'2026-12-12',L), {kind:'none'}));
  test('weakest tie order', () => assert.equal(C.weakestSkill({listening:6,reading:5,writing:5,speaking:7}), 'reading'));
  ```
- [ ] **Step 3: Run `npm test`.** Expected: FAIL (`core.js` exports missing).
- [ ] **Step 4: Implement the Produces functions in `assets/core.js`.** The week in the cycle is `floor(daysBetween(cycleStart, iso)/7) % cycleWeeks + 1`. Overrides win, then assessment days, then rotation.
- [ ] **Step 5: Run `npm test`.** Expected: all PASS.
- [ ] **Step 6: Commit** `feat: scaffold repo, plan data and date logic`.

### Task 2: Scoring and level logic

**Files:**
- Modify: `assets/core.js`
- Test: `tests/scoring.test.js`

**Interfaces:**
- Produces in `core.js`:
  - `normalizeAnswer(s) -> string`: lowercase, trim, strip punctuation `.,;:!?"'()`, drop a leading `a|an|the`, and collapse whitespace.
  - `isCorrect(question, given) -> boolean`: `question.answer` is a string or an array of accepted strings. Each is compared after `normalizeAnswer`. For `tfng`, the values `true|false|not given` are case-insensitive, and `ng` = `not given`.
  - `scoreObjective(questions, responses: {[qid]: string}) -> {correct, total, items:[{id, given, correct:boolean, expected}]}`
  - `rawToBand(correct, total, skill:'listening'|'reading') -> number`: scale to 40 with `Math.round(correct/total*40)`, then use the table below.
  - `targetBand(level) -> min(level+0.5, 9)`
  - `bandToCefr(band) -> 'A2'|'B1'|'B2'|'C1'|'C2'`: <4 A2, 4–5 B1, 5.5–6.5 B2, 7–8 C1, ≥8.5 C2.
  - `applyAssessment(levels, bands, baseline:boolean) -> levels`: if `baseline`, the bands are copied as-is. Otherwise each skill is clamped to `prev ± 1.0`. Bands are rounded to 0.5.
  - `maybeRaiseLevel(level, results:[{pct?:number, band?:number}]) -> level`: if the last 3 results are all strong (`pct>=0.8 || band>=level+0.5`), return level+0.5 (capped at 9). Otherwise return the level unchanged.
- Band tables (raw out of 40 → band; lowest raw for each band):
  - Listening: 39→9, 37→8.5, 35→8, 32→7.5, 30→7, 26→6.5, 23→6, 18→5.5, 16→5, 13→4.5, 10→4, 8→3.5, 6→3, 4→2.5, else 2.
  - Reading (Academic): 39→9, 37→8.5, 35→8, 33→7.5, 30→7, 27→6.5, 23→6, 19→5.5, 15→5, 13→4.5, 10→4, 8→3.5, 6→3, 4→2.5, else 2.

- [ ] **Step 1: Write failing tests:**
  ```js
  assert.ok(C.isCorrect({type:'completion',answer:'harbour'}, '  The Harbour. '));
  assert.ok(C.isCorrect({type:'completion',answer:['10%','ten percent']}, 'Ten percent'));
  assert.ok(C.isCorrect({type:'tfng',answer:'not given'}, 'NG'));
  assert.ok(!C.isCorrect({type:'mcq',answer:'B'}, 'C'));
  assert.deepEqual(C.scoreObjective([{id:'q1',type:'mcq',answer:'A'},{id:'q2',type:'mcq',answer:'B'}], {q1:'A'}).correct, 1);
  assert.equal(C.rawToBand(13,13,'reading'), 9);
  assert.equal(C.rawToBand(10,13,'listening'), 7);   // 31/40
  assert.equal(C.rawToBand(9,13,'reading'), 6.5);    // 28/40
  assert.equal(C.rawToBand(0,10,'reading'), 2);
  assert.equal(C.targetBand(8.5), 9); assert.equal(C.bandToCefr(6), 'B2');
  assert.deepEqual(C.applyAssessment({listening:6,reading:6,writing:5.5,speaking:5.5},{listening:7,reading:6,writing:7.5,speaking:4},false),
                   {listening:7,reading:6,writing:6.5,speaking:4.5});
  assert.equal(C.applyAssessment({writing:5.5},{writing:7.5},true).writing, 7.5);
  assert.equal(C.maybeRaiseLevel(6,[{pct:.9},{band:6.5},{pct:.8}]), 6.5);
  assert.equal(C.maybeRaiseLevel(6,[{pct:.9},{pct:.5},{pct:.8}]), 6);
  assert.equal(C.maybeRaiseLevel(6,[{pct:.9},{pct:.9}]), 6);
  ```
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement the functions in `core.js`.**
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: answer scoring, band conversion and level rules`.

### Task 3: Schema, data I/O and the agent's CLI scripts

**Files:**
- Create: `docs/schema.md`, `scripts/datafile.js`, `scripts/validate.js`, `scripts/today.js`, `scripts/add-lesson.js`, `scripts/add-feedback.js`, `templates/lesson.html`
- Create: `tests/fixtures/lesson-reading.json`, `tests/fixtures/feedback-writing.json`, `tests/fixtures/answers-writing.json`
- Test: `tests/scripts.test.js`

**Interfaces:**
- Consumes: `core.js` (`planForDate`, `todayLocal`, `applyAssessment`, `maybeRaiseLevel`, `rawToBand`).
- `docs/schema.md` documents these shapes (schemaVersion 1). It is the contract that `lesson.js`, `submit.js` and AGENT.md follow:
  - **LESSON**: `{schemaVersion, id, date, type:'lesson'|'assessment', part?, title, band, cefr, minutes, focus, sections:[Section]}`
  - **Section**: `{skill, intro, vocab:[{term, ipa, pos, vi, example}], grammar:{title, explanationVi, examples:[string]}|null, <skill>: Body}`
    - `listening: {resources:[{title, url, source, durationMin, transcriptAvailable:boolean}], tasks:[string], questions:[Question], selfReport:{total:int}|null}`
    - `reading: {passageTitle, paragraphs:[string], questions:[Question]}`
    - `writing: {task:'task1'|'task2', prompt, visual:string|null /*trusted SVG/HTML*/, minWords, timeLimitMin, tips:[string]}`
    - `speaking: {part1:[{id, q}], part2:{id, cue, bullets:[string], prepSec:60, talkSec:120}, part3:[{id, q}]}`
  - **Question**: `{id, level:'easy'|'medium'|'hard', type:'tfng'|'mcq'|'completion'|'matching', prompt, options?:[string], answer:string|[string], explanation}`
  - **ANSWERS** (`answers/<id>.json`): `{schemaVersion, lessonId, submittedAt (ISO), timeSpentSec, sections:[{skill, objective:{correct,total,band,items}|null, selfReported:{correct,total}|null, writing:{task, text, wordCount}|null, speaking:[{id, part, prompt, transcript, durationSec}]|null}]}`
  - **FEEDBACK** (`data/feedback/<id>.js`, `window.FEEDBACK = window.FEEDBACK || {}; window.FEEDBACK["<id>"] = <JSON>;`): `{schemaVersion, lessonId, gradedAt, answersSubmittedAt, overall:{summaryVi, nextFocus}, sections:[{skill, band, criteria:{[code]:band}|null, pct:number|null, summary, corrections:[{original, better, why}], vocabUpgrades:[{from, to}], rewrite:string|null}]}`
  - **LESSONS manifest entry**: `{id, date, type, skill /* 'assessment' for assessments */, part?, title, band, minutes, summary, file, gradedAt:null|ISO}`
- `scripts/datafile.js`: `readData(path, name) -> object`, `writeData(path, name, obj)` (serializes with `<` → `<`), `serialize(name, obj) -> string`.
- `scripts/validate.js`: `validateLesson(obj) -> string[]` (errors), `validateFeedback(obj) -> string[]`. These check the required fields, skill ids, the id/date/type consistency, that every Question has an answer and the mcq/matching answer is among `options`, and that `paragraphs`/`resources` are non-empty for their skills.
- CLI (all accept `--root <dir>`, default the repo root, so tests can use temp dirs):
  - `node scripts/today.js [--date YYYY-MM-DD]` prints JSON `{date, plan, levels, targetBand, lessonExists, pendingGrading:[id]}`. `pendingGrading` lists the answers with no feedback, or whose `submittedAt` is newer than the feedback's `answersSubmittedAt`.
  - `node scripts/add-lesson.js <lesson.json>` validates (exit 1 with the errors printed if invalid). It refuses if the id already exists, unless `--force` is given. It writes `lessons/<id>.html` from the template, appends or updates the manifest entry (sorted by date), and prints the path.
  - `node scripts/add-feedback.js <feedback.json>` validates, then writes `data/feedback/<id>.js` and sets the manifest `gradedAt`. It replaces the `history` entries in `progress` that share this `lessonId` with `{lessonId, skill, date, pct, band}` per section. For an assessment, it calls `applyAssessment` (baseline flag from the plan), pushes onto `assessments`, and resets `levelsSetAt`. For a lesson, it calls `maybeRaiseLevel` with that skill's history since `levelsSetAt`, and when the level rises it sets `levelsSetAt[skill]` to the lesson date.
- `templates/lesson.html`: a full page with `<title>{{TITLE}}</title>`, links to `../assets/style.css`, `<main id="lesson">`, `<script>window.LESSON = {{LESSON_JSON}};</script>`, then `../assets/core.js`, `speech.js`, `submit.js` and `lesson.js`.

- [ ] **Step 1: Write `docs/schema.md`** with the shapes above and one short example for each.
- [ ] **Step 2: Write failing tests in `tests/scripts.test.js`.** Each test copies `data/`, `templates/` and `lessons/` into an `fs.mkdtempSync` root:
  - `serialize` escapes: `serialize('X',{t:'</script>'})` does not contain `</script>`, and `readData` round-trips it.
  - `validateLesson(fixture)` returns `[]`. With `sections[0].reading.questions[0].answer` deleted, the errors are non-empty.
  - `add-lesson` writes `lessons/2026-12-10-reading.html` containing `window.LESSON =`. The manifest has 1 entry. A second run exits non-zero, and `--force` succeeds with the manifest still at 1 entry.
  - `today --date 2026-12-09` gives `plan.id === '2026-12-09-writing'` and `lessonExists === false`. After an answers fixture is written to `answers/2026-12-09-writing.json`, `pendingGrading` contains that id.
  - `add-feedback` (writing fixture, band 6.5) leaves `pendingGrading` empty, sets the manifest `gradedAt`, and puts 1 entry in history. Running it again still leaves 1 history entry.
  - An assessment feedback for `2026-12-08-assessment-2` with writing 7.5 sets `levels.writing` to 7.5 (baseline). Then `2026-12-18-assessment-2` with writing 9 gives 8.5 (clamped).
- [ ] **Step 3: Run `npm test`.** Expected: FAIL.
- [ ] **Step 4: Implement the files.**
- [ ] **Step 5: Run `npm test`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: schema contract and agent CLI scripts`.

### Task 4: Visual system and home page (week / month / list)

**Files:**
- Create: `assets/style.css`, `index.html`, `assets/app.js`
- Create (dev only, gitignored under `tmp/`): sample manifest entries for checking the page visually

**Interfaces:**
- Consumes: `window.LESSONS`, `window.PLAN`, `window.PROGRESS`, `Core.planForDate`, `Core.todayLocal`, `Core.addDays`, `Core.weekdayOf`.
- Produces: CSS custom properties `--c-listening`, `--c-reading`, `--c-writing`, `--c-speaking` and `--c-assessment`, plus the classes `.chip[data-skill]` and `.badge-status[data-status="todo|submitted|graded"]`, all reused by the lesson and progress pages. Light and dark come from `prefers-color-scheme`.
- Status rule (in `app.js`): `graded` if `entry.gradedAt`, `submitted` if `localStorage['submitted:'+id]`, otherwise `todo`.

- [ ] **Step 1: Invoke the `frontend-design:frontend-design` skill** and settle the look: a reading-first study site in Vietnamese, comfortable for 60 minutes, one colour per skill.
- [ ] **Step 2: Build `index.html` and `app.js`.**
  - The header has nav links "Lịch học" and "Tiến độ".
  - A today card shows today's planned item from `planForDate`. If its manifest entry exists, it links to the lesson; otherwise it shows "Bài hôm nay sẽ có lúc 05:00", and at weekends "Cuối tuần — nghỉ hoặc ôn lại".
  - Tabs "Tuần", "Tháng" and "Danh sách", with prev/next/today navigation for week and month.
  - Filter chips "Tất cả", "Nghe", "Đọc", "Viết", "Nói" and "Đánh giá".
  - Calendar cells show the manifest entries, and also *planned* future items in a muted style.
  - The list is newest first, with date, skill chip, title, band, minutes and status.
  - The tab and filter persist in `location.hash`.
- [ ] **Step 3: Verify in the built-in browser.** Open `file:///Users/cephas/Workspace/Learn/english/index.html` with ~8 sample entries temporarily placed in `data/lessons.js` (restore it afterwards). Check that week/month/list render; that the filter "Viết" shows only writing items; that 2026-12-17 and 2026-12-18 show planned assessments; that reload keeps the tab; and that there are no console errors. Take a screenshot at desktop width and dark mode.
- [ ] **Step 4: Restore `data/lessons.js` to `window.LESSONS = [];`, then commit** `feat: home page with week, month and list views`.

### Task 5: Lesson page renderer

**Files:**
- Create: `assets/lesson.js`
- Create (dev only, under `tmp/`): one rendered lesson per skill made with `add-lesson.js --root tmp/site`

**Interfaces:**
- Consumes: `window.LESSON` (schema in Task 3), `Core.scoreObjective`, `Core.rawToBand`, `Submit.submit(answers)` and `Submit.status()` from Task 6, and `Speech.createRecorder` from Task 6. (Task 6 lands after this one, so guard with `if (window.Submit)` and `if (window.Speech)` until then.)
- Produces: `LessonPage.collectAnswers() -> ANSWERS` (schema in Task 3) and the draft key `draft:<lessonId>` in localStorage.

- [ ] **Step 1: Render everything with `textContent`/`createElement`.** The only `innerHTML` is `writing.visual`.
  - Header: date, title, skill chip(s), band + CEFR, minutes, focus.
  - Per section: intro; vocabulary table with a 🔊 button (`speechSynthesis`, preferring an `en-GB` voice and falling back to `en-US`); the grammar box.
  - **Listening:** resource cards with external links (`target=_blank rel=noopener`), tasks, questions, and a self-report input if `selfReport`.
  - **Reading:** passage paragraphs numbered A, B, C and so on, and questions grouped Easy/Vừa/Khó, rendered by type (tfng radios, mcq radios, matching select, completion input). A "Kiểm tra" button scores the section, shows ✓/✗ with the explanation, and shows `rawToBand` as "≈ band X".
  - **Writing:** prompt, visual, tips, a countdown timer (`timeLimitMin`, start/pause), a textarea with a live word count, and a warning under `minWords`.
  - **Speaking:** questions, with the per-question recorder UI coming from Task 6.
  - **Feedback:** inject `<script src="../data/feedback/<id>.js">`. On load, if `FEEDBACK[id]` is present, show a "Nhận xét" panel at the top with bands, criteria, corrections, vocab upgrades and the rewrite. On error, show "Chưa chấm" (if submitted) or nothing.
- [ ] **Step 2: Autosave drafts.** On every input, debounced by 500 ms, save every field, every objective choice and every transcript to `localStorage['draft:'+id]`, and restore them on load.
- [ ] **Step 3: Verify in the built-in browser** with the dev lesson containing a reading passage that has `<b>&</b>` in a paragraph:
  - The text shows literally and is not bold.
  - Answering "  The Harbour. " to a completion question with answer `harbour` scores correct.
  - After typing 50 words in writing and reloading, the 50 words are still there.
  - A dev feedback file renders in the Nhận xét panel.
  - There are no console errors.
- [ ] **Step 4: Commit** `feat: interactive lesson page renderer`.

### Task 6: Submission to disk and speech recording

**Files:**
- Create: `assets/submit.js`, `assets/speech.js`
- Modify: `assets/lesson.js` (wire up the submit button and the recorders)

**Interfaces:**
- Produces `window.Submit`:
  - `connect() -> Promise<boolean>`: calls `showDirectoryPicker({mode:'readwrite'})`. If the picked folder lacks `index.html` or `data/plan.js`, it rejects with "Thư mục không đúng — hãy chọn thư mục english". Otherwise it stores the handle in IndexedDB (db `english-study`, store `handles`, key `root`).
  - `status() -> Promise<'connected'|'needs-permission'|'none'|'unsupported'>`
  - `submit(answers) -> Promise<'written'|'downloaded'>`: if connected (requesting permission if needed), it writes `answers/<lessonId>.json` (creating `answers/`). Otherwise it triggers a download of `<lessonId>.json`. Either way it sets `localStorage['submitted:'+id] = submittedAt`.
- Produces `window.Speech.createRecorder({lang:'en-US', onUpdate(text, interim), onState(state)}) -> {start(), stop(), getTranscript(), getDurationSec()}`. This uses `webkitSpeechRecognition` with `continuous=true` and `interimResults=true`. On `onend`, if the recorder is still in the recording state, it calls `start()` again and keeps the finalized text. Duration is wall-clock time between start and stop, summed across sessions. If `webkitSpeechRecognition` is missing, the UI says "Trình duyệt không hỗ trợ — hãy gõ câu trả lời" and the transcript box stays editable.
- `lesson.js` wiring:
  - A "Kết nối thư mục" button and status pill sit in the lesson header and on index.
  - Each speaking question has Ghi âm/Dừng buttons, an editable transcript and a duration display. Part 2 has a 60 s prep countdown, then auto-starts recording, with a 120 s talk timer that auto-stops.
  - "Nộp bài" builds `collectAnswers()`. If feedback for this id already exists, it confirms first with "Bài này đã được chấm. Nộp lại sẽ được chấm lại vào sáng mai." It then calls `Submit.submit` and shows "Đã lưu answers/<id>.json — nhớ chạy ./sync.sh" or "Đã tải file — chép vào thư mục answers/ rồi chạy ./sync.sh".

- [ ] **Step 1: Implement `submit.js` and `speech.js`, and wire them into `lesson.js`.**
- [ ] **Step 2: Verify in the built-in browser.**
  - In the console, `typeof showDirectoryPicker` and `typeof webkitSpeechRecognition` are both `'function'`.
  - With no folder connected, "Nộp bài" triggers the download path and sets `submitted:` in localStorage.
  - A simulated `onend` during recording (call the recognition's `onend` from the console) restarts it and keeps the text.
  - The pickers and the microphone need a human: list them for the user's one-time check in Task 9 rather than skipping silently.
- [ ] **Step 3: Commit** `feat: submit answers to folder and speech transcription`.

### Task 7: Progress page

**Files:**
- Create: `progress.html`, `assets/progress.js`

**Interfaces:**
- Consumes: `window.PROGRESS`, `window.LESSONS`, `Core.bandToCefr`, and the CSS variables from Task 4.

- [ ] **Step 1: Build the page.**
  - Four skill cards: current level, CEFR, and a bar toward the 8.0 target.
  - An inline SVG line chart of assessment bands per skill over time. Y axis 4–9, colours from the skill variables, one dot per assessment, and a dashed target line at 8.0. With 0 assessments it shows "Chưa có bài đánh giá — bài đầu vào ngày 07/12".
  - Stats: number of lessons graded, number submitted (localStorage), and the current streak of weekdays with a submission.
  - A table of assessments with links to the posts.
  - The 5 most recent feedback summaries, taken from manifest entries with `gradedAt`, each linking to its lesson.
- [ ] **Step 2: Verify in the built-in browser** with a temporary `progress.js` holding 3 assessments. Check that the chart has 4 lines with 3 points each and that the empty state shows when `assessments: []`. Restore the file afterwards.
- [ ] **Step 3: Commit** `feat: progress page`.

### Task 8: Listening source bank and baseline assessments

**Files:**
- Create: `data/listening-sources.js` (`window.LISTENING_SOURCES = [...]`)
- Create via the CLI: `lessons/2026-12-07-assessment-1.html` and `lessons/2026-12-08-assessment-2.html`, and their manifest entries

**Interfaces:**
- Source entry: `{id, title, url, provider, level:'B1'|'B2'|'C1', bandMin, bandMax, topic, durationMin, transcript:boolean, kind:'podcast'|'talk'|'ielts-practice'|'news', checkedAt}`.

- [ ] **Step 1: Curate ≥30 sources.** Spread them across B1/B2/C1 from BBC Learning English (6 Minute English and similar), British Council LearnEnglish (listening skills), TED/TED-Ed, and the official IELTS sample listening from ielts.org, British Council and IDP. Prefer pages with transcripts. Include ≥6 business/meeting topics.
- [ ] **Step 2: Verify every URL with `curl -sL -o /dev/null -w '%{http_code}' <url>`.** Keep only 200s and set `checkedAt` to today. Report how many were dropped.
- [ ] **Step 3: Write the baseline part 1 as JSON** (`tmp/2026-12-07-assessment-1.json`):
  - Listening section: 2 bank resources with transcripts (one B2, one C1). Write questions only from the transcript actually read, ~10 questions. If no transcript can be read, use `selfReport`.
  - Reading section: an original ~800-word academic passage at band 6.5–7, with 13 questions mixing tfng, matching headings and completion across easy/medium/hard.
  - Both sections carry vocabulary. `minutes: 60`.
- [ ] **Step 4: Write the baseline part 2 as JSON:**
  - Writing: Task 2 opinion essay, `timeLimitMin: 40`, `minWords: 250`.
  - Speaking: full Part 1 (4 q), Part 2 cue card and Part 3 (3 q).
  - `minutes: 60`.
- [ ] **Step 5: Run `node scripts/add-lesson.js` for both.** Expected: exit 0. Then `node scripts/today.js --date 2026-12-07` shows `lessonExists: true`.
- [ ] **Step 6: Open both lessons in the built-in browser** and do a full pass: reading "Kiểm tra" works, links open, and there are no console errors.
- [ ] **Step 7: Commit** `content: listening source bank and baseline assessments`.

### Task 9: Agent instructions, sync script, GitHub and cloud schedule

**Files:**
- Create: `AGENT.md`, `sync.sh` (chmod +x), `README.md`

**Interfaces:**
- Consumes: every CLI in Task 3, `docs/schema.md`, and `data/listening-sources.js`.

- [ ] **Step 1: Write `AGENT.md`, the full instructions for the daily run.**
  1. `node scripts/today.js`
  2. For each id in `pendingGrading`: read `answers/<id>.json` and the lesson's `window.LESSON`. Grade using the condensed band descriptors written into AGENT.md (Writing TR/TA, CC, LR, GRA; Speaking FC, LR, GRA, P, with pronunciation judged only indirectly and the feedback saying so). Objective sections use `pct` from the answers and `rawToBand`. Write the feedback JSON to `tmp/` and run `add-feedback.js`.
  3. If `plan.kind === 'none'` or `lessonExists`, skip to step 6.
  4. Read the last 10 lessons' focus and vocabulary to avoid repeats. Write the lesson JSON at `targetBand`, following the per-skill content rules from the spec. Listening comes from the bank: check the link with curl if web access works; write questions only from a transcript actually read, otherwise use `selfReport`. Writing alternates Task 2 and Task 1 (look at the previous writing lesson's `task`), and Task 1 draws its chart as inline SVG or an HTML table in `visual`. Reading rotates question types. Weekly themes rotate, with business/meeting English about 1 in 4. Assessment parts follow the Task 8 structure.
  5. `node scripts/add-lesson.js tmp/<id>.json`. If validation fails, fix it and retry up to 3 times.
  6. `npm test`. Then `git add -A lessons data && git commit -m "lesson: <id>"` (or `"grade: …"`) and `git push`. Never touch `answers/`. Never delete lessons.
- [ ] **Step 2: Write `sync.sh`:** `set -e; git pull --rebase --autostash; git add answers; git diff --cached --quiet || git commit -m "answers: $(date +%F)"; git push`.
- [ ] **Step 3: Write `README.md`** in Vietnamese: the daily loop (pull → open index.html → study → Nộp bài → `./sync.sh`) and the one-time setup (connect the folder in Chrome).
- [ ] **Step 4: Dry-run AGENT.md locally.** Copy the repo to `tmp/dryrun` and follow AGENT.md for `--date 2026-12-09` there. Check that it produces a valid writing lesson, that `npm test` passes, and that the page renders. Delete `tmp/dryrun`; nothing from it is committed.
- [ ] **Step 5: Ask the user, and only then create the remote** with `gh repo create <name> --private --source . --push`. Get the user's OK on the repo name before running it.
- [ ] **Step 6: Create the cloud scheduled task.** Invoke the `schedule` skill: repo = the new GitHub repo, cron `0 22 * * 0-4` (UTC), prompt "Follow AGENT.md exactly." If the repo isn't connected to Claude yet, tell the user exactly what to click.
- [ ] **Step 7: Trigger one run now.** Expected: it reports nothing to grade and nothing to create on 2026-12-06 (a Sunday local), and it pushes nothing or a no-op. Pull and check `git log`.
- [ ] **Step 8: Hand the user the one-time Chrome checks:** connect the folder, record one speaking answer with the microphone, and submit a test answer, then delete the test answer.
- [ ] **Step 9: Commit and push** `docs: agent instructions, sync script, README`.

---

## Self-review notes

- Spec coverage:
  - Calendar, list and filter: Task 4.
  - Lessons per skill, vocabulary, grammar, Easy/Medium/Hard and TTS: Task 5.
  - Web submission and speech: Task 6.
  - Progress page: Task 7.
  - Assessments, levels and clamps: Tasks 2 and 3.
  - Listening bank and baseline: Task 8.
  - Git loop and cloud schedule: Task 9.
  - Missed days are not backfilled: `today.js` only plans today (Task 3).
- The fortnightly Thu/Fri assessments and the weakest-skill Friday are pinned by tests in Task 1. Re-grading after a re-submit is pinned in Task 3 via `answersSubmittedAt`.
