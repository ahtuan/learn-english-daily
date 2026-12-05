const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

function load(Fake) {
  global.window = { SpeechRecognition: Fake };
  delete require.cache[require.resolve('../assets/speech.js')];
  require('../assets/speech.js');
  return global.window.Speech;
}

test('recorder stops with error after repeated failures instead of looping', async () => {
  const created = [];
  class Fake { constructor() { created.push(this); } start() { setTimeout(() => { this.onerror({ error: 'network' }); this.onend(); }, 0); } stop() {} }
  const S = load(Fake);
  const states = [];
  const r = S.createRecorder({ onState: (s) => states.push(s), restartDelayMs: 1 });
  r.start();
  await new Promise((res) => setTimeout(res, 300));
  assert.ok(created.length <= 6, `created ${created.length} sessions`);
  assert.equal(states[states.length - 1], 'error');
});

test('recorder restarts after a normal end and keeps text', async () => {
  const created = [];
  class Fake { constructor() { created.push(this); } start() {} stop() {} }
  const S = load(Fake);
  const r = S.createRecorder({ restartDelayMs: 1 });
  r.start();
  created[0].onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'hello' }], { isFinal: true })] });
  created[0].onend();
  await new Promise((res) => setTimeout(res, 20));
  assert.equal(created.length, 2);
  created[1].onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'world' }], { isFinal: true })] });
  r.stop();
  assert.equal(r.getTranscript(), 'hello world');
});
