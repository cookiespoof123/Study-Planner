/* mascot.js — the little study buddy on Today. Every character lives here, so adding or
   swapping one never touches the rest of the app. A character is a few simple shapes
   (circles, rounded rectangles…) drawn onto a small pixel grid, plus where its face goes. */
const Mascot = (() => {
  const W = 26;            // characters are designed on a 26×26 grid…
  const R = 34;            // …and drawn on a slightly finer 34×34 pixel grid (raise for smoother, lower for chunkier)
  const K = R / W;
  const SIZE = R * 3;      // SVG units across (whole units per pixel, so no seams)
  const P = SIZE / R;      // size of one drawn pixel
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
      flat: true, // one flat colour, crisp square corners, no outline or shading
      shapes: [
        rect(12, 3, 14, 8, 'o'), rect(11, 1, 15, 4, 'a'),       // antenna
        rect(4, 8, 22, 19, 'b'),                                // blocky body
        rect(1, 11, 4, 14, 'b'), rect(22, 11, 25, 14, 'b'),     // little arms
        rect(5, 19, 7, 23, 'b'), rect(9, 19, 11, 23, 'b'),      // four stubby legs
        rect(15, 19, 17, 23, 'b'), rect(19, 19, 21, 23, 'b'),
      ],
      eyes: [8, 16], ey: 10, mx: 12, my: 15,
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
    for (let y = 0; y < R; y++) {
      g[y] = [];
      for (let x = 0; x < R; x++) {
        let k = null;
        c.shapes.forEach((s) => { if (s.t((x + 0.5) / K, (y + 0.5) / K)) k = s.k; });
        g[y][x] = k;
      }
    }
    const filled = (x, y) => g[y] && g[y][x];
    const out = g.map((r) => r.slice());
    if (c.flat) return (cache[id] = out);
    for (let y = 0; y < R; y++) {
      for (let x = 0; x < R; x++) {
        if (g[y][x] !== 'b') continue;
        if (!filled(x - 1, y) || !filled(x + 1, y) || !filled(x, y - 1) || !filled(x, y + 1)) out[y][x] = 'o';
        else if (!filled(x, y + 3) || !filled(x, y + 4)) out[y][x] = 's';
        else if (!filled(x - 1, y - 2) || (!filled(x - 2, y - 1) && !filled(x, y - 2))) out[y][x] = 'l';
      }
    }
    return (cache[id] = out);
  }

  // A drawn pixel (fine grid), and a face pixel placed in design units then snapped to the fine grid.
  const dot = (x, y, f, w = 1, h = 1) => `<rect x="${(x * P).toFixed(2)}" y="${(y * P).toFixed(2)}" width="${(w * P).toFixed(2)}" height="${(h * P).toFixed(2)}" rx="0.5" fill="${f}"/>`;
  const px = (x, y, f, w = 1, h = 1) => dot(Math.round(x * K), Math.round(y * K), f, Math.max(1, Math.round(w * K)), Math.max(1, Math.round(h * K)));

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
    grid(id).forEach((row, y) => row.forEach((k, x) => { if (k) body += dot(x, y, c.pal[k]); }));
    body += face(c, mood);
    let extra = '';
    if (mood === 'sleepy') extra = `<text class="mascot-z" x="${SIZE - 2}" y="14">z</text>`;
    if (mood === 'happy') extra = `<g class="mascot-sparkles">${px(0, 3, c.pal.a)}${px(25, 5, c.pal.a)}${px(-1, 10, c.pal.l)}${px(26, 13, c.pal.l)}</g>`;
    return `
      <button type="button" class="mascot mood-${mood} ${hop ? 'hop' : ''}" data-action="poke-mascot" data-mood="${mood}"
        aria-label="${c.name} is ${MOOD_LABEL[mood]}. Tap to say hi.">
        <svg viewBox="-8 -8 ${SIZE + 16} ${SIZE + 16}" shape-rendering="crispEdges" aria-hidden="true">
          <g class="mascot-body">${body}</g>${extra}
        </svg>
        <span class="mascot-bubble" aria-live="polite"></span>
      </button>`;
  }

  // ---------- tap reactions ----------
  // Short lines that fit the moment. Add more freely: one is picked at random, never twice in a row.
  const LINES = {
    sleepy: ["Let's go!", 'Ready when you are', 'Just one block?', '*yawn*', 'Five more minutes…'],
    waking: ["Nice start!", 'Keep it rolling', "You've got this", 'Warming up!', 'Hi!'],
    focused: ['In the zone!', 'Over halfway!', 'Keep going!', 'Almost there', 'Focus mode'],
    happy: ['Nice work today!', 'All done!', 'You did it!', 'Proud of you', 'Rest up!'],
  };
  const REACTIONS = ['squish', 'wiggle', 'jump'];
  let lastLine = '';
  let lastReaction = '';
  let bubbleTimer = 0;
  const pick = (list, last) => {
    const options = list.filter((x) => x !== last);
    return options[Math.floor(Math.random() * options.length)];
  };

  // Called when you tap or click the mascot: one small reaction and a speech bubble.
  function poke(el) {
    const body = el.querySelector('.mascot-body');
    REACTIONS.forEach((r) => el.classList.remove(r));
    el.classList.remove('hop');
    void body.getBoundingClientRect(); // restart the animation if tapped again quickly
    lastReaction = pick(REACTIONS, lastReaction);
    el.classList.add(lastReaction);

    const bubble = el.querySelector('.mascot-bubble');
    {
      lastLine = pick(LINES[el.dataset.mood] || LINES.waking, lastLine);
      bubble.textContent = lastLine;
      bubble.classList.remove('show');
      void bubble.offsetWidth;
      bubble.classList.add('show');
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(() => bubble.classList.remove('show'), 1800);
    }
  }

  return { CHARACTERS, moodFor, render, poke };
})();
