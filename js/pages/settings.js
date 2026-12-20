/* Settings page: subjects (add / edit / archive) and JSON export / import. */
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

    root.innerHTML = `
      <div class="page-head"><h1>Settings</h1></div>

      <div class="cols settings-cols">
      <div class="col-main">
      <div class="section-head"><h2>Subjects</h2></div>
      <form class="card add-subject" data-form="add-subject">
        <label class="colour-pick" title="Pick a colour">
          <input type="color" name="colour" value="${nextColour()}" aria-label="Colour">
        </label>
        <input type="text" name="name" placeholder="Add a subject, e.g. Maths" required maxlength="40" aria-label="Subject name" autocomplete="off">
        <button class="btn btn-primary" type="submit">${icon('plus', 16)} Add</button>
      </form>
      ${active.length ? `<ul class="list">${active.map((s) => subjectItem(s, s.id === highlightId)).join('')}</ul>`
        : `<div class="empty">No subjects yet. Add the first one above.</div>`}

      ${archived.length ? `
        <details class="archived">
          <summary>Archived subjects (${archived.length})</summary>
          <p class="muted small">Archived subjects are hidden when planning, but their past sessions still count in your summary.</p>
          <ul class="list">${archived.map((s) => subjectItem(s, s.id === highlightId)).join('')}</ul>
        </details>` : ''}

      </div>
      <div class="col-side">
      <div class="section-head"><h2>Your data</h2></div>
      <div class="card">
        <p class="muted" style="margin-top:0">Everything is saved in this browser on this device. Export a backup now and then, or to move your data to another device.</p>
        <div class="actions">
          <button class="btn" data-action="export">${icon('download', 16)} Export JSON</button>
          <button class="btn" data-action="import">${icon('upload', 16)} Import JSON…</button>
          <input type="file" accept="application/json,.json" data-file hidden>
        </div>
      </div>
      </div>
      </div>
    `;
  }

  function subjectItem(s, highlight) {
    return `
      <li class="item ${s.archived ? 'is-archived' : ''} ${highlight ? 'flash' : ''}" style="--c:${esc(s.colour)}">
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
      case 'export': return exportData();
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

  async function exportData() {
    const data = await Storage.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study-planner-${Dates.today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    UI.toast('Backup downloaded');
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
      UI.toast('Data imported');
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
