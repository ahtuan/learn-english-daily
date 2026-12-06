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

  // ---------- "run ./sync.sh" popup ----------
  // The study folder is where this script lives, one level up (…/english/assets/submit.js).
  const SCRIPT_URL = document.currentScript && document.currentScript.src;
  function studyFolder() {
    try {
      const u = new URL('..', SCRIPT_URL);
      if (u.protocol === 'file:') return decodeURIComponent(u.pathname).replace(/\/$/, '');
    } catch (_) { /* fall through */ }
    return null;
  }
  async function copyText(text, input) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {
      input.select();
      try { return document.execCommand('copy'); } catch (__) { return false; }
    }
  }
  // opts: { title, lead (text), steps: [text] (optional, shown before the command), note (text) }
  function showSyncDialog(opts) {
    const folder = studyFolder();
    const cmd = folder ? `cd "${folder}" && ./sync.sh` : './sync.sh';
    const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const dlg = mk('dialog', 'sync-dialog');
    dlg.setAttribute('aria-labelledby', 'sync-title');
    const h = mk('h2', null, opts.title); h.id = 'sync-title';
    dlg.append(h);
    if (opts.lead) dlg.append(mk('p', 'sync-lead', opts.lead));
    const ol = mk('ol', 'sync-steps');
    for (const s of opts.steps || []) ol.append(mk('li', null, s));
    const li1 = mk('li', null, 'Mở ứng dụng Terminal.');
    const li2 = mk('li', null, folder ? 'Chạy lệnh này (đã kèm thư mục ' : 'Vào thư mục english (thư mục chứa index.html) rồi chạy:');
    if (folder) { li2.append(mk('code', null, folder), document.createTextNode('):')); }
    const box = mk('div', 'sync-cmd');
    const input = mk('input');
    input.readOnly = true; input.value = cmd; input.setAttribute('aria-label', 'Lệnh sync');
    input.addEventListener('focus', () => input.select());
    const copy = mk('button', 'btn btn-primary', 'Sao chép lệnh');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      copy.textContent = (await copyText(cmd, input)) ? 'Đã sao chép' : 'Hãy chọn và sao chép thủ công';
    });
    box.append(input, copy);
    li2.append(box);
    ol.append(li1, li2, mk('li', null, 'Chạy xong, tải lại trang này (Cmd+R).'));
    dlg.append(ol);
    if (opts.note) dlg.append(mk('p', 'sync-note', opts.note));
    const close = mk('button', 'btn', 'Đã hiểu');
    close.type = 'button';
    close.addEventListener('click', () => dlg.close());
    const actions = mk('div', 'sync-actions');
    actions.append(close);
    dlg.append(actions);
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    copy.focus();
    return dlg;
  }

  window.Submit = { isSupported, connect, status, submit, mountFolderPill, showSyncDialog, studyFolder, WRONG_FOLDER, _isStudyRoot: isStudyRoot };
})();
