/*
 * timer.js — one study timer at a time, shown as a floating bar on every page.
 * State lives in Storage (getTimer/saveTimer/clearTimer), so it survives reloads.
 * Stopping asks for the minutes (pre-filled with the elapsed time) and saves a session:
 * linked to the block if it was started from one, otherwise as extra work.
 */
const Timer = (() => {
  const { esc, icon } = UI;
  const fmt = Dates.formatMinutes;
  const bar = document.getElementById('timerbar');
  const baseTitle = document.title;
  let state = null;   // { subjectId, blockId, startDate, accumulatedMs, runningSince }
  let info = null;    // { subject, block } for display
  let tick = null;

  const elapsedMs = () => state ? state.accumulatedMs + (state.runningSince ? Date.now() - state.runningSince : 0) : 0;

  function clock(ms) {
    const total = Math.floor(ms / 1000);
    const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  const changed = () => window.dispatchEvent(new Event('data-changed'));

  async function load() {
    state = await Storage.getTimer();
    await loadInfo();
    render();
  }

  async function loadInfo() {
    if (!state) { info = null; return; }
    const subjects = await Storage.getSubjects();
    const block = state.blockId ? await Storage.getBlock(state.blockId) : null;
    info = { subject: subjects.find((s) => s.id === state.subjectId) || null, block };
  }

  function render() {
    clearInterval(tick);
    document.body.classList.toggle('has-timer', !!state);
    if (!state) { bar.innerHTML = ''; document.title = baseTitle; return; }
    const s = info.subject;
    const running = !!state.runningSince;
    bar.innerHTML = `
      <div class="timer ${running ? 'running' : 'paused'}" style="--c:${esc(s ? s.colour : '#9ca3af')}">
        <span class="timer-dot"></span>
        <div class="timer-text">
          <span class="timer-subject">${esc(s ? s.name : 'Study')}</span>
          <span class="timer-sub">${info.block ? `Planned ${fmt(info.block.plannedMinutes)}` : 'Extra work'}${running ? '' : ' · paused'}</span>
        </div>
        <span class="timer-clock" aria-live="off">${clock(elapsedMs())}</span>
        <button class="timer-btn" data-timer="${running ? 'pause' : 'resume'}" aria-label="${running ? 'Pause' : 'Resume'}" title="${running ? 'Pause' : 'Resume'}">${icon(running ? 'pause' : 'play', 16)}</button>
        <button class="timer-btn timer-stop" data-timer="stop" aria-label="Stop and save" title="Stop and save">${icon('check', 16)}</button>
        ${info.block ? `<span class="timer-progress" style="width:${Math.min(100, (elapsedMs() / 60000 / info.block.plannedMinutes) * 100)}%"></span>` : ''}
      </div>`;
    const update = () => {
      const ms = elapsedMs();
      const c = bar.querySelector('.timer-clock');
      if (c) c.textContent = clock(ms);
      const p = bar.querySelector('.timer-progress');
      if (p && info.block) p.style.width = `${Math.min(100, (ms / 60000 / info.block.plannedMinutes) * 100)}%`;
      document.title = `${clock(ms)} · ${s ? s.name : 'Study'}`;
    };
    update();
    if (running) tick = setInterval(update, 1000);
  }

  /** Start a timer. Only one can run; returns false if another is active. */
  async function start({ subjectId, blockId = null, date = Dates.today() }) {
    if (state) { UI.toast('Finish the current timer first.'); return false; }
    state = { subjectId, blockId, startDate: date, accumulatedMs: 0, runningSince: Date.now() };
    await Storage.saveTimer(state);
    await loadInfo();
    render();
    changed();
    UI.toast(`Timer started${info.subject ? ` · ${info.subject.name}` : ''}`);
    return true;
  }

  async function pause() {
    if (!state || !state.runningSince) return;
    state.accumulatedMs = elapsedMs();
    state.runningSince = null;
    await Storage.saveTimer(state);
    render();
  }

  async function resume() {
    if (!state || state.runningSince) return;
    state.runningSince = Date.now();
    await Storage.saveTimer(state);
    render();
  }

  async function stop() {
    if (!state) return;
    const wasRunning = !!state.runningSince;
    await pause(); // freeze the clock while the dialog is open
    await loadInfo();
    const minutes = Math.max(1, Math.round(elapsedMs() / 60000));
    const block = info.block;
    const blockDone = block && (await Storage.getSessions({ from: block.date, to: block.date })).some((x) => x.blockId === block.id);
    const v = await UI.form({
      title: `Save ${info.subject ? info.subject.name : 'study'} time`,
      message: `You studied for ${clock(elapsedMs())}.${block && blockDone ? ' This block is already ticked, so it will be saved as extra work.' : block ? ' This will tick the block.' : ''}`,
      submitLabel: 'Save',
      extraAction: { label: 'Discard', value: 'discard', icon: 'trash' },
      fields: [
        { name: 'minutes', label: 'Minutes', type: 'number', min: 1, value: minutes, required: true },
        { name: 'note', label: 'Note (optional)', type: 'textarea', value: '', placeholder: 'What did you cover?' },
      ],
    });
    if (!v) { if (wasRunning) await resume(); return; } // cancelled: carry on timing
    const snapshot = { ...state };
    if (v.__action === 'discard') {
      await clear();
      UI.toast('Timer discarded', async () => { state = snapshot; await Storage.saveTimer(state); await loadInfo(); render(); });
      return;
    }
    const mins = Math.min(1440, Math.max(1, Math.round(Number(v.minutes) || minutes)));
    if (block && !blockDone) {
      await Storage.completeBlock(block.id, mins, v.note);
    } else {
      await Storage.saveSession({ date: state.startDate, subjectId: state.subjectId, minutes: mins, blockId: null, note: v.note });
    }
    await clear();
    UI.toast(`Nice! Logged ${fmt(mins)}`);
  }

  async function clear() {
    state = null;
    info = null;
    await Storage.clearTimer();
    render();
    changed();
  }

  const current = () => (state ? { ...state } : null);

  bar.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-timer]');
    if (!btn) return;
    ({ pause, resume, stop })[btn.dataset.timer]();
  });

  // Keep in step if the timer is changed in another tab.
  window.addEventListener('storage', (e) => { if (e.key && e.key.endsWith('.timer')) load(); });

  const ready = load(); // the router waits for this before the first render
  return { start, stop, current, ready };
})();
