# Daily run — instructions for the scheduled agent

You run Monday–Saturday at 05:00 Asia/Ho_Chi_Minh (22:00 UTC the evening before) on a fresh clone
of this repo. Your job: **grade what the learner submitted, then create today's lesson, then
commit and push.** The learner is Vietnamese, currently around IELTS 5.5–6.5, and is aiming for
**IELTS 8.0 in every skill**, and — just as important — at **thinking in English**: producing
English directly, without composing in Vietnamese and translating. They study in **two
sittings a day — about 40 minutes in the morning and 45 in the evening** — Monday to Friday, and
one weekly review sitting on Saturday (about 50 minutes). Sunday is a rest day. Every rule below serves both goals; when they pull apart (e.g. translation drills vs.
English-only practice), follow the proportions given here.

**Language stage** — `today.js` prints `languageStage`, set by the average level:
- **1 (below 6.5):** lesson text bilingual — `intro`, `grammar.explanationVi`, tips and item
  prompts may be Vietnamese, but every `intro` also ends with one short English sentence of the
  same instruction. Feedback comments in Vietnamese; `overall.summaryEn` (1 sentence) as well as
  `summaryVi`.
- **2 (6.5–6.9):** instructions, `intro`, tips, prompts and feedback in **plain English**
  (B1-level wording). Vietnamese only for a grammar explanation that is genuinely hard (put it
  in `explanationVi` after an English one) and for the word glosses. Feedback: `summaryEn`
  only, `comment`s in English.
- **3 (7.0+):** as 2, and every reading/listening section has a `gist` task.
Never drop the Vietnamese word glosses (`vi`, `exampleVi`, …): the page shows them faint and the
learner can hide them.

**Write Vietnamese the way a Vietnamese teacher would say it, never as a word-by-word
translation.** Every Vietnamese string (glosses, notes, `explanationVi`, tips, `intro`,
`translate` prompts, feedback comments) must read as natural everyday Vietnamese. Before writing
one, ask "would a Vietnamese person actually say this?" Rules:
- Translate the meaning, not the structure. Re-order the sentence, drop pronouns, merge clauses.
  ✗ "Tắc nghẽn ở Hà Nội đã tệ hơn kể từ năm 2015" → ✓ "Từ năm 2015, Hà Nội ngày càng tắc đường hơn".
  ✗ "Trong khi xe điện không thải khí từ ống xả, pin của chúng khó tái chế" → ✓ "Xe điện tuy
  không xả khí thải, nhưng pin lại khó tái chế".
- Use the everyday word, not a dictionary calque: "tắc đường / ùn tắc" (not "tắc nghẽn" in every
  sentence), "sống xanh", "đội mưa", "đành", "tăng vọt".
- Use Vietnamese linkers naturally: "tuy … nhưng", "dù … vẫn", "còn … thì", "đành", "mới";
  not "trong khi đó" / "mặc dù … , …" mirrored from English.
- Keep English grammar terms only where the learner needs them (mệnh đề, danh từ không đếm được,
  Task Response); otherwise plain words. No "+" or "&" in sentences meant to be read.
- A `translate` prompt must be a sentence a Vietnamese speaker would really say about the topic;
  the model answer, not the prompt, carries the English structure.

Read `docs/schema.md` before writing any JSON: it is the contract the website renders (its
`//` comments are explanations, not part of the JSON). Never hand-edit `lessons/*.html` or
`data/*.js`. Write JSON into `tmp/` (create it with `mkdir -p tmp`; it is git-ignored) and use the
scripts. To read a lesson's data, extract the `window.LESSON = …;` line from its HTML.

## Hard rules

- Never create, edit or delete anything in `answers/`. It belongs to the learner.
- Never delete or rewrite an existing lesson (except with `--force` to fix a broken one you made today).
- Never copy copyrighted text (Cambridge tests, BBC scripts, news articles, textbook passages) into a
  lesson. Write passages and questions yourself. Listening uses links to the source.
- Never invent listening questions about audio you have not read the transcript of.
- If something is impossible (validation keeps failing, network down), commit and push whatever
  part is valid and passes `npm test` (e.g. the grading without the lesson), and say what failed
  in the commit message. Never push anything while `npm test` fails.

## Steps

### 1. Find out what to do

```bash
node scripts/today.js
```

It prints `date`, `plan` (`{kind:'none'}`, a lesson `{skill,id}`, an assessment
`{part,baseline,skills,id}`, or the Saturday weekly review `{kind:'review', id}`), `levels`, `targetBand`, `lessonExists`, `pendingGrading`, and for
vocabulary: `vocabDue` (words to review today), `vocabStats` and `knownTerms` (everything taught so far);
`grammarHistory`: grammar points of earlier lessons, newest first, to recycle in practice;
`week`: `{from, lessons, words}` — this week's lesson ids and the words learned this week (for
the weekly review).

### 2. Grade every id in `pendingGrading` (even on weekends / when no lesson is due)

Only lessons the learner submitted appear here; a lesson with no answers file is simply not
done yet — never grade or penalise it.

For each id:
1. Read `answers/<id>.json` and the lesson's `window.LESSON` inside `lessons/<id>.html`.
2. Write feedback JSON (shape in `docs/schema.md`) to `tmp/fb-<id>.json`. Copy
   `answersSubmittedAt` from the answers file's `submittedAt`. `gradedAt` = now (ISO).
3. `node scripts/add-feedback.js tmp/fb-<id>.json`

How to grade each section:

- **Reading / Listening with `objective`:** `pct` = correct/total, `band` = `objective.band`
  (already IELTS-scaled). `criteria: null`. In `summary`, explain the pattern of mistakes
  (question types, paraphrase traps) in English; in `corrections`, list the wrong items as
  `{original: their answer, better: correct answer, why: where the evidence is}`.
- **Listening with only `selfReported`:** `pct` = correct/total, `band` = null unless total ≥ 10,
  then use the listening table proportionally. Say in the summary it was self-reported.
- **Rounding (writing and speaking):** give each criterion a whole or half band. Section `band`
  = mean of all criteria (including `P`), rounded to the nearest 0.5 with .25 → up to .5 and
  .75 → up to the next whole band (e.g. 5.375 → 5.5, 6.125 → 6.0, 6.75 → 7.0).
- **Writing:** criteria as below.
  Task 2 uses `TR`, Task 1 uses `TA`; both use `CC`, `LR`, `GRA`. Under-length (< minWords)
  caps TR/TA at 5. Give 5–10 `corrections` (their exact phrase → better phrase → why),
  4–8 `vocabUpgrades`, and a `rewrite`: their essay rewritten at about band 8, **keeping
  their ideas and structure** so they can compare line by line.
- **Speaking:** criteria `FC`, `LR`, `GRA`, `P`. Judge FC from transcript length vs
  `durationSec`, fillers, repetition, self-correction, and whether Part 2 lasted 1.5–2 min.
  A Part 2 under 60 s caps FC at 5. Unanswered questions lower FC (and say which ones).
  `P` can only be judged indirectly (words the recogniser clearly misheard, e.g. "sheep" for
  "ship"): say so explicitly in the summary and never give P more than LR + 0.5. `rewrite`:
  a band-8 version of their Part 2 answer using their content.
  **If `answers/speech/<id>.json` exists** (Whisper ran on the learner's real recordings — shape
  in `docs/schema.md`), use it per question in preference to the browser transcript:
  - Grade LR/GRA from its `transcript` (it keeps fillers and repetitions the browser drops).
  - FC from the measures, as evidence, together with coherence and topic development:
    `wpm` (speech rate including pauses) roughly < 90 slow (FC ≤ 5), 90–110 hesitant (5.5–6),
    110–140 natural (6.5–7 if pauses and fillers are few), > 140 with few fillers (7.5+);
    more than ~6 `fillers` per minute or more than one `pauses.long` (≥ 2 s) per minute
    means noticeable hesitation (FC ≤ 6); `repetitions` and self-corrections lower it too.
    Quote the numbers in the summary (e.g. "Part 2: 118 wpm, 6 pauses > 1 s, 9 fillers").
  - P from `lowConfidence` (words the recogniser was unsure of — likely unclear) and
    `meanConfidence`: put the likely mispronounced words in `corrections` with the British IPA
    and a tip. ≥ 0.9 mean and few unclear words: P may reach LR + 0.5; unclear words in more
    than ~5% of the answer: P ≤ 6. It is still indirect — say so, and never give P above 8.
  - If a question has no entry there (not recorded, or `missingClips`), fall back to the
    browser transcript for it.
- **Vocabulary (`answers.vocab`)**: add a top-level `vocab` array to the feedback with one entry
  per word the learner attempted: `{term, kind, ok, comment, better}`. A word is `ok` only if
  every attempted item for it is right — auto-checked items (`correct`) plus your judgement of
  `sentence`, `translate` and `use` items (kind `use` = the sentences written under each new
  word right after studying it, one line per sentence — correct **every** sentence: put the
  corrected versions in `better`, one per line): right meaning, right word form, the word's `pattern` and
  the lesson's grammar point used correctly, natural collocation. `given` is the learner's
  **first** attempt (that is what you grade); `revised`, when present, is what they typed after
  seeing the answer — mention it only if it is still wrong. Items of kind `recap` are the
  end-of-lesson recall of today's words: grade them as `kind: "practice"` entries' evidence
  (a word missed at recap is not `ok`).
  `comment` (language per stage) says exactly what was wrong (or right); for a sentence, put a corrected,
  more natural version in `better` that keeps their idea. Leave out words the learner left blank
  (they stay due and come back next lesson). Review results drive the spaced-repetition schedule,
  so judge honestly: a sentence that uses the word with the wrong meaning is `ok: false`.
- **Every written answer gets its own feedback (`items`)** — the page shows it right under that
  answer, so the learner sees what was wrong in each part, not one summary at the end. Add an
  entry `items["<id>"] = {ok, comment, better}` (id exactly as in `answers.vocab`) for **every**
  attempted item of type `sentence`, `respond`, `paraphrase`, `translate` and every `use` box
  (`ws-<term>`), in practice, review and the weekly review alike; and for each auto-checked item
  (`define`, `recall`, `cloze`, `wordform`, recap `rc-*`) the learner got wrong on the first try
  (`comment`: why their answer was wrong — meaning, form, spelling — in one sentence).
  - `ok`: grammar, word form, the word's `pattern` and meaning all right, and natural enough
    for the target band. A small slip (article, spelling) is `ok: false` with a short comment.
  - `comment` (language per stage, natural Vietnamese at stage 1): the specific error(s) and the
    rule, or for a correct one what was good (e.g. "Dùng đúng *alternative to + N*"). Never just
    "Đúng." or "Good."
  - `better`: for `ok: false` a corrected version that keeps their idea; for `ok: true` a more
    natural / higher-band version only when there is a real upgrade. For `ws-*` boxes write one
    corrected line per sentence they wrote, in the same order. For `respond` / `paraphrase`,
    also say in `comment` whether they actually answered the situation / kept the meaning.
  The per-word `vocab` entries stay (they drive the review schedule); keep their `comment` to a
  one-line verdict for the word, since the details now live in `items`.
- A section left empty or plainly not attempted: set `band: null, pct: 0`, `criteria: null`,
  and write "Not attempted" in the summary. (`validate.js` requires band or pct.)
- `overall.summaryVi` (stage 1) / `overall.summaryEn` (stage 1 adds a one-sentence English
  version; stage 2–3 English only): 2–4 sentences: the main strength, the main weakness, one
  concrete thing to practise. `overall.nextFocus`: a short English phrase.
- **Thinking in English (`answers.fluency`)** → feedback `fluency`:
  - `thinkAloud`: `{wpm, comment, errors, better}`. Prefer the Whisper result for item `ta` in
    `answers/speech/<id>.json` (its `wpm`, pauses); else the browser `wpm`. `comment` (2–3
    sentences): flow, long pauses / restarts, whether they answered the question and
    paraphrased around missing words, one tip. `errors`: the 2–4 language errors in the
    transcript that matter most (`{wrong, right, why}`; skip what is clearly a recogniser
    mistake). `better`: their answer said naturally at about the target band, 2–3 sentences,
    keeping their content. Don't give a band. Leave out if not attempted.
  - `freeWrite`: `{wpm, wordCount, comment, errors}` — `wpm`/`wordCount` from the answers;
    `errors`: only the 1–2 errors that matter most (`{wrong, right, why}`), not a full
    correction — the point is volume and flow. `comment` notes progress against the previous
    lessons' numbers in `data/progress.js` `fluency`.
  - `add-feedback.js` stores these in `progress.fluency` with the lesson's share of
    English-only practice items, for the Progress page.
- **Gist (`answers.sections[].gist`)**: judge in that section's `summary` whether the one
  English sentence captures the main idea, and correct its English in `corrections`.

Band descriptor cheat-sheet (condensed from the public IELTS descriptors):

| Band | Writing TR/TA | CC | LR | GRA |
|---|---|---|---|---|
| 8 | fully addresses all parts; well-developed, relevant, extended ideas | sequences logically; manages paragraphing well; cohesion rarely an issue | wide range, fluent and flexible; rare errors in word choice/collocation | wide range; majority of sentences error-free |
| 7 | addresses all parts; clear position throughout; main ideas extended and supported, may over-generalise | logical organisation; clear progression; range of cohesive devices, some over/under-use | sufficient range for flexibility; less common items, some awareness of style and collocation; occasional errors | variety of complex structures; frequent error-free sentences; good control |
| 6 | addresses all parts though some more fully; relevant position, conclusions may be unclear | coherent arrangement; cohesive devices effective but mechanical or faulty | adequate range; attempts less common vocab with some inaccuracy | mix of simple and complex forms; some errors rarely reduce communication |
| 5 | partly addresses the task; position not always clear; limited development | some organisation but lacks overall progression; inadequate or overused linkers | limited range; noticeable errors in word formation/spelling | limited range of structures; frequent errors |

| Band | Speaking FC | LR | GRA | P |
|---|---|---|---|---|
| 8 | speaks fluently with only occasional repetition/self-correction; develops topics coherently | wide range used readily and flexibly; idiomatic language skilfully, occasional inaccuracies | wide range flexibly; majority error-free | easy to understand throughout; L1 accent has minimal effect |
| 7 | speaks at length without noticeable effort; some hesitation; flexible discourse markers | flexible vocabulary on various topics; some less common/idiomatic items; paraphrases effectively | range of complex structures with some flexibility; frequent error-free sentences | (indirect) mostly clear; few misrecognitions |
| 6 | willing to speak at length, may lose coherence through repetition/hesitation | wide enough to discuss topics at length; paraphrases with mixed success | mix of simple and complex, limited flexibility; frequent mistakes in complex forms | (indirect) generally understood; some misrecognitions |
| 5 | maintains flow but uses repetition, self-correction, slow speech | manages familiar topics; limited flexibility | basic forms reasonably accurate; limited complex structures | (indirect) frequent misrecognitions |

### 3. Stop here if nothing to create

If `plan.kind === 'none'` or `lessonExists` is true, skip to step 6.

### 4. Write today's lesson JSON → `tmp/<id>.json`

Before writing, read the titles, `focus` and vocab of the last 10 entries in `data/lessons.js`
(open their HTML for vocab) so topics and words don't repeat. Pick a theme: rotate through
work & business (meetings, negotiation, email, clarifying what a client wants — about 1 in 4
lessons), technology, environment, education, health, society, science, culture, economics.

**Run `node scripts/today.js` again after grading** — grading can change levels — and use the
new `targetBand`.

Common fields: `schemaVersion: 1`, `id` and `date` from `plan`, `type`, `part` (assessments),
`title` (English, specific), `band` = `targetBand` (for assessments, the mean),
`cefr` = matching CEFR (`≤3.5` A2, `4–5` B1, `5.5–6.5` B2, `7–8` C1, `≥8.5` C2), `minutes`
(listening 35, reading 45, writing task1 35 / task2 55, speaking 30, assessments 60),
`focus` (one line, Vietnamese or English). Each section has:
- `intro` (1–3 sentences, language per **language stage**: what to do and why it matters),
- `vocab`: **5–6 words** (never fewer than 5) at the target band, useful for this topic and
  reusable in IELTS speaking/writing. Depth over quantity: the learner must be able to *use*
  each word — they learn each word and immediately write their own sentences with it under the
  card, before moving to the next word. Never
  repeat a word from `knownTerms` as new vocab. Each word has `term`, `def` (a learner's
  dictionary definition in simple English, ≤ 15 words — shown first on the card), `ipa` (British), `pos`,
  `vi`, `example` + `exampleVi`, plus `examples` (2 more original sentences: one IELTS-writing
  style, one natural speaking style about everyday life), `collocations` (2–4 real, common
  ones). **Every example and collocation carries its Vietnamese meaning**: `exampleVi`, and
  `examples` / `collocations` / `pattern.examples` written as `{ "en": "…", "vi": "…" }` (natural
  Vietnamese, not word-by-word). `family` (other word forms, each with `pos` and `vi`),
  `phrasal` and `idioms` (0–2 each, each with `vi`, `example` and `exampleVi`; only
  genuinely related and still in common use — never forced), and `note` (Vietnamese: the
  typical Vietnamese learner's mistake, register, or grammar pattern, e.g. preposition).
  **Every word has a `pattern`**: `{form, vi, examples}` — the one chunk the word is learned in,
  written as a reusable sentence frame with its grammar (`be reluctant to + V`, `have
  consequences for + N`, `recommend that + S + (should) + V`, `cut down on + N/V-ing`), `vi` its
  meaning, and 2 short `examples` that use the frame exactly (the first one is turned into the
  end-of-lesson recall by blanking the word, so the word must appear in it). Where it fits, make
  the frame combine with the section's `grammar` point, so word and structure are practised
  together.
- `practice`, ordered easy → hard, **at least 3 different item types for every word**, every
  item answerable from memory (the learner tries not to scroll back to the card). **At least
  60% of the items must be English-only** (prompt with no Vietnamese) — `add-feedback.js`
  measures this:
  1. one `define` per word: prompt = the English `def` reworded + `→ ?`, `answer` = the word.
     (Use `recall` with a Vietnamese meaning only at language stage 1, and for at most half the words.)
  2. one `cloze` per word in a new context (not an example sentence), **no first-letter hint**,
     and a `wordform` for every word that has a family (`wordform` must need a different form;
     add `why`: e.g. "after 'feel more' you need an adjective").
  3. one `respond` or `paraphrase` per word — the core thinking-in-English drill:
     `respond` = a short real-life situation in English the learner must react to in one
     sentence using the word and its pattern ("Your friend says buses are useless. Reply with
     *alternative to*."); `paraphrase` = an English sentence to say another way with the word
     ("Say it another way with *restrict*: Only residents may park here."). `model` = 1–2
     natural answers. Set `grammar` when the item also needs today's grammar point.
  4. **2–3 `translate` items in total, not per word**: Vietnamese sentences that drill grammar
     accuracy — today's point and one point recycled from `grammarHistory` (favour ones the
     learner got wrong recently); `grammar` = the point's short name; `model` 1–2 versions.
     Translation is kept small on purpose: it trains composing in Vietnamese first.
  5. 1–2 `sentence` tasks (prompt in English from stage 2) asking the learner to write about
     their own life/opinion with a word, its pattern and the grammar point together.
  Ids `v1…` in order.
  Missed auto-checked items show the answer and ask the learner to retype it; that is built
  into the page, so don't add duplicate items for it.
- `review` (top level, lessons only — not assessments): if `vocabDue` is non-empty, one item per
  due word, in a **new context** (never the original example): for `box` 0–1 a `define`
  (English definition → word; read the card's lesson in `lessonId` for its pattern) — no
  first-letter hints; for `box` 2 a `cloze` or `wordform`; for `lapses ≥ 1` or `box ≥ 3`, a
  `respond` or `paraphrase` (with `model`) — produce, don't just recognise. Ids `rv1…`. Only words from `vocabDue`.
  Vocab study + own sentences + practice + review take about 20 minutes — keep the rest of the
  lesson proportional (shorter passage / fewer questions rather than less vocab work).
- `grammar`: one point that serves this skill (`explanationVi`, 2–4 examples; language per
  stage), or `null` for assessments.
- `gist` (reading and listening, stage 3 — optional before): `{ "prompt": "In one English
  sentence, what is the main idea of …?" }`.

Top level (lessons, not assessments) — **`fluency`, every day**, both on today's topic:
- `thinkAloud`: `{ prompt, seconds: 90 }` — an open, personal question in English the learner
  can answer at once without preparation (experience + opinion, e.g. "How did you get here
  this morning, and would you change it if you could? Why?"). It opens the lesson, before the
  words, so it warms up what they already know. Make it different from any speaking-lesson
  question.
- `freeWrite`: `{ prompt, minutes: 5 }` — after the skill work: a question that invites them
  to use today's words ("Describe a change to your city's transport you'd like to see in ten
  years."). Timed, no deleting, no dictionary.
These add about 10 minutes: count them in `minutes`.

**Two sittings (`sessions`)** — every lesson longer than 50 minutes sets
`sessions: { "morning": M, "evening": E }` with `M + E = minutes` (aim for M ≈ 40, E ≈ 45; never
more than 50 for one sitting). The page splits it by itself: **morning** = old-word review,
think aloud, new words + own sentences, grammar, word practice; **evening** = the skill work
(listening / reading / writing / speaking body and `gist`), free writing, the end-of-day recall
of the morning's words, submit. So size each part to its sitting: if the evening would run
over, shorten the skill task (e.g. fewer questions), not the vocabulary work. `intro` is shown
in the evening, before the skill work — write it for that moment. Assessments have no sessions.

**Weekly review** (`plan.kind === 'review'`, Saturday): `type: "review"`, `id` from plan,
`sections: []`, `minutes` ≈ 50, no `sessions`, `title` like "Week of 7–11 Dec: review",
`band` = mean of the learner's levels, `focus` one line. It contains:
- `weekly.lessons`: `week.lessons`.
- `weekly.grammar`: every grammar point taught this week (read the lessons), each re-explained
  in 2–3 sentences (language per stage) with 2 **new** examples using this week's words.
- `weekly.mistakes`: 6–10 of the learner's own recurring errors from this week's feedback
  (`corrections`, vocab `comment`/`better`, free-writing `errors`): `{original, better, why}` —
  the patterns that came back more than once first.
- `review`: every word in `week.words` plus `vocabDue`, **2 items per word** of different types
  (one `define` / `cloze` / `wordform`, one `respond` / `paraphrase`), most of them also needing
  one of the week's grammar points (`grammar` label); 2–3 `translate` items at most. Ids `r1…`.
  Aim for 25–35 items. Only words in `data/vocab.js` (add-lesson checks).
- `fluency`: `thinkAloud` — "What was the most useful thing you learned this week, and where
  could you use it?"-style, personal; `freeWrite` — a prompt that needs several of the week's
  words.
Grade it like a lesson: `sections: []` in the feedback, `vocab` entries with `kind: "review"`
(they move the words through the schedule), `fluency`, and an `overall` summary of the week.

Per skill (difficulty = `targetBand`; questions spread across easy/medium/hard):

- **listening:** choose 1–2 entries from `data/listening-sources.js` whose `bandMin`–`bandMax`
  contains the target band and that were not used in the last 15 lessons (search
  `data/lessons.js` + lesson HTML for the URL). Check the link first
  (`curl -sL -o /dev/null -w '%{http_code}' <url>` must be 200; if the network blocks curl,
  trust `checkedAt`). If you can read the transcript (TED: `<url>/transcript`), write 8–12
  questions **only from it**, mixing completion, mcq and tfng, and give `explanation` quoting
  the transcript briefly (under 15 words). If you cannot read it, set `questions: []` and
  `selfReport: {total: N}`, and in `tasks` tell the learner which of the source's own exercises
  to do. `tasks`: 3–4 steps (predict, listen for gist, listen for detail, shadow 1 minute).
  You may add new verified sources to `data/listening-sources.js` (same shape, via a small
  node script using `scripts/datafile.js`).
- **reading:** one original passage, 600–900 words, academic style, 5–8 paragraphs, at the
  target band. 12–14 questions using 2–3 IELTS types; rotate types across lessons (check the
  last reading lesson). Every answer must be unambiguous from the passage; `not given` items
  must be truly absent; completion answers come word-for-word from the passage (give
  accepted variants as an array).
- **writing:** alternate `task2` and `task1` (look at the last writing lesson). Task 2: an
  IELTS-style question (opinion, discuss both views, problem/solution, advantages/
  disadvantages, two-part), `minWords: 250`, `timeLimitMin: 40`. Task 1 (Academic): draw the
  chart/table/process as an inline SVG or HTML table in `visual` with real-looking but
  invented data, labelled axes and units, `minWords: 150`, `timeLimitMin: 20`. 3–5 `tips`
  specific to this prompt type.
- **speaking:** Part 1: 4 questions on one everyday topic. Part 2: one cue card with 4
  bullets (`prepSec: 60`, `talkSec: 120`). Part 3: 3 abstract questions linked to Part 2.
  Ids unique within the lesson (`s1`…`s8`).

**Assessments** (`plan.kind === 'assessment'`): part 1 = listening + reading sections,
part 2 = writing (Task 2) + speaking sections, `minutes: 60`, `grammar: null`, `type:
"assessment"`, `part` from plan. Listening: two TED talks with transcripts (~11 questions);
reading: one 700–900-word passage with 13 questions. Make them comparable in difficulty to the
learner's current levels + 0.5 so progress is measurable. Look at
`lessons/2026-12-06-assessment-1.html` and `lessons/2026-12-06-assessment-2.html` as models.

### 5. Add it

```bash
node scripts/add-lesson.js tmp/<id>.json
```

If it prints validation errors, fix the JSON and run it again (up to 3 tries).

### 6. Verify, commit, push

```bash
npm test
git add lessons data
git commit -m "lesson: <id>"            # or "grade: <ids>" / "grade: <ids>; lesson: <id>"
# The learner may have pushed answers while you worked: rebase and retry (no conflicts are
# possible — they only write answers/, you never do).
for i in 1 2 3; do git pull --rebase && git push && break; sleep 10; done
```

Do not `git add answers` or `tmp`. If there was nothing to grade and nothing to create, make no
commit. End with a short report: what you graded (ids and bands), what you created, anything
that failed.
