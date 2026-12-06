/* Real audio recording for speaking answers.
   Clips are kept in IndexedDB (they survive a reload) until "Nộp bài" writes them to
   recordings/<lessonId>/<qid>-<n>.webm in the study folder. recordings/ is git-ignored:
   the audio never leaves this computer; ./sync.sh transcribes it with Whisper and pushes
   only the text and timing (answers/speech/<lessonId>.json). */
(function () {
  const DB = 'english-audio', STORE = 'clips';
  const isSupported = () => !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const MIME = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';

  function db() {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => resolve(open.result);
    });
  }
  async function tx(mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const out = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
      t.onerror = () => reject(t.error);
    });
  }

  // key: "<lessonId>/<qid>/<n>" -> { blob, durationMs }
  const clipName = (qid, n) => `${qid}-${n}.webm`;
  async function save(lessonId, qid, n, blob, durationMs) {
    await tx('readwrite', (s) => s.put({ blob, durationMs }, `${lessonId}/${qid}/${n}`));
  }
  async function get(lessonId, qid, n) {
    return tx('readonly', (s) => s.get(`${lessonId}/${qid}/${n}`));
  }
  async function remove(lessonId, qid, count) {
    await tx('readwrite', (s) => { for (let n = 1; n <= count; n++) s.delete(`${lessonId}/${qid}/${n}`); });
  }

  // One recorder per take. start() asks for the mic; stop() resolves with the clip.
  function createAudioRecorder() {
    let stream = null, mr = null, chunks = [], t0 = 0;
    return {
      async start() {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        chunks = [];
        mr = new MediaRecorder(stream, MIME ? { mimeType: MIME, audioBitsPerSecond: 32000 } : undefined);
        mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        mr.start(1000);
        t0 = Date.now();
      },
      stop() {
        return new Promise((resolve) => {
          if (!mr || mr.state === 'inactive') { resolve(null); return; }
          mr.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            resolve({ blob: new Blob(chunks, { type: mr.mimeType || 'audio/webm' }), durationMs: Date.now() - t0 });
          };
          mr.stop();
        });
      },
    };
  }

  window.AudioClips = { isSupported, createAudioRecorder, clipName, save, get, remove };
})();
