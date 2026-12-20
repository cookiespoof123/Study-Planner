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
  try {
    await Pages[page].render(root);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="empty">Something went wrong: ${UI.esc(e.message)}</div>`;
  }
  if (animate) {
    root.classList.remove('page-enter');
    void root.offsetWidth; // restart the fade-in
    root.classList.add('page-enter');
  }
}

// Re-render the current page when something outside it (e.g. the timer) changes data.
window.addEventListener('data-changed', () => route());
window.addEventListener('hashchange', () => { route(true); window.scrollTo(0, 0); });
Timer.ready.finally(() => route(true));

// Keep the greeting current, and refresh everything when the date changes (e.g. past midnight).
setInterval(() => {
  const h = document.querySelector('[data-greeting]');
  if (h && Pages.today.greeting) h.textContent = Pages.today.greeting();
  if (Dates.today() !== lastDay) { lastDay = Dates.today(); route(); }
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
