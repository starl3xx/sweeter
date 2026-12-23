// Small shared helpers. Loaded first; every other file hangs off globalThis.Sweeter.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => HTML_ESC[c]);
  }

  // X delivers post text with &amp; &lt; &gt; already escaped, and entity
  // indices count those escaped characters (verified against live data).
  function unescapeEntities(s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }

  // sortIndex values are decimal strings too long for Number. Compare them
  // as numbers without BigInt so the helper also works in any engine.
  function compareSort(a, b) {
    a = String(a || '0');
    b = String(b || '0');
    if (a.length !== b.length) return a.length - b.length;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  const TWITTER_EPOCH = 1288834974657n;
  // A post ID is a Snowflake: the top bits are milliseconds since 2010-11-04.
  function snowflakeMs(id) {
    try {
      return Number((BigInt(id) >> 22n) + TWITTER_EPOCH);
    } catch {
      return NaN;
    }
  }

  // Tweetbot’s formats: Now, 45s, 12m, 3h, 2d.
  function relativeTime(ms, now) {
    if (!isFinite(ms)) return '';
    const s = Math.max(0, Math.floor(((now || Date.now()) - ms) / 1000));
    if (s < 5) return 'Now';
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60);
    if (m < 60) return m + 'm';
    const h = Math.floor(m / 60);
    if (h < 24) return h + 'h';
    return Math.floor(h / 24) + 'd';
  }

  // Formatters are made once: building them per label cost more than the
  // labels (thousands every 30 s in absolute mode).
  const fmt = {};
  const formatter = (k, o) => fmt[k] || (fmt[k] = new Intl.DateTimeFormat([], o));
  function absoluteTime(ms, now) {
    if (!isFinite(ms)) return '';
    const d = new Date(ms);
    const n = new Date(now || Date.now());
    const time = formatter('t', { hour: 'numeric', minute: '2-digit' }).format(d);
    const sameYear = d.getFullYear() === n.getFullYear();
    if (sameYear && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()) return time;
    return formatter(sameYear ? 'd' : 'dy', { month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' }).format(d) + ', ' + time;
  }
  // A post's full date and time (a timestamp's tooltip).
  function fullTime(ms) {
    return isFinite(ms) ? formatter('full', { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).format(new Date(ms)) : '';
  }

  function compactCount(n) {
    if (n == null || !isFinite(n)) return '';
    if (n < 1000) return String(n);
    if (n < 1e6) return (n / 1000).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, '') + 'K';
    return (n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace(/\.0$/, '') + 'M';
  }

  // Only http(s) links leave Sweeter; anything else becomes inert.
  function safeUrl(u) {
    return /^https?:\/\//i.test(String(u || '')) ? String(u) : '#';
  }

  // A warning Sweeter showed, as a key for usage counts: the same problem
  // gives the same key, with nothing personal in it (no @handles, quoted
  // names, links or long numbers).
  function problemKey(msg) {
    return String(msg || '')
      .replace(/https?:\/\/\S+/g, '…')
      .replace(/@\w{1,15}/g, '@…')
      .replace(/“[^”]*”|"[^"]*"/g, '“…”')
      .replace(/\d{4,}/g, '…')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);
  }

  // ---------- an article card's color ----------
  // X colors an article's card from its cover (x.com, seen 2026-12-22): the
  // palette's most common color, as it is when it is light or (in the light
  // appearance) already dark; anything between goes dark, a little less
  // vivid, with its hue kept, so the words always read on it. The words are
  // black or white, whichever reads better. Lightness, chroma and hue are
  // OKLab's (Björn Ottosson's published matrices), rgb is 0 to 255.
  const TONE_LIGHT = 0.8;
  const TONE_DARK = 0.4;
  const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  function toLch(rgb) {
    const [r, g, b] = rgb.map((v) => toLinear(v / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, C: Math.hypot(x, y), H: Math.atan2(y, x) };
  }
  function fromLch(c) {
    const x = c.C * Math.cos(c.H);
    const y = c.C * Math.sin(c.H);
    const l = (c.L + 0.3963377774 * x + 0.2158037573 * y) ** 3;
    const m = (c.L - 0.1055613458 * x - 0.0638541728 * y) ** 3;
    const s = (c.L - 0.0894841775 * x - 1.291485548 * y) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
      .map((v) => Math.round(Math.min(1, Math.max(0, toSrgb(Math.max(0, v)))) * 255));
  }
  function contrast(a, b) {
    const lum = (c) => 0.2126 * toLinear(c[0] / 255) + 0.7152 * toLinear(c[1] / 255) + 0.0722 * toLinear(c[2] / 255);
    const [x, y] = [lum(a), lum(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // X's palette ([{ percentage, rgb: { red, green, blue } }]) as
  // { light, dark }, each { bg, ink } in CSS; null without a palette.
  function articleTone(palette) {
    let top = null;
    for (const c of Array.isArray(palette) ? palette : []) {
      if (c && c.rgb && [c.rgb.red, c.rgb.green, c.rgb.blue].every((v) => typeof v === 'number' && v >= 0 && v <= 255) && (!top || c.percentage > top.percentage)) top = c;
    }
    if (!top) return null;
    const rgb = [top.rgb.red, top.rgb.green, top.rgb.blue];
    const c = toLch(rgb);
    const tone = (v) => ({ bg: 'rgb(' + v.join(',') + ')', ink: contrast(v, [255, 255, 255]) >= contrast(v, [15, 20, 25]) ? '#fff' : '#000' });
    return {
      light: tone(c.L >= TONE_LIGHT || c.L <= TONE_DARK ? rgb : fromLch({ L: 0.32, C: Math.min(c.C, 0.1), H: c.H })),
      dark: tone(c.L >= TONE_LIGHT ? rgb : fromLch({ L: Math.min(c.L, 0.28), C: Math.min(c.C, 0.07), H: c.H })),
    };
  }

  Sweeter.util = { articleTone, contrast, escapeHtml, unescapeEntities, compareSort, snowflakeMs, relativeTime, absoluteTime, compactCount, safeUrl, fullTime, problemKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sweeter.util;
})(typeof globalThis !== 'undefined' ? globalThis : this);
