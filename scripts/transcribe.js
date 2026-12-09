#!/usr/bin/env node
/* Runs on the learner's Mac (from ./sync.sh), never in the cloud.
   For each submitted answers/<id>.json with speaking recordings in recordings/<id>/,
   transcribes the audio with whisper.cpp and writes answers/speech/<id>.json:
   transcript + timing-based fluency measures + low-confidence words, per question.
   The audio itself stays local (recordings/ is git-ignored).

   Usage: node scripts/transcribe.js [--root DIR] [--force]
   Needs: brew install whisper-cpp ffmpeg, and the model at ~/.cache/whisper/ggml-small.en.bin
   (or WHISPER_MODEL=/path/to/model.bin). */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const M = require('./speechmetrics.js');

const MODEL = process.env.WHISPER_MODEL || path.join(os.homedir(), '.cache', 'whisper', 'ggml-small.en.bin');
// A disfluent prompt makes Whisper keep "um", "uh" and repetitions instead of tidying them away.
const PROMPT = 'Umm, uh, er, so, I mean, I I think, like, you know, well.';

function planJobs(root, opts) {
  const force = opts && opts.force;
  const dir = path.join(root, 'answers');
  if (!fs.existsSync(dir)) return [];
  const jobs = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    let ans;
    try { ans = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (_) { continue; }
    const items = [];
    const missing = [];
    // speaking answers, plus the think-aloud that opens every lesson (part 0)
    const ta = ans.fluency && ans.fluency.thinkAloud;
    const speaking = [...(ans.sections || []).flatMap((sec) => sec.speaking || []), ...(ta ? [Object.assign({ part: 0 }, ta)] : [])];
    {
      for (const it of speaking) {
        const clips = [];
        for (const rel of it.audio || []) {
          const abs = path.join(root, rel);
          if (fs.existsSync(abs)) clips.push(abs); else missing.push(rel);
        }
        if (clips.length) items.push({ id: it.id, part: it.part, clips });
      }
    }
    if (!items.length) continue;
    const id = ans.lessonId || f.replace(/\.json$/, '');
    const outPath = path.join(dir, 'speech', `${id}.json`);
    if (!force && fs.existsSync(outPath)) {
      try { if (JSON.parse(fs.readFileSync(outPath, 'utf8')).answersSubmittedAt === ans.submittedAt) continue; } catch (_) { /* redo */ }
    }
    jobs.push({ id, submittedAt: ans.submittedAt, outPath, items, missing });
  }
  return jobs;
}

const have = (cmd) => spawnSync('which', [cmd], { stdio: 'ignore' }).status === 0;

function transcribeClip(file, tmp) {
  const wav = path.join(tmp, 'clip.wav');
  const base = path.join(tmp, 'clip');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', file, '-ar', '16000', '-ac', '1', wav]);
  const durationSec = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav]).toString().trim()) || 0;
  const sd = spawnSync('ffmpeg', ['-hide_banner', '-i', wav, '-af', 'silencedetect=noise=-35dB:d=0.6', '-f', 'null', '-']);
  const silences = M.parseSilences(String(sd.stderr || ''), durationSec);
  execFileSync('whisper-cli', ['-m', MODEL, '-f', wav, '-l', 'en', '-ojf', '-of', base, '-np', '--prompt', PROMPT], { stdio: 'ignore' });
  const json = JSON.parse(fs.readFileSync(`${base}.json`, 'utf8'));
  return { words: M.wordsFromWhisper(json), durationSec, silences };
}

function main() {
  const args = process.argv.slice(2);
  const root = args.includes('--root') ? path.resolve(args[args.indexOf('--root') + 1]) : path.resolve(__dirname, '..');
  const jobs = planJobs(root, { force: args.includes('--force') });
  if (!jobs.length) { console.log('Whisper: không có bản ghi âm mới.'); return; }
  const lacks = ['whisper-cli', 'ffmpeg', 'ffprobe'].filter((c) => !have(c));
  if (lacks.length || !fs.existsSync(MODEL)) {
    console.log(`Whisper: bỏ qua (thiếu ${[...lacks, ...(fs.existsSync(MODEL) ? [] : [MODEL])].join(', ')}).`);
    console.log('  Cài: brew install whisper-cpp ffmpeg — model: xem README. Bài vẫn được chấm theo transcript của Chrome.');
    return;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-'));
  try {
    for (const job of jobs) {
      const out = { schemaVersion: 1, lessonId: job.id, answersSubmittedAt: job.submittedAt, generatedAt: new Date().toISOString(), model: path.basename(MODEL), items: {} };
      for (const it of job.items) {
        process.stdout.write(`Whisper: ${job.id} ${it.id} (${it.clips.length} bản ghi)… `);
        const takes = it.clips.map((c) => transcribeClip(c, tmp));
        out.items[it.id] = Object.assign({ part: it.part, clips: it.clips.length }, M.analyze(takes));
        const m = out.items[it.id];
        console.log(`${m.wordCount} từ, ${m.wpm} từ/phút, ${m.pauses.count} lần ngừng, ${m.fillers.count} từ đệm`);
      }
      if (job.missing.length) out.missingClips = job.missing;
      fs.mkdirSync(path.dirname(job.outPath), { recursive: true });
      fs.writeFileSync(job.outPath, JSON.stringify(out, null, 2) + '\n');
      console.log(`Whisper: đã ghi ${path.relative(root, job.outPath)}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (require.main === module) main();
module.exports = { planJobs };
