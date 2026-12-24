// The newest posts of each column, saved on this Mac, so the next start of
// Sweeter shows them at once, until X Pro's own arrive (app.js, “saved
// posts”). The Mac app keeps them in one file per account, in its Caches
// folder. They never go in the store: X numbers posts afresh on every page
// load, and nothing can be done on a post X Pro hasn't loaded.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  const VERSION = 1;
  const KEEP = 15; // posts per column: more than a tall window shows
  const MAX_AGE = 864e5; // older than a day, they are deleted instead

  // o: { viewer, now, ids (handle -> user id, for profile columns), lists
  // (list id -> name), cols: [{ key, kind, title, at, blocks }] }. Two
  // columns on one source (a view of it) are saved as one, in its order.
  function pack(o) {
    const cols = {};
    for (const c of o.cols) {
      if (!c.key || !c.blocks.length) continue;
      const was = cols[c.key];
      if (!was) {
        cols[c.key] = { kind: c.kind, title: c.title || '', at: c.at, blocks: c.blocks.slice() };
        continue;
      }
      const have = new Set(was.blocks.map((b) => b.key));
      was.blocks = was.blocks.concat(c.blocks.filter((b) => !have.has(b.key)));
      was.blocks.sort((a, b) => Sweeter.util.compareSort(b.sortIndex, a.sortIndex));
    }
    if (!o.viewer || !Object.keys(cols).length) return null;
    return JSON.stringify({ v: VERSION, viewer: String(o.viewer).toLowerCase(), at: o.now, ids: o.ids || {}, lists: o.lists || {}, cols });
  }

  // What was saved, for this account and still fresh; else null. Each column
  // comes as a source to draw from: { key, kind, title, at, sorted }.
  function open(text, viewer, now) {
    let o = null;
    try {
      o = JSON.parse(text);
    } catch (e) {}
    if (!o || o.v !== VERSION || !viewer || o.viewer !== String(viewer).toLowerCase()) return null;
    const fresh = (t) => typeof t === 'number' && t <= now + 60000 && now - t < MAX_AGE;
    const cols = {};
    for (const [key, c] of Object.entries(o.cols || {})) {
      if (!c || !fresh(c.at) || !Array.isArray(c.blocks)) continue;
      const sorted = c.blocks.filter((b) => b && b.key && b.kind);
      if (sorted.length) cols[key] = { key, kind: c.kind, title: c.title || '', at: c.at, sorted, readSort: null };
    }
    if (!Object.keys(cols).length) return null;
    return { viewer: o.viewer, ids: o.ids || {}, lists: o.lists || {}, cols };
  }

  Sweeter.cache = { pack, open, KEEP, MAX_AGE };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sweeter.cache;
})(typeof globalThis !== 'undefined' ? globalThis : this);
