/* Light / dark switch. Load in <head> so the theme is set before the page is drawn.
   Choice is 'auto' (follow the device), 'light' or 'dark', kept in localStorage 'theme'. */
(function () {
  const KEY = 'theme';
  const ORDER = ['auto', 'light', 'dark'];
  const LABEL = { auto: 'Tự động', light: 'Sáng', dark: 'Tối' };
  const ICON = { auto: '◐', light: '☀', dark: '☾' };
  const root = document.documentElement;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const pref = () => { try { const v = localStorage.getItem(KEY); return ORDER.includes(v) ? v : 'auto'; } catch (_) { return 'auto'; } };
  let button = null;

  function apply() {
    const p = pref();
    root.dataset.theme = p === 'auto' ? (mq.matches ? 'dark' : 'light') : p;
    if (button) {
      button.dataset.pref = p;
      button.replaceChildren(Object.assign(document.createElement('span'), { className: 'theme-icon', textContent: ICON[p] }), ` ${LABEL[p]}`);
      button.title = `Giao diện: ${LABEL[p]} — bấm để đổi`;
      button.setAttribute('aria-label', `Giao diện: ${LABEL[p]}. Bấm để đổi`);
    }
  }
  function set(p) {
    try { localStorage.setItem(KEY, p); } catch (_) { /* storage off: still switch for this page */ }
    apply();
  }
  function mount() {
    const header = document.querySelector('.site-header');
    if (!header || header.querySelector('.theme-toggle')) return;
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-toggle';
    button.addEventListener('click', () => set(ORDER[(ORDER.indexOf(pref()) + 1) % ORDER.length]));
    header.append(button);
    apply();
  }

  apply();
  mq.addEventListener('change', () => { if (pref() === 'auto') apply(); });
  window.addEventListener('storage', (e) => { if (e.key === KEY) apply(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  window.Theme = { set, pref };
})();
