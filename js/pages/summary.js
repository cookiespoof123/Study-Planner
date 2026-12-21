/*
 * Summary page: totals for a date range (last 3/7/30 days including today, or custom),
 * time per subject (done vs planned), a day-by-day chart and a calendar heatmap.
 * Actual time always comes from sessions only.
 */
window.Pages = window.Pages || {};

Pages.summary = (() => {
  const { esc, icon } = UI;
  const fmt = Dates.formatMinutes;
  let root;
  let range = { kind: '7', from: null, to: null };
  const PRESETS = [['3', '3 days'], ['7', '7 days'], ['30', '30 days'], ['custom', 'Custom']];
  const HM_LEVELS = [1, 30, 60, 120]; // minute thresholds for heatmap levels 1–4

  function currentRange() {
    const today = Dates.today();
    if (range.kind === 'custom') {
      if (!range.from) { range.from = Dates.addDays(today, -13); range.to = today; }
      return { from: range.from, to: range.to };
    }
    return { from: Dates.addDays(today, -(Number(range.kind) - 1)), to: today };
  }

  function daysBetween(from, to) {
    const out = [];
    for (let d = from; d <= to; d = Dates.addDays(d, 1)) out.push(d);
    return out;
  }

  function rangeLabel(from, to) {
    if (from === to) return Dates.formatLong(from);
    const sameYear = from.slice(0, 4) === to.slice(0, 4);
    return `${Dates.format(from, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })} – ${Dates.format(to, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }

  async function render(el) {
    root = el;
    const today = Dates.today();
    const { from, to } = currentRange();
    const [subjects, blocks, allSessions] = await Promise.all([
      Storage.getSubjects(),
      Storage.getBlocks({ from, to }),
      Storage.getSessions(),
    ]);
    const sessions = allSessions.filter((s) => s.date >= from && s.date <= to);
    const subj = Object.fromEntries(subjects.map((s) => [s.id, s]));
    const days = daysBetween(from, to);

    const total = sessions.reduce((t, s) => t + s.minutes, 0);
    const extra = sessions.filter((s) => !s.blockId).reduce((t, s) => t + s.minutes, 0);
    const planned = blocks.reduce((t, b) => t + b.plannedMinutes, 0);
    const doneIds = new Set(sessions.map((s) => s.blockId).filter(Boolean));
    const doneBlocks = blocks.filter((b) => doneIds.has(b.id)).length;
    const studyDays = new Set(sessions.filter((s) => s.minutes > 0).map((s) => s.date)).size;

    root.innerHTML = `
      <div class="page-head enter">
        <div>
          <h1>Summary</h1>
          <div class="muted">${esc(rangeLabel(from, to))}</div>
        </div>
      </div>

      <div class="filters enter">
        <div class="segmented" role="tablist" aria-label="Date range">
          ${PRESETS.map(([k, label]) => `<button role="tab" aria-selected="${range.kind === k}" class="${range.kind === k ? 'active' : ''}" data-range="${k}">${label}</button>`).join('')}
        </div>
        ${range.kind === 'custom' ? `
          <div class="custom-range">
            <input type="date" data-custom="from" value="${from}" aria-label="From">
            <span class="muted">to</span>
            <input type="date" data-custom="to" value="${to}" aria-label="To">
          </div>` : ''}
      </div>

      <div class="stat-grid">
        ${stat('Studied', fmt(total), extra ? `incl. ${fmt(extra)} extra` : `${studyDays} of ${days.length} day${days.length === 1 ? '' : 's'}`, true)}
        ${stat('Daily average', fmt(total / days.length), `over ${days.length} day${days.length === 1 ? '' : 's'}`)}
        ${stat('Planned', fmt(planned), `${blocks.length} block${blocks.length === 1 ? '' : 's'}`)}
        ${stat('Plan done', blocks.length ? `${Math.round((doneBlocks / blocks.length) * 100)}%` : '–', blocks.length ? `${doneBlocks} of ${blocks.length} blocks` : 'nothing planned')}
      </div>

      <div class="cols summary-cols">
      <section class="card enter">
        <div class="card-head">
          <h2>By subject</h2>
          <div class="legend"><span><i class="lg-done"></i>Done</span><span><i class="lg-plan"></i>Planned</span></div>
        </div>
        ${subjectBars(subjects, blocks, sessions, total)}
      </section>

      ${days.length > 1 && days.length <= 62 ? `
      <section class="card enter">
        <div class="card-head">
          <h2>Day by day</h2>
          <div class="legend"><span><i class="lg-done neutral"></i>Done</span><span><i class="lg-plan neutral"></i>Planned</span></div>
        </div>
        ${dayChart(days, blocks, sessions, today)}
      </section>` : ''}
      </div>

      <section class="card enter">
        <div class="card-head">
          <h2>Activity</h2>
          ${streaks(allSessions, today)}
        </div>
        ${heatmap(allSessions, from, to, today)}
      </section>
    `;
  }

  function stat(label, value, sub, hero = false) {
    return `<div class="stat enter ${hero ? 'hero' : ''}"><span class="stat-label">${esc(label)}</span><span class="stat-value">${esc(value)}</span><span class="stat-sub">${esc(sub)}</span></div>`;
  }

  // ---------- per-subject bars: solid = done, light track = planned ----------
  function subjectBars(subjects, blocks, sessions, total) {
    const rows = subjects.map((s) => ({
      s,
      done: sessions.filter((x) => x.subjectId === s.id).reduce((t, x) => t + x.minutes, 0),
      planned: blocks.filter((b) => b.subjectId === s.id).reduce((t, b) => t + b.plannedMinutes, 0),
    })).filter((r) => r.done || r.planned).sort((a, b) => b.done - a.done || b.planned - a.planned);

    if (!rows.length) return `<div class="empty"><span class="empty-icon">${icon('summary', 20)}</span>No study planned or logged in this period. Tick off a block or log extra work and it shows up here.</div>`;
    const max = Math.max(...rows.map((r) => Math.max(r.done, r.planned)));
    return `<ul class="sbars">${rows.map(({ s, done, planned }) => {
      const share = total ? Math.round((done / total) * 100) : 0;
      const tip = `${s.name}|Done ${fmt(done)}${planned ? ` of ${fmt(planned)} planned` : ' (unplanned)'}|${share}% of your time`;
      return `
        <li class="sbar" style="--c:${esc(s.colour)}" data-tip="${esc(tip)}" tabindex="0">
          <div class="sbar-label">
            <span class="sbar-name"><i></i>${esc(s.name)}${s.archived ? ' <span class="badge">archived</span>' : ''}</span>
            <span class="sbar-value"><strong>${fmt(done)}</strong>${planned ? `<span class="muted"> / ${fmt(planned)}</span>` : ''}</span>
          </div>
          <div class="sbar-track">
            ${planned ? `<span class="sbar-plan" style="width:${(planned / max) * 100}%"></span>` : ''}
            ${done ? `<span class="sbar-done" style="width:${Math.max(1, (done / max) * 100)}%"></span>` : ''}
          </div>
        </li>`;
    }).join('')}</ul>`;
  }

  // ---------- day-by-day columns: light = planned, solid = done ----------
  function dayChart(days, blocks, sessions, today) {
    const data = days.map((d) => ({
      d,
      done: sessions.filter((s) => s.date === d).reduce((t, s) => t + s.minutes, 0),
      planned: blocks.filter((b) => b.date === d).reduce((t, b) => t + b.plannedMinutes, 0),
    }));
    const max = Math.max(30, ...data.map((x) => Math.max(x.done, x.planned)));
    const step = max <= 120 ? 30 : max <= 300 ? 60 : max <= 600 ? 120 : 240;
    const top = Math.ceil(max / step) * step;
    const grid = [];
    for (let v = step; v <= top; v += step) grid.push(v);
    const many = days.length > 14;
    const label = (d, i) => {
      if (days.length <= 7) return Dates.format(d, { weekday: 'short' });
      if (!many) return String(Dates.fromKey(d).getDate());
      return i === 0 || d === today || i % 5 === 0 ? String(Dates.fromKey(d).getDate()) : '';
    };

    return `
      <div class="dchart ${many ? 'many' : ''}">
        <div class="dchart-plot">
          ${grid.map((v) => `<div class="dchart-grid" style="bottom:${(v / top) * 100}%"><span>${fmt(v)}</span></div>`).join('')}
          <div class="dchart-cols">
            ${data.map((x) => `
              <div class="dcol ${x.d === today ? 'today' : ''}" tabindex="0" data-tip="${esc(`${Dates.formatShort(x.d)}|Done ${fmt(x.done)}|Planned ${fmt(x.planned)}`)}">
                ${x.planned ? `<span class="dcol-plan" style="height:${(x.planned / top) * 100}%"></span>` : ''}
                ${x.done ? `<span class="dcol-done" style="height:${Math.max(1.5, (x.done / top) * 100)}%"></span>` : ''}
              </div>`).join('')}
          </div>
        </div>
        <div class="dchart-x">${data.map((x, i) => `<span class="${x.d === today ? 'today' : ''}">${esc(label(x.d, i))}</span>`).join('')}</div>
      </div>
      <details class="table-view">
        <summary>Show as table</summary>
        <table>
          <thead><tr><th>Day</th><th>Planned</th><th>Done</th></tr></thead>
          <tbody>${data.map((x) => `<tr><td>${esc(Dates.formatShort(x.d))}</td><td>${fmt(x.planned)}</td><td>${fmt(x.done)}</td></tr>`).join('')}</tbody>
        </table>
      </details>`;
  }

  // ---------- calendar heatmap (weeks as columns, Monday on top) ----------
  function heatmap(allSessions, from, to, today) {
    const byDay = {};
    allSessions.forEach((s) => { byDay[s.date] = (byDay[s.date] || 0) + s.minutes; });

    // Fit as many weeks as the card is wide (cell 12px + 3px gap, minus the day labels).
    const width = (root.clientWidth || 340) - 32 - 36 - 30;
    const weeks = Math.max(12, Math.min(53, Math.floor(width / 15)));
    const start = Dates.addDays(Dates.weekStart(today), -(weeks - 1) * 7);

    const level = (m) => (m >= HM_LEVELS[3] ? 4 : m >= HM_LEVELS[2] ? 3 : m >= HM_LEVELS[1] ? 2 : m >= HM_LEVELS[0] ? 1 : 0);
    let months = '';
    let cells = '';
    let prevMonth = null;
    let lastLabel = -9;
    for (let w = 0; w < weeks; w++) {
      const monday = Dates.addDays(start, w * 7);
      const m = Dates.fromKey(monday).getMonth();
      const showMonth = m !== prevMonth && w - lastLabel >= 3 && w < weeks - 1;
      if (showMonth) lastLabel = w;
      months += `<span>${showMonth ? esc(Dates.format(monday, { month: 'short' })) : ''}</span>`;
      prevMonth = m;
      for (let d = 0; d < 7; d++) {
        const day = Dates.addDays(monday, d);
        if (day > today) { cells += '<span class="hm-cell future"></span>'; continue; }
        const mins = byDay[day] || 0;
        const inRange = day >= from && day <= to;
        cells += `<button class="hm-cell l${level(mins)} ${inRange ? 'in-range' : ''} ${day === today ? 'today' : ''}" data-day="${day}"
          data-tip="${esc(`${Dates.formatShort(day)}|${mins ? `${fmt(mins)} studied` : 'No study'}`)}" aria-label="${esc(`${Dates.formatShort(day)}: ${mins ? fmt(mins) : 'no study'}`)}"></button>`;
      }
    }
    return `
      <div class="heatmap" style="--weeks:${weeks}">
        <div class="hm-months">${months}</div>
        <div class="hm-body">
          <div class="hm-days"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span></span></div>
          <div class="hm-grid">${cells}</div>
        </div>
      </div>
      <div class="hm-foot">
        <span class="muted small">Click a day to see it on its own.</span>
        <div class="hm-legend" aria-label="Less to more study">
          <span class="muted small">Less</span>${[0, 1, 2, 3, 4].map((l) => `<span class="hm-cell l${l}" data-tip="${esc(['No study', '1–29m', '30–59m', '1h–1h 59m', '2h or more'][l])}"></span>`).join('')}<span class="muted small">More</span>
        </div>
      </div>`;
  }

  function streaks(allSessions, today) {
    const studied = new Set(allSessions.filter((s) => s.minutes > 0).map((s) => s.date));
    let d = studied.has(today) ? today : Dates.addDays(today, -1);
    let current = 0;
    while (studied.has(d)) { current++; d = Dates.addDays(d, -1); }
    let best = 0, run = 0, prev = null;
    [...studied].sort().forEach((day) => {
      run = prev && Dates.addDays(prev, 1) === day ? run + 1 : 1;
      best = Math.max(best, run);
      prev = day;
    });
    return `<div class="streak" title="Days in a row with any study">${icon('flame', 16)}<strong>${current}</strong> day streak<span class="muted"> · best ${best}</span></div>`;
  }

  function onClick(e) {
    const r = e.target.closest('[data-range]');
    if (r) {
      range.kind = r.dataset.range;
      if (range.kind === 'custom' && !range.from) currentRange();
      return render(root);
    }
    const cell = e.target.closest('.hm-cell[data-day]');
    if (cell) {
      range = { kind: 'custom', from: cell.dataset.day, to: cell.dataset.day };
      render(root);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function onChange(e) {
    const input = e.target.closest('[data-custom]');
    if (!input || !input.value) return;
    range[input.dataset.custom] = input.value;
    if (range.from > range.to) [range.from, range.to] = [range.to, range.from];
    render(root);
  }

  function mount(el) {
    el.onclick = onClick;
    el.onchange = onChange;
  }

  return { render, mount };
})();
