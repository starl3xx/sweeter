// How x.com sizes a post's row of photos (2 to 20): one height for the row,
// each photo in its own shape up to 80% of the width, and the next one cut
// by the edge when the row scrolls. Shapes in, layout out; no pixels, so CSS
// holds it at any column width.
//
// The rule is X's web client's, as worked out in Post Preview for X
// (github.com/gtmcknight/post-preview-for-x, src/carousel.js), adapted here
// and checked against x.com's own script on 2026-12-22, which is followed
// where the two differ (the gaps beside a photo held at 80%, and a photo
// whose shape is unknown). That project's license:
//
//   MIT License. Copyright (c) 2026 Taylor McKnight
//   Permission is hereby granted, free of charge, to any person obtaining a
//   copy of this software and associated documentation files (the
//   "Software"), to deal in the Software without restriction, including
//   without limitation the rights to use, copy, modify, merge, publish,
//   distribute, sublicense, and/or sell copies of the Software, and to permit
//   persons to whom the Software is furnished to do so, subject to the
//   following conditions: The above copyright notice and this permission
//   notice shall be included in all copies or substantial portions of the
//   Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
//   EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//   MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
//   NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
//   DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
//   OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
//   USE OR OTHER DEALINGS IN THE SOFTWARE.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  const GAP = 4; // px between photos
  const WIDEST = 0.8; // of the width, for one photo
  const CUT = 0.33; // how much of the second photo the edge should hide
  // The row's shortest and tallest height, as a share of the width.
  const LOW = 0.68;
  const HIGH = 1.24446;
  const HIGH_COMPACT = 0.66;

  // A height is { k, px }: k of the width, plus px (the gaps' share).
  const lower = (a, b) => (a.k <= b.k ? a : b);
  const total = (xs) => xs.reduce((a, b) => a + b, 0);
  // A photo's width in a row k high (a shape X didn't send counts as square).
  const width = (k, shape) => (shape == null ? k : Math.min(k * shape, WIDEST));

  // The height at which the photos fill the width exactly, none left over;
  // those that would pass 80% stay there and the rest share what remains.
  function fits(shapes) {
    if (shapes.length < 2 || shapes.includes(null)) return null;
    const gaps = GAP * (shapes.length - 1);
    let left = shapes;
    while (left.length) {
      const s = total(left);
      const k = (1 - WIDEST * (shapes.length - left.length)) / s;
      if (k <= 0) return null;
      const under = left.filter((a) => k * a <= WIDEST);
      if (under.length === left.length) return { k, px: -gaps * k };
      left = under;
    }
    return null;
  }

  // The part of the second photo in view beside the first.
  function secondInView(k, shapes) {
    const b = width(k, shapes[1]);
    return b <= 0 ? 0 : Math.min(Math.max(1 - width(k, shapes[0]), 0), b) / b;
  }

  // The lowest height at which the edge cuts the second photo by a third:
  // with both under 80%, or with either one held there.
  function cutsSecond(shapes) {
    const [a, b] = [shapes[0] == null ? 1 : shapes[0], shapes[1] == null ? 1 : shapes[1]];
    const under = (k, i) => shapes[i] == null || k * shapes[i] <= WIDEST;
    const over = (k, i) => shapes[i] != null && k * shapes[i] >= WIDEST;
    const seen = 1 - CUT;
    const all = [];
    const both = 1 / (a + seen * b);
    if (under(both, 0) && under(both, 1)) all.push({ k: both, px: -GAP * both });
    const first = (1 - WIDEST) / (seen * b);
    if (over(first, 0) && under(first, 1)) all.push({ k: first, px: -GAP * first });
    const second = (1 - WIDEST * seen) / a;
    if (over(second, 1) && under(second, 0)) all.push({ k: second, px: -GAP * second });
    return all.length ? all.reduce(lower) : null;
  }

  // shapes: width / height of each photo, in order; null when unknown.
  // height: CSS, for a box's padding-bottom. shapes: each photo's box.
  // scrolls: whether the row is wider than its place. cuts: how much of each
  // photo's width X leaves out, 0 to 1 (0 when its shape is unknown).
  function carousel(list, compact) {
    const shapes = list.map((a) => (Number.isFinite(a) && a > 0 ? a : null));
    const most = compact ? HIGH_COMPACT : HIGH;
    const high = { k: shapes.includes(null) ? Math.min(most, WIDEST) : most, px: 0 };
    const low = lower({ k: LOW * (compact ? 0.85 : 1), px: 0 }, high);
    const fit = fits(shapes);
    let row = fit && fit.k >= low.k ? lower(fit, high) : low;
    if (shapes.length === 2) {
      // Two that nearly fit: lower the row until they do.
      if (fit && fit.k < row.k && secondInView(row.k, shapes) >= CUT) row = fit;
    } else if (1 - secondInView(row.k, shapes) < CUT) {
      // Three or more with the second nearly whole: raise the row until the
      // edge cuts it, so it's plain that there are more.
      const cut = cutsSecond(shapes);
      if (cut) {
        const known = shapes.slice(0, 2).filter((a) => a != null);
        const held = known.length ? { k: Math.min(...known.map((a) => WIDEST / a)), px: 0 } : null;
        let up = lower(cut, high);
        if (held) up = lower(up, held.k >= row.k ? held : row);
        if (up.k > row.k) row = up;
      }
    }
    const boxes = shapes.map((a) => width(row.k, a) / row.k);
    const n = (v, d) => String(Number(v.toFixed(d)));
    return {
      k: row.k,
      px: row.px,
      height: 'calc(' + n(row.k * 100, 4) + '% - ' + n(-row.px, 3) + 'px)',
      shapes: boxes,
      cuts: shapes.map((a, i) => (a == null || boxes[i] >= a ? 0 : 1 - boxes[i] / a)),
      scrolls: row.k * total(boxes) > 1 + 1e-6,
    };
  }

  // ---------- photos the row would crop ----------
  // Fit pads a photo to the widest box X shows whole; Split cuts a panorama
  // into boxes like that, to swipe through. After Post Preview for X too.

  // The widest box: a photo held at 80% of the width in the lowest row, a
  // hair under, so rounding to pixels never cuts one.
  const WHOLE = (WIDEST / LOW) * 0.995;
  const FEED = 516; // px, the width of a post's photos on x.com
  const PANORAMA = 2.4; // at least this wide for its height
  const SEEN = 0.05; // less than this cut off is not worth a change

  const swap = (list, i, ...now) => list.slice(0, i).concat(now, list.slice(i + 1));

  // The shape to pad photo i to, so that all of it shows in this row.
  function fitShape(list, i) {
    let a = WIDEST / LOW;
    for (let t = 0; t < 8; t++) {
      const box = carousel(swap(list, i, a)).shapes[i];
      if (box >= a - 1e-6) break;
      a = box;
    }
    return a * 0.995;
  }

  // Photo i as pieces, left to right: { x, w }, shares of its width; or null
  // when it isn't a panorama, or the post (of at most `most` photos) has no
  // room for enough. Between two boxes X leaves 4 px and two 1 px edges:
  // that much of the picture is left out there, so its lines run on.
  function splitPhoto(list, i, most) {
    const whole = list[i];
    if (!(whole >= PANORAMA)) return null;
    for (let n = Math.max(2, Math.ceil(whole / WHOLE)); n <= most - list.length + 1; n++) {
      let a = WHOLE;
      let seam = 0;
      for (let t = 0; t < 6; t++) {
        const row = carousel(swap(list, i, ...Array(n).fill(a)));
        seam = (GAP + 2) / Math.max(1, row.k * FEED + row.px - 2);
        a = (whole - (n - 1) * seam) / n;
      }
      // Each piece whole in the row they make, or more of them.
      const row = carousel(swap(list, i, ...Array(n).fill(a)));
      if (row.shapes.slice(i, i + n).some((box) => box < a * 0.999)) continue;
      return Array.from({ length: n }, (_, k) => ({ x: (k * (a + seam)) / whole, w: a / whole }));
    }
    return null;
  }

  // Every photo X would crop, fitted at once: the shape to pad each to, null
  // where it stays, or null when fewer than two can be. One photo's new
  // shape can change the row, so they are gone over until none is cut.
  function fitAll(list, still) {
    if (list.length < 2 || list.some((a) => !(a > 0))) return null;
    const now = list.slice();
    const done = list.map(() => null);
    for (let turn = 0, more = true; more && turn < 12; turn++) {
      more = false;
      list.forEach((a, i) => {
        if (!still(i) || carousel(now).cuts[i] < (done[i] == null ? SEEN : 0.002)) return;
        now[i] = done[i] = fitShape(now, i);
        more = true;
      });
    }
    return done.filter((a) => a != null).length > 1 ? done : null;
  }

  // The row, and what can be done for each photo: fits (a shape, or null),
  // splits (its pieces, or null), and all (fitAll). still(i): whether photo i
  // can be changed (not a video or a GIF).
  function photoRow(list, most, still) {
    const row = carousel(list);
    const many = list.length > 1;
    const can = still || (() => true);
    row.fits = list.map((a, i) => (many && can(i) && row.cuts[i] >= SEEN ? fitShape(list, i) : null));
    row.splits = list.map((a, i) => (can(i) ? splitPhoto(list, i, most) : null));
    row.all = fitAll(list, can);
    return row;
  }

  // How many photos, videos, and GIFs one post takes, by their types: X Pro's
  // own two limits (composer_max_media_count and rweb_mixed_media_uploads_cap,
  // read 2026-12-28).
  const plainPhoto = (type) => /^image\/(?!gif)/.test(type || '');
  const mediaMost = (types) => (types.every(plainPhoto) ? 20 : 4);

  Sweeter.carousel = carousel;
  Sweeter.photoRow = photoRow;
  Sweeter.mediaMost = mediaMost;
  Sweeter.plainPhoto = plainPhoto;

  // The one color of these pixels (RGBA bytes: a photo's top and bottom
  // edges), or '' when they are not one flat color. The middle value, not
  // the average: a line that touches the edge must not tint it.
  const HIST = new Uint32Array(256);
  Sweeter.flatColor = (d) => {
    const n = d.length >> 2;
    if (!n) return '';
    const half = n >> 1;
    const mid = [0, 0, 0, 0];
    for (let c = 0; c < 4; c++) {
      HIST.fill(0);
      for (let i = c; i < d.length; i += 4) HIST[d[i]]++;
      let acc = 0;
      for (let v = 0; v < 256; v++) {
        acc += HIST[v];
        if (acc > half) {
          mid[c] = v;
          break;
        }
      }
    }
    if (mid[3] <= 250) return '';
    const m0 = mid[0], m1 = mid[1], m2 = mid[2], m3 = mid[3];
    let off = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (Math.abs(d[i] - m0) > 12 || Math.abs(d[i + 1] - m1) > 12 || Math.abs(d[i + 2] - m2) > 12 || Math.abs(d[i + 3] - m3) > 12) off++;
    }
    return off * 40 <= d.length ? 'rgb(' + m0 + ',' + m1 + ',' + m2 + ')' : '';
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
