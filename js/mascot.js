/* mascot.js — the little study buddy on Today. Every character lives here, so adding or
   swapping one never touches the rest of the app. A character is a few simple shapes
   (circles, rounded rectangles…) drawn onto a small pixel grid, plus where its face goes. */
const Mascot = (() => {
  const W = 26;            // grid size in pixels
  const P = 4;             // size of one pixel in the SVG
  const INK = '#1c1f27';   // eyes and mouth

  // ---------- shapes (tested at each pixel's centre) ----------
  const circ = (cx, cy, r, k) => ({ k, t: (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r });
  const rect = (x0, y0, x1, y1, k) => ({ k, t: (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1 });
  const rrect = (x0, y0, x1, y1, r, k) => ({
    k,
    t: (x, y) => {
      if (x < x0 || x >= x1 || y < y0 || y >= y1) return false;
      const cx = Math.min(Math.max(x, x0 + r), x1 - r);
      const cy = Math.min(Math.max(y, y0 + r), y1 - r);
      return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
    },
  });

  // ---------- characters ----------
  // pal: b body, o outline, s shade, l light, a accent. eyes: left column of each 2-px eye.
  const CHARACTERS = {
    pip: {
      name: 'Pip',
      pal: { b: '#5b67de', o: '#3a43a8', s: '#4a55c8', l: '#93a0ff', a: '#f2c94c' },
      shapes: [rect(12, 3, 14, 8, 'o'), circ(13, 3, 2, 'a'), rect(6, 21, 10, 24, 'o'), rect(16, 21, 20, 24, 'o'), rrect(3, 7, 23, 22, 5, 'b')],
      eyes: [8, 16], ey: 12, mx: 12, my: 17,
    },
  };

  // Which mood fits the day so far.
  function moodFor(pct, allDone) {
    if (allDone || pct >= 100) return 'happy';
    if (pct <= 0) return 'sleepy';
    if (pct < 50) return 'waking';
    return 'focused';
  }
  const MOOD_LABEL = { sleepy: 'waiting for you to start', waking: 'getting going', focused: 'in the zone', happy: 'celebrating a finished day' };

  // Rasterise once per character, then add outline, bottom shade and top-left light.
  const cache = {};
  function grid(id) {
    if (cache[id]) return cache[id];
    const c = CHARACTERS[id];
    const g = [];
    for (let y = 0; y < W; y++) {
      g[y] = [];
      for (let x = 0; x < W; x++) {
        let k = null;
        c.shapes.forEach((s) => { if (s.t(x + 0.5, y + 0.5)) k = s.k; });
        g[y][x] = k;
      }
    }
    const filled = (x, y) => g[y] && g[y][x];
    const out = g.map((r) => r.slice());
    for (let y = 0; y < W; y++) {
      for (let x = 0; x < W; x++) {
        if (g[y][x] !== 'b') continue;
        if (!filled(x - 1, y) || !filled(x + 1, y) || !filled(x, y - 1) || !filled(x, y + 1)) out[y][x] = 'o';
        else if (!filled(x, y + 2) || !filled(x, y + 3)) out[y][x] = 's';
        else if (!filled(x - 1, y - 2) || (!filled(x - 2, y - 1) && !filled(x, y - 2))) out[y][x] = 'l';
      }
    }
    return (cache[id] = out);
  }

  const px = (x, y, f, w = 1, h = 1) => `<rect x="${x * P}" y="${y * P}" width="${w * P}" height="${h * P}" rx="0.7" fill="${f}"/>`;

  function face(c, mood) {
    const y = c.ey;
    const m = c.mx;
    let s = '';
    c.eyes.forEach((e) => {
      if (mood === 'sleepy') s += px(e - 1, y + 1, INK) + px(e, y + 2, INK, 2, 1) + px(e + 2, y + 1, INK);
      if (mood === 'waking') s += px(e, y, c.pal.s, 2, 1) + px(e, y + 1, INK, 2, 2);
      if (mood === 'focused') s += px(e, y, INK, 2, 3) + px(e, y, '#ffffff');
      if (mood === 'happy') s += px(e - 1, y + 2, INK) + px(e, y + 1, INK, 2, 1) + px(e + 2, y + 2, INK);
    });
    if (mood === 'sleepy') s += px(m, c.my, INK, 2, 1);
    if (mood === 'waking') s += px(m - 1, c.my, INK, 4, 1);
    if (mood === 'focused') s += px(m, c.my, INK, 2, 1) + px(m - 1, c.my - 1, INK) + px(m + 2, c.my - 1, INK);
    if (mood === 'happy') {
      s += px(m - 1, c.my, INK, 4, 1) + px(m, c.my + 1, '#e24b4a', 2, 1);
      s += px(c.eyes[0] - 2, y + 4, '#ff8fa8', 2, 1) + px(c.eyes[1] + 2, y + 4, '#ff8fa8', 2, 1);
    }
    return s;
  }

  // The mascot as an SVG. `hop` plays a little jump (used right after you tick a block off).
  function render(id, mood, { hop = false } = {}) {
    const c = CHARACTERS[id];
    if (!c) return '';
    let body = '';
    grid(id).forEach((row, y) => row.forEach((k, x) => { if (k) body += px(x, y, c.pal[k]); }));
    body += face(c, mood);
    let extra = '';
    if (mood === 'sleepy') extra = `<text class="mascot-z" x="${W * P - 2}" y="14">z</text>`;
    if (mood === 'happy') extra = `<g class="mascot-sparkles">${px(0, 3, c.pal.a)}${px(25, 5, c.pal.a)}${px(-1, 10, c.pal.l)}${px(26, 13, c.pal.l)}</g>`;
    return `
      <div class="mascot mood-${mood} ${hop ? 'hop' : ''}" role="img" aria-label="${c.name} is ${MOOD_LABEL[mood]}" title="${c.name}">
        <svg viewBox="-8 -8 ${W * P + 16} ${W * P + 16}" shape-rendering="crispEdges" aria-hidden="true">
          <g class="mascot-body">${body}</g>${extra}
        </svg>
      </div>`;
  }

  return { CHARACTERS, moodFor, render };
})();
