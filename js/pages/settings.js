/* Settings page: your name, subjects (add / edit / archive), backups, snapshots, export / import. */
window.Pages = window.Pages || {};

Pages.settings = (() => {
  const { esc, icon } = UI;
  const PALETTE = ['#6366f1', '#0ea5e9', '#10b981', '#f97316', '#ec4899', '#8b5cf6', '#eab308', '#ef4444', '#14b8a6', '#64748b'];
  let root;
  let subjects = [];

  function nextColour() {
    const used = new Set(subjects.map((s) => s.colour.toLowerCase()));
    return PALETTE.find((c) => !used.has(c)) || PALETTE[subjects.length % PALETTE.length];
  }

  async function render(el, highlightId) {
    root = el;
    subjects = await Storage.getSubjects();
    const active = subjects.filter((s) => !s.archived);
    const archived = subjects.filter((s) => s.archived);
    const [name, snapshots, persistence, lastBackup, mascot] = await Promise.all([
      Storage.getSetting('name', ''), Storage.getSnapshots(), Storage.getPersistence(), Storage.getLastBackup(),
      Storage.getSetting('mascot', 'pip'),
    ]);
    // Mascot choices: every character in js/mascot.js, plus Off.
    const mascotChoices = [...Object.entries(Mascot.CHARACTERS).map(([id, c]) => [id, c.name]), ['off', 'Off']];
    const saving = Storage.getStatus();
    const theme = Storage.getTheme();
    const backupFresh = !!lastBackup && Date.now() - new Date(lastBackup).getTime() < 14 * 86400000;

    root.innerHTML = `
      <div class="page-head enter"><h1>Settings</h1></div>

      <div class="cols settings-cols">
      <div class="col-main">
      <div class="section-head enter"><h2>Subjects</h2></div>
      <form class="card add-subject enter" data-form="add-subject">
        <label class="colour-pick" title="Pick a colour">
          <input type="color" name="colour" value="${nextColour()}" aria-label="Colour">
        </label>
        <input type="text" name="name" placeholder="Add a subject, e.g. Maths" required maxlength="40" aria-label="Subject name" autocomplete="off">
        <button class="btn btn-primary" type="submit">${icon('plus', 16)} Add</button>
      </form>
      ${active.length ? `<ul class="list">${active.map((s) => subjectItem(s, s.id === highlightId)).join('')}</ul>`
        : `<div class="empty enter"><span class="empty-icon">${icon('plus', 20)}</span>No subjects yet. Add the first one above, like Maths or History.</div>`}

      ${archived.length ? `
        <details class="archived">
          <summary>Archived subjects (${archived.length})</summary>
          <p class="muted small">Archived subjects are hidden when planning, but their past sessions still count in your summary.</p>
          <ul class="list">${archived.map((s) => subjectItem(s, s.id === highlightId)).join('')}</ul>
        </details>` : ''}

      </div>
      <div class="col-side">
      <div class="section-head enter"><h2>You</h2></div>
      <form class="card name-form enter" data-form="name">
        <label class="field-label" for="settings-name">Your name</label>
        <div class="name-row">
          <input id="settings-name" type="text" name="name" value="${esc(name)}" placeholder="e.g. Alex" maxlength="30" autocomplete="given-name">
          <button class="btn" type="submit">Save</button>
        </div>
        <p class="muted small">Shown in the greeting on Today. Leave empty for just "Good morning".</p>
      </form>

      <div class="section-head enter"><h2>Appearance</h2></div>
      <div class="card theme-card enter">
        <div class="segmented" role="radiogroup" aria-label="Colour theme">
          ${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([k, label]) => `
            <button type="button" role="radio" aria-checked="${theme === k}" class="${theme === k ? 'active' : ''}" data-action="theme" data-theme="${k}">${label}</button>`).join('')}
        </div>
        <p class="muted small" style="margin:0">Auto follows your device's light or dark setting. Saved on this device only.</p>
        <span class="field-label" style="margin:8px 0 0">Study buddy</span>
        <div class="segmented" role="radiogroup" aria-label="Study buddy">
          ${mascotChoices.map(([k, label]) => `
            <button type="button" role="radio" aria-checked="${mascot === k}" class="${mascot === k ? 'active' : ''}" data-action="mascot" data-mascot="${k}">${esc(label)}</button>`).join('')}
        </div>
        <p class="muted small" style="margin:0">Sits next to your ring on Today and reacts as your day fills up.</p>
      </div>

      <div class="section-head enter"><h2>Your data</h2></div>
      <div class="card enter">
        <ul class="status-list">
          ${statusRow(saving.persistent, saving.persistent ? 'Saving in this browser' : 'Not saving: changes are lost when you close this tab')}
          ${statusRow(persistence === 'kept', persistence === 'kept' ? 'Browser will keep your data'
            : persistence === 'unsupported' ? 'This browser can\u2019t promise to keep data'
            : 'Browser may clear data if space runs low', persistence === 'not-guaranteed' ? `<button class="link-btn" data-action="ask-persist">Ask again</button>` : '')}
          ${statusRow(backupFresh, lastBackup ? `Last backup ${ago(lastBackup)}` : 'No backup yet')}
        </ul>
        <p class="muted small">Your data lives in this browser on this device. Export a backup now and then and keep the file somewhere safe (e.g. iCloud Drive or Google Drive).</p>
        <div class="actions">
          <button class="btn btn-primary" data-action="export">${icon('download', 16)} Export backup</button>
          <button class="btn" data-action="import">${icon('upload', 16)} Import…</button>
          <input type="file" accept="application/json,.json" data-file hidden>
        </div>
      </div>

      <div class="section-head enter"><h2>Automatic snapshots</h2></div>
      <div class="card enter">
        <p class="muted small" style="margin-top:0">A copy is saved on this device each day you use the app (last 7 days), and before every import or restore. Use one to undo a mistake.</p>
        ${snapshots.length ? `<ul class="snap-list">${snapshots.map(snapshotRow).join('')}</ul>`
          : `<div class="muted small">No snapshots yet. The first one is saved once you have some data.</div>`}
      </div>
      </div>
      </div>
    `;
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const countText = (c) => `${plural(c.subjects, 'subject')}, ${plural(c.blocks, 'block')}, ${plural(c.sessions, 'session')}`;

  const REASONS = { daily: 'Daily', 'before-import': 'Before import', 'before-restore': 'Before restore' };

  function snapshotRow(s) {
    const c = s.counts;
    const when = new Date(s.takenAt);
    const day = s.day === Dates.today() ? 'Today' : s.day === Dates.addDays(Dates.today(), -1) ? 'Yesterday' : Dates.formatShort(s.day);
    const time = when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return `
      <li class="snap">
        <div class="snap-text">
          <span><strong>${esc(day)}, ${esc(time)}</strong> <span class="tag">${esc(REASONS[s.reason] || s.reason)}</span></span>
          <span class="muted small">${c.subjects} subject${c.subjects === 1 ? '' : 's'} · ${c.blocks} block${c.blocks === 1 ? '' : 's'} · ${c.sessions} session${c.sessions === 1 ? '' : 's'}</span>
        </div>
        <button class="btn btn-small" data-action="restore-snapshot" data-snap="${esc(s.id)}">${icon('restore', 15)} Restore</button>
      </li>`;
  }

  function statusRow(ok, text, extra = '') {
    return `<li class="${ok ? 'ok' : 'warn'}"><span class="status-dot" aria-hidden="true">${ok ? icon('check', 13) : '!'}</span><span>${esc(text)}</span>${extra}</li>`;
  }

  function ago(iso) {
    const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    return `${days} days ago`;
  }

  function subjectItem(s, highlight) {
    return `
      <li class="item enter ${s.archived ? 'is-archived' : ''} ${highlight ? 'flash' : ''}" style="--c:${esc(s.colour)}">
        <span class="swatch"></span>
        <button class="item-body" data-action="edit" data-id="${esc(s.id)}" aria-label="Edit ${esc(s.name)}">
          <span class="item-title">${esc(s.name)}</span>
        </button>
        <button class="btn btn-ghost btn-small" data-action="${s.archived ? 'unarchive' : 'archive'}" data-id="${esc(s.id)}">
          ${icon(s.archived ? 'restore' : 'archive', 15)} ${s.archived ? 'Restore' : 'Archive'}
        </button>
      </li>`;
  }

  const refresh = (id) => render(root, id);

  async function onSubmit(e) {
    const nameForm = e.target.closest('[data-form="name"]');
    if (nameForm) {
      e.preventDefault();
      const name = nameForm.querySelector('[name="name"]').value.trim();
      await Storage.setSetting('name', name);
      await refresh();
      UI.toast(name ? `Hi ${name}!` : 'Name removed');
      return;
    }
    const form = e.target.closest('[data-form="add-subject"]');
    if (!form) return;
    e.preventDefault();
    const nameInput = form.querySelector('[name="name"]');
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); return; }
    if (subjects.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      UI.toast(`You already have "${name}".`);
      return;
    }
    const saved = await Storage.saveSubject({ name, colour: form.querySelector('[name="colour"]').value });
    await refresh(saved.id);
    UI.toast(`Added ${name}`);
    root.querySelector('[data-form="add-subject"] [name="name"]').focus();
  }

  async function onClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const s = subjects.find((x) => x.id === btn.dataset.id);
    switch (btn.dataset.action) {
      case 'theme':
        Storage.setTheme(btn.dataset.theme);
        App.applyTheme();
        root.querySelectorAll('[data-action="theme"]').forEach((b) => {
          const on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-checked', on);
        });
        return;
      case 'mascot':
        await Storage.setSetting('mascot', btn.dataset.mascot);
        root.querySelectorAll('[data-action="mascot"]').forEach((b) => {
          const on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-checked', on);
        });
        return;
      case 'edit': {
        const v = await UI.form({
          title: 'Edit subject',
          extraAction: s.archived ? null : { label: 'Archive', value: 'archive', icon: 'archive' },
          fields: [
            { name: 'name', label: 'Name', value: s.name, required: true },
            { name: 'colour', label: 'Colour', type: 'color', value: s.colour },
          ],
        });
        if (!v) return;
        if (v.__action === 'archive') return archive(s);
        await Storage.saveSubject({ ...s, ...v });
        await refresh(s.id);
        UI.toast('Subject saved');
        return;
      }
      case 'archive': return archive(s);
      case 'unarchive':
        await Storage.setSubjectArchived(s.id, false);
        await refresh(s.id);
        UI.toast(`${s.name} restored`);
        return;
      case 'export': await Actions.exportBackup(); return refresh();
      case 'ask-persist': {
        const r = await Storage.askPersistence();
        await refresh();
        UI.toast(r === 'kept' ? 'The browser will keep your data' : 'The browser said no for now. Bookmarking the app and using it often usually helps.');
        return;
      }
      case 'restore-snapshot': return restoreSnapshot(btn.dataset.snap);
      case 'import': root.querySelector('[data-file]').click();
    }
  }

  async function archive(s) {
    await Storage.setSubjectArchived(s.id, true);
    await refresh();
    UI.toast(`${s.name} archived · past sessions kept`, async () => {
      await Storage.setSubjectArchived(s.id, false);
      await refresh(s.id);
    });
  }

  async function restoreSnapshot(id) {
    const snap = (await Storage.getSnapshots()).find((s) => s.id === id);
    if (!snap) return UI.toast('That snapshot no longer exists.');
    const c = snap.counts;
    const ok = await UI.confirm('Restore this snapshot?',
      `Your data goes back to how it was then (${countText(c)}). Your current data is kept as a snapshot, so you can undo this.`, 'Restore');
    if (!ok) return;
    const beforeId = await Storage.restoreSnapshot(id);
    await refresh();
    window.dispatchEvent(new Event('data-changed'));
    UI.toast('Snapshot restored', async () => {
      await Storage.restoreSnapshot(beforeId);
      await refresh();
    });
  }

  async function onFile(e) {
    const input = e.target.closest('[data-file]');
    if (!input || !input.files.length) return;
    const file = input.files[0];
    input.value = ''; // allow picking the same file again
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      UI.toast('That file is not valid JSON.');
      return;
    }
    const counts = ['subjects', 'blocks', 'sessions'].map((k) => `${(Array.isArray(parsed[k]) ? parsed[k] : []).length} ${k}`).join(', ');
    const ok = await UI.confirm('Replace all data?', `This replaces everything in this browser with the file's ${counts}. Export a backup first if unsure.`, 'Replace');
    if (!ok) return;
    try {
      await Storage.importAll(parsed);
      await refresh();
      UI.toast('Data imported · your previous data was kept as a snapshot');
    } catch (err) {
      UI.toast(`Import failed: ${err.message}`);
    }
  }

  function mount(el) {
    el.onsubmit = onSubmit;
    el.onclick = onClick;
    el.onchange = onFile;
  }

  return { render, mount };
})();
