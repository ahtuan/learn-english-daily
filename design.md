# Design — English 8.0

The locked design system for this study site. Every page (home, progress, lesson pages,
and any new page the agent or a person adds) reads this file before changing styles.
Grow this file when the system needs something new; do not override it per page.

Tokens live in [`tokens.css`](tokens.css); all page styles are in [`assets/style.css`](assets/style.css),
which references tokens by name only (no raw colours or font names).

## Genre
Editorial. Theme: **Riso**: a two-colour risograph study zine.

## Idea
Each IELTS skill is a spot ink. **Solid ink = printed** (the lesson exists);
**halftone dots = planned** (not generated yet). Display type gets a slightly
off-register second ink behind it (`--misregister`), the one loud move per page.

| Skill | Fill token | Text token |
|---|---|---|
| Listening | `--ink-listening` (blue) | `--text-listening` |
| Reading | `--ink-reading` (green) | `--text-reading` |
| Writing | `--ink-writing` (fluoro pink) | `--text-writing` |
| Speaking | `--ink-speaking` (orange) | `--text-speaking` |
| Assessment | `--ink-assessment` (yellow) | `--color-ink` |
| Weekly review | `--ink-review` (violet) | `--text-review` |

Any element with `data-skill="…"` gets `--ink` (fill), `--tx` (text) and `--on` (text on the fill).

## Page shapes
- Home: **Index-First**. Today's lesson as the big printed title + one CTA, a thick ink rule, then the timetable (week / month / list).
- Lesson: **Long Document**. No cards; sections are split by a 3 px rule in the section's ink. Only the reading passage, the writing prompt and the Part 2 cue card are "sheets" (hairline border + hard 6 px ink shadow).
- Progress: **Stat-Led**. Band numbers lead, then chart, counts, tables.
- Nav: solid ink slab across the top (wordmark + two links). No footer.

## Typography
- Display: Bricolage Grotesque 700–800, roman only, tight tracking.
- Body / UI: Be Vietnam Pro 400–700 (Vietnamese diacritics).
- Reading text (English passages, essays, examples): Newsreader 400.
- Mono (sync command only): system `ui-monospace`.

## Components
- Buttons: flat, 3 px radius, 1.5 px ink border, hard offset shadow; hover lifts 1 px, active presses flat.
- Chips: solid ink fill. Filters: outlined; selected = filled with the skill ink.
- Status: ○ chưa làm · ◐ đã nộp · ● đã chấm.

## Motion
Transform/opacity only, `--ease-out`. One load moment: the halftone field behind today's title fades in.
Reduced motion collapses everything to ~instant.

## Must share across pages
Tokens, the three faces, the ink-per-skill mapping, solid-vs-halftone meaning, button voice.
