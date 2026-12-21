/*
 * storage.js — the ONLY file that knows where data lives.
 *
 * Every function returns a Promise so this file can later be swapped for one
 * that talks to a real database/API without touching the pages.
 *
 * Data shapes:
 *   Subject: { id, name, colour, archived }
 *   Block:   { id, date, subjectId, plannedMinutes, startTime|null, note }
 *   Session: { id, date, subjectId, minutes, blockId|null, note }
 *
 * "Done" is not stored on a block: a block is done when a session links to it.
 */
const Storage = (() => {
  const KEY = 'studyPlanner.v1';
  const SNAP_KEY = `${KEY}.snapshots`;     // device-local safety copies, not exported
  const BACKUP_KEY = `${KEY}.lastBackup`;   // when this device last exported a backup
  const SNAP_DAILY_KEEP = 7;
  const SNAP_OTHER_KEEP = 5;
  const VERSION = 1;

  const empty = () => ({ version: VERSION, subjects: [], blocks: [], sessions: [], settings: {} });
  const clone = (x) => JSON.parse(JSON.stringify(x));

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  // ---------- where bytes go ----------
  // Use localStorage if the browser allows it. Some browsers block it (private windows,
  // strict privacy settings, some file:// setups); then fall back to memory so the app
  // still works, and report it through status() so the page can warn the user.
  const memory = new Map();
  const memoryBackend = {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => { memory.set(k, String(v)); },
    removeItem: (k) => { memory.delete(k); },
  };
  const local = (() => {
    try {
      const ls = window.localStorage;
      ls.setItem('__studyPlanner_probe__', '1');
      ls.removeItem('__studyPlanner_probe__');
      return ls;
    } catch {
      return null;
    }
  })();
  const backend = local || memoryBackend;

  let status = local
    ? { persistent: true, reason: null }
    : { persistent: false, reason: 'blocked' };
  const listeners = new Set();
  function setStatus(next) {
    status = next;
    listeners.forEach((fn) => { try { fn({ ...status }); } catch (e) { console.error(e); } });
  }

  function write(key, value) {
    try {
      backend.setItem(key, value);
      if (!status.persistent && local) setStatus({ persistent: true, reason: null }); // recovered
    } catch (e) {
      console.error('Saving failed', e);
      memoryBackend.setItem(key, value); // keep it for this visit at least
      setStatus({ persistent: false, reason: 'write-failed' });
    }
  }

  function read(key) {
    try { return backend.getItem(key); } catch { return memoryBackend.getItem(key); }
  }

  function remove(key) {
    try { backend.removeItem(key); } catch { /* nothing to do */ }
    memoryBackend.removeItem(key);
  }

  // If saved data can't be read, keep a copy of it instead of letting the next save overwrite it.
  function load() {
    const raw = read(KEY);
    if (!raw) return empty();
    try {
      return validate(JSON.parse(raw));
    } catch (e) {
      console.error('Could not read saved data; a backup was kept.', e);
      write(`${KEY}.backup-${Date.now()}`, raw);
      return empty();
    }
  }

  function persist() {
    write(KEY, JSON.stringify(data));
    maybeDailySnapshot();
    requestPersistence();
  }

  // ---------- validation (used on load and import) ----------
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const isTime = (s) => typeof s === 'string' && /^\d{2}:\d{2}$/.test(s);
  const toMinutes = (n) => Math.max(0, Math.round(Number(n) || 0));

  function validate(input) {
    if (!input || typeof input !== 'object') throw new Error('Not a valid data file.');
    const arr = (k) => {
      if (input[k] === undefined) return [];
      if (!Array.isArray(input[k])) throw new Error(`"${k}" must be a list.`);
      return input[k];
    };
    const subjects = arr('subjects').map((s) => {
      if (!s.id || !s.name) throw new Error('A subject is missing its id or name.');
      return { id: String(s.id), name: String(s.name), colour: String(s.colour || '#6366f1'), archived: !!s.archived };
    });
    const blocks = arr('blocks').map((b) => {
      if (!b.id || !isDate(b.date) || !b.subjectId) throw new Error('A block is missing its id, date or subject.');
      return {
        id: String(b.id), date: b.date, subjectId: String(b.subjectId),
        plannedMinutes: toMinutes(b.plannedMinutes),
        startTime: isTime(b.startTime) ? b.startTime : null,
        note: b.note ? String(b.note) : '',
      };
    });
    const blockIds = new Set(blocks.map((b) => b.id));
    const sessions = arr('sessions').map((s) => {
      if (!s.id || !isDate(s.date) || !s.subjectId) throw new Error('A session is missing its id, date or subject.');
      return {
        id: String(s.id), date: s.date, subjectId: String(s.subjectId),
        minutes: toMinutes(s.minutes),
        blockId: s.blockId && blockIds.has(String(s.blockId)) ? String(s.blockId) : null,
        note: s.note ? String(s.note) : '',
      };
    });
    const settings = input.settings && typeof input.settings === "object" && !Array.isArray(input.settings) ? { ...input.settings } : {};
    return { version: VERSION, subjects, blocks, sessions, settings };
  }

  let data = load(); // after the helpers above are defined

  const inRange = (date, from, to) => (!from || date >= from) && (!to || date <= to);
  const byDateTime = (a, b) =>
    a.date.localeCompare(b.date) ||
    (a.startTime || '99:99').localeCompare(b.startTime || '99:99');

  // ---------- subjects ----------
  async function getSubjects() {
    return clone(data.subjects);
  }

  async function saveSubject(subject) {
    const s = {
      id: subject.id || uid(),
      name: String(subject.name).trim(),
      colour: subject.colour || '#6366f1',
      archived: !!subject.archived,
    };
    if (!s.name) throw new Error('Subject name is required.');
    const i = data.subjects.findIndex((x) => x.id === s.id);
    if (i >= 0) data.subjects[i] = s; else data.subjects.push(s);
    persist();
    return clone(s);
  }

  // Archiving only flips a flag: sessions and blocks are never touched.
  async function setSubjectArchived(id, archived) {
    const s = data.subjects.find((x) => x.id === id);
    if (!s) throw new Error('Subject not found.');
    s.archived = !!archived;
    persist();
    return clone(s);
  }

  // ---------- blocks ----------
  async function getBlocks({ from, to } = {}) {
    return clone(data.blocks.filter((b) => inRange(b.date, from, to)).sort(byDateTime));
  }

  async function getBlock(id) {
    const b = data.blocks.find((x) => x.id === id);
    return b ? clone(b) : null;
  }

  async function saveBlock(block) {
    const b = {
      id: block.id || uid(),
      date: block.date,
      subjectId: block.subjectId,
      plannedMinutes: toMinutes(block.plannedMinutes),
      startTime: isTime(block.startTime) ? block.startTime : null,
      note: block.note ? String(block.note).trim() : '',
    };
    if (!isDate(b.date)) throw new Error('Block needs a valid date.');
    if (!b.subjectId) throw new Error('Block needs a subject.');
    const i = data.blocks.findIndex((x) => x.id === b.id);
    if (i >= 0) data.blocks[i] = b; else data.blocks.push(b);
    // A completed block that is moved / re-subjected takes its session with it.
    data.sessions.forEach((s) => {
      if (s.blockId === b.id) { s.date = b.date; s.subjectId = b.subjectId; }
    });
    persist();
    return clone(b);
  }

  // Deleting a completed block keeps its session, which becomes extra work.
  async function deleteBlock(id) {
    data.blocks = data.blocks.filter((b) => b.id !== id);
    data.sessions.forEach((s) => { if (s.blockId === id) s.blockId = null; });
    persist();
  }

  // Copy every block of one day to another (added, never replacing; copies are not done).
  async function copyDay(fromDate, toDate) {
    const copies = data.blocks
      .filter((b) => b.date === fromDate)
      .map((b) => ({ ...b, id: uid(), date: toDate }));
    data.blocks.push(...copies);
    persist();
    return clone(copies);
  }

  // Tick: create the linked session (replacing any existing one for safety).
  async function completeBlock(blockId, minutes, note = '') {
    const b = data.blocks.find((x) => x.id === blockId);
    if (!b) throw new Error('Block not found.');
    data.sessions = data.sessions.filter((s) => s.blockId !== blockId);
    const s = { id: uid(), date: b.date, subjectId: b.subjectId, minutes: toMinutes(minutes), blockId, note: String(note || '').trim() };
    data.sessions.push(s);
    persist();
    return clone(s);
  }

  // Untick: delete the linked session.
  async function uncompleteBlock(blockId) {
    data.sessions = data.sessions.filter((s) => s.blockId !== blockId);
    persist();
  }

  // ---------- sessions ----------
  async function getSessions({ from, to } = {}) {
    return clone(data.sessions.filter((s) => inRange(s.date, from, to)).sort((a, b) => a.date.localeCompare(b.date)));
  }

  async function saveSession(session) {
    const s = {
      id: session.id || uid(),
      date: session.date,
      subjectId: session.subjectId,
      minutes: toMinutes(session.minutes),
      blockId: session.blockId || null,
      note: session.note ? String(session.note).trim() : '',
    };
    if (!isDate(s.date)) throw new Error('Session needs a valid date.');
    if (!s.subjectId) throw new Error('Session needs a subject.');
    const i = data.sessions.findIndex((x) => x.id === s.id);
    if (i >= 0) data.sessions[i] = s; else data.sessions.push(s);
    persist();
    return clone(s);
  }

  async function deleteSession(id) {
    data.sessions = data.sessions.filter((s) => s.id !== id);
    persist();
  }

  // ---------- settings (small key/value app preferences, included in export) ----------
  async function getSetting(key, fallback = null) {
    return key in data.settings ? clone(data.settings[key]) : fallback;
  }

  async function setSetting(key, value) {
    data.settings[key] = value;
    persist();
  }

  // ---------- study timer (one at a time; device-local, not exported) ----------
  // Timer: { subjectId, blockId|null, startDate, accumulatedMs, runningSince|null }
  const TIMER_KEY = `${KEY}.timer`;

  async function getTimer() {
    try { return JSON.parse(read(TIMER_KEY)) || null; } catch { return null; }
  }

  async function saveTimer(timer) {
    write(TIMER_KEY, JSON.stringify(timer));
    return clone(timer);
  }

  async function clearTimer() {
    remove(TIMER_KEY);
  }

  // ---------- save status ----------
  // { persistent: true } normally. { persistent: false, reason: "blocked" | "write-failed" } when
  // changes only last until the tab is closed.
  function getStatus() {
    return { ...status };
  }

  function onStatusChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // ---------- snapshots (automatic safety copies on this device) ----------
  // One "daily" copy for each day the app is used (last 7 kept), plus copies taken just
  // before an import or a restore (last 5 kept). Snapshots are never exported.
  // A snapshot: { id, takenAt (ISO), day (YYYY-MM-DD), reason: 'daily'|'before-import'|'before-restore', data }
  const localDay = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const hasContent = (d) => d.subjects.length || d.blocks.length || d.sessions.length;

  function readSnapshots() {
    try {
      const list = JSON.parse(read(SNAP_KEY));
      return Array.isArray(list) ? list.filter((s) => s && s.id && s.data) : [];
    } catch {
      return [];
    }
  }

  // Snapshots are a bonus: if the browser refuses to store them, carry on quietly.
  function writeSnapshots(list) {
    const daily = list.filter((s) => s.reason === 'daily').slice(0, SNAP_DAILY_KEEP);
    const other = list.filter((s) => s.reason !== 'daily').slice(0, SNAP_OTHER_KEEP);
    const kept = [...daily, ...other].sort((a, b) => b.takenAt.localeCompare(a.takenAt));
    try { backend.setItem(SNAP_KEY, JSON.stringify(kept)); } catch (e) { console.warn('Snapshot not saved', e); }
  }

  function takeSnapshot(reason) {
    const snap = { id: uid(), takenAt: new Date().toISOString(), day: localDay(), reason, data: clone(data) };
    writeSnapshots([snap, ...readSnapshots()]);
    return snap;
  }

  let lastDailySnapshot = null;
  function maybeDailySnapshot() {
    const day = localDay();
    if (lastDailySnapshot === day || !hasContent(data)) return;
    if (!readSnapshots().some((s) => s.reason === 'daily' && s.day === day)) takeSnapshot('daily');
    lastDailySnapshot = day;
  }

  const summarise = (d) => ({ subjects: d.subjects.length, blocks: d.blocks.length, sessions: d.sessions.length });

  async function getSnapshots() {
    return readSnapshots().map(({ id, takenAt, day, reason, data: d }) => ({ id, takenAt, day, reason, counts: summarise(d) }));
  }

  // Replaces everything with a snapshot. The current data is kept as a "before-restore"
  // snapshot first; its id is returned so the restore can be undone.
  async function restoreSnapshot(id) {
    const snap = readSnapshots().find((s) => s.id === id);
    if (!snap) throw new Error('That snapshot no longer exists.');
    const next = validate(snap.data);
    const before = takeSnapshot('before-restore');
    data = next;
    persist();
    return before.id;
  }

  // ---------- keeping data, backups ----------
  // Ask the browser not to clear this site's storage when space is low or it goes unused
  // (Safari otherwise may after ~7 days without a visit). Chrome/Edge/Safari decide silently;
  // Firefox asks the user. Asked at most once per page load, on the first change.
  let persistenceAsked = false;
  function requestPersistence() {
    if (persistenceAsked || !local || !navigator.storage || !navigator.storage.persist) return;
    persistenceAsked = true;
    navigator.storage.persisted()
      .then((already) => already || navigator.storage.persist())
      .catch(() => {});
  }

  // 'kept' | 'not-guaranteed' | 'unsupported'
  async function getPersistence() {
    if (!local || !navigator.storage || !navigator.storage.persisted) return 'unsupported';
    try { return (await navigator.storage.persisted()) ? 'kept' : 'not-guaranteed'; } catch { return 'unsupported'; }
  }

  async function askPersistence() {
    if (!local || !navigator.storage || !navigator.storage.persist) return 'unsupported';
    try { return (await navigator.storage.persist()) ? 'kept' : 'not-guaranteed'; } catch { return 'unsupported'; }
  }

  async function getLastBackup() {
    return read(BACKUP_KEY) || null;
  }

  async function markBackedUp() {
    write(BACKUP_KEY, new Date().toISOString());
  }

  async function hasData() {
    return !!hasContent(data);
  }

  // ---------- export / import ----------
  async function exportAll() {
    return { ...clone(data), exportedAt: new Date().toISOString() };
  }

  // Replaces everything. Throws (and changes nothing) if the file is invalid.
  // The data it replaces is kept as a "before-import" snapshot.
  async function importAll(obj) {
    const next = validate(obj);
    if (hasContent(data)) takeSnapshot('before-import');
    data = next;
    persist();
  }

  // ---------- appearance (device-local, not exported) ----------
  // "auto" follows the device setting; "light" or "dark" forces one. Synchronous so the
  // page can pick its colours before it first draws.
  const THEME_KEY = `${KEY}.theme`;
  function getTheme() {
    const t = read(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : 'auto';
  }
  function setTheme(theme) {
    if (theme === 'auto') remove(THEME_KEY); else write(THEME_KEY, theme);
  }

  maybeDailySnapshot(); // last, once every helper above exists

  return {
    getSubjects, saveSubject, setSubjectArchived,
    getBlocks, getBlock, saveBlock, deleteBlock, copyDay, completeBlock, uncompleteBlock,
    getSessions, saveSession, deleteSession,
    getSetting, setSetting,
    getTimer, saveTimer, clearTimer,
    getTheme, setTheme,
    getStatus, onStatusChange,
    getSnapshots, restoreSnapshot,
    getPersistence, askPersistence, getLastBackup, markBackedUp, hasData,
    exportAll, importAll,
  };
})();
