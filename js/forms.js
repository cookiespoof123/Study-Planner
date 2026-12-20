/*
 * forms.js — block/session dialogs and the actions built on them, shared by Today and Plan.
 * Every action takes a `refresh` callback so the page can re-render afterwards.
 * Destructive actions don't ask first; they show a toast with Undo instead.
 */
const Actions = (() => {
  const fmt = Dates.formatMinutes;
  const clampMinutes = (v) => Math.min(1440, Math.max(0, Math.round(Number(v) || 0)));

  async function linkedSession(block) {
    const sessions = await Storage.getSessions({ from: block.date, to: block.date });
    return sessions.find((s) => s.blockId === block.id) || null;
  }

  /** Add (no id) or edit a block. Editing the date moves it. */
  async function editBlock(subjects, block, refresh) {
    const options = UI.subjectOptions(subjects, block.subjectId);
    if (!options.length) { UI.toast('Add a subject in Settings first.'); return; }
    const isNew = !block.id;
    const v = await UI.form({
      title: isNew ? 'Plan a block' : 'Edit block',
      submitLabel: isNew ? 'Add block' : 'Save',
      extraAction: isNew ? null : { label: 'Delete', value: 'delete', icon: 'trash' },
      fields: [
        { name: 'subjectId', label: 'Subject', type: 'subject', options, value: block.subjectId || options[0].value, required: true },
        { name: 'plannedMinutes', label: 'Planned minutes', type: 'number', min: 1, value: block.plannedMinutes ?? 60, required: true, chips: UI.minuteChips(block.plannedMinutes) },
        { name: 'date', label: 'Date', type: 'date', value: block.date || Dates.today(), required: true },
        { name: 'startTime', label: 'Start time (optional)', type: 'time', value: block.startTime || '' },
        { name: 'note', label: 'Note (optional)', type: 'textarea', value: block.note || '', placeholder: 'e.g. Chapter 4 exercises' },
      ],
    });
    if (!v) return;
    if (v.__action === 'delete') return deleteBlock(block, refresh);

    const saved = await Storage.saveBlock({ ...block, ...v, plannedMinutes: clampMinutes(v.plannedMinutes), startTime: v.startTime || null });
    await refresh(saved.id);
    if (isNew) UI.toast(`Planned ${fmt(saved.plannedMinutes)} on ${Dates.formatShort(saved.date)}`);
    else if (saved.date !== block.date) UI.toast(`Moved to ${Dates.formatShort(saved.date)}`, async () => { await Storage.saveBlock(block); await refresh(block.id); });
    else UI.toast('Saved');
  }

  /** Delete a block. If it was done, its session stays as extra work. */
  async function deleteBlock(block, refresh) {
    const session = await linkedSession(block);
    await Storage.deleteBlock(block.id);
    await refresh();
    UI.toast(session ? 'Block deleted · time kept as extra work' : 'Block deleted', async () => {
      await Storage.saveBlock(block);
      if (session) await Storage.saveSession(session); // re-link it
      await refresh(block.id);
    });
  }

  /** Move a block to another date (used by drag and drop). */
  async function moveBlock(block, date, refresh) {
    if (block.date === date) return;
    const saved = await Storage.saveBlock({ ...block, date });
    await refresh(saved.id);
    UI.toast(`Moved to ${Dates.formatShort(date)}`, async () => { await Storage.saveBlock(block); await refresh(block.id); });
  }

  /** Tick (ask actual minutes, create linked session) or untick (delete it, with undo). */
  async function toggleBlock(block, subject, checked, refresh) {
    if (checked) {
      const v = await UI.form({
        title: subject ? subject.name : 'Mark done',
        message: `Planned ${fmt(block.plannedMinutes)}. How long did you actually study?`,
        submitLabel: 'Mark done',
        fields: [
          { name: 'minutes', label: 'Actual minutes', type: 'number', min: 1, value: block.plannedMinutes, required: true, chips: UI.minuteChips(block.plannedMinutes) },
          { name: 'note', label: 'Note (optional)', type: 'textarea', value: '', placeholder: 'How did it go?' },
        ],
      });
      if (v) {
        const s = await Storage.completeBlock(block.id, clampMinutes(v.minutes), v.note);
        await refresh(block.id);
        UI.toast(`Nice! Logged ${fmt(s.minutes)}`);
        return;
      }
      await refresh(); // cancelled: un-tick the box again
      return;
    }
    const session = await linkedSession(block);
    await Storage.uncompleteBlock(block.id);
    await refresh(block.id);
    UI.toast('Marked not done', session ? async () => { await Storage.saveSession(session); await refresh(block.id); } : null);
  }

  /** Log extra work (no id) or edit any session. */
  async function editSession(subjects, session, refresh) {
    const linked = !!session.blockId;
    const options = UI.subjectOptions(subjects, session.subjectId);
    if (!options.length) { UI.toast('Add a subject in Settings first.'); return; }
    const isNew = !session.id;
    const fields = [];
    // A linked session's subject and date follow its block, so only minutes/note are editable.
    if (!linked) fields.push({ name: 'subjectId', label: 'Subject', type: 'subject', options, value: session.subjectId || options[0].value, required: true });
    fields.push({ name: 'minutes', label: 'Minutes', type: 'number', min: 1, value: session.minutes ?? 30, required: true, chips: UI.minuteChips(session.minutes) });
    if (!linked) fields.push({ name: 'date', label: 'Date', type: 'date', value: session.date || Dates.today(), required: true });
    fields.push({ name: 'note', label: 'Note (optional)', type: 'textarea', value: session.note || '' });

    const v = await UI.form({
      title: isNew ? 'Log extra work' : linked ? 'Edit actual time' : 'Edit session',
      submitLabel: isNew ? 'Log' : 'Save',
      extraAction: isNew ? null : { label: linked ? 'Mark not done' : 'Delete', value: 'delete', icon: 'trash' },
      fields,
    });
    if (!v) return;
    if (v.__action === 'delete') return deleteSession(session, refresh);
    const saved = await Storage.saveSession({ ...session, ...v, minutes: clampMinutes(v.minutes) });
    await refresh(saved.blockId || saved.id);
    UI.toast(isNew ? `Logged ${fmt(saved.minutes)} extra` : 'Saved');
  }

  async function deleteSession(session, refresh) {
    await Storage.deleteSession(session.id);
    await refresh();
    UI.toast(session.blockId ? 'Marked not done' : 'Session deleted', async () => {
      await Storage.saveSession(session);
      await refresh(session.blockId || session.id);
    });
  }

  /** Copy all blocks of `date` to a chosen day (added, never replacing; copies start not done). */
  async function copyDay(date, count, refresh) {
    if (!count) { UI.toast('Nothing to copy on this day.'); return; }
    const v = await UI.form({
      title: `Copy ${Dates.formatShort(date)}`,
      message: `Copy ${count} block${count === 1 ? '' : 's'} to another day. They are added to what's already there.`,
      submitLabel: 'Copy',
      fields: [
        { name: 'to', label: 'Copy to', type: 'date', value: Dates.addDays(date, 1), required: true,
          chips: [1, 7].map((n) => ({ value: Dates.addDays(date, n), label: n === 1 ? 'Next day' : 'Same day next week' })) },
      ],
    });
    if (!v) return;
    if (v.to === date) { UI.toast('Pick a different day.'); return; }
    const copies = await Storage.copyDay(date, v.to);
    await refresh();
    UI.toast(`Copied ${copies.length} to ${Dates.formatShort(v.to)}`, async () => {
      for (const c of copies) await Storage.deleteBlock(c.id);
      await refresh();
    });
    return v.to;
  }

  // ---------- carry over missed blocks ----------
  // Unticked blocks from the last 7 days that haven't been reviewed yet.
  const CARRY_KEY = 'carryOverSeenUntil';
  const LOOKBACK_DAYS = 7;

  async function missedBlocks() {
    const today = Dates.today();
    const yesterday = Dates.addDays(today, -1);
    const seen = await Storage.getSetting(CARRY_KEY, null);
    let from = Dates.addDays(today, -LOOKBACK_DAYS);
    if (seen && seen >= from) from = Dates.addDays(seen, 1);
    if (from > yesterday) return [];
    const [blocks, sessions] = await Promise.all([
      Storage.getBlocks({ from, to: yesterday }),
      Storage.getSessions({ from, to: yesterday }),
    ]);
    const done = new Set(sessions.map((s) => s.blockId).filter(Boolean));
    return blocks.filter((b) => !done.has(b.id));
  }

  /** Let the user pick which missed blocks move to today. The rest stay where they were. */
  async function carryOver(missed, subjects, refresh) {
    const subj = Object.fromEntries(subjects.map((s) => [s.id, s]));
    const v = await UI.form({
      title: 'Carry over to today',
      message: 'Pick the blocks to move to today. Unpicked ones stay on their original day as missed.',
      submitLabel: 'Move to today',
      fields: [{
        name: 'ids', label: 'Missed blocks', type: 'checklist',
        options: missed.map((b) => ({
          value: b.id,
          label: subj[b.subjectId] ? subj[b.subjectId].name : 'Unknown subject',
          colour: subj[b.subjectId] && subj[b.subjectId].colour,
          meta: `${Dates.formatShort(b.date)} · ${fmt(b.plannedMinutes)}${b.note ? ` · ${b.note}` : ''}`,
        })),
      }],
    });
    if (!v) return;
    const today = Dates.today();
    const prevSeen = await Storage.getSetting(CARRY_KEY, null);
    const moving = missed.filter((b) => v.ids.includes(b.id));
    for (const b of moving) await Storage.saveBlock({ ...b, date: today });
    await Storage.setSetting(CARRY_KEY, Dates.addDays(today, -1));
    await refresh();
    const undo = async () => {
      for (const b of moving) await Storage.saveBlock(b);
      await Storage.setSetting(CARRY_KEY, prevSeen);
      await refresh();
    };
    UI.toast(moving.length ? `Moved ${moving.length} block${moving.length === 1 ? '' : 's'} to today` : 'Left them where they were', undo);
  }

  async function dismissMissed(refresh) {
    const prevSeen = await Storage.getSetting(CARRY_KEY, null);
    await Storage.setSetting(CARRY_KEY, Dates.addDays(Dates.today(), -1));
    await refresh();
    UI.toast('Dismissed', async () => { await Storage.setSetting(CARRY_KEY, prevSeen); await refresh(); });
  }

  // ---------- backups ----------
  async function exportBackup() {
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
    await Storage.markBackedUp();
    UI.toast('Backup downloaded · keep it somewhere safe');
  }

  // Remind to back up when there is data and no backup for BACKUP_DAYS (or never).
  const BACKUP_DAYS = 14;
  const SNOOZE_KEY = 'backupReminderSnoozedUntil';

  async function backupDue() {
    if (!(await Storage.hasData()) || !Storage.getStatus().persistent) return false;
    const snoozed = await Storage.getSetting(SNOOZE_KEY, null);
    if (snoozed && snoozed >= Dates.today()) return false;
    const last = await Storage.getLastBackup();
    if (!last) return { last: null };
    const days = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
    return days >= BACKUP_DAYS ? { last, days } : false;
  }

  async function snoozeBackup(days = 3) {
    await Storage.setSetting(SNOOZE_KEY, Dates.addDays(Dates.today(), days - 1));
  }

  return { editBlock, deleteBlock, moveBlock, toggleBlock, editSession, deleteSession, copyDay, missedBlocks, carryOver, dismissMissed, exportBackup, backupDue, snoozeBackup };
})();
