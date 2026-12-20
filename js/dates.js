/* dates.js — local-date helpers. Dates are 'YYYY-MM-DD' strings in local time, never UTC. */
const Dates = (() => {
  const pad = (n) => String(n).padStart(2, '0');

  function toKey(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function fromKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d); // local midnight
  }

  const today = () => toKey(new Date());

  function addDays(key, n) {
    const d = fromKey(key);
    d.setDate(d.getDate() + n);
    return toKey(d);
  }

  // Monday of the week containing `key`.
  function weekStart(key) {
    const d = fromKey(key);
    const offset = (d.getDay() + 6) % 7; // Mon=0 … Sun=6
    d.setDate(d.getDate() - offset);
    return toKey(d);
  }

  function format(key, opts) {
    return fromKey(key).toLocaleDateString(undefined, opts);
  }

  const formatLong = (key) => format(key, { weekday: 'long', day: 'numeric', month: 'long' });
  const formatShort = (key) => format(key, { weekday: 'short', day: 'numeric', month: 'short' });

  function formatMinutes(min) {
    min = Math.round(min || 0);
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (!h) return `${m}m`;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  return { toKey, fromKey, today, addDays, weekStart, format, formatLong, formatShort, formatMinutes };
})();
