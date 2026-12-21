/* app.js — navigation and hash router. Each page is { render(root), mount?(root) }. */
window.Pages = window.Pages || {};

const NAV = [
  { page: 'today', label: 'Today', icon: 'today' },
  { page: 'plan', label: 'Plan', icon: 'plan' },
  { page: 'summary', label: 'Summary', icon: 'summary' },
  { page: 'settings', label: 'Settings', icon: 'settings' },
];

document.querySelector('.nav').innerHTML = NAV.map((n) =>
  `<a href="#${n.page}" data-page="${n.page}">${UI.icon(n.icon, 20)}<span>${n.label}</span></a>`).join('');

const HANDLERS = ['onclick', 'onchange', 'onsubmit', 'ondragstart', 'ondragover', 'ondragleave', 'ondrop', 'ondragend'];

// ---------- light / dark ----------
// "auto" follows the device; Settings can force light or dark on this device.
const App = (() => {
  const media = matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    const choice = Storage.getTheme();
    const dark = choice === 'dark' || (choice === 'auto' && media.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]').content = dark ? '#101216' : '#f4f5f8';
  }
  media.addEventListener('change', applyTheme);
  applyTheme();
  return { applyTheme };
})();

// ---------- loading skeleton (only if a page takes longer than a moment) ----------
const SKELETON = `
  <div class="skeleton" aria-busy="true" aria-label="Loading">
    <div class="skeleton-line title"></div>
    <div class="skeleton-line short"></div>
    <div class="skeleton-block tall"></div>
    <div class="skeleton-block"></div>
    <div class="skeleton-block"></div>
    <div class="skeleton-block"></div>
  </div>`;
const SKELETON_AFTER = 150; // ms; local data is usually faster, so it rarely shows
const SLOW_DEMO = new URLSearchParams(location.search).has('slow'); // ?slow shows the skeleton on purpose

// Number each block that should rise in (top to bottom) so the page builds in a quick cascade.
// Entrances play once when a page opens, never on later redraws.
let enterTimer;
function playEntrance(root) {
  root.querySelectorAll('.enter').forEach((el, i) => el.style.setProperty('--i', Math.min(i, 8)));
  root.classList.remove('is-entering');
  void root.offsetWidth;
  root.classList.add('is-entering');
  clearTimeout(enterTimer);
  enterTimer = setTimeout(() => root.classList.remove('is-entering'), 1100);
}

async function route(animate = false) {
  const name = (location.hash.slice(1) || 'today').split('?')[0];
  const page = Pages[name] ? name : 'today';
  document.body.dataset.page = page;
  document.querySelectorAll('.nav a').forEach((a) => {
    const on = a.dataset.page === page;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const root = document.getElementById('app');
  HANDLERS.forEach((h) => { root[h] = null; });
  if (Pages[page].mount) Pages[page].mount(root);
  const skeleton = animate ? setTimeout(() => { root.innerHTML = SKELETON; }, SKELETON_AFTER) : null;
  try {
    if (animate && SLOW_DEMO) await new Promise((r) => setTimeout(r, 1200));
    await Pages[page].render(root);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="empty"><strong>This page couldn't load.</strong>${UI.esc(e.message)}<button class="btn btn-small" onclick="location.reload()">Reload</button></div>`;
  }
  clearTimeout(skeleton);
  if (animate) playEntrance(root);
}

// Re-render the current page when something outside it (e.g. the timer) changes data.
window.addEventListener('data-changed', () => route());
window.addEventListener('hashchange', () => { route(true); window.scrollTo({ top: 0, behavior: 'instant' }); });
Timer.ready.finally(() => route(true));

// Keep the greeting current, and refresh everything when the date changes (e.g. past midnight).
setInterval(() => {
  const h = document.querySelector('[data-greeting]');
  if (h && Pages.today.greeting) h.textContent = Pages.today.greeting();
  if (Dates.today() !== lastDay) { lastDay = Dates.today(); route(); }
  // Today's "Next" line counts down, so redraw it each minute (not while a dialog is open).
  else if (document.body.dataset.page === 'today' && document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) route();
}, 60 * 1000);

// If the app is left open past midnight, refresh when the tab is revisited.
let lastDay = Dates.today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Dates.today() !== lastDay) {
    lastDay = Dates.today();
    route();
  }
});

// Warn clearly when changes can't be saved (blocked storage, or a failed write).
(function saveWarning() {
  const el = document.getElementById('save-warning');
  const MESSAGES = {
    blocked: {
      title: 'Your changes are not being saved',
      text: 'This browser is blocking storage, so anything you add disappears when you close this tab. Open the app in a normal (not private) Chrome, Edge or Firefox window.',
    },
    'write-failed': {
      title: 'Your last change could not be saved',
      text: 'The browser refused to save (its storage may be full). Export a backup from Settings now so nothing is lost.',
    },
  };
  function show(status) {
    const msg = !status.persistent && MESSAGES[status.reason];
    el.hidden = !msg;
    document.body.classList.toggle('has-save-warning', !!msg);
    if (!msg) { el.innerHTML = ''; return; }
    el.innerHTML = `
      <div class="save-warning-inner">
        <strong>${UI.esc(msg.title)}</strong>
        <span>${UI.esc(msg.text)}</span>
        <a class="btn btn-small" href="#settings">Export backup</a>
      </div>`;
  }
  show(Storage.getStatus());
  Storage.onStatusChange(show);
})();
