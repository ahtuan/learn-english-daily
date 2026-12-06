/* Turns whisper-cli "-ojf" JSON into words with timing and confidence, and measures
   what an examiner hears for Fluency & Coherence and (indirectly) Pronunciation. */
const FILLERS = new Set(['um', 'umm', 'uh', 'uhm', 'er', 'erm', 'ah', 'hmm', 'mm']);
const PAUSE_SEC = 1.0;       // a gap this long between words counts as a pause
const LONG_PAUSE_SEC = 2.0;
const LOW_P = 0.6;           // recogniser confidence below this = probably unclear

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const bare = (w) => w.toLowerCase().replace(/[^a-z']/g, '');

function wordsFromWhisper(json) {
  const words = [];
  for (const seg of json.transcription || []) {
    for (const t of seg.tokens || []) {
      const text = t.text || '';
      if (/^\s*\[/.test(text)) continue;                                                   // [_BEG_], [_TT_250]
      if (!/[A-Za-z0-9]/.test(text)) continue;                                           // punctuation
      const start = t.offsets.from / 1000, end = t.offsets.to / 1000;
      const piece = text.replace(/[^A-Za-z0-9'\-]/g, '');
      const last = words[words.length - 1];
      if (!/^\s/.test(text) && last) {                                                   // sub-word continuation
        last.w += piece; last.end = end; last.p = Math.min(last.p, r3(t.p));
      } else {
        words.push({ w: piece, start, end, p: r3(t.p) });
      }
    }
  }
  return words;
}
// ffmpeg "silencedetect" stderr -> durations of silences inside the speech
// (the lead-in before the first word and the silence after the last are dropped).
function parseSilences(log, durationSec) {
  const out = [];
  let start = null;
  for (const line of String(log).split('\n')) {
    const s = line.match(/silence_start: ([\d.]+)/);
    const e = line.match(/silence_end: ([\d.]+)/);
    if (s) start = Number(s[1]);
    if (e && start != null) {
      const end = Number(e[1]);
      if (start > 0.2 && end < durationSec - 0.2) out.push(r3(end - start));
      start = null;
    }
  }
  return out;
}

// takes: [{ words, durationSec, silences? }] — one entry per recorded clip, in order.
// Pauses come from measured silences when given (more exact than Whisper's word timing).
function analyze(takes) {
  const all = [];
  let durationSec = 0;
  const pauses = [];
  const reps = [];
  for (const t of takes) {
    durationSec += t.durationSec || 0;
    if (t.silences) pauses.push(...t.silences.filter((g) => g >= PAUSE_SEC));
    t.words.forEach((w, i) => {
      all.push(w);
      if (i === 0) return;
      const prev = t.words[i - 1];
      const gap = w.start - prev.end;
      if (!t.silences && gap >= PAUSE_SEC) pauses.push(gap);
      if (bare(w.w) && bare(w.w) === bare(prev.w) && !FILLERS.has(bare(w.w))) reps.push(`${bare(prev.w)} ${bare(w.w)}`);
    });
  }
  const fillerWords = all.filter((w) => FILLERS.has(bare(w.w))).map((w) => bare(w.w));
  const content = all.filter((w) => !FILLERS.has(bare(w.w)));
  const low = content.filter((w) => w.p < LOW_P).sort((a, b) => a.p - b.p).slice(0, 20)
    .map((w) => ({ word: w.w, p: r2(w.p), at: r1(w.start) }));
  return {
    transcript: all.map((w) => w.w).join(' '),
    wordCount: all.length,
    durationSec: r1(durationSec),
    wpm: durationSec ? Math.round(all.length / (durationSec / 60)) : 0,
    pauses: {
      count: pauses.length,
      long: pauses.filter((g) => g >= LONG_PAUSE_SEC).length,
      longestSec: pauses.length ? r1(Math.max(...pauses)) : 0,
      totalSec: r1(pauses.reduce((a, b) => a + b, 0)),
    },
    fillers: { count: fillerWords.length, words: fillerWords },
    repetitions: { count: reps.length, examples: reps.slice(0, 10) },
    lowConfidence: low,
    meanConfidence: content.length ? r2(content.reduce((a, w) => a + w.p, 0) / content.length) : null,
  };
}

module.exports = { wordsFromWhisper, parseSilences, analyze, FILLERS, PAUSE_SEC, LONG_PAUSE_SEC, LOW_P };
