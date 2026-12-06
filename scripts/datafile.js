// Read/write data files of the exact form `window.NAME = <JSON>;\n`.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function toJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}
function serialize(name, obj) {
  return `window.${name} = ${toJson(obj)};\n`;
}
function readData(file, name) {
  const text = fs.readFileSync(file, 'utf8').trim();
  const prefix = `window.${name} = `;
  if (!text.startsWith(prefix) || !text.endsWith(';')) throw new Error(`${file}: not a window.${name} data file`);
  return JSON.parse(text.slice(prefix.length, -1));
}
function writeData(file, name, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, serialize(name, obj));
}
function feedbackPath(root, id) {
  return path.join(root, 'data', 'feedback', `${id}.js`);
}
function readFeedback(root, id) {
  const file = feedbackPath(root, id);
  if (!fs.existsSync(file)) return null;
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox);
  return (sandbox.window.FEEDBACK || {})[id] || null;
}
function writeFeedback(root, fb) {
  const file = feedbackPath(root, fb.lessonId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `window.FEEDBACK = window.FEEDBACK || {}; window.FEEDBACK[${JSON.stringify(fb.lessonId)}] = ${toJson(fb)};\n`);
}
function parseArgs(argv) {
  const out = { _: [], root: path.join(__dirname, '..'), force: false, date: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--root') out.root = path.resolve(argv[++i]);
    else if (a === '--date') out.date = argv[++i];
    else if (a === '--force') out.force = true;
    else out._.push(a);
  }
  return out;
}
const paths = (root) => ({
  plan: path.join(root, 'data', 'plan.js'),
  progress: path.join(root, 'data', 'progress.js'),
  lessons: path.join(root, 'data', 'lessons.js'),
  vocab: path.join(root, 'data', 'vocab.js'),
  answers: path.join(root, 'answers'),
  template: path.join(root, 'templates', 'lesson.html'),
  lessonFile: (id) => path.join(root, 'lessons', `${id}.html`),
});

// The spaced-repetition deck; an empty one when the file does not exist yet.
function readDeck(root) {
  const file = paths(root).vocab;
  return fs.existsSync(file) ? readData(file, 'VOCAB') : { schemaVersion: 1, cards: [] };
}
const writeDeck = (root, deck) => writeData(paths(root).vocab, 'VOCAB', deck);
// window.LESSON from a rendered lesson page, or null.
function readLesson(root, id) {
  const file = paths(root).lessonFile(id);
  if (!fs.existsSync(file)) return null;
  const line = fs.readFileSync(file, 'utf8').split('\n').find((l) => l.includes('window.LESSON = '));
  if (!line) return null;
  const sandbox = { window: {} };
  vm.runInNewContext(line.replace(/^\s*<script>/, '').replace(/<\/script>\s*$/, ''), sandbox);
  return sandbox.window.LESSON || null;
}

module.exports = { readDeck, writeDeck, readLesson, toJson, serialize, readData, writeData, readFeedback, writeFeedback, parseArgs, paths };
