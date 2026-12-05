# English Study Site + Daily Lesson Agent — Design

Date: 2026-12-05

## Intent and why

The learner is a Vietnamese professional, self-assessed between B1 and B2. They can get by in
English meetings but sometimes miss what a client actually wants. The goal is **IELTS 8.0 in
each of the four skills** (Listening, Reading, Writing, Speaking), not just meeting English.

They study 30–60 minutes every weekday morning from 07:30. A Claude **cloud** scheduled
task runs at 05:00 Mon–Fri against a private GitHub repo. It creates that day's lesson and
pushes it, so a fresh lesson is waiting when they `git pull` and sit down. A static site shows the lessons (calendar and list views, filtered by
skill), lets them do and submit the exercises in Chrome, and tracks their level over time.
A 4-skill assessment every two weeks measures progress and sets the difficulty for the next
two weeks.

Reference for lesson *structure* (not content): forumflashstudy.com. Each lesson there has
short theory, then exercises at Easy/Medium/Hard. Vocabulary comes with Vietnamese meaning,
an example and pronunciation, organised by IELTS topic and CEFR level.

## Goals

- One lesson per weekday, generated at 05:00, sized for 30–60 minutes.
- Each lesson belongs to exactly **one** skill: Listening, Reading, Writing or Speaking.
  Vocabulary and grammar sit inside each lesson, tied to that skill (for example collocations
  for a Writing Task 2 topic). They are not lessons of their own.
- Site home page: week view, month view and list view, filterable by skill.
- Lessons are done and submitted on the page in Chrome. Submissions are written as files in
  this folder, where the next scheduled run reads and grades them.
- A progress page with a band per skill over time, assessment history, and the current
  working level per skill.
- An assessment every 2 weeks covering all four skills. Its results drive difficulty.
- Difficulty rises gradually: from roughly B1+/IELTS 5.5–6.0 toward C1/IELTS 8.0.

## Non-goals

- Accounts, cloud sync, mobile support, hosting. It is local and Chrome on the Mac only.
- Spaced-repetition flashcards (could come later).
- Real pronunciation scoring from audio.
- Support for Safari or Firefox beyond a fallback download button.

## Anti-goals (a failure even if it works)

- Copying copyrighted material, such as ForumFlash lessons or Cambridge test passages,
  into lessons. All reading passages, questions and examples are written by the agent.
  Listening uses **links** to external sources.
- Needing a build step, a running server or `npm install` to view the site.
- Lessons that ignore the learner's results and stay at one level forever.
- Dead or paywalled listening links handed out as the day's main task.

## Constraints

- The site works by opening `index.html` from disk (`file://`) in Chrome. `fetch()` of local
  JSON is blocked on `file://`, so data is loaded through `<script src="data/*.js">` files
  that assign to `window.*`.
- Writing to disk from the page uses the **File System Access API**
  (`showDirectoryPicker`). The user picks the `english` folder once. The handle is kept in
  IndexedDB, and Chrome may ask to re-grant permission once per session with one click.
  If no folder is connected, a fallback "Tải file bài làm" button downloads the JSON so the
  user can drop it into `answers/`.
- Speaking uses the Web Speech API (`webkitSpeechRecognition`, `lang=en-US`, continuous,
  interim results) to produce a transcript, together with the speaking duration. The agent
  cannot hear audio, so it grades from the transcript. Pronunciation is judged only
  indirectly, through words the recogniser got wrong, and the feedback says so.
- **Git sync (user's choice).** This folder is a local git repo pushed to a **private**
  GitHub repo. The scheduled task is a Claude **cloud** scheduled task (created with
  `/schedule`) on that repo, cron `0 5 * * 1-5` in Asia/Ho_Chi_Minh (22:00 UTC Sun–Thu). It
  commits directly to the default branch and pushes; it does not open PRs. It runs whether or
  not the Mac is awake. If a run fails, there is no backfill and the next run just makes that
  day's lesson.
- **Daily loop for the user:** `git pull` → open `index.html` locally → study and submit
  (the browser writes into the local `answers/`) → commit and push. A `sync.sh` script does
  pull-rebase, add `answers/`, commit and push in one command. The user only ever writes
  `answers/` and the agent never writes it, so the two sides do not conflict. Answers
  pushed after 05:00 are graded the following weekday.
- GitHub Pages is not used. The site is still opened from disk.
- UI language is Vietnamese. Lesson content is in English, with short Vietnamese
  explanations for grammar and word meanings.

## Approaches considered

- **A. Plain HTML + `data/*.js` manifests (chosen).** Each lesson is a self-contained HTML
  file that uses shared CSS/JS. The home and progress pages read `window.LESSONS` and
  `window.PROGRESS`. The agent only adds or edits files. There is no build and no server,
  and it opens with a double-click.
- **B. Markdown lessons + a static-site build.** Lessons are nicer to author, but every run
  needs a build step and Node or Python, which adds a way to fail for little gain.
- **C. Small local server for submissions.** Works in every browser, but the user has to
  start a server every morning. Rejected because the user uses Chrome, so the File System
  Access API covers the need.

The user chose to submit on the web, in Chrome. Approach A was the builder's recommendation
and fits that choice.

## Weekly rhythm (builder's proposal, user may adjust)

| Day | Week 1 | Week 2 |
|-----|--------|--------|
| Mon | Listening | Listening |
| Tue | Reading | Reading |
| Wed | Writing | Writing |
| Thu | Speaking | **Assessment part 1: Listening + Reading** |
| Fri | Weakest skill (lowest current band; ties broken L→R→W→S) | **Assessment part 2: Writing + Speaking** |

- The cycle is 2 weeks. The first cycle starts **Mon 2026-12-07** with a **baseline
  assessment**: Mon 12-07 = part 1 (Listening + Reading), Tue 12-08 = part 2 (Writing +
  Speaking). Normal lessons start Wed 12-09. The first regular assessment falls on the
  Thursday and Friday of the week starting 2026-12-14, which is week 2 of the first cycle.
  After that, assessments repeat every 2 weeks.
- The plan lives in `data/plan.js` (`window.PLAN`): cycle start date, weekday→skill
  rotation, assessment days. The agent works out "what is today" from this file plus the
  date, so the user can edit the rotation without touching the agent prompt.
- An assessment is a post of type `assessment`, not a skill lesson. It appears on the
  calendar with its own colour. It is about 60 minutes per part.

## Lesson content per skill

Every lesson has a header (date, skill, CEFR/IELTS target level, estimated minutes, focus)
and a **Vocabulary** block of 8–12 items: word/phrase, IPA, part of speech, Vietnamese
meaning, an example sentence, and a 🔊 button using `speechSynthesis` with an en-GB voice
if available. Most lessons also have one **Grammar/Language focus** point that serves the
skill, with a short Vietnamese explanation and examples. Exercises come at Easy / Medium /
Hard, following the ForumFlash pattern.

- **Listening:** 1–2 external resources chosen to match the current level. Source pool, in
  order of preference: BBC Learning English (6 Minute English and others, which have
  transcripts), British Council LearnEnglish listening, TED/TED-Ed talks (transcripts), and
  official IELTS sample listening from ielts.org, British Council or IDP. Later in the plan:
  podcasts and news at natural speed. The lesson gives: why this resource, pre-listening
  vocab, a listening task to do (gist, then detail), and questions. If the agent could read
  the source's transcript during the run, the questions are auto-scored on the page.
  Otherwise the lesson uses the source's own exercises and the user enters a self-reported
  score that is submitted with the lesson. The agent must check that the link loads
  (HTTP 200, not a paywall) before using it.
- **Reading:** an original IELTS-style passage written by the agent at the target level, with
  IELTS question types rotated across lessons (T/F/NG, matching headings, sentence
  completion, multiple choice, summary completion). Auto-scored on the page, with
  explanations shown after submitting.
- **Writing:** alternates Task 2 and Task 1 (Task 1 uses a chart/table drawn as an inline SVG
  or HTML table by the agent). Includes a model-structure tip, a timer, and a word counter.
  The answer is submitted. Next morning's feedback: a band for each of the four criteria
  (TR/TA, CC, LR, GRA), an overall band, specific corrections, upgraded vocabulary, and a
  rewritten version of the learner's own essay.
- **Speaking:** IELTS Part 1 (3–4 questions), Part 2 cue card (1-minute prep timer and
  2-minute talk timer), and Part 3 (2–3 questions). Each answer is recorded through speech
  recognition into an editable transcript (the user may fix recogniser errors, but is asked
  not to improve the wording). Duration per answer is recorded. Feedback covers FC, LR, GRA
  and pronunciation (indirect), with better phrasings.
- Meeting/client English shows up as a recurring topic theme, for example listening to
  business discussions, speaking about clarifying and paraphrasing, and writing emails, but
  it is not the focus.

## Submission and grading loop

1. The user does the lesson and presses **Nộp bài**. The page writes
   `answers/<lessonId>.json`: lessonId, skill, submittedAt, auto-scored results (if any),
   free-text answers, speaking transcripts with durations, self-reported scores, and time
   spent. Re-submitting overwrites the file, and the page warns first if feedback already
   exists.
2. The 05:00 run first grades **every** `answers/*.json` that has no matching
   `data/feedback/<lessonId>.js`. It writes `window.FEEDBACK = {...}` there, and the lesson
   page loads it with a `<script>` tag. If the file is missing, the page shows "Chưa chấm" or
   "Chưa nộp".
3. After grading, the run updates `data/progress.js` and then creates today's lesson.

`lessonId` = `YYYY-MM-DD-<skill>` (or `YYYY-MM-DD-assessment-1|2`).

## Progress and level

`data/progress.js` (`window.PROGRESS`):
- `levels`: current working band per skill (start: L 6.0, R 6.0, W 5.5, S 5.5 until the
  baseline sets real values).
- `assessments`: list of `{date, bands: {L, R, W, S}, overall, notes}`.
- `history`: per graded lesson `{lessonId, skill, score or band}`.

Rules:
- An assessment sets each skill's level to the assessed band.
- Between assessments, the agent may raise a skill's working level by 0.5 after 3
  consecutive strong lessons in that skill (≥80% objective, or ≥ level+0.5 band). It never
  lowers the level between assessments.
- The target content difficulty for a lesson is level +0.5. Stretch, not crush.

The progress page shows: a line chart of bands per skill per assessment (inline SVG, no
library), the current level per skill against the 8.0 target, a streak and completion count,
and recent feedback highlights. It links to each assessment post.

## Site pages and files

```
index.html            Home: Week / Month / List tabs, skill filter chips, today's lesson card
progress.html         Progress page
lessons/<lessonId>.html
assets/style.css      Shared styles; one colour per skill + assessment
assets/app.js         Calendar/list rendering, filters
assets/lesson.js      Quiz scoring, timers, TTS, speech recognition, folder connect, submit
data/plan.js          window.PLAN
data/lessons.js       window.LESSONS = [{id, date, type:"lesson"|"assessment", skill, title,
                       level, minutes, summary, file}]
data/progress.js      window.PROGRESS
data/feedback/<lessonId>.js
answers/<lessonId>.json   (written by the browser)
AGENT.md              The daily run's instructions (the scheduled task prompt points here)
```

- Status on the calendar and list: not done / submitted / graded. It comes from the existence
  of feedback and from a submission flag the page keeps in localStorage. The page cannot
  list `answers/` on `file://` without the folder handle, but it can when connected.
- Lesson pages are generated from a shared template so they all look and behave the same.
  The agent fills a data block (`window.LESSON = {...}`) and the shared `lesson.js` renders
  it. This keeps each generated file small and consistent.

## The daily run (AGENT.md)

Every weekday at 05:00:
1. Read `data/plan.js`, `data/progress.js`, `data/lessons.js`, and the last ~10 lessons'
   topics and vocabulary, to avoid repeats.
2. Grade ungraded submissions → `data/feedback/*.js`, then update `data/progress.js`.
3. Decide today: lesson skill or assessment part, from the plan and the date. Weekends do
   nothing. If today's lesson already exists, stop.
4. Generate `lessons/<lessonId>.html` at level +0.5 and append to `data/lessons.js`.
5. Never edit `answers/`. Never delete lessons.

## Visual direction

Clean reading-first study site in Vietnamese. A distinct colour per skill is used on the
calendar, chips and lesson headers. It must be comfortable to read for 30–60 minutes and
support light and dark mode. Details are left to the builder (use the frontend-design /
hallmark skill).

## Calls made after builder review (designer's calls — user may override)

1. **Web access in the run is not assumed.** Setup creates `data/listening-sources.js`, a
   curated, pre-verified bank of 30+ listening resources tagged by level, topic, and
   whether a transcript is available. The run picks from the bank first. If it has web
   access it may verify links, read transcripts, and add new sources. If it has none, it
   uses self-reported scores. The Listening schema supports both kinds of question.
2. **Unattended run.** The cloud task runs from a cloned copy of the repo with
   file-editing and git tools, and without permission prompts. Setup ends with one manual
   "run now" to confirm that it commits and pushes correctly before the first real 05:00
   run. Web access in cloud runs is available but is still not relied on (see 1).
3. **Setup generates the baseline.** Setup writes the 2026-12-07 (part 1: Listening +
   Reading) and 2026-12-08 (part 2: Writing + Speaking) assessment posts. An assessment post
   is one page with a section per skill, and each section reuses that skill's exercise
   renderer. The 05:00 runs on those days find the post already there, so they only grade.
   The first agent-written lesson is 2026-12-09.
4. **Grading.** AGENT.md contains a condensed rubric based on the public IELTS band
   descriptors (Writing: TR/TA, CC, LR, GRA; Speaking: FC, LR, GRA, P). Bands are given in
   0.5 steps. The baseline sets levels freely. Later assessments may move a skill by at most
   ±1.0 per assessment to dampen grading noise. Objective Reading/Listening scores convert
   with the standard IELTS raw-score→band table, scaled to the number of questions.
5. **Schema contract.** `docs/schema.md` defines `LESSON` (per skill), the `answers/*.json`
   and `FEEDBACK` shapes, and a `schemaVersion` field. Both `lesson.js` and AGENT.md follow
   that file.
6. **Status and re-grading.** "Submitted" comes from localStorage, or from `answers/` when
   the folder is connected; that is acceptable. If an answer file's `submittedAt` is newer
   than its feedback's `gradedAt`, the next run grades it again.
7. **Missed days.** Everything is keyed to the calendar date. A missed day is simply
   skipped, and the rotation does not shift.
8. **Verification** of folder connect and speech recognition uses a real Chromium browser
   (the built-in browser pane). Anything it can't exercise, such as the microphone, is
   checked by the user once.

## Left to the builder

- Exact visual design, typography and calendar layout.
- Exact `LESSON` data schema per skill, and how `lesson.js` renders each exercise type.
- The wording of AGENT.md and the scheduled-task prompt.
- Whether to generate the first baseline assessment now (during setup) or let the first
  05:00 run on Mon 2026-12-07 do it. Recommended: generate it during setup so the flow is
  tested end to end.
