# Data contract (schemaVersion 1)

This file is the single source of truth for every data shape. `assets/lesson.js`, `assets/submit.js`,
`scripts/*.js` and `AGENT.md` all follow it. `scripts/validate.js` enforces the required parts.

Skill ids: `listening`, `reading`, `writing`, `speaking`.
Lesson id: `YYYY-MM-DD-<skill>` or `YYYY-MM-DD-assessment-<1|2>`.

All `data/*.js` files have exactly the form `window.<NAME> = <JSON>;` followed by a newline.
Inside the JSON, `<` is written as `<`. Never hand-edit them; use the scripts.

## LESSON — `window.LESSON` inside `lessons/<id>.html`

The agent writes this as JSON. `node scripts/add-lesson.js <file.json>` renders the page.

```json
{
  "schemaVersion": 1,
  "id": "2026-12-10-reading",
  "date": "2026-12-10",
  "type": "lesson",                 // "lesson" | "assessment" | "review" (Saturday weekly review)
  "part": null,                     // 1 | 2 for assessments
  "title": "Urban heat islands",
  "band": 6.5,                      // target band
  "cefr": "B2",
  "minutes": 85,
  "sessions": { "morning": 40, "evening": 45 },   // optional, must add up to minutes: the page splits the lesson into two sittings
  "focus": "Matching headings + T/F/NG",
  "sections": [ /* Section; a lesson has exactly 1, an assessment has 2 */ ],
  "review": [ /* VocabItem: older words due for review (from today.js vocabDue); optional, omit on assessments */ ],
  "fluency": {                      // thinking in English, every lesson (optional for older lessons and assessments)
    "thinkAloud": { "prompt": "How did you get here this morning? Would you change it?", "seconds": 90 },  // opens the lesson
    "freeWrite": { "prompt": "Describe one change to your city's transport you'd like to see.", "minutes": 5 }  // after the skill work
  }
}
```

With `sessions`, the morning shows the old-word review, think aloud, new words, grammar and word practice;
the evening shows the skill work, gist, free writing, the end-of-day recall and the submit button. Each sitting
has its own study clock; the lesson is submitted once, in the evening.

A weekly review (`type: "review"`, id `<date>-review`) has `sections: []`, required `review` items and:

```json
"weekly": {
  "lessons": ["2026-12-07-listening", "2026-12-08-reading"],
  "grammar": [{ "title": "Although / while + clause", "explanationVi": "…", "examples": ["…"] }],
  "mistakes": [{ "original": "must to tackle", "better": "must tackle", "why": "modal + bare verb" }]
}
```

Its feedback has `sections: []`.

Think aloud records like a speaking question (id `ta`, clips `recordings/<id>/ta-N.webm`, transcribed by
`./sync.sh`). Free writing is timed; deleting is blocked while the clock runs.
```

### Section

```json
{
  "skill": "reading",
  "intro": "Plain text. Why this matters, how to approach it.",
  "vocab": [Word],
  "practice": [VocabItem],          // optional: makes the learner USE this section's words
  "grammar": { "title": "Passive with modal verbs", "explanationVi": "…", "examples": ["…"] },   // or null
  "gist": { "prompt": "In one English sentence, what is the passage mainly about?" },        // optional (reading/listening)
  "reading":   { /* Body for this skill, key = skill id */ }
}
```

### Word

Required: `term`, `vi`, `example`. Everything else is optional but expected in lessons.

```json
{
  "term": "mitigate", "def": "to make something bad less harmful or serious", "ipa": "/ˈmɪtɪɡeɪt/", "pos": "verb", "vi": "giảm nhẹ",
  "example": "Planting street trees can mitigate the urban heat island effect.",
  "exampleVi": "Trồng cây đường phố có thể giảm hiệu ứng đảo nhiệt đô thị.",
  "examples": [{ "en": "Many cities try to mitigate flood risk by restoring wetlands.", "vi": "Nhiều thành phố cố giảm nguy cơ lũ bằng cách khôi phục vùng đất ngập nước." },
               { "en": "Personally, I think working from home helps mitigate traffic congestion.", "vi": "…" }],
  "collocations": [{ "en": "mitigate the impact of", "vi": "giảm nhẹ tác động của" }, { "en": "mitigate risks", "vi": "giảm rủi ro" }],
  "family": [{ "term": "mitigation", "pos": "noun", "vi": "sự giảm nhẹ" }],
  "phrasal": [{ "term": "cut down on", "vi": "cắt giảm", "example": "Households can cut down on energy use." }],
  "idioms": [{ "term": "nip something in the bud", "vi": "ngăn từ trong trứng nước", "example": "…" }],
  "note": "Vietnamese: common mistake / register / grammar pattern (mitigate + problem, never + person).",
  "pattern": { "form": "mitigate the impact of + N", "vi": "giảm nhẹ tác động của…",
               "examples": ["Trees mitigate the impact of extreme heat.", "We need to mitigate the impact of tourism."] }
}
```

`examples`, `collocations` and `pattern.examples` items are a string or `{ "en", "vi" }` (the page shows
`vi` under the English); `exampleVi` glosses `example`; `phrasal` / `idioms` items may have `exampleVi`.
Under every word the page has a box where the learner writes their own sentences with it straight
away (answers kind `use`, id `ws-<term>`).

`pattern` is the chunk the word is learned in: `form` (required in a pattern) is a reusable frame with
its grammar, `examples` use it exactly. The page shows it first on the card, and builds the
end-of-lesson recall by blanking the word in `examples[0]` (or `example`), so the word must appear there.
```

### VocabItem (practice and review)

```json
{ "id": "v1", "term": "mitigate", "type": "cloze", "prompt": "Green roofs can ___ the effects of heat.", "answer": "mitigate", "hint": "giảm nhẹ" }
```

- `type`: `define` (an English definition → the word), `recall` (Vietnamese meaning + the pattern with
  the word blanked, write the word), `cloze`
  (fill the word, any form) and `wordform` (prompt gives the base word in capitals,
  learner writes the right form) need `answer` (string or array of accepted strings) and are checked
  in the browser like completion questions. `sentence`: the learner writes their own sentence using
  the word; no `answer`, the agent grades it. `respond` (an English situation to react to in one
  sentence with the word), `paraphrase` (an English sentence to say another way with the word) and
  `translate` (a Vietnamese sentence to put into English with the word) need `model` (string or array: natural English versions), shown after the attempt;
  the agent grades it. Optional `grammar` (string): the grammar point the item drills (today's or an
  earlier lesson's), shown as a label. Optional `why` (Vietnamese) explains a `cloze` / `wordform` answer after a miss.
- Auto-checked items are graded on the first check; a miss shows the answer and the learner retypes it.
- `id` unique within the lesson (practice `v1…`, review `rv1…`). `hint` optional (Vietnamese meaning).
- Practice `term` must be one of the section's `vocab` terms. Review `term` must be in `data/vocab.js`
  (`add-lesson.js` refuses otherwise).

All text is plain text. Pages render it with `textContent`, so HTML tags show literally. The only
exception is `writing.visual`.

### Bodies

- `listening`: `{ "resources": [{ "title", "url", "source", "durationMin", "transcriptAvailable": bool }], "tasks": ["…"], "questions": [Question], "selfReport": { "total": 10 } | null }`.
  Use `questions` only if they were written from a transcript the agent actually read. Otherwise
  `questions: []` and `selfReport` is set (the learner uses the source's own exercises).
- `reading`: `{ "passageTitle", "paragraphs": ["…"], "questions": [Question] }`. Paragraphs are
  labelled A, B, C… on the page.
- `writing`: `{ "task": "task1" | "task2", "prompt", "visual": "<svg…>" | null, "minWords", "timeLimitMin", "tips": ["…"] }`.
  `visual` is trusted SVG/HTML written by the agent and inserted as HTML.
- `speaking`: `{ "part1": [{ "id", "q" }], "part2": { "id", "cue", "bullets": ["…"], "prepSec": 60, "talkSec": 120 }, "part3": [{ "id", "q" }] }`.

### Question

```json
{ "id": "r1", "level": "easy", "type": "tfng", "prompt": "…", "options": ["…"], "answer": "not given", "explanation": "…" }
```

- `level`: `easy` | `medium` | `hard`.
- `type`: `tfng` (answer: `true` | `false` | `not given`), `mcq` and `matching` (need `options`, and
  `answer` must be one of them), `completion` (free text; `answer` may be an array of accepted
  strings). Matching is case-, space-, punctuation- and leading-article-insensitive.
- Question ids are unique within a lesson.

## ANSWERS — `answers/<id>.json` (written by the browser, never by the agent)

```json
{
  "schemaVersion": 1,
  "lessonId": "2026-12-09-writing",
  "submittedAt": "2026-12-09T01:20:00.000Z",
  "timeSpentSec": 2700,
  "vocab": [{ "id": "v1", "kind": "practice", "term": "mitigate", "type": "cloze", "prompt": "…", "given": "mitigate",
              "correct": true, "expected": "mitigate" }],   // or null; kind use|practice|review|recap
     // given = first attempt; revised = what was typed after seeing the answer (only if different);
     // correct null for sentence/respond/paraphrase/translate; expected = answer, the model, or null for sentence;
     // use = sentences typed under a new word (type sentence, id ws-<term>, one per line; only if written)
     // recap = end-of-lesson recall the page builds from each word's pattern (ids rc-<term>)
  "sections": [{
    "skill": "writing",
    "objective": { "correct": 9, "total": 13, "band": 6.5, "items": [{ "id", "given", "correct", "expected" }] } ,  // or null
    "selfReported": { "correct": 7, "total": 10 },                                          // or null
    "writing": { "task": "task2", "text": "…", "wordCount": 268 },                         // or null
    "speaking": [{ "id": "p1q1", "part": 1, "prompt": "…", "transcript": "…", "durationSec": 31,
                   "audio": ["recordings/2026-12-10-speaking/p1q1-1.webm"] }],  // or null; audio paths are local only
    "gist": "The passage argues that…"                                                      // or null
  }],
  "fluency": {                                                                              // or null
    "thinkAloud": { "id": "ta", "prompt": "…", "transcript": "…", "durationSec": 88, "audio": ["recordings/…/ta-1.webm"], "wpm": 96 },
    "freeWrite": { "prompt": "…", "text": "…", "wordCount": 74, "secondsUsed": 300, "wpm": 15 }
  }
}
```

## SPEECH — `answers/speech/<id>.json` (written on the learner's Mac by `scripts/transcribe.js`, never by the agent)

Made from the real recordings (`recordings/`, never pushed) when the learner runs `./sync.sh`.
Missing if Whisper is not installed or nothing was recorded — then use the browser transcript.

```json
{
  "schemaVersion": 1,
  "lessonId": "2026-12-10-speaking",
  "answersSubmittedAt": "2026-12-10T01:20:00.000Z",   // matches the answers file it was made from
  "generatedAt": "…", "model": "ggml-small.en.bin",
  "items": {
    "s5": {
      "part": 2, "clips": 2,
      "transcript": "Well um I think that uh working from home is is quite useful …",
      "wordCount": 214, "durationSec": 104.2,
      "wpm": 123,                                                  // words per minute, pauses included
      "pauses": { "count": 6, "long": 1, "longestSec": 2.4, "totalSec": 9.1 },  // silences ≥ 1 s (long: ≥ 2 s)
      "fillers": { "count": 9, "words": ["um", "uh", "er"] },
      "repetitions": { "count": 2, "examples": ["is is"] },
      "lowConfidence": [{ "word": "thought", "p": 0.41, "at": 12.3 }],   // recogniser unsure: likely unclear
      "meanConfidence": 0.91
    }
  },
  "missingClips": ["recordings/…/s3-2.webm"]                     // optional
}
```

## FEEDBACK — `data/feedback/<id>.js`

```js
window.FEEDBACK = window.FEEDBACK || {}; window.FEEDBACK["2026-12-09-writing"] = { … };
```

The agent writes the JSON and runs `node scripts/add-feedback.js <file.json>`.

```json
{
  "schemaVersion": 1,
  "lessonId": "2026-12-09-writing",
  "gradedAt": "2026-12-10T22:05:00.000Z",
  "answersSubmittedAt": "2026-12-09T01:20:00.000Z",   // copied from the answers file
  "overall": { "summaryVi": "…", "summaryEn": "…", "nextFocus": "…" },   // at least one summary; see language stage in AGENT.md
  "sections": [{
    "skill": "writing",
    "band": 6.5,
    "criteria": { "TR": 6.5, "CC": 6.5, "LR": 6, "GRA": 6.5 },   // writing: TR|TA, CC, LR, GRA; speaking: FC, LR, GRA, P; else null
    "pct": null,                                                  // 0..1 for objective sections, else null
    "summary": "…",
    "corrections": [{ "original": "…", "better": "…", "why": "…" }],
    "vocabUpgrades": [{ "from": "good", "to": "beneficial" }],
    "rewrite": "…"                                                // or null
  }],
  "items": {                                                     // per-answer feedback, keyed by the answers' item id
    "ws-mitigate": { "ok": false, "comment": "what was right/wrong in these sentences",
                     "better": "corrected sentence 1\ncorrected sentence 2" },   // one line per sentence they wrote
    "v14": { "ok": true, "comment": "…", "better": "a more natural version (optional when ok)" },
    "rc-mitigate": { "ok": false, "comment": "…" }
  },
  "vocab": [{ "term": "mitigate", "kind": "practice", "ok": true,      // optional; one entry per word attempted
              "comment": "what was right/wrong", "better": "a corrected or more natural sentence" }],
  "fluency": {                                                     // optional; for lessons with fluency answers
    "thinkAloud": { "wpm": 96, "comment": "…",                     // wpm: number or null
                    "errors": [{ "wrong": "…", "right": "…", "why": "…" }],  // optional: 2–4 errors from the transcript
                    "better": "…" },                                // optional: their answer said naturally (2–3 sentences)
    "freeWrite": { "wpm": 15, "wordCount": 74, "comment": "…", "errors": [{ "wrong": "must to go", "right": "must go", "why": "…" }] }
  }
}
```

Where the page shows it: the top box has only `overall` and the bands. Everything else is shown in the
part it grades: `sections[i]` under that skill's work (evening), `items[id]` under that item (the sentence
box under a word card for `ws-*`, each practice / review / recap item), `vocab` entries of kind `review`
under the old-word review and `practice`/`use` under "Luyện dùng từ", `fluency.thinkAloud` under Think
aloud and `fluency.freeWrite` under free writing. `items` keys must be the item ids from the answers file.

`add-feedback.js` puts every word of a graded (non-assessment) lesson into `data/vocab.js`, and applies
`kind: "review"` results to the spaced-repetition schedule (`ok: false` → back to tomorrow). It also
appends `{ lessonId, date, speakWpm, writeWpm, writeWords, englishShare }` to `progress.fluency`
(`englishShare` = share of the lesson's practice + review items whose prompt has no Vietnamese).

## LESSONS manifest — `data/lessons.js` (`window.LESSONS`)

`[{ "id", "date", "type", "skill", "part", "title", "band", "minutes", "summary", "file", "gradedAt" }]`,
sorted by date. For assessments, `skill` is `"assessment"`; for the weekly review, `"review"`. `file` is `lessons/<id>.html`.
`summary` comes from `focus`.

## VOCAB deck — `data/vocab.js` (`window.VOCAB`, written only by `add-feedback.js`)

`{ schemaVersion: 1, cards: [{ term, pos, ipa, vi, example, lessonId, learnedOn, reviews: [{ date, ok, lessonId }],
box, due, lapses }] }`. `box`/`due`/`lapses` are recomputed from `reviews` (`Core.srsRecord`): a new word is
due the day after it was learned; each correct review waits 3, 7, 14, 30, 60 days; then it is mastered
(`box: 6`, `due: null`); a miss sends it back to box 0 (due tomorrow). `today.js` prints `vocabDue`.

## PROGRESS — `data/progress.js` (`window.PROGRESS`)

`{ schemaVersion, target: 8, levels: {skill: band}, levelsSetAt: {skill: date|null},
assessments: [{ id, date, baseline, bands: {skill: band}, levelsAfter: {…} }],
history: [{ lessonId, skill, date, pct, band }] }`
