/* Plan page: Monday–Sunday week view. Add, edit, delete, move (form or drag) and copy blocks. */
window.Pages = window.Pages || {};

Pages.plan = (() => {
  const { esc, icon } = UI;
  const fmt = Dates.formatMinutes;
  let root;
  let weekStart = null; // remembered while the app is open
  let ctx = null;

  function rangeLabel(start) {
    const end = Dates.addDays(start, 6);
    const a = Dates.fromKey(start), b = Dates.fromKey(end);
    const sameMonth = a.getMonth() === b.getMonth();
    const left = Dates.format(start, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' });
    const right = Dates.format(end, { day: 'numeric', month: 'short', year: 'numeric' });
    return `${left} – ${right}`;
  }

  async function render(el, highlightId) {
    root = el;
    const today = Dates.today();
    if (!weekStart) weekStart = Dates.weekStart(today);
    const days = Array.from({ length: 7 }, (_, i) => Dates.addDays(weekStart, i));
    const from = days[0], to = days[6];

    const [subjects, blocks, sessions] = await Promise.all([
      Storage.getSubjects(),
      Storage.getBlocks({ from, to }),
      Storage.getSessions({ from, to }),
    ]);
    const subj = Object.fromEntries(subjects.map((s) => [s.id, s]));
    const sessionByBlock = Object.fromEntries(sessions.filter((s) => s.blockId).map((s) => [s.blockId, s]));
    ctx = { subjects, subj, blocks, sessions, sessionByBlock };

    const planned = blocks.reduce((t, b) => t + b.plannedMinutes, 0);
    const done = sessions.reduce((t, s) => t + s.minutes, 0);
    const doneCount = blocks.filter((b) => sessionByBlock[b.id]).length;
    const isThisWeek = weekStart === Dates.weekStart(today);
    const pct = planned ? Math.round((done / planned) * 100) : 0;

    root.innerHTML = `
      <div class="page-head enter">
        <div>
          <h1>Plan</h1>
          <div class="muted">${esc(rangeLabel(weekStart))}${isThisWeek ? ' · this week' : ''}</div>
        </div>
        <div class="week-nav">
          <button class="btn btn-icon-only" data-action="prev" aria-label="Previous week" title="Previous week (←)">${icon('left')}</button>
          <button class="btn btn-small" data-action="this-week" ${isThisWeek ? 'disabled' : ''}>This week</button>
          <button class="btn btn-icon-only" data-action="next" aria-label="Next week" title="Next week (→)">${icon('right')}</button>
        </div>
      </div>

      <nav class="day-jump" aria-label="Jump to a day">
        ${days.map((d) => dayChip(d, today)).join('')}
      </nav>

      ${!subjects.some((s) => !s.archived) ? `<div class="card notice enter">Add your subjects in <a href="#settings">Settings</a> to start planning.</div>` : ''}

      ${weekCard(planned, done, doneCount, pct)}

      <div class="week">
        ${days.map((d) => dayColumn(d, today, highlightId)).join('')}
      </div>
      <p class="muted tip enter">Click a block to edit or move it${matchMedia('(hover: hover)').matches ? ', or drag it to another day' : ''}.</p>
    `;
  }

  // Week overview: a bar split by subject (light = planned, solid = done) plus a legend.
  function weekCard(planned, done, doneCount, pct) {
    const rows = ctx.subjects.map((s) => ({
      s,
      planned: ctx.blocks.filter((b) => b.subjectId === s.id).reduce((t, b) => t + b.plannedMinutes, 0),
      done: ctx.sessions.filter((x) => x.subjectId === s.id).reduce((t, x) => t + x.minutes, 0),
    })).filter((r) => r.planned || r.done).sort((a, b) => b.planned - a.planned || b.done - a.done);

    if (!rows.length) {
      return `<div class="card week-card empty-week enter">
        <div><strong>Nothing planned this week</strong><div class="muted small">Add blocks to the days below, or copy a day from another week.</div></div>
      </div>`;
    }
    const segs = rows.filter((r) => r.planned).map(({ s, planned: p, done: d }) => `
      <span class="wk-seg" style="flex:${p};--c:${esc(s.colour)}" data-tip="${esc(`${s.name}|Done ${fmt(d)} of ${fmt(p)} planned`)}" tabindex="0">
        <span style="width:${Math.min(100, (d / p) * 100)}%"></span>
      </span>`).join('');
    return `
      <div class="card week-card enter">
        <div class="wk-top">
          <div>
            <div class="big">${fmt(done)} <span class="muted">of ${fmt(planned)}</span></div>
            <div class="muted small">${doneCount} of ${ctx.blocks.length} block${ctx.blocks.length === 1 ? '' : 's'} done</div>
          </div>
          <div class="wk-pct">${pct}%</div>
        </div>
        ${segs ? `<div class="wk-bar">${segs}</div>` : ''}
        <ul class="wk-legend">${rows.map(({ s, planned: p, done: d }) => `
          <li style="--c:${esc(s.colour)}"><i></i>${esc(s.name)} <span class="muted">${fmt(d)}${p ? ` / ${fmt(p)}` : ' extra'}</span></li>`).join('')}
        </ul>
      </div>`;
  }

  // Phone-only row of days: tap one to jump to it. A dot shows planned work, green when all done.
  function dayChip(date, today) {
    const blocks = ctx.blocks.filter((b) => b.date === date);
    const allDone = blocks.length && blocks.every((b) => ctx.sessionByBlock[b.id]);
    const cls = [date === today ? 'is-today' : '', blocks.length ? 'has' : '', allDone ? 'complete' : ''].join(' ');
    return `<button class="day-chip ${cls}" data-action="jump" data-date="${date}" aria-label="${esc(Dates.formatLong(date))}">
      <span>${esc(Dates.format(date, { weekday: 'short' }))}</span><b>${Dates.fromKey(date).getDate()}</b><i aria-hidden="true"></i></button>`;
  }

  function dayColumn(date, today, highlightId) {
    const blocks = ctx.blocks.filter((b) => b.date === date);
    const extras = ctx.sessions.filter((s) => s.date === date && !s.blockId);
    const planned = blocks.reduce((t, b) => t + b.plannedMinutes, 0);
    const done = ctx.sessions.filter((s) => s.date === date).reduce((t, s) => t + s.minutes, 0);
    const d = Dates.fromKey(date);
    const cls = date === today ? 'today' : date < today ? 'past' : 'future';
    const showDone = date <= today;
    const totals = planned || done
      ? `<span class="day-total">${showDone ? `${fmt(done)} / ` : ''}${fmt(planned)}</span>` : '';
    const progress = showDone && planned
      ? `<div class="day-progress" aria-hidden="true"><span style="width:${Math.min(100, (done / planned) * 100)}%"></span></div>` : '';

    return `
      <section class="day enter ${cls}" data-date="${date}" aria-label="${esc(Dates.formatLong(date))}">
        <header class="day-head">
          <div class="day-name">
            <span class="dow">${esc(Dates.format(date, { weekday: 'short' }))}</span>
            <span class="dom">${d.getDate()}</span>
            ${date === today ? '<span class="pill">Today</span>' : ''}
          </div>
          ${totals}
        </header>
        ${progress}
        <div class="day-blocks">
          ${blocks.map((b) => blockCard(b, date, today, b.id === highlightId)).join('')}
          ${extras.length ? `<div class="day-extra" title="Extra work (not planned)">+ ${fmt(extras.reduce((t, s) => t + s.minutes, 0))} extra</div>` : ''}
          ${!blocks.length ? `<button class="day-empty" data-action="add" data-date="${date}">${icon('plus', 16)}<span>Add block</span></button>` : ''}
        </div>
        ${blocks.length ? `
        <footer class="day-actions">
          <button class="btn btn-ghost btn-small" data-action="add" data-date="${date}">${icon('plus', 16)} Add</button>
          <button class="btn btn-ghost btn-small" data-action="copy" data-date="${date}" title="Copy this day's blocks to another day">${icon('copy', 15)} Copy</button>
        </footer>` : ''}
      </section>`;
  }

  function blockCard(b, date, today, highlight) {
    const s = ctx.subj[b.subjectId];
    const session = ctx.sessionByBlock[b.id];
    const name = s ? s.name : 'Unknown subject';
    const missed = !session && date < today;
    const meta = [b.startTime, session ? `${fmt(session.minutes)}/${fmt(b.plannedMinutes)}` : fmt(b.plannedMinutes)].filter(Boolean).join(' · ');
    return `
      <div class="pblock ${session ? 'done' : ''} ${missed ? 'missed' : ''} ${highlight ? (session ? 'celebrate' : 'flash') : ''}" style="--c:${esc(s ? s.colour : '#9ca3af')}"
           data-id="${esc(b.id)}" draggable="true">
        ${UI.check(b.id, !!session, `${name} done`, date > today)}
        <button class="pblock-body" data-action="edit" data-id="${esc(b.id)}" aria-label="Edit ${esc(name)} block">
          <span class="pblock-title">${esc(name)}</span>
          <span class="pblock-meta">${esc(meta)}${missed ? ' · missed' : ''}</span>
          ${b.note ? `<span class="pblock-note">${esc(b.note)}</span>` : ''}
        </button>
      </div>`;
  }

  const refresh = (id) => render(root, id);

  async function onClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, date, id } = btn.dataset;
    switch (action) {
      case 'prev': weekStart = Dates.addDays(weekStart, -7); return refresh();
      case 'next': weekStart = Dates.addDays(weekStart, 7); return refresh();
      case 'this-week': weekStart = Dates.weekStart(Dates.today()); return refresh();
      case 'jump': {
        const day = root.querySelector(`.day[data-date="${date}"]`);
        if (day) day.scrollIntoView({ block: 'start' });
        return;
      }
      case 'add': return Actions.editBlock(ctx.subjects, { date }, refresh);
      case 'edit': return Actions.editBlock(ctx.subjects, ctx.blocks.find((b) => b.id === id), refresh);
      case 'copy': {
        const count = ctx.blocks.filter((b) => b.date === date).length;
        return Actions.copyDay(date, count, refresh);
      }
    }
  }

  function onChange(e) {
    const box = e.target.closest('input[data-block]');
    if (!box) return;
    const block = ctx.blocks.find((b) => b.id === box.dataset.block);
    Actions.toggleBlock(block, ctx.subj[block.subjectId], box.checked, refresh);
  }

  // ---------- drag and drop between days (mouse/trackpad) ----------
  let dragId = null;
  function onDragStart(e) {
    const card = e.target.closest('.pblock');
    if (!card) return;
    dragId = card.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
    requestAnimationFrame(() => card.classList.add('dragging'));
  }
  function onDragOver(e) {
    const day = dragId && e.target.closest('.day');
    if (!day) return;
    e.preventDefault();
    root.querySelectorAll('.day.drop-over').forEach((d) => d !== day && d.classList.remove('drop-over'));
    day.classList.add('drop-over');
  }
  function onDragLeave(e) {
    const day = e.target.closest('.day');
    if (day && !day.contains(e.relatedTarget)) day.classList.remove('drop-over');
  }
  function onDrop(e) {
    const day = dragId && e.target.closest('.day');
    if (!day) return;
    e.preventDefault();
    const block = ctx.blocks.find((b) => b.id === dragId);
    dragId = null;
    day.classList.remove('drop-over');
    if (block) Actions.moveBlock(block, day.dataset.date, refresh);
  }
  function onDragEnd() {
    dragId = null;
    root.querySelectorAll('.dragging, .drop-over').forEach((n) => n.classList.remove('dragging', 'drop-over'));
  }

  // ← / → change week when nothing else has focus.
  document.addEventListener('keydown', (e) => {
    if (!root || !root.isConnected || !location.hash.startsWith('#plan')) return;
    if (document.querySelector('dialog[open]') || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === 'ArrowLeft') { weekStart = Dates.addDays(weekStart, -7); refresh(); }
    if (e.key === 'ArrowRight') { weekStart = Dates.addDays(weekStart, 7); refresh(); }
  });

  // Event handlers are attached by the router via mount(), once per visit.
  function mount(el) {
    el.onclick = onClick;
    el.onchange = onChange;
    el.ondragstart = onDragStart;
    el.ondragover = onDragOver;
    el.ondragleave = onDragLeave;
    el.ondrop = onDrop;
    el.ondragend = onDragEnd;
  }

  return { render, mount };
})();
