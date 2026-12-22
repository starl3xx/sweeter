// Small drawings of what a setting does, for choices best made by eye:
// Settings draws them as cards (app.js PREF_ROWS, k: 'tiles'), and the Mac
// app's Settings window shows the same ones (SettingsWindow.swift).
// Most are one ink (currentColor, in several strengths), so they follow the
// theme; the ones for Theme and Appearance bring their own colors.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  const W = 72;
  const H = 48;
  const n = (v) => String(Math.round(v * 100) / 100);
  // A filled box: x, y, width, height, corner, strength (0 to 1) or color.
  const box = (x, y, w, h, r, ink) =>
    w <= 0 || h <= 0 ? '' : '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" rx="' + n(Math.min(r, w / 2, h / 2)) + '" ' + (typeof ink === 'string' ? 'fill="' + ink + '"' : 'fill="currentColor" fill-opacity="' + ink + '"') + '/>';
  // The same with a play symbol cut out of it: a video. (Cut out, as the
  // Mac's Settings window draws these in one ink.) `end`: the picture's
  // bottom edge, where a box that reaches past it is cut.
  const clip = (x, y, w, h, r, ink, end = Infinity) => {
    const low = Math.min(h, end - y);
    const s = Math.min(w, h) * 0.2; // half the symbol's height
    const cx = x + w / 2;
    const cy = y + h / 2;
    if (low <= 0 || cy + s > end - 2) return box(x, y, w, low, r, ink);
    const c = Math.min(r, w / 2, low / 2);
    const arc = (dx, dy) => 'a' + n(c) + ' ' + n(c) + ' 0 0 1 ' + n(dx) + ' ' + n(dy);
    return '<path fill-rule="evenodd" fill="currentColor" fill-opacity="' + ink + '" d="M' + n(x + c) + ' ' + n(y) + 'h' + n(w - 2 * c) + arc(c, c) + 'v' + n(low - 2 * c) + arc(-c, c) + 'h' + n(2 * c - w) + arc(-c, -c) + 'v' + n(2 * c - low) + arc(c, -c) + 'zM' + n(cx - s * 0.75) + ' ' + n(cy - s) + 'v' + n(2 * s) + 'L' + n(cx + s) + ' ' + n(cy) + 'z"/>';
  };
  const dot = (x, y, r, ink) => box(x - r, y - r, r * 2, r * 2, r, ink);
  const line = (x, y, w, ink) => box(x, y, w, 2, 1, ink);
  const frame = (x, y, w, h, r, ink) =>
    '<rect x="' + n(x + 0.5) + '" y="' + n(y + 0.5) + '" width="' + n(w - 1) + '" height="' + n(h - 1) + '" rx="' + n(r) + '" fill="none" stroke="currentColor" stroke-opacity="' + ink + '"/>';
  const svg = (body, w = W, h = H) => '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' + body + '</svg>';

  const NAME = 0.6;
  const TEXT = 0.26;
  const PIC = 0.72;
  // A post's picture, name and a line or two of its text, w wide.
  const post = (y, w = 60, lines = 1) => {
    let out = dot(9.5, y + 3.5, 3.5, 0.42) + line(17, y + 0.5, 18, NAME);
    for (let i = 0; i < lines; i++) out += line(17, y + 5 + i * 4, (w - 11) * (i === lines - 1 && lines > 1 ? 0.7 : 1), TEXT);
    return out;
  };
  // A window's edge, and a column in it.
  const pane = (x0, x1) => frame(x0, 5, x1 - x0, 38, 3.5, 0.5);
  const column = (x, w, ink = 1) => box(x, 9, w, 30, 1.5, 0.14 * ink) + box(x + 2, 12, Math.max(0, w - 4) * 0.6, 2, 1, NAME * ink) + [18, 23, 28, 33].map((y, i) => box(x + 2, y, (w - 4) * (i % 2 ? 0.75 : 1), 2, 1, TEXT * ink)).join('');
  const columns = (x0, x1, ws) => {
    const room = x1 - x0 - 6 - 2 * (ws.length - 1);
    const all = ws.reduce((a, b) => a + b, 0);
    let x = x0 + 3;
    return ws.map((w) => {
      const wide = (room * w) / all;
      const out = column(x, wide);
      x += wide + 2;
      return out;
    }).join('');
  };
  // So many on screen, and the next one past the window's edge.
  const fit = (many) => pane(3, 60) + columns(3, 60, Array(many).fill(1)) + column(62, 10, 0.55);

  // A bit of Sweeter in a theme's colors, from x to x + w.
  const sample = (x, w, t, side) => {
    const l = x + (side ? 9 : 5);
    const wide = x + w - 5 - l;
    return box(x, 0, w, H, 0, t.bg) + (side ? box(x, 0, 6, H, 0, t.side) : '') +
      [7, 27].map((y) => dot(l + 3.5, y + 3.5, 3.5, t.accent) + line(l + 10, y + 1, Math.min(14, wide - 10), t.t1) + line(l, y + 10, wide, t.t3) + dot(l + 1.5, y + 15.5, 1.5, t.fav)).join('');
  };
  const CLASSIC = {
    light: { bg: '#FFFFFF', side: '#2C2D30', t1: '#000000', t3: '#A0A0A0', accent: '#4590E6', fav: '#E64545' },
    dark: { bg: '#262626', side: '#1C1C1E', t1: '#FFFFFF', t3: '#808080', accent: '#B2D6FF', fav: '#E64545' },
  };
  const both = (p) => sample(0, W / 2, p.light, true) + sample(W / 2, W / 2, p.dark, false);

  const ART = {
    media: {
      full: () => post(4) + box(17, 14, 13, 18, 2, PIC) + clip(32, 14, 25, 18, 2, PIC) + box(59, 14, 15, 18, 2, PIC) + post(37),
      cropped: () => post(4) + box(17, 14, 24, 8.5, 1.5, PIC) + clip(42, 14, 24, 8.5, 1.5, PIC) + box(17, 23.5, 24, 8.5, 1.5, PIC) + box(42, 23.5, 24, 8.5, 1.5, PIC) + post(37),
      small: () => [4, 26].map((y) => post(y, 44, 2) + box(54, y, 12, 12, 2, PIC)).join(''),
      none: () => [4, 19, 34].map((y) => post(y, 60, 2)).join(''),
    },
    cards: {
      large: () => post(4) + box(17, 14, 49, 19, 2.5, PIC) + frame(17, 14, 49, 29, 2.5, 0.4) + line(21, 36, 30, NAME) + line(21, 39.5, 18, TEXT),
      medium: () => post(4) + box(17, 14, 33, 14, 2.5, PIC) + frame(17, 14, 33, 24, 2.5, 0.4) + line(21, 31, 20, NAME) + line(21, 34.5, 12, TEXT),
      compact: () => post(4) + box(17, 14, 14, 14, 2.5, PIC) + frame(17, 14, 49, 14, 2.5, 0.4) + line(35, 18, 24, NAME) + line(35, 22.5, 15, TEXT) + post(34),
      none: () => [4, 19, 34].map((y) => post(y, 60, 2)).join(''),
    },
    density: {
      comfortable: () => [6, 27].map((y) => post(y, 60, 3)).join(''),
      compact: () => [3, 14.5, 26, 37.5].map((y) => dot(9, y + 2.5, 2.5, 0.42) + line(15, y, 18, NAME) + line(15, y + 3.5, 51, TEXT) + line(15, y + 7, 36, TEXT)).join(''),
    },
    fit: {
      fill: () => pane(3, 69) + columns(3, 69, [1.5, 1, 1.2]),
      equal: () => pane(3, 69) + columns(3, 69, [1, 1, 1]),
      fixed: () => pane(3, 60) + column(6, 21) + column(29, 21) + column(52, 20, 0.7),
      fit2: () => fit(2),
      fit3: () => fit(3),
      fit4: () => fit(4),
      fit5: () => fit(5),
    },
    skin: {
      system: () => both(CLASSIC),
      light: () => sample(0, W, CLASSIC.light, true),
      dark: () => sample(0, W, CLASSIC.dark, true),
    },
    theme: (id) => both(id === 'classic' ? CLASSIC : Sweeter.PALETTES[id]),
  };
  // The drawing for one choice of a setting, '' when there is none.
  function art(key, value) {
    const a = ART[key];
    const body = typeof a === 'function' ? a(value) : a && a[value] ? a[value]() : '';
    return body && svg(body);
  }

  // What the photo and video size does, to scale: a column's top, its rows
  // of photos and a video, `size` (0 to 1) as tall, and the posts that come into view under them.
  const PW = 220;
  const PH = 150;
  const LEFT = 36;
  function sizeArt(size, mode) {
    const cut = (x, y, w, h, r, ink) => (y >= PH ? '' : box(x, y, Math.min(w, PW - x), Math.min(h, PH - y), r, ink));
    const wide = PW - 12 - LEFT;
    const tall = (mode === 'cropped' ? 0.55 : 0.68) * wide * size;
    const rows = [[1, 0.75, 1.4], [0.8, 1.3, 1], [1.3, 0.8, 1], [0.75, 1, 1.4]];
    let out = '';
    let y = 8;
    for (let i = 0; y < PH; i++) {
      out += cut(12, y, 16, 16, 8, 0.42) + cut(LEFT, y + 1, 52, 4, 2, NAME) + cut(LEFT, y + 10, wide * [0.9, 0.72, 0.82][i % 3], 4, 2, TEXT);
      const top = y + 21;
      if (mode === 'cropped') {
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const at = [LEFT + (a * (wide + 2)) / 2, top + (b * (tall + 2)) / 2, (wide - 2) / 2, (tall - 2) / 2, 3, PIC];
          out += a && !b && !(i % 2) ? clip(...at, PH) : cut(...at);
        }
      } else {
        let x = LEFT;
        for (let k = 0; x < PW && k < 9; k++) {
          const w = tall * rows[i % rows.length][k % 3];
          if (k < 5) out += k === i % 2 && x + w <= PW ? clip(x, top, w, tall, 3, PIC, PH) : cut(x, top, w, tall, 3, PIC);
          x += w + 3;
        }
      }
      y = top + tall + 10;
    }
    return svg(out, PW, PH);
  }

  Sweeter.art = art;
  Sweeter.sizeArt = sizeArt;
  // The settings whose drawings are in color, not in one ink.
  Sweeter.ART_COLOR = new Set(['skin', 'theme']);
})(typeof globalThis !== 'undefined' ? globalThis : this);
