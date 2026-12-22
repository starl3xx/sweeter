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

  Sweeter.carousel = carousel;
})(typeof globalThis !== 'undefined' ? globalThis : this);
