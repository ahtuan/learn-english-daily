/* Speech-to-text recorder on top of Chrome's Web Speech API.
   Chrome ends recognition on its own after silence or ~60 s; while recording we restart it
   and keep everything already finalised. */
(function () {
  const ctor = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  const isSupported = () => typeof ctor() === 'function';

  function createRecorder(opts) {
    const o = Object.assign({ lang: 'en-US', onUpdate() {}, onState() {}, restartDelayMs: 300, maxQuickFailures: 5 }, opts);
    const finals = [];
    let recording = false;
    let rec = null;
    let startedAt = 0;
    let totalMs = 0;
    let fatal = false;
    let quickFailures = 0;
    let sessionStart = 0;
    let gotResult = false;
    let restartTimer = null;

    function session() {
      const R = ctor();
      rec = new R();
      rec.lang = o.lang;
      rec.continuous = true;
      rec.interimResults = true;
      sessionStart = Date.now();
      gotResult = false;
      rec.onresult = (e) => {
        gotResult = true;
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          const t = r[0].transcript.trim();
          if (!t) continue;
          if (r.isFinal) finals.push(t); else interim += (interim ? ' ' : '') + t;
        }
        o.onUpdate(finals.join(' '), interim);
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') {
          fatal = true;
          stop();
          o.onState('error');
        }
      };
      rec.onend = () => {
        if (!recording || fatal) return;
        // Sessions that end fast with no speech (offline, service errors) back off, then give up.
        quickFailures = !gotResult && Date.now() - sessionStart < 1500 ? quickFailures + 1 : 0;
        if (quickFailures >= o.maxQuickFailures) {
          fatal = true;
          stop();
          o.onState('error');
          return;
        }
        restartTimer = setTimeout(() => {
          if (!recording || fatal) return;
          try { session(); } catch (_) { fatal = true; stop(); o.onState('error'); }
        }, o.restartDelayMs * Math.pow(2, quickFailures));
      };
      rec.start();
      api._recognition = rec;
    }

    function start() {
      if (recording) return;
      recording = true;
      fatal = false;
      quickFailures = 0;
      startedAt = Date.now();
      o.onState('recording');
      session();
    }
    function stop() {
      if (!recording) return;
      recording = false;
      clearTimeout(restartTimer);
      totalMs += Date.now() - startedAt;
      try { rec && rec.stop(); } catch (_) { /* already stopped */ }
      o.onUpdate(finals.join(' '), '');
      if (!fatal) o.onState('idle');
    }

    const api = {
      start,
      stop,
      getTranscript: () => finals.join(' '),
      getDurationSec: () => Math.round((totalMs + (recording ? Date.now() - startedAt : 0)) / 1000),
      _recognition: null,
    };
    return api;
  }

  window.Speech = { isSupported, createRecorder };
})();
