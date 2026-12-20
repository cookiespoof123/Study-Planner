# Study Planner

A personal study planner and tracker. Plain HTML, CSS and JavaScript: no build step, no backend.

## Use it

Open `index.html` in Chrome, Edge or Firefox.

- **Today:** tick off planned blocks, log extra work, run a study timer, carry over missed blocks.
- **Plan:** week view (Monday to Sunday). Add, edit, move, drag and copy blocks.
- **Summary:** time per subject, planned vs done, day-by-day chart and activity heatmap.
- **Settings:** subjects, and JSON export/import for backups.

## Data

Data is saved in the browser's `localStorage`, on this device only. Export a JSON backup from Settings regularly. Backup files are listed in `.gitignore` so they are never committed.

All storage code is in `js/storage.js`, so a database (e.g. Supabase) can replace it later without changing the pages.

## Files

```
index.html          app shell
css/styles.css      all styles
js/storage.js       the only code that touches storage
js/dates.js         local-date helpers (YYYY-MM-DD, weeks start Monday)
js/ui.js            dialogs, toasts, tooltips, icons
js/forms.js         shared block/session actions
js/timer.js         study timer
js/pages/*.js       Today, Plan, Summary, Settings
js/app.js           navigation
```
