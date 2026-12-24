// Content script entry (isolated world, document_start). Receives the
// recorder’s messages, keeps the store, and mounts the overlay once the
// page has a body.
(function () {
  'use strict';
  // Only X Pro’s own page, never a pop-out window Sweeter writes into: once
  // written, that page has pro.x.com’s address too, so its name (sweeter-…,
  // from app.js popOut) tells them apart.
  if (!/^pro\.(x|twitter)\.com$/.test(location.hostname) || /^sweeter-/.test(window.name)) return;
  const Sweeter = globalThis.Sweeter;
  const api = globalThis.browser || globalThis.chrome;
  const queue = [];
  // At document_start the page is still loading. Anything else means Safari
  // injected Sweeter into a page that had already fetched its timelines.
  const late = document.readyState !== 'loading';
  let store = null;
  let ui = null;

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__sweeter !== 1) return;
    const m = e.data;
    if (typeof m.op !== 'string' || !m.body || typeof m.body !== 'object') return;
    // A window X Pro tried to open under Sweeter (recorder.js): logged only.
    if (m.op === 'BlockedWindow') {
      if (globalThis.SweeterNative) globalThis.SweeterNative.log('blocked a window X Pro opened: ' + String(m.body.where || '?').slice(0, 120));
      return;
    }
    if (store) store.ingest(m);
    else queue.push(m);
  });


  // Registered now, before X Pro’s scripts run, so Sweeter sees keys first.
  for (const type of ['keydown', 'keypress', 'keyup']) {
    window.addEventListener(type, (e) => ui && ui.onWindowKey(e), true);
  }

  function debounce(fn, ms) {
    let t = 0;
    let args = null;
    return function () {
      args = arguments;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(null, args), ms);
    };
  }

  function get(keys) {
    return new Promise((resolve) => {
      try {
        const r = api.storage.local.get(keys, (v) => resolve(v || {}));
        if (r && typeof r.then === 'function') r.then((v) => resolve(v || {}), () => resolve({}));
      } catch (e) {
        resolve({});
      }
    });
  }

  function set(obj) {
    try {
      const r = api.storage.local.set(obj);
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch (e) {}
  }

  // The last session's posts (lib/cache.js, the Mac app). The columns wait
  // half a second for them at most; later ones still show (ui.lateSaved).
  const native = globalThis.SweeterNative;
  const kept = native && native.cacheGet ? Promise.resolve(native.cacheGet()).catch(() => '') : '';
  const soon = kept && Promise.race([kept, new Promise((r) => setTimeout(r, 500, null))]);

  Promise.all([get(['settings', 'mutes', 'read', 'filters', 'decks', 'drafts', 'follows']), soon]).then(([saved, text]) => {
    store = Sweeter.createStore({
      readPositions: saved.read || {},
      onRead: debounce((key, sortIndex, all) => set({ read: all }), 1500),
    });
    // The last deck model stands in until X Pro’s first deck sync arrives.
    store.decks.load(saved.decks);
    const openSaved = (t) => {
      const cache = t && (saved.settings || {}).savePosts !== false ? Sweeter.cache.open(t, saved.decks && saved.decks.viewer, Date.now()) : null;
      if (cache) store.remember(cache.ids, cache.lists);
      return cache;
    };
    const cache = openSaved(text);
    store.decks.subscribe(debounce(() => set({ decks: store.decks.snapshot() }), 2000));
    for (const m of queue.splice(0)) store.ingest(m);

    const start = () => {
      ui = Sweeter.ui.mount({
        store,
        xpro: Sweeter.xpro,
        settings: saved.settings || {},
        mutes: saved.mutes || [],
        filters: saved.filters || [],
        drafts: saved.drafts || {},
        follows: saved.follows || '',
        cache,
        save: set,
        late,
        version: (api.runtime && api.runtime.getManifest && api.runtime.getManifest().version) || '',
        native: globalThis.SweeterNative || null,
      });
      // The native Mac app drives these from its menus and global hotkeys.
      Sweeter.native = { compose: ui.compose, toggle: ui.toggle, cmd: ui.cmd, closeTop: ui.closeTop, prefs: ui.prefs, composeClosed: ui.composeClosed, cw: ui.cw, occluded: ui.occluded, windowActive: ui.windowActive, systemColorsChanged: ui.systemColorsChanged, scrollerPrefs: ui.scrollerPrefs };
      if (globalThis.SweeterNative) globalThis.SweeterNative.log('mounted');
      if (text === null) {
        kept.then((t) => {
          const lateCache = openSaved(t);
          if (lateCache) ui.lateSaved(lateCache);
        });
      }
    };
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
  });
})();
