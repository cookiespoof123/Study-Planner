/* Today page: today's blocks with checkboxes, extra work, done vs planned. */
window.Pages = window.Pages || {};

Pages.today = (() => {
  const { esc, icon } = UI;
  const fmt = Dates.formatMinutes;
  let root;
  let ctx = null;
  let name = ''; // from Settings; cached so the greeting can refresh without waiting
  let lastPct = null; // last progress shown, so the bar can slide to the new value

  function greeting() {
    const h = new Date().getHours();
    const part = h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : 'evening';
    return name ? `Good ${part}, ${name}` : `Good ${part}`;
  }

  const pad = (n) => String(n).padStart(2, '0');
  const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
  const clock = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
  const endOf = (b) => toMin(b.startTime) + b.plannedMinutes;

  // The block that matters most right now, among those not ticked off yet:
  // one happening now, else the next one coming up, else an untimed one, else the latest missed one.
  function pickNext(blocks, sessionByBlock, now) {
    const todo = blocks.filter((b) => !sessionByBlock[b.id]);
    const n = toMin(now);
    const timed = todo.filter((b) => b.startTime);
    return timed.find((b) => toMin(b.startTime) <= n && n < endOf(b))
      || timed.find((b) => toMin(b.startTime) > n)
      || todo.find((b) => !b.startTime)
      || timed[timed.length - 1] || null;
  }

  // One line at the top of Today: what you're doing, or what to do next.
  function nextLine({ blocks, subj, sessionByBlock, timer }) {
    if (timer) {
      const s = subj[timer.subjectId];
      return { title: `Studying ${s ? s.name : 'now'}`, sub: 'Timer running. Stop it from the bar below when you finish.', colour: s && s.colour };
    }
    if (!blocks.length) return { title: 'Nothing planned today', sub: 'Plan a block, or log study as you go.', action: 'add-block' };
    const now = nowHM();
    const next = pickNext(blocks, sessionByBlock, now);
    if (!next) return { title: 'All done for today', sub: 'Every planned block is ticked off. Nice work.', done: true };
    const s = subj[next.subjectId];
    const nm = s ? s.name : 'Unknown subject';
    const base = { block: next, colour: s && s.colour };
    const dur = `${fmt(next.plannedMinutes)} planned`;
    if (!next.startTime) return { ...base, title: `Next: ${nm}`, sub: `${dur}, any time today` };
    const diff = toMin(next.startTime) - toMin(now);
    if (diff > 0) return { ...base, title: `Next: ${nm} at ${next.startTime}`, sub: `${dur}, starts in ${diff < 60 ? `${diff} min` : fmt(diff)}` };
    if (toMin(now) < endOf(next)) return { ...base, title: `Now: ${nm}`, sub: `Until ${clock(endOf(next))}, ${dur}` };
    return { ...base, title: `${nm} was planned for ${next.startTime}`, sub: `${dur}, not ticked off yet` };
  }

  // Percentage ring. It fills from empty when the page opens, and slides from the
  // previous value when you tick something off.
  function ring(pct, from, full) {
    const r = 30, c = 2 * Math.PI * r;
    const off = (p) => c * (1 - Math.min(p, 100) / 100);
    const start = from === null ? c : off(from);
    return `
      <div class="ring-wrap ${full ? 'full' : ''}" role="progressbar" aria-label="Studied today" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(pct, 100)}">
        <svg class="ring" viewBox="0 0 72 72" aria-hidden="true">
          <circle cx="36" cy="36" r="${r}" class="ring-track"/>
          <circle cx="36" cy="36" r="${r}" class="ring-fill" stroke-dasharray="${c}" style="stroke-dashoffset:${off(pct)};--from:${start}"/>
        </svg>
        <span class="ring-label">${pct}%</span>
      </div>`;
  }

  function nextCard(line, { done, planned, doneBlocks, total, extraTotal }) {
    const pct = planned ? Math.round((done / planned) * 100) : done ? 100 : 0;
    const from = lastPct;
    lastPct = pct;
    return `
      <section class="card next-card enter ${line.done ? 'all-done' : ''}" style="--c:${esc(line.colour || 'var(--primary)')}">
        <div class="next-row">
          <div class="next-text">
            <h2 class="next-title"><span class="next-dot" aria-hidden="true"></span>${esc(line.title)}</h2>
            <span class="next-sub">${esc(line.sub)}</span>
          </div>
          ${line.block ? `<button class="btn btn-primary next-btn" data-action="start-timer" data-id="${esc(line.block.id)}">${icon('play', 15)} Start timer</button>` : ''}
          ${line.action === 'add-block' ? `<button class="btn btn-primary next-btn" data-action="add-block">${icon('plus', 16)} Plan block</button>` : ''}
        </div>
        ${total || done ? `
        <div class="progress-row">
          ${ring(pct, from, total && doneBlocks === total)}
          <div class="progress-text">
            <div class="big">${fmt(done)} <span class="muted">of ${fmt(planned)}</span></div>
            <div class="muted small">${total ? `${doneBlocks} of ${total} block${total === 1 ? '' : 's'} done` : 'No blocks planned'}${extraTotal ? `, ${fmt(extraTotal)} extra` : ''}</div>
          </div>
        </div>` : ''}
      </section>`;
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
    const mascot = await Storage.getSetting('mascot', 'pip'); // 'off' hides it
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
    const hasActiveSubjects = subjects.some((s) => !s.archived);
    const line = nextLine({ blocks, subj, sessionByBlock, timer });
    // Study buddy: its mood follows the same percentage as the ring; it hops right after a tick.
    const buddy = Mascot.CHARACTERS[mascot] ? mascot : mascot === 'off' ? null : 'pip';
    const pct = planned ? Math.round((done / planned) * 100) : done ? 100 : 0;
    const buddyHtml = buddy && hasActiveSubjects
      ? Mascot.render(buddy, Mascot.moodFor(pct, blocks.length && doneBlocks === blocks.length), { hop: !!(highlightId && sessionByBlock[highlightId]) })
      : '';

    root.innerHTML = `
      <div class="page-head today-head enter">
        <div>
          <h1><span data-greeting>${esc(greeting())}</span>${name ? '' : `<button class="btn btn-ghost btn-small add-name" data-action="add-name">${icon('plus', 14)} Add your name</button>`}</h1>
          <div class="muted">${esc(Dates.formatLong(date))}</div>
        </div>
        ${buddyHtml}
      </div>

      ${!hasActiveSubjects ? `
        <div class="card notice enter">
          <strong>Welcome!</strong> Start by adding the subjects you study.
          <div class="actions"><a class="btn btn-primary" href="#settings">Add subjects</a></div>
        </div>` : ''}

      <div class="cols today-cols">
      <div class="col-side">
      ${nextCard(line, { done, planned, doneBlocks, total: blocks.length, extraTotal })}
      </div>
      <div class="col-main">
      ${backup ? `
        <div class="card backup-nudge enter">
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
        <div class="card carry enter">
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

      <div class="section-head enter">
        <h2>Planned</h2>
        <button class="btn btn-small" data-action="add-block">${icon('plus', 16)} Plan block</button>
      </div>
      ${blocks.length ? `<ul class="list">${blocks.map((b) => blockItem(b, subj[b.subjectId], sessionByBlock[b.id], b.id === highlightId, timer)).join('')}</ul>`
        : `<button class="empty empty-action enter" data-action="add-block"><span class="empty-icon">${icon('plan', 20)}</span>Nothing planned for today.<span>Plan a block</span></button>`}

      <div class="section-head enter">
        <h2>Extra work</h2>
        <div class="actions">
          ${timer ? '' : `<button class="btn btn-small" data-action="extra-timer">${icon('timer', 16)} Timer</button>`}
          <button class="btn btn-small btn-primary" data-action="add-extra">${icon('plus', 16)} Log extra</button>
        </div>
      </div>
      ${extras.length ? `<ul class="list">${extras.map((s) => extraItem(s, subj[s.subjectId], s.id === highlightId)).join('')}</ul>`
        : `<div class="empty enter"><span class="empty-icon">${icon('timer', 20)}</span>Studied something unplanned? Log it here, or start a timer.</div>`}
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
    const meta = `${fmt(b.plannedMinutes)} planned`;
    const note = session && session.note ? session.note : b.note;
    // Just ticked off: play the reward once (pop, ring, strike-through) instead of the plain flash.
    const fx = highlight ? (session ? 'celebrate' : 'flash') : '';
    return `
      <li class="item enter ${session ? 'done' : ''} ${fx}" style="--c:${esc(s ? s.colour : '#9ca3af')}">
        <span class="item-time ${b.startTime ? '' : 'none'}">${b.startTime || 'Any time'}</span>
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
      <li class="item enter ${highlight ? 'flash' : ''}" style="--c:${esc(subject ? subject.colour : '#9ca3af')}">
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
      case 'poke-mascot': return Mascot.poke(btn);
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
