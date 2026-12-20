/* ui.js — shared UI helpers: escaping, icons, form dialogs, confirm, toast with undo. */
const UI = (() => {
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ---------- icons (inline SVG, stroke = currentColor) ----------
  const ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    today: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/>',
    plan: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    summary: '<path d="M6 20v-8M12 20V4M18 20v-11"/>',
    settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
    restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    upload: '<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>',
    play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M10 2h4"/>',
    forward: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.6 1.2 2.5 2 2.5-1-3 0-6 1-8Z"/>',
  };
  const icon = (name, size = 18) =>
    `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  // ---------- form dialog ----------
  function fieldHtml(f) {
    const id = `f-${f.name}`;
    // Subject picker: colour-coded pills (radio buttons). options: [{ value, label, colour }]
    if (f.type === 'subject') {
      return `<fieldset class="field"><legend>${esc(f.label)}</legend><div class="subject-pills">${f.options.map((o) => `
        <label class="subject-pill" style="--c:${esc(o.colour)}">
          <input type="radio" name="${f.name}" value="${esc(o.value)}" ${o.value === f.value ? 'checked' : ''} required>
          <span><i></i>${esc(o.label)}</span>
        </label>`).join('')}</div></fieldset>`;
    }
    // Checklist: several checkboxes; resolves as an array. options: [{ value, label, meta, colour, checked }]
    if (f.type === 'checklist') {
      return `<fieldset class="field"><legend class="sr-only">${esc(f.label)}</legend><div class="checklist">${f.options.map((o) => `
        <label class="checklist-row" style="--c:${esc(o.colour || 'var(--primary)')}">
          <input type="checkbox" name="${f.name}" value="${esc(o.value)}" ${o.checked !== false ? 'checked' : ''}>
          <span class="checklist-box">${icon('check', 12)}</span>
          <span class="checklist-text"><strong>${esc(o.label)}</strong>${o.meta ? `<small>${esc(o.meta)}</small>` : ''}</span>
        </label>`).join('')}</div></fieldset>`;
    }
    const req = f.required ? 'required' : '';
    const val = f.value ?? '';
    let input;
    switch (f.type) {
      case 'select':
        input = `<select id="${id}" name="${f.name}" ${req}>${f.options
          .map((o) => `<option value="${esc(o.value)}" ${o.value === val ? 'selected' : ''}>${esc(o.label)}</option>`)
          .join('')}</select>`;
        break;
      case 'textarea':
        input = `<textarea id="${id}" name="${f.name}" rows="2" placeholder="${esc(f.placeholder || '')}">${esc(val)}</textarea>`;
        break;
      case 'number':
        input = `<input id="${id}" name="${f.name}" type="number" inputmode="numeric" min="${f.min ?? 0}" max="${f.max ?? 1440}" step="1" value="${esc(val)}" ${req}>`;
        break;
      default:
        input = `<input id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${esc(val)}" placeholder="${esc(f.placeholder || '')}" ${req}>`;
    }
    // Quick-pick chips, e.g. common minute values.
    const chips = f.chips
      ? `<div class="chips">${f.chips.map((c) => `<button type="button" class="chip" data-chip-for="${id}" data-value="${esc(c.value)}">${esc(c.label)}</button>`).join('')}</div>`
      : '';
    const hint = f.hint ? `<small class="hint">${esc(f.hint)}</small>` : '';
    return `<label class="field" for="${id}"><span>${esc(f.label)}</span>${input}${chips}${hint}</label>`;
  }

  /**
   * Open a modal form.
   * Resolves with { name: value }, or { __action: value } for the extra button, or null if cancelled.
   */
  function form({ title, message, fields = [], submitLabel = 'Save', danger = false, extraAction = null }) {
    return new Promise((resolve) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'modal';
      dlg.innerHTML = `
        <form method="dialog" novalidate>
          <h2>${esc(title)}</h2>
          ${message ? `<p class="muted">${esc(message)}</p>` : ''}
          ${fields.map(fieldHtml).join('')}
          <div class="modal-actions">
            ${extraAction ? `<button type="button" class="btn btn-ghost-danger" data-extra>${extraAction.icon ? icon(extraAction.icon, 16) : ''}${esc(extraAction.label)}</button><span class="spacer"></span>` : ''}
            <button type="button" class="btn" data-cancel>Cancel</button>
            <button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}">${esc(submitLabel)}</button>
          </div>
        </form>`;
      document.body.appendChild(dlg);
      const formEl = dlg.querySelector('form');
      let result = null;

      formEl.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!formEl.reportValidity()) return;
        const fd = new FormData(formEl);
        result = Object.fromEntries(fd.entries());
        fields.filter((f) => f.type === "checklist").forEach((f) => { result[f.name] = fd.getAll(f.name); });
        dlg.close();
      });
      dlg.querySelector('[data-cancel]').addEventListener('click', () => dlg.close());
      const extra = dlg.querySelector('[data-extra]');
      if (extra) extra.addEventListener('click', () => { result = { __action: extraAction.value }; dlg.close(); });
      dlg.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-chip-for]');
        if (chip) {
          const input = dlg.querySelector(`#${chip.dataset.chipFor}`);
          input.value = chip.dataset.value;
          markChips();
          input.focus();
        }
        if (e.target === dlg) dlg.close(); // click on the backdrop
      });
      // Highlight the chip matching the current value.
      function markChips() {
        dlg.querySelectorAll('[data-chip-for]').forEach((c) => {
          c.classList.toggle('active', dlg.querySelector(`#${c.dataset.chipFor}`).value === c.dataset.value);
        });
      }
      dlg.addEventListener('input', markChips);
      dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });

      dlg.showModal();
      markChips();
      const first = dlg.querySelector('input[type="number"], input[type="text"], select, textarea');
      if (first) {
        first.focus();
        if (first.select && first.type !== 'date' && first.type !== 'time') first.select();
      } else {
        dlg.querySelector('[type="submit"]').focus();
      }
    });
  }

  async function confirm(title, message, okLabel = 'OK', danger = true) {
    return (await form({ title, message, submitLabel: okLabel, danger })) !== null;
  }

  // ---------- toast, optionally with an Undo button ----------
  let toastTimer;
  function toast(msg, undo) {
    const el = document.getElementById('toast');
    el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button" class="toast-action">Undo</button>' : ''}`;
    el.classList.toggle('has-action', !!undo);
    el.classList.add('show');
    if (undo) {
      el.querySelector('.toast-action').onclick = async () => {
        el.classList.remove('show');
        await undo();
      };
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 5000 : 2200);
  }

  // Subject options for a <select>: active subjects, plus `keepId` even if archived.
  function subjectOptions(subjects, keepId) {
    return subjects
      .filter((s) => !s.archived || s.id === keepId)
      .map((s) => ({ value: s.id, label: s.archived ? `${s.name} (archived)` : s.name, colour: s.colour }));
  }

  // Common durations for the minute chips.
  function minuteChips(extra) {
    const vals = [15, 30, 45, 60, 90, 120];
    if (extra && !vals.includes(extra)) vals.push(extra);
    return vals.sort((a, b) => a - b).map((v) => ({ value: String(v), label: Dates.formatMinutes(v) }));
  }

  // Hover/focus tooltip for any element with data-tip (used by charts).
  (function initTooltips() {
    const tip = document.createElement('div');
    tip.className = 'tooltip';
    tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
    let current = null;
    function show(el) {
      current = el;
      tip.innerHTML = el.dataset.tip.split('|').map((line, i) => (i ? `<span>${esc(line)}</span>` : `<strong>${esc(line)}</strong>`)).join('');
      tip.classList.add('show');
      const r = el.getBoundingClientRect();
      const t = tip.getBoundingClientRect();
      let x = r.left + r.width / 2 - t.width / 2;
      x = Math.max(8, Math.min(x, window.innerWidth - t.width - 8));
      let y = r.top - t.height - 8;
      if (y < 8) y = r.bottom + 8;
      tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
    function hide() { current = null; tip.classList.remove('show'); }
    document.addEventListener('pointerover', (e) => { const el = e.target.closest('[data-tip]'); if (el && el !== current) show(el); else if (!el && current) hide(); });
    document.addEventListener('focusin', (e) => { const el = e.target.closest('[data-tip]'); if (el) show(el); });
    document.addEventListener('focusout', hide);
    document.addEventListener('scroll', hide, { capture: true, passive: true });
    window.addEventListener('wheel', hide, { passive: true });
    document.addEventListener('pointerdown', (e) => { const el = e.target.closest('[data-tip]'); if (el) show(el); else hide(); });
    window.addEventListener('hashchange', hide);
  })();

  // Round, subject-coloured checkbox used for blocks.
  function check(blockId, checked, label, disabled = false) {
    return `<label class="check ${disabled ? 'disabled' : ''}" title="${disabled ? 'Can’t tick a future day' : checked ? 'Mark not done' : 'Mark done'}">
      <input type="checkbox" data-block="${esc(blockId)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} aria-label="${esc(label)}">
      <span class="check-ui">${icon('check', 14)}</span>
    </label>`;
  }

  return { esc, icon, form, confirm, toast, subjectOptions, minuteChips, check };
})();
