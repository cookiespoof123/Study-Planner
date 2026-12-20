/* Today page: today's blocks with checkboxes, extra work, done vs planned. */
window.Pages = window.Pages || {};

Pages.today = (() => {
  const { esc, icon } = UI;
  const fmt = Dates.formatMinutes;
  let root;
  let ctx = null;
  let name = ''; // from Settings; cached so the greeting can refresh without waiting

  function greeting() {
    const h = new Date().getHours();
    const part = h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : 'evening';
    return name ? `Good ${part}, ${name}` : `Good ${part}`;
  }

  // Circular progress ring.
  function ring(pct) {
    const r = 30, c = 2 * Math.PI * r;
    return `
      <svg class="ring" viewBox="0 0 72 72" aria-hidden="true">
        <circle cx="36" cy="36" r="${r}" class="ring-track"/>
        <circle cx="36" cy="36" r="${r}" class="ring-fill" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(pct, 100) / 100)}"/>
      </svg>
      <span class="ring-label">${pct}%</span>`;
  }

  async function render(el, highlightId) {
    root = el;
    const date = Dates.today();
    const [subjects, blocks, sessions] = await Promise.all([
      Storage.getSubjects(),
      Storage.getBlocks({ from: date, to: date }),
      Storage.getSessions({ from: date, to: date }),
    ]);
    const missed = await Actions.missedBlocks();
    name = await Storage.getSetting('name', '');
    const backup = await Actions.backupDue();
    const timer = Timer.current();
    const subj = Object.fromEntries(subjects.map((s) => [s.id, s]));
    const sessionByBlock = Object.fromEntries(sessions.filter((s) => s.blockId).map((s) => [s.blockId, s]));
    const extras = sessions.filter((s) => !s.blockId);
    ctx = { subjects, subj, blocks, sessions, date, missed };

    const planned = blocks.reduce((t, b) => t + b.plannedMinutes, 0);
    const done = sessions.reduce((t, s) => t + s.minutes, 0);
    const extraTotal = extras.reduce((t, s) => t + s.minutes, 0);
    const doneBlocks = blocks.filter((b) => sessionByBlock[b.id]).length;
    const pct = planned ? Math.round((done / planned) * 100) : done ? 100 : 0;
    const hasActiveSubjects = subjects.some((s) => !s.archived);
    const allDone = blocks.length && doneBlocks === blocks.length;

    root.innerHTML = `
      <div class="page-head">
        <div>
          <h1><span data-greeting>${esc(greeting())}</span>${name ? '' : `<button class="btn btn-ghost btn-small add-name" data-action="add-name">${icon('plus', 14)} Add your name</button>`}</h1>
          <div class="muted">${esc(Dates.formatLong(date))}</div>
        </div>
      </div>

      ${!hasActiveSubjects ? `
        <div class="card notice">
          <strong>Welcome!</strong> Start by adding the subjects you study.
          <div class="actions"><a class="btn btn-primary" href="#settings">Add subjects</a></div>
        </div>` : ''}

      <div class="cols today-cols">
      <div class="col-side">
      <div class="card progress-card">
        <div class="ring-wrap">${ring(pct)}</div>
        <div>
          <div class="big">${fmt(done)} <span class="muted">of ${fmt(planned)}</span></div>
          <div class="muted small">
            ${blocks.length ? `${doneBlocks} of ${blocks.length} block${blocks.length === 1 ? '' : 's'} done` : 'No blocks planned'}${extraTotal ? ` · ${fmt(extraTotal)} extra` : ''}
          </div>
          ${allDone ? `<div class="cheer">All planned blocks done 🎉</div>` : ''}
        </div>
      </div>
      </div>
      <div class="col-main">
      ${backup ? `
        <div class="card backup-nudge">
          <div class="carry-icon">${icon('download', 18)}</div>
          <div class="carry-text">
            <strong>${backup.last ? `Last backup was ${backup.days} days ago` : 'Back up your study data'}</strong>
            <span class="muted small">Your data lives only in this browser. A backup file lets you get it back if it's ever cleared.</span>
          </div>
          <div class="carry-actions">
            <button class="btn btn-ghost btn-small" data-action="snooze-backup">Later</button>
            <button class="btn btn-primary btn-small" data-action="backup-now">Export backup</button>
          </div>
        </div>` : ''}
      ${missed.length ? `
        <div class="card carry">
          <div class="carry-icon">${icon('forward', 18)}</div>
          <div class="carry-text">
            <strong>${missed.length} unfinished block${missed.length === 1 ? '' : 's'} from the past week</strong>
            <span class="muted small">${esc(missedSummary(missed, subj))}</span>
          </div>
          <div class="carry-actions">
            <button class="btn btn-ghost btn-small" data-action="dismiss-missed">Dismiss</button>
            <button class="btn btn-primary btn-small" data-action="carry-over">Move to today</button>
          </div>
        </div>` : ''}

      <div class="section-head">
        <h2>Planned</h2>
        <button class="btn btn-small" data-action="add-block">${icon('plus', 16)} Plan block</button>
      </div>
      ${blocks.length ? `<ul class="list">${blocks.map((b) => blockItem(b, subj[b.subjectId], sessionByBlock[b.id], b.id === highlightId, timer)).join('')}</ul>`
        : `<button class="empty empty-action" data-action="add-block">Nothing planned for today. <span>Plan a block</span></button>`}

      <div class="section-head">
        <h2>Extra work</h2>
        <div class="actions">
          ${timer ? '' : `<button class="btn btn-small" data-action="extra-timer">${icon('timer', 16)} Timer</button>`}
          <button class="btn btn-small btn-primary" data-action="add-extra">${icon('plus', 16)} Log extra</button>
        </div>
      </div>
      ${extras.length ? `<ul class="list">${extras.map((s) => extraItem(s, subj[s.subjectId], s.id === highlightId)).join('')}</ul>`
        : `<div class="empty">Studied something unplanned? Log it as extra work.</div>`}
      </div>
      </div>
    `;
  }

  function subjectLabel(s) {
    return s ? `${esc(s.name)}${s.archived ? ' <span class="badge">archived</span>' : ''}` : 'Unknown subject';
  }

  function blockItem(b, s, session, highlight, timer) {
    const timing = timer && timer.blockId === b.id;
    const name = s ? s.name : 'Unknown subject';
    const meta = [b.startTime, `${fmt(b.plannedMinutes)} planned`].filter(Boolean).join(' · ');
    const note = session && session.note ? session.note : b.note;
    return `
      <li class="item ${session ? 'done' : ''} ${highlight ? 'flash' : ''}" style="--c:${esc(s ? s.colour : '#9ca3af')}">
        ${UI.check(b.id, !!session, `${name} done`)}
        <button class="item-body" data-action="edit-block" data-id="${esc(b.id)}" aria-label="Edit ${esc(name)} block">
          <span class="item-title">${subjectLabel(s)}</span>
          <span class="item-meta">${esc(meta)}</span>
          ${note ? `<span class="item-note">${esc(note)}</span>` : ''}
        </button>
        ${!session && timing ? `<span class="badge timing">${icon('timer', 13)} Timing</span>` : ''}
        ${!session && !timing && !timer ? `<button class="btn btn-ghost btn-icon-only play-btn" data-action="start-timer" data-id="${esc(b.id)}" aria-label="Start timer for ${esc(name)}" title="Start timer">${icon('play', 16)}</button>` : ''}
        ${session ? `<button class="badge ok badge-btn" data-action="edit-session" data-id="${esc(session.id)}" title="Edit actual time">${icon('clock', 13)} ${fmt(session.minutes)}</button>` : ''}
      </li>`;
  }

  function extraItem(s, subject, highlight) {
    return `
      <li class="item ${highlight ? 'flash' : ''}" style="--c:${esc(subject ? subject.colour : '#9ca3af')}">
        <span class="item-dot"></span>
        <button class="item-body" data-action="edit-session" data-id="${esc(s.id)}" aria-label="Edit session">
          <span class="item-title">${subjectLabel(subject)}</span>
          ${s.note ? `<span class="item-note">${esc(s.note)}</span>` : ''}
        </button>
        <span class="badge">${fmt(s.minutes)}</span>
      </li>`;
  }

  function missedSummary(missed, subj) {
    const total = missed.reduce((t, b) => t + b.plannedMinutes, 0);
    const names = [...new Set(missed.map((b) => (subj[b.subjectId] ? subj[b.subjectId].name : '?')))];
    return `${fmt(total)} · ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}`;
  }

  async function startExtraTimer() {
    const options = UI.subjectOptions(ctx.subjects);
    if (!options.length) { UI.toast('Add a subject in Settings first.'); return; }
    const v = await UI.form({
      title: 'Start a timer',
      message: 'Time unplanned study. It is saved as extra work when you stop.',
      submitLabel: 'Start',
      fields: [{ name: 'subjectId', label: 'Subject', type: 'subject', options, value: options[0].value }],
    });
    if (v) Timer.start({ subjectId: v.subjectId });
  }

  const refresh = (id) => render(root, id);

  function onChange(e) {
    const box = e.target.closest('input[data-block]');
    if (!box) return;
    const block = ctx.blocks.find((b) => b.id === box.dataset.block);
    Actions.toggleBlock(block, ctx.subj[block.subjectId], box.checked, refresh);
  }

  async function onClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    switch (btn.dataset.action) {
      case 'add-block': return Actions.editBlock(ctx.subjects, { date: ctx.date }, refresh);
      case 'edit-block': return Actions.editBlock(ctx.subjects, ctx.blocks.find((x) => x.id === id), refresh);
      case 'add-extra': return Actions.editSession(ctx.subjects, { date: ctx.date }, refresh);
      case 'edit-session': return Actions.editSession(ctx.subjects, ctx.sessions.find((x) => x.id === id), refresh);
      case 'carry-over': return Actions.carryOver(ctx.missed, ctx.subjects, refresh);
      case 'backup-now': await Actions.exportBackup(); return refresh();
      case 'snooze-backup':
        await Actions.snoozeBackup(3);
        await refresh();
        UI.toast('OK, I\'ll remind you in a few days');
        return;
      case 'add-name': {
        const v = await UI.form({ title: 'What should I call you?', submitLabel: 'Save', fields: [{ name: 'name', label: 'Your name', required: true }] });
        if (!v || !v.name.trim()) return;
        await Storage.setSetting('name', v.name.trim());
        return refresh();
      }
      case 'dismiss-missed': return Actions.dismissMissed(refresh);
      case 'start-timer': {
        const b = ctx.blocks.find((x) => x.id === id);
        return Timer.start({ subjectId: b.subjectId, blockId: b.id, date: b.date });
      }
      case 'extra-timer': return startExtraTimer();
    }
  }

  function mount(el) {
    el.onclick = onClick;
    el.onchange = onChange;
  }

  return { render, mount, greeting };
})();
