/* Writes answers/<id>.json into the connected study folder (File System Access API),
   or downloads the file when no folder is connected. */
(function () {
  const DB = 'english-study', STORE = 'handles', KEY = 'root';
  const WRONG_FOLDER = 'Thư mục không đúng — hãy chọn thư mục english (có index.html và data/plan.js)';
  const isSupported = () => typeof window.showDirectoryPicker === 'function';

  function idb(mode, fn) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req && req.result);
        tx.onerror = () => reject(tx.error);
      };
    });
  }
  const getHandle = () => idb('readonly', (s) => s.get(KEY)).catch(() => null);
  const setHandle = (h) => idb('readwrite', (s) => s.put(h, KEY));

  async function isStudyRoot(dir) {
    try {
      await dir.getFileHandle('index.html');
      await (await dir.getDirectoryHandle('data')).getFileHandle('plan.js');
      return true;
    } catch (_) { return false; }
  }

  async function connect() {
    if (!isSupported()) throw new Error('Trình duyệt không hỗ trợ — hãy dùng Chrome');
    const dir = await window.showDirectoryPicker({ id: 'english-study', mode: 'readwrite' });
    if (!(await isStudyRoot(dir))) throw new Error(WRONG_FOLDER);
    await setHandle(dir);
    refreshPills();
    return true;
  }

  async function status() {
    if (!isSupported()) return 'unsupported';
    const h = await getHandle();
    if (!h) return 'none';
    const p = await h.queryPermission({ mode: 'readwrite' });
    return p === 'granted' ? 'connected' : 'needs-permission';
  }

  function download(answers) {
    const blob = new Blob([JSON.stringify(answers, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${answers.lessonId}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // files: [{ path: 'recordings/<id>/s1-1.webm', blob }] written under the study folder first.
  async function writeFile(root, relPath, data) {
    const parts = relPath.split('/');
    let dir = root;
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
    const w = await (await dir.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
    await w.write(data);
    await w.close();
  }

  async function submit(answers, files) {
    let how = 'downloaded';
    const h = isSupported() ? await getHandle() : null;
    if (h) {
      let p = await h.queryPermission({ mode: 'readwrite' });
      if (p !== 'granted') p = await h.requestPermission({ mode: 'readwrite' });
      if (p === 'granted') {
        try {
          for (const f of files || []) await writeFile(h, f.path, f.blob);
          await writeFile(h, `answers/${answers.lessonId}.json`, JSON.stringify(answers, null, 2) + '\n');
          how = 'written';
        } catch (e) {
          // Folder moved/deleted or write refused: never lose the answers, fall back to a download.
          console.warn('Folder write failed, downloading instead:', e);
        }
      }
    }
    if (how === 'downloaded') download(answers);
    try { localStorage.setItem('submitted:' + answers.lessonId, answers.submittedAt); } catch (_) { /* storage off */ }
    refreshPills();
    return how;
  }

  // ---------- folder pill (header) ----------
  const LABEL = {
    connected: 'Đã kết nối thư mục',
    'needs-permission': 'Cần cấp lại quyền thư mục',
    none: 'Chưa kết nối thư mục',
    unsupported: 'Không ghi được thư mục (dùng Chrome)',
  };
  const pills = [];
  async function refreshPills() {
    const s = await status().catch(() => 'none');
    for (const p of pills) p(s);
  }
  function mountFolderPill(slot) {
    if (!slot) return;
    const pill = document.createElement('span');
    pill.className = 'pill';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn';
    const msg = document.createElement('span');
    msg.className = 'pill-msg';
    msg.setAttribute('aria-live', 'polite');
    slot.replaceChildren(pill, btn, msg);
    slot.classList.add('folder');
    pills.push((s) => {
      pill.dataset.state = s;
      pill.textContent = LABEL[s];
      btn.hidden = s === 'connected' || s === 'unsupported';
      btn.textContent = s === 'needs-permission' ? 'Cấp quyền' : 'Kết nối thư mục';
    });
    btn.addEventListener('click', async () => {
      msg.textContent = '';
      try {
        const h = await getHandle();
        if (h && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted') {
          await h.requestPermission({ mode: 'readwrite' });
        } else {
          await connect();
        }
      } catch (e) {
        if (e.name !== 'AbortError') msg.textContent = e.message;
      }
      refreshPills();
    });
    refreshPills();
  }

  window.Submit = { isSupported, connect, status, submit, mountFolderPill, WRONG_FOLDER, _isStudyRoot: isStudyRoot };
})();
