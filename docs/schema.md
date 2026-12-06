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
  "type": "lesson",                 // "lesson" | "assessment"
  "part": null,                     // 1 | 2 for assessments
  "title": "Urban heat islands",
  "band": 6.5,                      // target band
  "cefr": "B2",
  "minutes": 45,
  "focus": "Matching headings + T/F/NG",
  "sections": [ /* Section; a lesson has exactly 1, an assessment has 2 */ ]
}
```

### Section

```json
{
  "skill": "reading",
  "intro": "Plain text. Why this matters, how to approach it.",
  "vocab": [{ "term": "mitigate", "ipa": "/ˈmɪtɪɡeɪt/", "pos": "verb", "vi": "giảm nhẹ", "example": "Trees mitigate heat." }],
  "grammar": { "title": "Passive with modal verbs", "explanationVi": "…", "examples": ["…"] },   // or null
  "reading":   { /* Body for this skill, key = skill id */ }
}
```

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
  "sections": [{
    "skill": "writing",
    "objective": { "correct": 9, "total": 13, "band": 6.5, "items": [{ "id", "given", "correct", "expected" }] } ,  // or null
    "selfReported": { "correct": 7, "total": 10 },                                          // or null
    "writing": { "task": "task2", "text": "…", "wordCount": 268 },                         // or null
    "speaking": [{ "id": "p1q1", "part": 1, "prompt": "…", "transcript": "…", "durationSec": 31,
                   "audio": ["recordings/2026-12-10-speaking/p1q1-1.webm"] }]  // or null; audio paths are local only
  }]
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
  "overall": { "summaryVi": "…", "nextFocus": "…" },
  "sections": [{
    "skill": "writing",
    "band": 6.5,
    "criteria": { "TR": 6.5, "CC": 6.5, "LR": 6, "GRA": 6.5 },   // writing: TR|TA, CC, LR, GRA; speaking: FC, LR, GRA, P; else null
    "pct": null,                                                  // 0..1 for objective sections, else null
    "summary": "…",
    "corrections": [{ "original": "…", "better": "…", "why": "…" }],
    "vocabUpgrades": [{ "from": "good", "to": "beneficial" }],
    "rewrite": "…"                                                // or null
  }]
}
```

## LESSONS manifest — `data/lessons.js` (`window.LESSONS`)

`[{ "id", "date", "type", "skill", "part", "title", "band", "minutes", "summary", "file", "gradedAt" }]`,
sorted by date. For assessments, `skill` is `"assessment"`. `file` is `lessons/<id>.html`.
`summary` comes from `focus`.

## PROGRESS — `data/progress.js` (`window.PROGRESS`)

`{ schemaVersion, target: 8, levels: {skill: band}, levelsSetAt: {skill: date|null},
assessments: [{ id, date, baseline, bands: {skill: band}, levelsAfter: {…} }],
history: [{ lessonId, skill, date, pct, band }] }`
