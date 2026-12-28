// Everything Sweeter needs to know about X Pro’s own page, read from the DOM.
// Hooks are data-testid attributes (X’s class names are machine generated).
// Verified on the live page 2026-09-28: multi-column-layout-column-content,
// column-title-wrapper, SideNav_AccountSwitcher_Button, UserAvatar-Container-*.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  function findScroller(el) {
    let e = el;
    while (e && e !== document.body) {
      const st = getComputedStyle(e);
      if (/(auto|scroll)/.test(st.overflowY) && e.scrollHeight > e.clientHeight + 5) return e;
      e = e.parentElement;
    }
    return null;
  }

  function columnTitle(el) {
    let p = el;
    for (let i = 0; i < 8 && p; i++) {
      const t = p.querySelector && p.querySelector('[data-testid="column-title-wrapper"]');
      if (t) return t.textContent.replace(/\s+/g, ' ').trim();
      p = p.parentElement;
    }
    return null;
  }

  // The active deck’s columns in X Pro’s order. Each column’s wrapper
  // carries data-rfd-draggable-id: its server id, or local-<uuid> for a
  // column made this session (verified 2026-09-30). The header names the
  // account the column acts as (“Delegate”, UserAvatar-Container-<handle>).
  const OPTIONS_LABEL = /^(Open|Close) column options - /;
  function wrapperInfo(w, idx) {
    const opt = w.querySelector('[aria-label^="Open column options - "], [aria-label^="Close column options - "]');
    const av = w.querySelector('[aria-label="Delegate"] [data-testid^="UserAvatar-Container-"]');
    return {
      id: w.getAttribute('data-rfd-draggable-id'),
      wrap: w,
      el: w.querySelector('[data-testid="multi-column-layout-column-content"]') || w,
      title: opt ? opt.getAttribute('aria-label').replace(OPTIONS_LABEL, '') : columnTitle(w),
      idx,
      picker: !!w.querySelector('[aria-label="Delete column - Column Picker"]'),
      actingAs: av ? av.getAttribute('data-testid').slice('UserAvatar-Container-'.length) : null,
    };
  }

  function wrappers() {
    const box = document.querySelector('[data-rfd-droppable-id="deck-columns"]');
    if (!box) return [];
    return Array.from(box.querySelectorAll('[data-rfd-draggable-id]'))
      .filter((w) => w.parentElement && w.parentElement.closest('[data-rfd-droppable-id]') === box)
      // A column X Pro is removing collapses to width 0 until it commits.
      .filter((w) => w.getBoundingClientRect().width > 0)
      .map(wrapperInfo);
  }

  function domColumns() {
    const w = wrappers();
    if (w.length) return w;
    return Array.from(document.querySelectorAll('[data-testid="multi-column-layout-column-content"]')).map((el, idx) => ({ id: null, wrap: el, el, title: columnTitle(el), idx, picker: false, actingAs: null }));
  }

  function columnWrap(id) {
    if (!id) return null;
    const box = document.querySelector('[data-rfd-droppable-id="deck-columns"]') || document;
    return box.querySelector('[data-rfd-draggable-id="' + CSS.escape(id) + '"]');
  }

  // Cache SideNav avatar node to avoid repeated DOM queries across columns in
  // order()/isDelegated(), while always re-reading its live data-testid so an
  // in-place account switch is reflected immediately.
  let cachedViewerNode = null;
  function viewerHandle() {
    let box = cachedViewerNode;
    let tid = box && box.isConnected ? box.getAttribute('data-testid') || '' : '';
    if (!tid.startsWith('UserAvatar-Container-') || !box.closest('[data-testid="SideNav_AccountSwitcher_Button"]')) {
      box = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"] [data-testid^="UserAvatar-Container-"]');
      cachedViewerNode = box;
      tid = box ? box.getAttribute('data-testid') || '' : '';
    }
    return tid.startsWith('UserAvatar-Container-') ? tid.slice('UserAvatar-Container-'.length).toLowerCase() : null;
  }
  // The deck model order() last used, for the columns’ creators.
  let model = null;
  const paired = new Map(); // local-<uuid> wrapper id -> server column id, this session
  // Fails closed: with no signed-in handle to compare, nothing is written.
  function isDelegated(wrap, knownActingAs) {
    if (!wrap) return false;
    const me = viewerHandle();
    if (!me) return true;
    const id = wrap.getAttribute && wrap.getAttribute('data-rfd-draggable-id');
    const col = model && id ? model.column(id) : null;
    if (col && col.creator && col.creator !== me) return true;
    if (knownActingAs !== undefined) return !!(knownActingAs && knownActingAs.toLowerCase() !== me);
    const av = wrap.querySelector('[aria-label="Delegate"] [data-testid^="UserAvatar-Container-"]');
    return !!(av && av.getAttribute('data-testid').slice('UserAvatar-Container-'.length).toLowerCase() !== me);
  }
  function wrapOf(el) {
    return el && el.closest ? el.closest('[data-rfd-draggable-id]') : null;
  }
  // Where a press may happen: the mapped column’s current wrapper (found
  // again by id, since X Pro replaces elements), never a delegated one.
  // `null` means “anywhere outside delegated columns”; false means refuse.
  function scopeOf(mapping) {
    if (!mapping) return null;
    const w = mapping.id ? columnWrap(mapping.id) : null;
    if (w) return isDelegated(w) ? false : w;
    if (mapping.dom && mapping.dom.el && mapping.dom.el.isConnected) {
      const w2 = wrapOf(mapping.dom.el) || mapping.dom.el;
      return isDelegated(w2) ? false : w2;
    }
    return null;
  }
  function allowed(el) {
    return !isDelegated(wrapOf(el));
  }

  function statusIds(el) {
    const ids = new Set();
    for (const a of el.querySelectorAll('a[href*="/status/"]')) {
      const m = /\/status\/(\d+)/.exec(a.getAttribute('href') || '');
      if (m) ids.add(m[1]);
    }
    return ids;
  }

  const idCache = new Map(); // source key -> { updated, ids }
  function sourceIds(s) {
    const c = idCache.get(s.key);
    if (c && c.updated === s.updated) return c.ids;
    const ids = new Set();
    const addPost = (p) => {
      if (!p || p.unavailable) return;
      ids.add(p.id);
      if (p.repostId) ids.add(p.repostId);
    };
    for (const b of s.sorted) {
      if (b.kind === 'post') addPost(b.post);
      else if (b.kind === 'thread') b.posts.forEach(addPost);
      else if (b.kind === 'notification') addPost(b.n.target);
    }
    idCache.set(s.key, { updated: s.updated, ids });
    return ids;
  }

  function titleMatches(domTitle, s) {
    if (!domTitle) return false;
    const t = domTitle.toLowerCase();
    if (s.title && t === s.title.toLowerCase()) return true;
    if (s.key === 'home' && /^(home|following)/.test(t)) return true;
    if (s.kind === 'notifications' && /^notifications/.test(t)) return true;
    return false;
  }

  // X Pro’s columns in deck order, each bound to a store source. With the
  // deck model (lib/decks.js), a column’s route names its source outright.
  // Columns the model does not know yet (made this session) fall back to
  // three passes: shared post IDs, then titles, then first-seen order.
  // Placeholder “Column Picker” columns are skipped. Model columns X Pro
  // has not mounted keep their place without a page element.
  function order(store) {
    const sources = store.all();
    // Only a source with posts settles a choice (Priority or Verified):
    // one declared for an empty column must not.
    const has = (k) => sources.some((s) => s.key === k && s.blocks.size > 0);
    const me = viewerHandle();
    let decks = store.decks && store.decks.ready() ? store.decks : null;
    // A saved model is one account’s: after an account switch it waits for
    // that account’s own sync.
    if (decks && me) {
      if (decks.synced()) decks.setViewer(me);
      else if (decks.viewer() && decks.viewer() !== me) decks = null;
    }
    model = decks;
    const keyOf = (col) => Sweeter.decks.keyFor(col, has, (h) => store.userId(h));
    const used = new Set();
    const slots = domColumns()
      .filter((d) => !d.picker)
      .map((dom) => ({ dom, key: null, id: dom.id, col: null, bound: false, delegated: isDelegated(dom.wrap, dom.actingAs) }));
    for (const slot of slots) slot.col = decks && slot.id ? decks.column(slot.id) : null;
    // The deck on screen must be the model’s active deck before the model
    // may pair new columns or add columns X Pro has not mounted.
    const deck0 = decks && decks.activeDeck();
    const deckOk = !!deck0 && (!slots.length || slots.some((x) => x.col && deck0.columns.includes(x.col)) || slots.every((x) => x.id && x.id.startsWith('local-')));
    // A column made this session shows local-<uuid> in the page while X Pro
    // writes its server id. Pair such columns, in deck order, with model
    // columns no page column claims (placeholders excluded).
    // A pairing, once made, holds for the session (the page keeps showing
    // local-<uuid>), so the column keeps one identity.
    for (const slot of slots) {
      if (!slot.col && slot.id && paired.has(slot.id) && decks) slot.col = decks.column(paired.get(slot.id));
    }
    if (deckOk) {
      const locals = slots.filter((x) => !x.col && x.id && x.id.startsWith('local-'));
      const spare = deck0.columns.filter((c) => !/^\/i\/columns\/picker/.test(c.pathname) && !slots.some((x) => x.id === c.id || x.col === c));
      if (locals.length && locals.length === spare.length) {
        locals.forEach((x, i) => {
          x.col = spare[i];
          paired.set(x.id, spare[i].id);
        });
      }
    }
    // Routes name sources. The person’s own columns claim a route before a
    // delegated column with the same route does.
    for (const pass of [false, true]) {
      for (const slot of slots) {
        if (slot.delegated !== pass || !slot.col) continue;
        const k = keyOf(slot.col);
        // Two of the person’s own columns may show one route (X Pro’s “Make
        // a copy”): each is its own Sweeter column. A delegated column never
        // takes a route that is already shown.
        if (k && (!used.has(k) || !slot.delegated)) {
          slot.key = k;
          slot.bound = true;
          used.add(k);
        }
      }
    }
    // Columns the model cannot name by route: profiles and likes by shared
    // post IDs; columns the model does not know at all by any source.
    const guessable = (slot) => !slot.key && (!slot.col || keyOf(slot.col) === null);
    for (const slot of slots) {
      if (!guessable(slot)) continue;
      const ids = statusIds(slot.dom.el);
      let best = null;
      let score = 0;
      for (const s of sources) {
        if (used.has(s.key)) continue;
        if (slot.col && s.kind !== 'user' && s.kind !== 'likes') continue;
        const sid = sourceIds(s);
        let n = 0;
        ids.forEach((i) => {
          if (sid.has(i)) n++;
        });
        if (n > score) {
          score = n;
          best = s;
        }
      }
      if (best) {
        used.add(best.key);
        slot.key = best.key;
      }
    }
    for (const slot of slots) {
      if (slot.key || slot.col) continue;
      const s = sources.find((x) => !used.has(x.key) && titleMatches(slot.dom.title, x));
      if (s) {
        used.add(s.key);
        slot.key = s.key;
      }
    }
    for (const slot of slots) {
      if (slot.key || slot.col) continue;
      const s = sources.find((x) => !used.has(x.key) && x.kind !== 'home' && x.kind !== 'notifications' && x.kind !== 'conversation' && x.kind !== 'placeholder');
      if (s) {
        used.add(s.key);
        slot.key = s.key;
      }
    }
    // id: the page’s wrapper id (what Sweeter presses); colId: the server
    // id (what Sweeter keeps settings under); bound: the model named it.
    const entry = (x) => ({ key: x.key, dom: x.dom, id: x.id, colId: x.col ? x.col.id : x.id, col: x.col, bound: x.bound });
    const out = slots.filter((x) => x.key).map(entry);
    if (deckOk) {
      // Model columns X Pro has not mounted: after their model neighbor.
      const cols = deck0.columns;
      cols.forEach((col, i) => {
        if (slots.some((x) => x.id === col.id || x.col === col)) return;
        const k = keyOf(col);
        if (!k || slots.some((x) => x.delegated && x.key === k)) return;
        used.add(k);
        let at = 0;
        for (let j = i - 1; j >= 0; j--) {
          const n = out.findIndex((e) => e.colId === cols[j].id);
          if (n >= 0) {
            at = n + 1;
            break;
          }
        }
        out.splice(at, 0, { key: k, dom: null, id: col.id, colId: col.id, col, bound: true });
      });
    } else if (!slots.length && !decks) {
      // No X Pro columns and no model yet (the page is still rendering, or
      // the local harness): show every source. With a model, an unknown
      // active deck (made moments ago, before the next sync) shows nothing:
      // never another deck's columns.
      for (const s of sources) if (!used.has(s.key) && s.kind !== 'conversation' && s.kind !== 'placeholder') out.push({ key: s.key, dom: null, id: null, colId: null, col: null, bound: false });
    }
    return out;
  }

  // Scrolling X Pro’s own column makes X Pro request the next page itself.
  function loadOlder(mapping) {
    // The reader's Following list lies over a column, so not now. A redraw
    // asks too, so this doesn't end the read; a scroll by hand has.
    if (reading) return false;
    const scope = scopeOf(mapping);
    if (!scope) return false;
    const sc = findScroller(scope.querySelector('[data-testid="multi-column-layout-column-content"]') || scope);
    if (!sc) return false;
    sc.scrollTop = sc.scrollHeight;
    return true;
  }

  // ---------- lists X Pro opens over a column ----------
  // Each presses the link X Pro draws for it, and X Pro opens the list as a
  // level of the column's stack (app.js openList shows the same list).

  const hrefPath = (a) => {
    try {
      return new URL(a.getAttribute('href') || '', location.origin);
    } catch (e) {
      return null;
    }
  };

  // A hashtag or cashtag in a post, or in the bio of an open profile (no
  // id): X Pro links it to its search.
  async function openTag(o) {
    const bio = o.id ? null : (profileStack(String(o.who).toLowerCase()) || document.createElement('i')).querySelector('[data-testid="UserDescription"]');
    const r = o.id ? await reveal(o.id, o.mapping, o.hint, o.still) : bio && { art: bio, restore() {} };
    if (!r) return { ok: false, reason: 'notfound' };
    const want = o.tag.toLowerCase();
    const link = Array.from(r.art.querySelectorAll('a[href]')).find((a) => {
      const u = hrefPath(a);
      if (!u) return false;
      const m = /^\/hashtag\/([^/]+)/.exec(u.pathname);
      return ((m ? '#' + decodeURIComponent(m[1]) : u.pathname === '/search' ? u.searchParams.get('q') || '' : '').toLowerCase()) === want;
    });
    if (!link || (o.still && !o.still())) {
      r.restore();
      return { ok: false, reason: link ? 'closed' : 'nobutton' };
    }
    link.click();
    return { ok: true };
  }

  // The other spelling X Pro shows above a search's results (its top level,
  // when one is open over the column).
  async function openSpelling(o) {
    await listAway();
    const scope = scopeOf(o.mapping);
    if (!scope) return { ok: false, reason: 'notfound' };
    const find = () => Array.from(scope.querySelectorAll('a[href*="/search?"]')).filter((a) => {
      const u = hrefPath(a);
      return !!u && u.pathname === '/search' && /^spelling_/.test(u.searchParams.get('src') || '') && (u.searchParams.get('q') || '') === o.words && a.getClientRects().length > 0;
    }).pop();
    let link = find();
    // It stands above the results: X Pro draws it once they are at the top.
    const body = Array.from(scope.querySelectorAll('[data-testid="multi-column-layout-column-content"]')).pop() || scope;
    const sc = !link && findScroller(body);
    const start = sc ? sc.scrollTop : 0;
    if (sc) {
      sc.scrollTop = 0;
      link = await waitFor(find, 1500);
    }
    if (!link || (o.still && !o.still())) {
      if (sc) sc.scrollTop = start;
      return { ok: false, reason: link ? 'closed' : 'nobutton' };
    }
    link.click();
    return { ok: true };
  }

  // The words a search tab's link asks for, and whether as typed (its source
  // says so on every tab: X Pro's Search, _renderTabs).
  const REVERT = /^spelling_(\w+_revert|correction)_click$/;
  function searchOf(t) {
    const u = hrefPath(t);
    if (!u || !t.getAttribute('href')) return null;
    const hash = /^\/hashtag\/([^/]+)$/.exec(u.pathname);
    if (!hash && u.pathname !== '/search') return null;
    const words = hash ? '#' + decodeURIComponent(hash[1]) : u.searchParams.get('q') || '';
    return { words: words.trim().toLowerCase(), exact: REVERT.test(u.searchParams.get('src') || '') };
  }

  // A tab of the list on top: by its words, or by how its link ends. `search`
  // ({ words, exact }): only in the row of tabs for that search, as a search
  // column under it has a row with the same words. The tab one is on may have
  // no link, so the row is what is looked for.
  async function listTab(mapping, want, ms, search) {
    const fits = (t) => (want[0] === '/' ? (t.getAttribute('href') || '').replace(/[?#].*$/, '').toLowerCase().endsWith(want.toLowerCase()) : (t.textContent || '').trim() === want);
    const words = search && search.words.trim().toLowerCase();
    const mine = (t) => {
      const s = searchOf(t);
      return !!s && s.words === words && s.exact === !!search.exact;
    };
    const find = () => {
      const scope = scopeOf(mapping);
      if (!scope) return null;
      const all = (root) => Array.from(root.querySelectorAll('[role="tab"]'));
      if (!search) return all(scope).find(fits) || null;
      const row = Array.from(scope.querySelectorAll('[role="tablist"]')).filter((r) => all(r).some(mine)).pop();
      return (row && all(row).find(fits)) || null;
    };
    const tab = await waitFor(find, ms || 5000);
    if (!tab) return false;
    if (tab.getAttribute('aria-selected') !== 'true') tab.click();
    return true;
  }

  // Who reposted or liked a post, or its quotes: the opened post's own link
  // to them, or “View post activity” in its menu, then the tab. Its edits:
  // the link on “Last edited”. The replies its author hid: the button X Pro
  // has for them, or its menu.
  async function openActivity(o) {
    const end = '/status/' + o.id + '/' + o.what;
    const r = await reveal(o.id, o.mapping, o.hint, o.still);
    if (!r) return { ok: false, reason: 'notfound' };
    const link = Array.from(r.art.querySelectorAll('a[href]')).find((a) => (hrefPath(a) || {}).pathname && hrefPath(a).pathname.toLowerCase().endsWith(end));
    if (o.still && !o.still()) {
      r.restore();
      return { ok: false, reason: 'closed' };
    }
    if (link) {
      link.click();
      return { ok: true };
    }
    if (o.what === 'history') return { ok: false, reason: 'nobutton' };
    if (o.what === 'hidden') return postAction(o.id, o.mapping, o.hint, 'more', /^View hidden replies$/i);
    const m = await postAction(o.id, o.mapping, o.hint, 'more', /^View (post )?(activity|engagements|quotes)/i);
    if (!m.ok) return m;
    return (await listTab(o.mapping, end)) ? { ok: true } : { ok: false, reason: 'notab', pushed: true };
  }

  // A person's followers or following, from their open profile.
  async function openPeople(handle, which) {
    const h = String(handle).toLowerCase();
    const stack = profileStack(h);
    const wrap = stack && wrapOf(stack);
    const links = stack ? Array.from(stack.querySelectorAll('a[href]')) : [];
    const to = (e) => links.find((a) => ((hrefPath(a) || {}).pathname || '').toLowerCase() === '/' + h + '/' + e);
    const link = to(which) || to('verified_followers') || to('followers') || to('following');
    if (!link) return { ok: false, reason: 'nobutton' };
    const id = wrap ? wrap.getAttribute('data-rfd-draggable-id') : null;
    link.click();
    // Followers may open on another tab (Verified Followers).
    const ok = await listTab(id ? { id } : null, '/' + h + '/' + which);
    return { ok, reason: ok ? '' : 'notab', col: id, pushed: true };
  }

  // A search open as a list becomes a column of its own.
  async function listToColumn(mapping) {
    const r = await stackToColumn(scopeOf(mapping) || null);
    if (r.ok) await popStack(mapping, true);
    return r;
  }

  // Back to what lay under a list or a conversation: `levels` of X Pro's
  // stack (1 unless its opener said more), and one more for each of the
  // list's tabs X Pro opened as a level of its own (the same tabs still
  // show). Never the last level: Sweeter still shows what it holds.
  async function backTo(mapping, levels) {
    const at = () => scopeOf(mapping);
    const tabs = () => (at() ? Array.from(at().querySelectorAll('[role="tab"][href]'), (t) => t.getAttribute('href').replace(/[?#].*$/, (q) => (/[?&]q=/.test(q) ? /[?&]q=[^&#]*/.exec(q)[0] : ''))).sort().join(' ') : '');
    const was = tabs();
    for (let i = 0; i < Math.min(20, levels || 1) + (was ? 4 : 0); i++) {
      if (stackState(at()) !== 'back') return;
      // X Pro draws the level below anew: give its tabs a moment to go.
      if (i >= (levels || 1) && (await waitFor(() => tabs() !== was, 1000))) return;
      await popStack(mapping, 1);
    }
  }

  // Once no stack is left over the column (X Pro closes them one by one).
  const unstacked = (mapping) => waitFor(() => !scopeOf(mapping) || !stackState(scopeOf(mapping)), 4000);

  // The post a notification is about: X Pro opens it, or the list of the
  // several posts it is about, from the notification itself. The cell has no
  // link to it, so it is found by whose it is, what it says, and what the
  // post says. The person is always asked for: the same words under another
  // name are another notification.
  async function openNotified(o) {
    await listAway();
    const scope = scopeOf(o.mapping);
    if (!scope) return { ok: false, reason: 'notfound' };
    // Without emoji (X draws them as pictures) and spaces, up to a link.
    const flat = (s) => String(s || '').replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D\u20E3\s]+/gu, '').toLowerCase();
    const say = flat(String(o.text || '').split(/https?:|\b[\w-]+\.[a-z]{2,}\//i)[0]).slice(0, 40);
    const line = flat(o.line);
    const gone = () => !!o.still && !o.still();
    const find = () => {
      const fit = Array.from(scope.querySelectorAll('[data-testid="notification"]')).filter((n) => {
        const who = n.querySelector('[data-testid^="UserAvatar-Container-"]');
        return !!who && who.getAttribute('data-testid').slice(21).toLowerCase() === String(o.who || '').toLowerCase() && flat(n.textContent).includes(say || line);
      });
      const exact = fit.filter((n) => line && flat(n.textContent).includes(line));
      // A post without words: only the one notification with this line.
      if (!say) return line && exact.length === 1 ? exact[0] : null;
      return exact[0] || fit[0] || null;
    };
    let cell = find();
    const sc = findScroller(scope.querySelector('[data-testid="multi-column-layout-column-content"]') || scope);
    const start = sc ? sc.scrollTop : 0;
    if (!cell && sc) {
      const step = Math.max(120, Math.round(sc.clientHeight * 0.8));
      const tried = new Set();
      const at = async (top, settleMs) => {
        if (gone()) return;
        const maxTop = Math.max(0, sc.scrollHeight - sc.clientHeight);
        const clamped = Math.max(0, Math.min(top, maxTop));
        const bucket = Math.round(clamped / 24);
        if (tried.has(bucket)) return;
        sc.scrollTop = clamped;
        await nextFrame();
        if (gone()) return;
        cell = find();
        if (cell) return;
        await wait(settleMs);
        if (gone()) return;
        cell = find();
        if (!cell) tried.add(bucket);
      };
      // Outward from where Sweeter has it, then the whole column.
      if (typeof o.hint === 'number' && isFinite(o.hint)) {
        if (o.hint <= 0.08) await at(0, 35);
        if (!cell && !gone()) {
          const from = o.hint * sc.scrollHeight - sc.clientHeight / 2;
          await at(from, 35);
          let hitTop = from <= 0;
          let hitBot = from >= sc.scrollHeight - sc.clientHeight;
          for (let i = 1; !cell && !gone() && i <= 12 && (!hitTop || !hitBot); i++) {
            const down = from + i * step;
            const up = from - i * step;
            if (!hitBot) {
              await at(down, 35);
              if (down >= sc.scrollHeight - sc.clientHeight) hitBot = true;
            }
            if (!cell && !gone() && !hitTop) {
              await at(up, 35);
              if (up <= 0) hitTop = true;
            }
          }
        }
      }
      if (!cell && !gone()) {
        tried.clear();
        await at(0, 75);
        for (let pos = step, i = 0; !cell && !gone() && i < 60 && pos <= Math.max(0, sc.scrollHeight - sc.clientHeight) + step; pos += step, i++) {
          await at(pos, 75);
        }
      }
    }
    if (!cell || gone()) {
      if (sc) sc.scrollTop = start;
      return { ok: false, reason: cell ? 'closed' : 'notfound' };
    }
    cell.click();
    const at = () => scopeOf(o.mapping);
    const art = await waitFor(() => o.loaded() || (at() && stackState(at()) && (gone() || findArticle(o.id, at()))), 7000);
    if (gone()) return { ok: false, reason: 'closed', pushed: !!at() && !!stackState(at()) };
    if (!art) return { ok: false, reason: 'notfound', pushed: !!at() && !!stackState(at()) };
    if (art === true || (await waitFor(() => o.loaded() || focalArticle(o.id, at()), 2500))) return { ok: true };
    // The list of several posts: this one opens from there.
    const now = findArticle(o.id, scopeOf(o.mapping));
    const time = now && now.querySelector('a[href*="/status/' + o.id + '"] time');
    if (!time) return { ok: false, reason: 'nobutton', pushed: true };
    time.closest('a').click();
    return { ok: true, levels: 2 };
  }

  // ---------- an opened post's own controls ----------
  // X Pro's “Relevant”, “Recent”, or “Likes” under an opened post opens a
  // menu of the three (module 563725); each choice is a new level of the
  // column's stack.
  const SORTS = ['Relevant', 'Recent', 'Likes'];
  async function sortReplies(id, mapping, want) {
    const scope = () => scopeOf(mapping);
    const find = () => scope() && Array.from(scope().querySelectorAll('[aria-haspopup="menu"]')).find((b) => SORTS.includes((b.textContent || '').trim()));
    const btn = await waitFor(find, 3000);
    if (!btn) return { ok: false, reason: 'nobutton' };
    if (btn.textContent.trim() === want) return { ok: true, already: true };
    btn.click();
    const items = () => Array.from(document.querySelectorAll('[role="menuitem"], [role="menuitemradio"]'));
    const item = await waitFor(() => items().find((m) => (m.textContent || '').trim() === want), 2500);
    if (!item) {
      if (items().length) btn.click();
      return { ok: false, reason: 'nomenu' };
    }
    item.click();
    return { ok: true, pushed: true };
  }

  // Words as X Pro drew them, with their links and X's emoji pictures:
  // [{ t, href }].
  function piecesOf(el) {
    const out = [];
    const add = (t, href) => {
      if (!t) return;
      const last = out[out.length - 1];
      if (last && last.href === href) last.t += t;
      else out.push({ t, href });
    };
    const walk = (n, href) => {
      if (n.nodeType === 3) return add(n.nodeValue, href);
      if (n.nodeType !== 1 || n.getAttribute('aria-hidden') === 'true') return;
      if (n.tagName === 'IMG') return add(n.getAttribute('alt') || '', href);
      if (n.tagName === 'BR') return add('\n', href);
      const to = n.tagName === 'A' ? n.getAttribute('href') || '' : href;
      n.childNodes.forEach((c) => walk(c, to));
    };
    walk(el, '');
    return out;
  }

  // X Pro's own translation, asked for with its button inside `root`, read
  // once it is whole: { ok, pieces, from }. `texts()`: where words show.
  const TR_ASK = /^(Translate post|Translate bio|Show translation|Show translated bio)$/;
  const TR_DONE = /^(Show original|Hide translated (post|bio))$/;
  async function translated(root, texts) {
    const all = () => (root() ? Array.from(root().querySelectorAll('[role="button"], button')) : []);
    const named = (re) => all().find((b) => re.test((b.textContent || '').trim()) || re.test(b.getAttribute('aria-label') || ''));
    const was = texts().map((e) => e.textContent);
    const done = named(TR_DONE);
    if (!done) {
      const ask = await waitFor(() => named(TR_ASK), 3000);
      if (!ask) return { ok: false, reason: 'nobutton' };
      ask.click();
    }
    // It grows word by word: whole once it stands still, with its line.
    let last = '';
    let still = 0;
    const el = () => (done ? texts()[0] : texts().find((e) => e.textContent.trim() && !was.includes(e.textContent)));
    for (let i = 0; i < 150; i++) {
      await wait(200);
      const said = root() ? root().textContent || '' : '';
      if (/Unable to fetch translation/.test(said)) return { ok: false, reason: 'failed' };
      const now = el() && named(TR_DONE) && !/Translating\.\.\./.test(said) ? el().textContent : '';
      still = now && now === last ? still + 1 : 0;
      last = now;
      if (still >= 3) {
        const m = /Translated from ([\p{L}() ]{2,40}?)(?= by|Show|Hide|\u00b7|$)/u.exec(said);
        return { ok: true, pieces: piecesOf(el()), from: m ? m[1].trim() : '' };
      }
    }
    return { ok: false, reason: 'slow' };
  }
  function translatePost(id, mapping) {
    const art = () => focalArticle(id, scopeOf(mapping) || null);
    const quoted = (e) => !!e.closest('div[role="link"]');
    return translated(art, () => (art() ? Array.from(art().querySelectorAll('[data-testid="tweetText"]')).filter((e) => !quoted(e)) : []));
  }
  // The bio and its own translate button, never a post's below it.
  function bioBox(stack) {
    const text = stack && stack.querySelector('[data-testid="UserDescription"]');
    let b = text;
    for (let i = 0; i < 4 && b && !b.querySelector('[data-testid="tweet"]'); i++) {
      if (Array.from(b.querySelectorAll('[role="button"], button')).some((x) => TR_ASK.test((x.textContent || '').trim()) || TR_DONE.test((x.textContent || '').trim()))) return b;
      b = b.parentElement;
    }
    return text || null;
  }
  function translateBio(handle) {
    const stack = () => profileStack(String(handle).toLowerCase());
    return translated(() => bioBox(stack()), () => (stack() ? Array.from(stack().querySelectorAll('[data-testid="UserDescription"]')) : []));
  }

  // The downvote X Pro has under others' replies, for Premium accounts:
  // pressed, it asks why, in a menu. Answers with its choices.
  const downButton = (art) => button(art, 'downvote') || button(art, 'undoDownvote');
  async function openDownvote(id, mapping, hint) {
    const r = await reveal(id, mapping, hint);
    const btn = r && button(r.art, 'downvote');
    if (!btn) {
      if (r) r.restore();
      return { ok: false, reason: 'nobutton' };
    }
    btn.click();
    const reasons = () => Array.from(document.querySelectorAll('[role="menuitem"][data-testid^="downvote"], [role="menu"] [data-testid^="downvote"]'));
    const got = await waitFor(() => (reasons().length ? reasons() : null), 2500);
    const close = async () => {
      await closeMenu(btn);
      r.restore();
    };
    if (!got) {
      await close();
      return { ok: false, reason: 'nomenu' };
    }
    return { ok: true, items: got.map((m) => ({ id: m.getAttribute('data-testid'), text: (m.textContent || '').trim() })), close, pick: async (tid) => {
      const m = reasons().find((x) => x.getAttribute('data-testid') === tid);
      if (!m) {
        await close();
        return { ok: false, reason: 'nobutton' };
      }
      m.click();
      const dialog = tid === 'downvoteReportPost' && (await waitFor(dialogOpen, 2500));
      const done = dialog || (await waitFor(() => {
        const a = findArticle(id, scopeOf(mapping) || null);
        return !a || button(a, 'undoDownvote');
      }, 3000));
      r.restore();
      return { ok: !!done, dialog: !!dialog };
    } };
  }
  async function undoDownvote(id, mapping, hint) {
    const r = await reveal(id, mapping, hint);
    const btn = r && button(r.art, 'undoDownvote');
    if (btn) btn.click();
    const done = btn && (await waitFor(() => {
      const a = findArticle(id, scopeOf(mapping) || null);
      return a && button(a, 'downvote');
    }, 3000));
    if (r) r.restore();
    return { ok: !!done, reason: btn ? '' : 'nobutton' };
  }

  // ---------- what an open profile offers ----------
  // Its tabs by how their links end (“Posts” may also hold All and
  // Highlights, in a menu), and the buttons X Pro shows for this person.
  function profileOffers(handle) {
    const h = String(handle).toLowerCase();
    const stack = profileStack(h);
    const tabs = stack ? Array.from(stack.querySelectorAll('[role="tab"]')) : [];
    if (!tabs.length) return null;
    const ends = tabs.map((t) => ((hrefPath(t) || {}).pathname || '').toLowerCase()).filter((p) => p === '/' + h || p.startsWith('/' + h + '/')).map((p) => p.slice(h.length + 2));
    const labeled = (re, within) => !!Array.from(((within || stack).querySelectorAll('button, [role="button"]'))).find((b) => re.test(b.getAttribute('aria-label') || '') || re.test((b.textContent || '').trim()));
    const bio = bioBox(stack);
    return {
      tabs: ends,
      bell: labeled(/^Turn off post notifications$/) ? 'on' : labeled(/^Turn on post notifications$/) ? 'off' : '',
      message: !!stack.querySelector('[data-testid="sendDMFromProfile"]'),
      about: !!Array.from(stack.querySelectorAll('a[href]')).find((a) => ((hrefPath(a) || {}).pathname || '').toLowerCase() === '/' + h + '/about'),
      bio: !bio ? '' : labeled(TR_ASK, bio) ? 'ask' : labeled(TR_DONE, bio) ? 'done' : '',
    };
  }
  async function setBell(handle, want) {
    const find = (on) => {
      const stack = profileStack(String(handle).toLowerCase());
      return stack && Array.from(stack.querySelectorAll('button, [role="button"]')).find((b) => b.getAttribute('aria-label') === (on ? 'Turn off post notifications' : 'Turn on post notifications'));
    };
    const btn = find(!want);
    if (!btn) return { ok: !!find(want), reason: 'nobutton' };
    btn.click();
    return { ok: !!(await waitFor(() => find(want), 4000)) };
  }
  // “About this account” opens over the profile; once X's answer is in
  // (`got()`), that one level closes again.
  async function readAbout(handle, got) {
    const h = String(handle).toLowerCase();
    const stack = profileStack(h);
    const wrap = stack && wrapOf(stack);
    const link = stack && Array.from(stack.querySelectorAll('a[href]')).find((a) => ((hrefPath(a) || {}).pathname || '').toLowerCase() === '/' + h + '/about');
    const id = wrap && wrap.getAttribute('data-rfd-draggable-id');
    if (!link || !id) return { ok: false, reason: 'nobutton' };
    link.click();
    const ok = !!(await waitFor(got, 8000));
    // X Pro may keep the profile drawn under it: its own title says it is open.
    const over = () => !profileName(h) || Array.from((scopeOf({ id }) || document.createElement('i')).querySelectorAll('h1, h2, [role="heading"]')).some((x) => (x.textContent || '').trim() === 'About this account');
    if (await waitFor(over, 1500)) await popStack({ id }, 1);
    return { ok, reason: ok ? '' : 'silent' };
  }

  // The button X Pro puts under a conversation's replies for the ones X
  // holds back (“Show”, “Show more replies”): pressed once it is drawn.
  async function moreReplies(mapping, word) {
    if (!loadOlder(mapping)) return false;
    const find = () => {
      const scope = scopeOf(mapping);
      if (!scope) return null;
      return Array.from(scope.querySelectorAll('[data-testid="cellInnerDiv"] button, [data-testid="cellInnerDiv"] [role="button"]')).filter((b) => (b.textContent || '').trim() === word && !b.closest('[data-testid="tweet"]')).pop() || null;
    };
    const btn = await waitFor(find, 4000);
    if (!btn) return false;
    btn.click();
    return true;
  }

  function viewer() {
    const btn = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
    if (!btn) return null;
    const img = btn.querySelector('img');
    const box = btn.querySelector('[data-testid^="UserAvatar-Container-"]');
    const handle = box ? box.getAttribute('data-testid').replace('UserAvatar-Container-', '') : null;
    return { handle, avatar: img ? img.src : '' };
  }

  // ---------- actions ----------
  //
  // Sweeter never builds a request. Each action presses X Pro’s own control,
  // once, because the person clicked or pressed a key in Sweeter. X Pro then
  // sends exactly the request it would send for a click on its own page.
  // Test IDs verified in X Pro’s code and DOM (2026-09-28): like, unlike,
  // retweet, unretweet, reply, retweetConfirm, unretweetConfirm; the compose
  // button carries aria-label “Compose post”.

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // Synced to 1 display frame when visible, capped at 24 ms so an occluded
  // WKWebView (e.g. acting from a pop-out) never stalls on rAF throttling.
  const nextFrame = () =>
    new Promise((res) => {
      if (typeof requestAnimationFrame !== 'function' || (typeof document !== 'undefined' && document.hidden)) return setTimeout(res, 16);
      let done = false;
      const fin = () => {
        if (done) return;
        done = true;
        res();
      };
      requestAnimationFrame(fin);
      setTimeout(fin, 24);
    });

  async function waitFor(fn, ms) {
    const t0 = Date.now();
    let ticks = 0;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() - t0 > ms) return null;
      await (ticks++ < 4 ? nextFrame() : wait(50));
    }
  }

  function permalinkId(a) {
    const m = /\/status\/(\d+)(?:[/?#]|$)/.exec(a.getAttribute('href') || '');
    return m ? m[1] : null;
  }

  // The article whose own timestamp link points at this post. A quoted post
  // has no timestamp link of its own, so it can never be mistaken for it.
  // Inside `scope` when given; otherwise anywhere outside delegated columns.
  function findArticle(id, scope) {
    const root = scope || document;
    if (id) {
      try {
        const direct = root.querySelector('article[data-testid="tweet"] a[href$="/status/' + CSS.escape(id) + '"] time');
        if (direct) {
          const art = direct.closest('article[data-testid="tweet"]');
          if (art && art.querySelector('a[href*="/status/"] time') === direct && (scope || allowed(art))) return art;
        }
      } catch (e) {}
    }
    for (const art of root.querySelectorAll('article[data-testid="tweet"]')) {
      const time = art.querySelector('a[href*="/status/"] time');
      const a = time && time.closest('a');
      if (a && permalinkId(a) === id && (scope || allowed(art))) return art;
    }
    return null;
  }

  // X Pro renders only the posts near each column’s scroll position. If the
  // post is not in the DOM, scroll X Pro’s own column (hidden under Sweeter)
  // until it renders. `hint` is the post’s position in Sweeter’s column (0 to
  // 1): jump there first, then search outward.
  async function reveal(id, mapping, hint, still) {
    await listAway();
    return revealNow(id, mapping, hint, still);
  }
  // `still` (optional): false ends the search, and the column goes back.
  async function revealNow(id, mapping, hint, still) {
    const scope = scopeOf(mapping);
    if (scope === false) return null; // a delegated column: never press there
    const art = findArticle(id, scope);
    if (art) return { art, restore() {} };
    const els = scope ? [scope.querySelector('[data-testid="multi-column-layout-column-content"]') || scope] : domColumns().filter((c) => !isDelegated(c.wrap)).map((c) => c.el);
    for (const el of els) {
      const sc = findScroller(el);
      if (!sc) continue;
      const start = sc.scrollTop;
      const restore = () => {
        sc.scrollTop = start;
      };
      const step = Math.max(120, Math.round(sc.clientHeight * 0.8));
      const off = () => !!still && !still();
      const tried = new Set();
      const at = async (top, settleMs) => {
        if (off()) return null;
        const maxTop = Math.max(0, sc.scrollHeight - sc.clientHeight);
        const clamped = Math.max(0, Math.min(top, maxTop));
        const bucket = Math.round(clamped / 24);
        if (tried.has(bucket)) return null;
        sc.scrollTop = clamped;
        await nextFrame();
        if (off()) return null;
        const quick = findArticle(id, scope);
        if (quick) return quick;
        await wait(settleMs);
        if (off()) return null;
        const foundHere = findArticle(id, scope);
        if (!foundHere) tried.add(bucket);
        return foundHere;
      };
      let found = null;
      if (typeof hint === 'number' && isFinite(hint)) {
        // Recent top-of-feed posts: check scrollTop 0 first for an instant 1-frame hit.
        if (hint <= 0.08) found = await at(0, 35);
        if (!found) {
          const center = hint * sc.scrollHeight - sc.clientHeight / 2;
          found = await at(center, 35);
          let hitTop = center <= 0;
          let hitBot = center >= sc.scrollHeight - sc.clientHeight;
          for (let i = 1; !found && !off() && i <= 12 && (!hitTop || !hitBot); i++) {
            const down = center + i * step;
            const up = center - i * step;
            if (!hitBot) {
              found = await at(down, 35);
              if (down >= sc.scrollHeight - sc.clientHeight) hitBot = true;
            }
            if (!found && !hitTop) {
              found = await at(up, 35);
              if (up <= 0) hitTop = true;
            }
          }
        }
      }
      if (!found && !off()) {
        // Fallback scan clears the fast-pass cache and uses a full settle wait
        // so slices checked before X Pro finished rendering are never skipped.
        tried.clear();
        found = await at(0, 75);
        for (let pos = step, i = 0; !found && !off() && i < 40 && pos <= Math.max(0, sc.scrollHeight - sc.clientHeight) + step; pos += step, i++) {
          found = await at(pos, 75);
        }
      }
      if (found) return { art: found, restore, top: start };
      restore();
      if (off()) return null;
    }
    return null;
  }

  function button(art, testid) {
    return art.querySelector('[data-testid="' + testid + '"]');
  }

  async function setLiked(id, mapping, want, hint) {
    const r = await reveal(id, mapping, hint);
    if (!r) return { ok: false, reason: 'notfound' };
    const art = r.art;
    try {
      return await like(art, want, id);
    } finally {
      r.restore();
    }
  }

  // X Pro may redraw the post after the click, so confirm on a fresh lookup.
  function current(art, id) {
    return art.isConnected ? art : findArticle(id, wrapOf(art) && wrapOf(art).isConnected ? wrapOf(art) : null);
  }

  async function like(art, want, id) {
    const btn = button(art, want ? 'like' : 'unlike');
    if (!btn) return button(art, want ? 'unlike' : 'like') ? { ok: true, already: true } : { ok: false, reason: 'nobutton' };
    btn.click();
    const done = await waitFor(() => {
      const a = current(art, id);
      return a && button(a, want ? 'unlike' : 'like');
    }, 3000);
    return { ok: !!done };
  }

  // A vote in the post's poll (X Pro's card, module 153256, read
  // 2026-10-14): until the reader votes, or the poll ends, or on their own
  // post, cardPoll holds a radiogroup with a radio button per choice, in
  // order, each labelled with its choice. A press votes at once, and the
  // card turns to its results (a list).
  async function votePoll(id, mapping, index, label, hint) {
    const r = await reveal(id, mapping, hint);
    if (!r) return { ok: false, reason: 'notfound' };
    try {
      const art = r.art;
      const poll = art.querySelector('[data-testid="cardPoll"]');
      if (!poll) return { ok: false, reason: 'nopoll' };
      const group = poll.querySelector('[role="radiogroup"]');
      if (!group) return { ok: false, reason: 'closed' };
      const btn = Array.from(group.querySelectorAll('[role="radio"]'))[index - 1];
      if (!btn || norm(btn.textContent) !== norm(label)) return { ok: false, reason: 'nochoice' };
      if (btn.getAttribute('aria-disabled') === 'true' || btn.disabled) return { ok: false, reason: 'closed' };
      btn.click();
      const done = await waitFor(() => {
        const a = current(art, id);
        const p = a && a.querySelector('[data-testid="cardPoll"]');
        return p && !p.querySelector('[role="radiogroup"]') && p.querySelector('[role="list"]') ? true : null;
      }, 4000);
      return { ok: !!done };
    } finally {
      r.restore();
    }
  }

  async function setReposted(id, mapping, want, hint) {
    const r = await reveal(id, mapping, hint);
    if (!r) return { ok: false, reason: 'notfound' };
    try {
      return await repost(r.art, want, id);
    } finally {
      r.restore();
    }
  }

  async function repost(art, want, id) {
    const btn = button(art, want ? 'retweet' : 'unretweet');
    if (!btn) return button(art, want ? 'unretweet' : 'retweet') ? { ok: true, already: true } : { ok: false, reason: 'nobutton' };
    btn.click();
    const item = await waitFor(() => document.querySelector('[data-testid="' + (want ? 'retweetConfirm' : 'unretweetConfirm') + '"]'), 2500);
    if (!item) {
      await closeMenu(btn);
      return { ok: false, reason: 'nomenu' };
    }
    item.click();
    const done = await waitFor(() => {
      const a = current(art, id);
      return a && button(a, want ? 'unretweet' : 'retweet');
    }, 3000);
    return { ok: !!done };
  }

  // Closes a menu X Pro left open (Sweeter lets synthetic keys through).
  function dismiss() {
    const t = document.activeElement || document.body;
    t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  }

  function composerOpen() {
    return !!editor();
  }

  // X Pro downloads its composer, and then the text box in it, the first time
  // one opens. Just after launch, with every column loading too, that can take
  // more than a few seconds. Nothing is sent while Sweeter waits.
  const COMPOSER_MS = 15000;
  const dialogs = () => Array.from(document.querySelectorAll('[role="dialog"]'));
  const dialogClose = (d) => (d && d.querySelector('[data-testid="app-bar-close"]')) || null;
  // X Pro's composer, found even before its text box is there: the panel (new
  // posts) by its Done, a dialog (replies, quotes, edits) by what it holds.
  // Columns and other dialogs have a Done too. The path alone doesn't make a
  // dialog the composer's: it can stay at /compose/ after one closes.
  const onScreen = (b) => {
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight;
  };
  const panelDones = () => Array.from(document.querySelectorAll('[aria-label="Done"]')).filter((b) => !b.closest('[role="dialog"], [data-rfd-draggable-id]'));
  const panelDone = () => panelDones().find(onScreen) || null;
  // The same, once a panel that is sliding in or out has settled: Compose
  // toggles the panel, so whether one is open must be known first.
  async function panelUp() {
    if (panelDones().length && !panelDone()) await waitFor(() => panelDone() || !panelDones().length, 800);
    return panelDone();
  }
  function composerDialog() {
    const loading = /^\/compose\//.test(location.pathname) ? ', [role="progressbar"]' : '';
    return dialogs().find((d) => dialogClose(d) && d.querySelector('[data-testid="toolBar"], [data-testid^="tweetTextarea_"]' + loading)) || null;
  }
  // Set while a reply, a quote, or an edit is made with X Pro's compose panel
  // still open: what the panel holds is the person's. editor() then takes only
  // a dialog's text box, so nothing is typed into the panel, cleared, or
  // closed there. It lasts for that one post (closePanel, composeEnd).
  let aside = null;
  function composeEnd() {
    aside = null;
  }
  // Before a composer opens: one left open would catch the text meant for a
  // reply, a quote, or an edit, and a dialog would catch any post, now or when
  // its text box loads. false: a dialog stayed open; nothing may be typed.
  async function composerAway(kind) {
    aside = null;
    if (composerOpen() && (kind !== 'new' || editor().closest('[role="dialog"]'))) {
      await closePanel();
      await waitFor(() => !composerOpen(), 1500);
    }
    // A dialog can spend the first press on taking the focus (closePanel).
    for (let i = 0; i < 3 && composerDialog(); i++) {
      dialogClose(composerDialog()).click();
      await waitFor(() => !composerDialog(), 800);
    }
    if (composerDialog()) return false;
    // The panel is the right place for a new post, open or still loading.
    if (kind === 'new' && (composerOpen() || ((await panelUp()) && (await waitFor(composerOpen, COMPOSER_MS))))) return true;
    if (panelDone()) {
      panelDone().click();
      await waitFor(() => !panelDone(), 800);
    }
    // On screen or not: one sliding in could still load its text box.
    if (kind !== 'new' && panelDones().length) aside = {};
    return true;
  }
  // before: the dialogs that were up before the press, which stay.
  async function composerReady(before) {
    const t0 = Date.now();
    if (await waitFor(composerOpen, COMPOSER_MS)) return { ok: true, ms: Date.now() - t0 };
    // closePanel needs the text box, so what opened without one is closed here.
    const d = composerDialog() || dialogs().find((x) => !before.includes(x) && dialogClose(x));
    const close = d ? dialogClose(d) : aside ? null : panelDone();
    if (close) close.click();
    return { ok: false, reason: 'noopen', step: close ? 'no text box' : 'no panel' };
  }
  // X Pro's compose panel opened and closed again, empty, so X Pro has its
  // composer before the first post needs it (app.js warmComposer). Never
  // lifted: X Pro stays hidden, so its text box can't take the keys. One
  // that is open or on its way already, or any dialog, is left alone, and
  // Done only hides the panel, so what it may hold stays. wanted(): someone
  // needs X Pro now, so the rest of the wait is theirs.
  async function warmComposer(wanted) {
    if (composerOpen() || dialogOpen() || panelDones().length) return { ok: false };
    const b = document.querySelector('[role="button"][aria-label="Compose post"], [data-testid="SideNav_NewTweet_Button"]');
    if (!b) return { ok: false };
    const t0 = Date.now();
    b.click();
    await waitFor(() => composerOpen() || wanted(), COMPOSER_MS);
    const r = { ok: composerOpen(), ms: Date.now() - t0 };
    const done = await waitFor(() => panelDones()[0], 1500);
    if (done) done.click();
    await waitFor(() => !composerOpen() && !panelDones().length, 2000);
    return r;
  }
  // keep: what it holds may be the person's, so it is not cleared.
  const STUCK = { ok: false, reason: 'stuck', keep: true };

  // Opens X Pro’s own composer: a reply, a quote, a new post, or an edit.
  async function openComposer(kind, id, mapping, hint) {
    given = false;
    if (kind === 'edit') return openEdit(id, mapping, hint);
    if (!(await composerAway(kind))) return STUCK;
    const before = dialogs();
    if (kind === 'new') {
      // The button toggles X Pro’s compose panel, so press it only when closed.
      if (!composerOpen()) {
        const b = document.querySelector('[role="button"][aria-label="Compose post"], [data-testid="SideNav_NewTweet_Button"]');
        if (!b) return { ok: false, reason: 'nobutton' };
        b.click();
      }
    } else {
      const r = await reveal(id, mapping, hint);
      if (!r) return { ok: false, reason: 'notfound' };
      const art = r.art;
      if (kind === 'reply') {
        const b = button(art, 'reply');
        if (!b) return { ok: false, reason: 'nobutton' };
        b.click();
      } else {
        const b = button(art, 'retweet') || button(art, 'unretweet');
        if (!b) return { ok: false, reason: 'nobutton' };
        b.click();
        const quote = await waitFor(
          () => Array.from(document.querySelectorAll('[role="menuitem"]')).find((m) => /quote/i.test(m.textContent || '')),
          2500,
        );
        if (!quote) {
          await closeMenu(b);
          return { ok: false, reason: 'nomenu' };
        }
        quote.click();
      }
    }
    return composerReady(before);
  }

  // An edit opens from the post's More menu: X Pro's item (testID edit,
  // module 714377) opens its composer at /compose/post with the post's
  // text, its media and quoted post kept, and an Update button. X Pro
  // offers it only while the post can still be edited.
  async function openEdit(id, mapping, hint) {
    if (!(await composerAway('edit'))) return STUCK;
    const before = dialogs();
    const open = await openPostMenu(id, mapping, hint, 'more');
    if (!open) return { ok: false, reason: 'notfound' };
    const item = menuItems(open.menu).find((m) => m.getAttribute('data-testid') === 'edit' || /^Edit( post)?$/.test((m.textContent || '').trim()));
    if (!item) {
      await closeMenu(open.btn);
      open.restore();
      return { ok: false, reason: 'noedit' };
    }
    item.click();
    try {
      const r = await composerReady(before);
      // The post's own text arrives a moment after the editor.
      if (r.ok) await waitFor(() => editor() && norm(editor().innerText), 1500);
      return r;
    } finally {
      open.restore();
    }
  }

  // ---------- Sweeter’s compose window, posted through X Pro ----------
  //
  // Verified in X Pro on 2026-09-28 without posting: the editor is a
  // Draft.js textbox (tweetTextarea_0); a paste event inserts text exactly
  // once (execCommand('insertText') doubled it); the Post button has no
  // test ID, reads “Post” (“Reply” in a reply), and drops aria-disabled
  // once there is text; the panel closes with its “Done” button.

  // Only X Pro’s compose drawer counts (drawerAnimatedDiv, verified
  // 2026-09-28). An open conversation adds its own inline reply editor
  // inside the column (inline_reply_offscreen, in a timeline cell); taking
  // that one made posting fail with “the composer didn’t take the text”.
  // The post Sweeter is filling. X Pro numbers a thread's boxes
  // tweetTextarea_0, _1, … (module 89438), and every helper here works on
  // this one; fillAndPost moves it and always puts it back to 0.
  let item = 0;
  function editor() {
    const all = Array.from(document.querySelectorAll('[data-testid="tweetTextarea_' + item + '"]')).filter((e) => !e.closest('[data-testid^="inline_reply"], [data-testid="cellInnerDiv"]') && !(aside && !e.closest('[role="dialog"]')));
    const drawer = all.filter((e) => e.closest('[data-testid="drawerAnimatedDiv"], [role="dialog"]'));
    const pool = drawer.length ? drawer : all;
    return pool.length ? pool[pool.length - 1] : null;
  }

  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();

  // Draft.js keeps its own block elements inside the editor. Select-all
  // and delete on an EMPTY editor deletes those too, and from then on the
  // editor takes no text at all (verified 2026-10-01: every post and reply
  // failed with “didn’t take the text”). So an empty editor is left alone,
  // and only the text itself is selected and deleted.
  function selectText(e) {
    const leaves = e.querySelectorAll('[data-text="true"]');
    if (!leaves.length) return false;
    const r = document.createRange();
    r.setStart(leaves[0], 0);
    const last = leaves[leaves.length - 1];
    r.setEnd(last, last.childNodes.length);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    return true;
  }
  function clearEditor() {
    const e = editor();
    if (!e || !norm(e.innerText)) return;
    e.focus();
    if (selectText(e)) document.execCommand('delete');
  }

  const POST_BTN_RE = /^\s*(Post|Reply|Post all|Reply all|Schedule|Update)\s*$/;
  function postButton(from) {
    let box = from;
    for (let i = 0; i < 40 && box; i++) {
      // Fast-path X Pro's standard tweet submit buttons within this composer's ancestor.
      const fast = box.querySelector('[data-testid="tweetButton"], [data-testid="tweetButtonInline"]');
      if (fast && POST_BTN_RE.test(fast.textContent || '')) return fast;
      // “Schedule” once a time is set, “Update” in an edit (module 327189).
      const b = Array.from(box.querySelectorAll('[role="button"], button')).find((x) => POST_BTN_RE.test(x.textContent || ''));
      if (b) return b;
      box = box.parentElement;
    }
    return null;
  }

  async function paste(text) {
    const e = await waitFor(editor, 3000);
    if (!e) return null;
    const ed = editor();
    ed.focus();
    // Text already there (a draft) is replaced by the paste itself.
    if (norm(ed.innerText)) selectText(ed);
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return waitFor(() => {
      const x = editor();
      return x && norm(x.innerText) === norm(text) ? x : null;
    }, 2500);
  }

  // The composer box: the nearest ancestor of the editor that also holds
  // X Pro’s toolbar and its file input (both verified test IDs).
  // In a thread only the active post has a toolbar (89438), and the last
  // one fades out after a new post is added: a box that also holds another
  // post's text box is the thread's, not this post's, so it doesn't count.
  function composerRoot() {
    let box = editor();
    for (let i = 0; i < 40 && box; i++) {
      if (box.querySelector('[data-testid="toolBar"]') && box.querySelector('input[data-testid="fileInput"]')) {
        const other = Array.from(box.querySelectorAll('[data-testid^="tweetTextarea_"]')).some((e) => /^tweetTextarea_\d+$/.test(e.dataset.testid) && e.dataset.testid !== 'tweetTextarea_' + item);
        return other ? null : box;
      }
      box = box.parentElement;
    }
    return null;
  }

  function postEnabled() {
    const b = postButton(editor());
    return b && b.getAttribute('aria-disabled') !== 'true' ? b : null;
  }

  // Attach files through X Pro’s own file input (it accepts JPEG, PNG, WebP,
  // GIF, MP4 and QuickTime, several at once). X Pro uploads them itself and
  // enables Post once they are ready.
  // The photos, videos, and GIFs X Pro has in the open post: each is a group
  // of its own in the post's attachments (seen 2026-12-28).
  function mediaCount() {
    const r = composerRoot();
    return r ? r.querySelectorAll('[data-testid="attachments"] [role="group"]').length : 0;
  }
  // What Sweeter put in X Pro's composer, taken out again after a failure:
  // the panel keeps its media and its labels when it closes, and the next
  // post would send them too (seen 2026-12-28). Only what came from Sweeter
  // (given), in that post.
  let given = false;
  async function takeBack() {
    if (!given) return;
    given = false;
    for (let i = 0; i < 100; i++) {
      const ed = editor();
      const box = ed && (screenOf(ed) || ed.closest('[data-testid="drawerAnimatedDiv"]') || document);
      const b = box && box.querySelector('[data-testid="attachments"] [aria-label="Remove media"]');
      if (!b) break;
      b.click();
      await waitFor(() => !b.isConnected, 500);
    }
    // A dialog's go with it: closing it discards the post (discardSheet).
    if (editor() && !screenOf(editor())) await switchLabels(LABELS.filter(labelShown).map((name) => [name, false]));
  }
  // X Pro's Captions tab tells a post's videos apart only by their names, so
  // two with one name are numbered.
  function videoNames(videos) {
    const names = videos.map((f) => f.name);
    return new Set(names).size === names.length ? names : names.map((n, i) => i + 1 + '-' + n);
  }
  async function attach(files) {
    if (!files || !files.length) return { ok: true };
    const names = videoNames(files.filter(isVideo));
    files = files.map((f) => {
      const name = isVideo(f) ? names.shift() : f.name;
      return name === f.name ? f : new File([f], name, { type: f.type, lastModified: f.lastModified });
    });
    const root = composerRoot();
    const input = root && root.querySelector('input[data-testid="fileInput"]');
    if (!input) return { ok: false, reason: 'nofileinput' };
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    given = true;
    // Uploads go together, so more of them take longer.
    const videos = files.filter((f) => /^video\//.test(f.type)).length;
    const limit = videos ? 120000 * videos : 45000 + 8000 * (files.length - 1);
    // X Pro takes all of them or, over a limit of its own, none, and says so
    // only in a toast.
    const all = () => mediaCount() >= files.length;
    const late = () => ({ ok: false, reason: all() ? 'upload' : 'mediacount' });
    // A later post of a thread: Post is already enabled by the posts before
    // it. X Pro draws a post's attachments area (testID attachments) only
    // once its media is in the post (while it prepares, a placeholder
    // without that ID), and keeps Post disabled while media is being added
    // or any video uploads (89438: _renderTweetAttachment, hasPendingMedia,
    // is_uploading). So: this post's media starts, then both settle.
    if (item > 0) {
      await waitFor(() => !postEnabled() || all(), 5000);
      // X Pro counts a video as uploading only once it has a progress
      // number, so the pair must hold a while (longer for a video) before
      // it counts: a brief true between steps is not ready.
      const done = await holds(() => all() && postEnabled(), videos ? 3000 : 1000, limit);
      return done ? { ok: true } : late();
    }
    const ready = await holds(() => all() && postEnabled(), files.length > 1 ? 400 : 0, limit);
    return ready ? { ok: true } : late();
  }

  // True once check() has held for `hold` ms in a row, within `limit` ms.
  async function holds(check, hold, limit) {
    const end = Date.now() + limit;
    let since = 0;
    while (Date.now() < end) {
      if (!check()) since = 0;
      else if (!since) since = Date.now();
      else if (Date.now() - since >= hold) return true;
      await wait(150);
    }
    return false;
  }

  // Who can reply: X Pro shows radio options under its “Everyone can reply”
  // button (verified labels: Everyone, Accounts you follow, Accounts you
  // follow and who they follow, Only accounts you mention, Verified accounts).
  async function setReplySetting(label) {
    if (!label || label === 'Everyone') return { ok: true };
    const root = composerRoot();
    const open = root && Array.from(root.querySelectorAll('[role="button"], button')).find((b) => /can reply/i.test(b.textContent || '') && (b.textContent || '').length < 60);
    if (!open) return { ok: false, reason: 'noreply' };
    open.click();
    const option = await waitFor(() => Array.from(document.querySelectorAll('[role="radiogroup"] label')).find((l) => (l.textContent || '').trim() === label), 2500);
    if (!option) return { ok: false, reason: 'noreply' };
    option.click();
    await wait(250);
    // The chooser stays open after a choice; its button toggles it closed.
    if (document.querySelector('[role="radiogroup"]')) {
      const again = Array.from((composerRoot() || document).querySelectorAll('[role="button"], button')).find((b) => /can reply|follow|mention|verified/i.test(b.textContent || '') && (b.textContent || '').length < 80);
      if (again) again.click();
    }
    return { ok: true };
  }

  // A poll, through X Pro's own poll editor (module 89438): its poll
  // button (createPollButton), choice fields named Choice1 to Choice4
  // (maxLength 25; Choice3 and Choice4 appear with addPollChoice), and
  // three selects for its length (selectPollDays, selectPollHours,
  // selectPollMinutes; values are plain numbers). Setting the days changes
  // what the hours and minutes allow, so they are set in that order, and
  // every value is read back before Post.
  function setField(el, value, event) {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(value));
    el.dispatchEvent(new Event(event, { bubbles: true }));
  }
  async function setPoll(poll) {
    const choices = Sweeter.text.pollChoices(poll);
    const len = Sweeter.text.pollLength(poll);
    if (choices.length < 2 || choices.length > 4) return { ok: false, reason: 'nopoll' };
    // The box is found once, before the poll can change what it holds.
    const root = composerRoot();
    const btn = root && root.querySelector('[data-testid="createPollButton"]');
    if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true') return { ok: false, reason: 'nopoll' };
    btn.click();
    const field = (i) => root.querySelector('input[name="Choice' + i + '"]');
    if (!(await waitFor(() => field(1) && field(2), 2500))) return { ok: false, reason: 'nopoll' };
    for (let i = 3; i <= choices.length; i++) {
      if (field(i)) continue;
      const add = root.querySelector('[data-testid="addPollChoice"]');
      if (!add) return { ok: false, reason: 'nopoll' };
      add.click();
      if (!(await waitFor(() => field(i), 1500))) return { ok: false, reason: 'nopoll' };
    }
    choices.forEach((c, i) => setField(field(i + 1), c, 'input'));
    for (const [id, v] of [['selectPollDays', len.days], ['selectPollHours', len.hours], ['selectPollMinutes', len.minutes]]) {
      const sel = root.querySelector('select[data-testid="' + id + '"]');
      if (!sel || !Array.from(sel.options).some((o) => o.value === String(v))) return { ok: false, reason: 'nopoll' };
      setField(sel, v, 'change');
      await wait(60);
    }
    await wait(120);
    const sel = (id) => root.querySelector('select[data-testid="' + id + '"]');
    const took = choices.every((c, i) => field(i + 1) && field(i + 1).value === c) && sel('selectPollDays').value === String(len.days) && sel('selectPollHours').value === String(len.hours) && sel('selectPollMinutes').value === String(len.minutes);
    return took ? { ok: true } : { ok: false, reason: 'nopoll' };
  }

  // ---------- image descriptions ----------
  // X Pro's media editor (module 282378, at /compose/post/media): the
  // composer's altTextWrapper opens it on the first image's Alt text tab.
  // Its altTextInput (a textarea of up to 1,000 characters) is drawn anew
  // for each image, its arrows step through the post's media in order, and
  // Save (endEditingButton) keeps every description. A first visit can show
  // X's explainer, whose “Sure” (altTextEducationSheetPrimaryAction) only
  // closes it. The descriptions are in the files' order, as attached.
  const ALT_MAX = 1000;
  // Its images only: X Pro steps past a video there.
  const isVideo = (f) => /^video\//.test((f && f.type) || '');
  const altsOf = (files) => (files || []).filter((f) => !isVideo(f)).map((f) => (f && typeof f.__alt === 'string' ? f.__alt : ''));
  async function setAltTexts(alts) {
    const last = (alts || []).map((a) => !!(a && a.trim())).lastIndexOf(true);
    if (last < 0) return { ok: true };
    const label = () => {
      const r = composerRoot();
      const l = r && r.querySelector('[data-testid="altTextLabel"]');
      return l ? norm(l.textContent) : null;
    };
    const root = composerRoot();
    const open = root && root.querySelector('[data-testid="altTextWrapper"]');
    if (!open) return { ok: false, reason: 'noalt' };
    const before = label();
    open.click();
    const input = () => {
      const x = document.querySelector('[data-testid="altTextInput"]');
      return x && x.tagName !== 'TEXTAREA' ? x.querySelector('textarea') : x;
    };
    const save = () => document.querySelector('[data-testid="endEditingButton"]');
    if (!(await waitFor(() => input() && save(), 4000))) return { ok: false, reason: 'noalt' };
    const sure = document.querySelector('[data-testid="altTextEducationSheetPrimaryAction"]');
    if (sure) {
      sure.click();
      await wait(150);
    }
    // A failed step closes the editor with nothing kept.
    const fail = async () => {
      const d = save() && save().closest('[role="dialog"]');
      const x = d && d.querySelector('[data-testid="app-bar-close"], [data-testid="app-bar-back"]');
      if (x) x.click();
      await waitFor(() => !input(), 1500);
      return { ok: false, reason: 'noalt' };
    };
    // The next image: by its label, or, in another language, the button
    // just before Save (module 282378 draws previous, next, Save).
    const next = () => {
      const s = save();
      const named = s && (s.closest('[role="dialog"]') || document).querySelector('[aria-label="Next image"]');
      if (named) return named;
      let box = s;
      for (let i = 0; i < 4 && box; i++) {
        const bs = Array.from(box.querySelectorAll('[role="button"], button'));
        if (bs.length >= 3) return bs[bs.indexOf(s) - 1] || null;
        box = box.parentElement;
      }
      return null;
    };
    for (let i = 0; i <= last; i++) {
      if (i > 0) {
        const was = input();
        const n = next();
        if (!n || n.disabled || n.getAttribute('aria-disabled') === 'true') return fail();
        n.click();
        if (!(await waitFor(() => input() && input() !== was, 2000))) return fail();
      }
      const want = String(alts[i] || '').slice(0, ALT_MAX);
      if (!want.trim()) continue;
      setField(input(), want, 'input');
      await wait(60);
      if (input().value !== want) return fail();
    }
    const ready = await waitFor(() => {
      const b = save();
      return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' ? b : null;
    }, 3000);
    if (!ready) return fail();
    ready.click();
    const back = await waitFor(() => !input() && composerRoot() && label() !== before, 3000);
    return back ? { ok: true } : { ok: false, reason: 'noalt' };
  }

  // ---------- what a post carries besides its text and media ----------
  // Read in X Pro's code, 2026-12-23 (its composer, 327189 and 89438; its
  // media editor, 282378 and 495606; its screens 716383, 529746, and 946145).
  // X Pro's switches and checkboxes have no name in the page: each is found
  // by the words beside it, or by its place in X Pro's own fixed order, and
  // read back after it is pressed. Every step fails with nothing posted.
  const isOff = (b) => !b || b.disabled || b.getAttribute('aria-disabled') === 'true';
  const leaves = (root, test) => Array.from(root.querySelectorAll('span, div, a')).filter((e) => !e.children.length && test(norm(e.textContent)));
  const checks = (root) => Array.from(root.querySelectorAll('input[type="checkbox"]'));
  // The checkbox whose nearest words pass the test.
  const checkBy = (root, test) =>
    checks(root).find((c) => {
      let x = c.parentElement;
      while (x && x !== root && !norm(x.textContent)) x = x.parentElement;
      return x && test(norm(x.textContent));
    });
  async function tick(find, on) {
    const c = find();
    if (!c || (c.disabled && c.checked !== on)) return false;
    if (c.checked !== on) c.click();
    return !!(await waitFor(() => find() && find().checked === on, 1500));
  }
  const screenOf = (el) => (el && el.closest('[role="dialog"]')) || null;
  const doneIn = (root) => Array.from(root.querySelectorAll('[role="button"], button')).find((b) => /^(Done|Save)$/.test(norm(b.textContent)));
  // Presses a screen's Done (or, done false, its close), and waits for it to go.
  async function leaveScreen(root, done) {
    const b = done ? doneIn(root) : root.querySelector('[data-testid="app-bar-close"], [data-testid="app-bar-back"]') || doneIn(root);
    if (isOff(b)) return false;
    b.click();
    return !!(await waitFor(() => !root.isConnected || !doneIn(root), 3000)) && !!(await waitFor(composerRoot, 3000));
  }

  // “Made with AI” and “Paid partnership”: two switches on a screen of the
  // composer. Its Content disclosure button isn't pressed: X Pro's list of
  // its own screens lacks this one, so the press opens x.com in a browser
  // window (seen 2026-12-28). Its address shows it in X Pro. An account X
  // doesn't offer one to has no such switch. X Pro puts “Made with AI” on by
  // itself for a file that says so (one Sweeter hasn't changed), and shows
  // both in its composer: what is there already isn't set again.
  // On a new post (fresh) without it, a “Paid partnership” already there is
  // left over, and is switched off. “Made with AI” may be X Pro's own, and
  // stays. An edited post keeps what it has.
  const LABELS = ['Made with AI', 'Paid partnership'];
  function labelShown(name) {
    const root = composerRoot();
    return !!root && leaves(root, (t) => t === name).some((e) => {
      // Not the same words typed in the post, nor a quoted post's label.
      if (e.closest('[contenteditable="true"]')) return false;
      for (let p = e; p && p !== root && !p.contains(editor()); p = p.parentElement) if (p.querySelector('[data-testid="User-Name"]')) return false;
      return true;
    });
  }
  async function setLabels(m, files, fresh) {
    if (m.ai && files.some((f) => f.__ai && !f.__made)) await waitFor(() => labelShown('Made with AI'), 6000);
    const set = [];
    if (m.ai && !labelShown('Made with AI') && !(files.length && (await markAi(files.every(isVideo))))) set.push(['Made with AI', true]);
    const paid = labelShown('Paid partnership');
    if (m.paid ? !paid : fresh && paid) set.push(['Paid partnership', !!m.paid]);
    return switchLabels(set);
  }
  // The AI label is also a checkbox on the media editor's Content warning
  // tab (“Generated with AI”), a screen X Pro opens for a reply and a quote
  // too (495606).
  async function markAi(video) {
    const ed = await openMediaEditor('Content warning', 'nolabel', video);
    if (!ed.ok) return false;
    given = true;
    const box = () => checkBy(ed.scr(), (t) => /^(Generated|Made) with AI/.test(t));
    const ok = !!(await waitFor(box, 3000)) && (await tick(box, true));
    return (await ed.leave(ok, box)) && ok && !!(await waitFor(() => labelShown('Made with AI'), 2000));
  }
  // set: [name, on] for each switch to change.
  async function switchLabels(set) {
    if (!set.length) return { ok: true };
    given = true;
    const root = composerRoot();
    if (isOff(root && root.querySelector('[data-testid="contentDisclosureButton"]'))) return { ok: false, reason: 'nolabel' };
    const path = '/compose/post/content_disclosure';
    history.pushState(history.state, '', path);
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    const word = /^(Made with AI|Paid partnership)$/;
    const at = await waitFor(() => leaves(document, (t) => word.test(t)).find((e) => screenOf(e) && checks(screenOf(e)).length), 4000);
    if (!at) {
      if (location.pathname === path) history.back();
      return { ok: false, reason: 'nolabel' };
    }
    const scr = screenOf(at);
    let ok = true;
    for (const [name, on] of set) ok = (await tick(() => checkBy(scr, (t) => t.startsWith(name)), on)) && ok;
    return (await leaveScreen(scr, true)) && ok ? { ok: true } : { ok: false, reason: 'nolabel' };
  }

  // The media editor, opened on a tab (by the tab's label). X Pro opens it
  // from the images' ALT label, for the images, or from the videos' captions
  // label, for the videos; it steps through that kind only (seen 2026-12-28).
  async function openMediaEditor(tab, reason, video) {
    const b = await waitFor(() => {
      const root = composerRoot();
      return root && root.querySelector('[data-testid="' + (video ? 'addSubtitlesLabel' : 'altTextWrapper') + '"]');
    }, 3000);
    if (!b) return { ok: false, reason };
    b.click();
    const link = () => Array.from(document.querySelectorAll('[role="dialog"] [aria-label="' + tab + '"]')).pop();
    const t = await waitFor(link, 4000);
    if (!t) return { ok: false, reason };
    // X's explainer over a first visit's ALT tab: its button only closes it.
    const sure = document.querySelector('[data-testid="altTextEducationSheetPrimaryAction"]');
    if (sure) {
      sure.click();
      await wait(150);
    }
    // The videos' editor opens on Captions. A tab pressed there is a step of
    // its own to go back over (the images' tabs aren't; 495606), so its Done
    // and its back button only return to Captions, and one more leaves.
    const step = !!video && tab !== 'Captions';
    if (!video || step) link().click();
    // Looked up each time: it may be drawn anew.
    const scr = () => screenOf(link()) || document.createElement('div');
    // here(): the tab is still the one shown.
    const leave = async (done, here) => {
      if (!step) return leaveScreen(scr(), done);
      const b = done ? doneIn(scr()) : scr().querySelector('[data-testid="app-bar-back"], [data-testid="app-bar-close"]');
      if (isOff(b)) return false;
      b.click();
      if (!(await waitFor(() => !here(), 3000))) return false;
      return link() ? leaveScreen(scr(), false) : !!(await waitFor(composerRoot, 3000));
    };
    return { ok: true, scr, leave };
  }

  // A content warning, on every photo and video of the post: three
  // checkboxes (nudity, violence, sensitive, in that order) on the media
  // editor's Content warning tab, drawn anew for each one. Its Done keeps
  // them, but for videos it also trims the one shown to the first one's
  // length, so more than one video can't have a warning (app.js says so).
  const WARN_ORDER = ['adult_content', 'graphic_violence', 'other'];
  async function setWarnings(files, warn) {
    if (!files.length || !warn || !warn.length) return { ok: true };
    const videos = files.filter(isVideo).length;
    if (videos > 1) return { ok: false, reason: 'nowarn' };
    const r = await warnOn(files.length - videos, warn, false);
    return r.ok ? warnOn(videos, warn, true) : r;
  }
  async function warnOn(n, warn, video) {
    if (!n) return { ok: true };
    const ed = await openMediaEditor('Content warning', 'nowarn', video);
    if (!ed.ok) return ed;
    const three = () => {
      const g = Array.from(ed.scr().querySelectorAll('[role="group"]')).map(checks).find((c) => c.length === 3);
      return g || null;
    };
    const fail = async () => {
      await ed.leave(false, three);
      return { ok: false, reason: 'nowarn' };
    };
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        const was = three();
        const next = ed.scr().querySelector('[aria-label="Next image"], [aria-label="Next video"]');
        if (isOff(next) || !was) return fail();
        next.click();
        if (!(await waitFor(() => three() && three()[0] !== was[0], 2500)) && !(three() && three().every((c) => !c.checked))) return fail();
      }
      if (!(await waitFor(three, 3000))) return fail();
      for (let k = 0; k < 3; k++) if (!(await tick(() => (three() || [])[k], warn.includes(WARN_ORDER[k])))) return fail();
    }
    return (await ed.leave(true, three)) ? { ok: true } : { ok: false, reason: 'nowarn' };
  }

  // Each video's captions: an .srt file, through the media editor's Captions
  // tab, whose button becomes “Remove captions” once X has the file. X keeps
  // it at once, so the editor is left by its back button: Done would trim
  // a later video to the first one's length.
  async function setCaptions(videos) {
    const srts = videos.map((f) => (f.__srt instanceof File ? f.__srt : null));
    const last = srts.map(Boolean).lastIndexOf(true);
    if (last < 0) return { ok: true };
    const ed = await openMediaEditor('Captions', 'nocaptions', true);
    if (!ed.ok) return ed;
    const field = () => ed.scr().querySelector('input[type="file"]');
    const names = videoNames(videos);
    // Its title is the video's name, a colon, and what to do (495606).
    const shows = (name) => Array.from(ed.scr().querySelectorAll('*')).some((e) => !e.children.length && norm(e.textContent).startsWith(norm(name) + ': '));
    let ok = true;
    for (let i = 0; ok && i <= last; i++) {
      if (i > 0) {
        const next = ed.scr().querySelector('[aria-label="Next video"]');
        ok = !isOff(next);
        if (!ok) break;
        next.click();
        ok = !!(await waitFor(() => shows(names[i]), 3000));
        await wait(200);
      }
      if (!ok || !srts[i]) continue;
      const input = await waitFor(field, 3000);
      ok = !!input;
      if (!ok) break;
      const dt = new DataTransfer();
      dt.items.add(srts[i]);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      ok = !!(await waitFor(() => !field(), 20000));
    }
    return (await ed.leave(false)) && ok ? { ok: true } : { ok: false, reason: 'nocaptions' };
  }

  // The people tagged in the photos: X Pro's people search (searchPeople),
  // which empties once someone is chosen. A person X doesn't let you tag
  // can't be chosen there: the answer names them.
  async function setTags(tags) {
    if (!tags || !tags.length) return { ok: true };
    const b = await waitFor(() => composerRoot() && composerRoot().querySelector('[data-testid="tagPeopleLabel"]'), 3000);
    if (!b) return { ok: false, reason: 'notag' };
    b.click();
    const field = () => {
      const x = document.querySelector('[role="dialog"] [data-testid="searchPeople"]');
      return x && x.tagName !== 'INPUT' ? x.querySelector('input') : x;
    };
    if (!(await waitFor(field, 6000))) return { ok: false, reason: 'notag' };
    const scr = screenOf(field());
    for (const t of tags) {
      const h = '@' + t.handle.toLowerCase();
      setField(field(), t.handle, 'input');
      const row = await waitFor(() => leaves(scr, (x) => x.toLowerCase() === h)[0], 6000);
      if (row) row.click();
      if (!row || !(await waitFor(() => field() && !field().value, 2000))) {
        await leaveScreen(scr, false);
        return { ok: false, reason: 'notag', who: '@' + t.handle };
      }
    }
    return (await leaveScreen(scr, true)) ? { ok: true } : { ok: false, reason: 'notag' };
  }

  // Who a reply goes to: the line over it (“Replying to @a and 2 others”)
  // opens everyone in the conversation, each with a checkbox; the author's
  // can't be cleared. Someone X Pro doesn't list isn't told anyway.
  async function setRecipients(out) {
    if (!out || !out.length) return { ok: true };
    const e = editor();
    const box = e && (screenOf(e) || e.closest('[data-testid="drawerAnimatedDiv"]') || document);
    const line = box && Array.from(box.querySelectorAll('[role="button"]')).find((b) => /^Replying to\b/.test(norm(b.textContent)) && !b.closest('[data-testid="tweet"]'));
    if (!line) return { ok: false, reason: 'norecipients' };
    line.click();
    const cells = () => Array.from(document.querySelectorAll('[role="dialog"] [data-testid="UserCell"]')).filter((c) => checks(c).length);
    const cell = (h) => cells().find((c) => leaves(c, (t) => t.toLowerCase() === '@' + h.toLowerCase()).length);
    if (!(await waitFor(() => cells().length, 5000))) return { ok: false, reason: 'norecipients' };
    await waitFor(() => out.every(cell), 2500);
    const scr = screenOf(cells()[0]);
    let ok = true;
    for (const h of out) if (cell(h)) ok = (await tick(() => cell(h) && checks(cell(h))[0], false)) && ok;
    return (await leaveScreen(scr, true)) && ok ? { ok: true } : { ok: false, reason: 'norecipients' };
  }

  // Where a post goes: everyone, or one of the person's Communities, in the
  // menu of the composer's audience button. X Pro has the button only for a
  // person in a Community (or with subscribers).
  const audienceButton = () => {
    let x = editor();
    for (let i = 0; i < 40 && x; i++, x = x.parentElement) {
      const b = x.querySelector('[aria-label="Choose audience"]');
      if (b) return b;
    }
    return null;
  };
  // The menu's Communities: the items under “My Communities”.
  const communityItems = () => {
    const head = leaves(document, (t) => t === 'My Communities').pop();
    if (!head) return [];
    return Array.from(document.querySelectorAll('[role="menuitem"]'))
      .filter((m) => head.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING)
      .map((m) => ({ el: m, name: norm((leaves(m, (t) => t)[0] || m).textContent) }));
  };
  async function closeAudience(b) {
    if (!document.querySelector('[role="menuitem"]')) return;
    b.click();
    await waitFor(() => !document.querySelector('[role="menuitem"]'), 1000);
  }
  async function setCommunity(name) {
    if (!name) return { ok: true };
    const b = audienceButton();
    if (isOff(b)) return { ok: false, reason: 'nocommunity' };
    if (norm(b.textContent) === norm(name)) return { ok: true };
    b.click();
    const it = await waitFor(() => communityItems().find((c) => c.name === norm(name)), 5000);
    if (!it) {
      await closeAudience(b);
      return { ok: false, reason: 'nocommunity' };
    }
    it.el.click();
    return (await waitFor(() => audienceButton() && norm(audienceButton().textContent) === norm(name), 2500)) ? { ok: true } : { ok: false, reason: 'nocommunity' };
  }
  // The names, for Sweeter's own menu: the composer opens (when it isn't
  // open yet) under Sweeter, its menu is read, and both close again.
  async function readCommunities() {
    let opened = false;
    if (!editor()) {
      const b = document.querySelector('[role="button"][aria-label="Compose post"], [data-testid="SideNav_NewTweet_Button"]');
      if (!b) return { ok: false };
      b.click();
      opened = true;
      if (!(await waitFor(editor, 5000))) {
        await gifClose(true);
        return { ok: false };
      }
    }
    const b = await waitFor(audienceButton, 2500);
    let names = [];
    if (b) {
      b.click();
      await waitFor(() => communityItems().length, 4000);
      // The list grows as X answers.
      await wait(400);
      names = communityItems().map((c) => c.name);
      await closeAudience(b);
    }
    if (opened) await gifClose(true);
    return { ok: true, names: Array.from(new Set(names)) };
  }

  // The parts of one post, after its media and descriptions.
  async function carry(p, fresh) {
    const files = p.files || [];
    const c = await setCaptions(files.filter(isVideo));
    if (!c.ok) return c;
    const m = p.marks || {};
    const w = await setWarnings(p.gif ? [] : files, m.warn);
    if (!w.ok) return w;
    const t = await setTags(m.tags);
    return t.ok ? setLabels(m, files, fresh) : t;
  }

  // ---------- a scheduled post ----------
  // X Pro's schedule dialog (module 331158), opened by the active post's
  // scheduleOption: a date (Month, Day, and Year selects, and the hidden
  // date input its calendar button fills; module 217196), then a time
  // (Hour and Minute selects, and AM/PM in a 12-hour locale, and a hidden
  // time input where the browser has showPicker; module 620386). Its
  // Confirm (scheduledConfirmationPrimaryAction) is disabled while the
  // time is in the past, and goes back to the composer, whose button then
  // reads Schedule. The dialog's labels are in X Pro's language, so its
  // fields are found by kind and order. Every value is read back first.
  const pad2 = (n) => String(n).padStart(2, '0');
  async function setSchedule(when) {
    const root = composerRoot();
    const b = root && root.querySelector('[data-testid="scheduleOption"]');
    if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return { ok: false, reason: 'noschedule' };
    b.click();
    const confirm = () => document.querySelector('[data-testid="scheduledConfirmationPrimaryAction"]');
    const c0 = await waitFor(confirm, 4000);
    if (!c0) return { ok: false, reason: 'noschedule' };
    const dlg = c0.closest('[role="dialog"]') || document;
    // A failed step leaves the composer as it was: the dialog closes unconfirmed.
    const fail = async (reason) => {
      const x = dlg.querySelector('[data-testid="app-bar-close"]');
      if (x) x.click();
      await waitFor(() => !confirm(), 1500);
      return { ok: false, reason };
    };
    const sels = () => Array.from(dlg.querySelectorAll('select'));
    if (sels().length < 5) return fail('noschedule');
    const twelve = sels().length >= 6;
    const h12 = String(when.h % 12 || 12);
    const ampm = when.h < 12 ? 'am' : 'pm';
    const pick = async (i, v) => {
      const el = sels()[i];
      if (!el || !Array.from(el.options).some((o) => o.value === String(v))) return false;
      setField(el, v, 'change');
      await wait(80);
      return true;
    };
    // The date: all at once through the date input, or year, month, then
    // day (a month change clears a day the new month doesn't have).
    const dateIn = dlg.querySelector('input[type="date"]');
    if (dateIn) setField(dateIn, when.y + '-' + pad2(when.mo) + '-' + pad2(when.d), 'input');
    else if (!((await pick(2, when.y)) && (await pick(0, when.mo)) && (await pick(1, when.d)))) return fail('badtime');
    // The time: the hour before AM/PM, which moves it into the right half.
    const timeIn = dlg.querySelector('input[type="time"]');
    if (timeIn) setField(timeIn, pad2(when.h) + ':' + pad2(when.mi), 'input');
    else if (!((await pick(3, twelve ? h12 : when.h)) && (!twelve || (await pick(5, ampm))) && (await pick(4, when.mi)))) return fail('badtime');
    await wait(150);
    const s = sels();
    const took = s[0].value === String(when.mo) && s[1].value === String(when.d) && s[2].value === String(when.y) && s[3].value === (twelve ? h12 : String(when.h)) && s[4].value === String(when.mi) && (!twelve || s[5].value === ampm);
    const c = confirm();
    if (!took || !c || c.disabled || c.getAttribute('aria-disabled') === 'true') return fail('badtime');
    c.click();
    const back = await waitFor(() => !confirm() && editor() && /^\s*Schedule\s*$/.test((postButton(editor()) || {}).textContent || ''), 3000);
    return back ? { ok: true } : fail('noschedule');
  }

  // X Pro's own answer to a post (the recorder reads CreateTweet's
  // response): the new post's id, or X's error. Read, never sent.
  // A thread is one CreateTweet per post, in order, so every answer is
  // kept; a scheduled post or thread is one CreateScheduledTweet.
  let postResults = [];
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__sweeter !== 1 || (d.op !== 'CreateTweet' && d.op !== 'CreateNoteTweet' && d.op !== 'CreateScheduledTweet') || !d.body) return;
    postResults = postResults.slice(-49).concat([{ at: Date.now(), id: d.body.id || null, error: d.body.error || null, status: d.body.status || 0 }]);
  });
  // How many posts the last press of Post sends (a thread's length).
  let pendingPosts = 1;

  // Put text and media into X Pro’s open composer and press its Post (or
  // Reply) button once.
  // ---------- real bold and italic ----------
  // X Pro's composer has no Bold or Italic button, but its editor takes X's
  // own shortcuts: with a word selected, ⌘B and ⌘I style it, and X Pro
  // posts the editor's styles as richtext (verified 2026-10-06, nothing
  // posted). So each range is selected in the editor and the shortcut sent.
  // Ranges count UTF-16 units of the text; the editor holds one Draft block
  // per line, joined by one newline.
  function editorPoint(ed, at) {
    let pos = 0;
    const blocks = Array.from(ed.querySelectorAll('[data-block="true"]'));
    for (let bi = 0; bi < blocks.length; bi++) {
      for (const leaf of blocks[bi].querySelectorAll('[data-text="true"]')) {
        const node = leaf.firstChild && leaf.firstChild.nodeType === 3 ? leaf.firstChild : null;
        const len = node ? node.length : 0;
        if (at <= pos + len) return node ? { node, offset: at - pos } : { node: leaf, offset: 0 };
        pos += len;
      }
      if (bi < blocks.length - 1) pos += 1;
    }
    return null;
  }

  async function styleRange(s, e, key) {
    const ed = editor();
    const a = ed && editorPoint(ed, s);
    const b = ed && editorPoint(ed, e);
    if (!a || !b) return false;
    ed.focus();
    const r = document.createRange();
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
    await wait(80);
    const code = key === 'b' ? 66 : 73;
    ed.dispatchEvent(new KeyboardEvent('keydown', { key, code: 'Key' + key.toUpperCase(), keyCode: code, which: code, metaKey: true, bubbles: true, cancelable: true }));
    await wait(60);
    return true;
  }

  // Applies {bold, italic} ranges, then checks the text is unchanged and
  // that each style X Pro was asked for shows in the editor.
  async function applyStyles(text, styles) {
    const want = { b: styles.bold || [], i: styles.italic || [] };
    for (const [key, list] of Object.entries(want)) {
      for (const [s, e] of list) {
        if (!(await styleRange(s, e, key))) return { ok: false, reason: 'nostyle' };
      }
    }
    const ed = editor();
    if (!ed || norm(ed.innerText) !== norm(text)) return { ok: false, reason: 'mismatch' };
    const spans = Array.from(ed.querySelectorAll('span[data-offset-key][style]'));
    const has = (re) => spans.some((sp) => re.test(sp.getAttribute('style') || ''));
    if ((want.b.length && !has(/font-weight:\s*bold/)) || (want.i.length && !has(/font-style:\s*italic/))) return { ok: false, reason: 'nostyle' };
    window.getSelection().removeAllRanges();
    return { ok: true };
  }

  async function fillAndPost(text, opts) {
    const o = opts || {};
    await waitFor(editor, 3000);
    given = false;
    // Media left in X Pro's panel are someone's, and would go with this post.
    if (!o.edit && mediaCount()) return { ok: false, reason: 'heldmedia', keep: true };
    // Where and to whom first: a Community clears a time set before it.
    for (const step of [() => setCommunity(o.community), () => setRecipients(o.leaveOut)]) {
      const r = await step();
      if (!r.ok) return r;
    }
    const media = o.gif ? await attachGif(o.gif) : await attach(o.files);
    if (!media.ok) {
      clearEditor();
      return media;
    }
    const alt = await setAltTexts(altsOf(o.files));
    if (!alt.ok) {
      clearEditor();
      return alt;
    }
    const carried = await carry(o, !o.edit);
    if (!carried.ok) {
      clearEditor();
      return carried;
    }
    if (text && text.trim() && !(await paste(text))) {
      clearEditor();
      return { ok: false, reason: 'mismatch' };
    }
    // An edit to no text at all (a post that keeps its media).
    if (o.edit && !(text && text.trim())) {
      clearEditor();
      if (!(await waitFor(() => editor() && !norm(editor().innerText), 1500))) return { ok: false, reason: 'mismatch' };
    }
    if (o.styles && text && text.trim()) {
      const st = await applyStyles(text, o.styles);
      if (!st.ok) {
        clearEditor();
        return st;
      }
    }
    // A Community's members reply; X Pro has no other choice there.
    const rs = o.community ? { ok: true } : await setReplySetting(o.reply);
    if (!rs.ok) return rs;
    // After who can reply: X Pro's poll may change what the box holds.
    if (o.poll) {
      const pr = await setPoll(o.poll);
      if (!pr.ok) {
        clearEditor();
        return pr;
      }
    }
    // A thread: each next post comes from X Pro's Add post button, in the
    // toolbar of the post before it. A failure leaves X Pro's thread for the
    // caller to close (closePanel discards it); Sweeter keeps its own copy.
    const more = o.more || [];
    try {
      for (let i = 0; i < more.length; i++) {
        const r = await addPost(i + 1, more[i]);
        if (!r.ok) return r;
      }
      // A time covers the whole thread (X Pro sends it as one scheduled
      // post with thread_tweets; module 309505). It is set from the active
      // post, the only one with a toolbar.
      if (o.when) {
        const sr = await setSchedule(o.when);
        if (!sr.ok) return sr;
      }
    } finally {
      item = 0;
    }
    const btn = await waitFor(postEnabled, 4000);
    if (!btn) {
      clearEditor();
      return { ok: false, reason: 'disabled' };
    }
    // A test run stops here, with nothing sent.
    if (o.dryRun) return { ok: true, dry: true };
    const t0 = Date.now();
    pendingPosts = o.when ? 1 : 1 + more.length;
    btn.click();
    return o.edit ? edited(t0, o.lastEdit) : sent(t0, true, pendingPosts);
  }

  // After Update in an edit, only X's answer counts: X Pro's “Your edit
  // time expired” sheet (no cancel button; module 89438) closes the
  // composer with nothing sent. Its “This is your last edit” sheet is
  // confirmed only when Sweeter's window said so before Update (lastEdit);
  // otherwise it is cancelled, and Sweeter says so for the next Update.
  async function edited(t0, lastEdit) {
    const answer = () => postResults.find((r) => r.at >= t0);
    const sheet = () => document.querySelector('[data-testid="confirmationSheetDialog"]');
    let confirmed = false;
    const step = await waitFor(() => {
      if (answer()) return 'answer';
      if (altPrompt()) return 'alttext';
      const s = sheet();
      if (!s) return null;
      if (!s.querySelector('[data-testid="confirmationSheetCancel"]')) return 'expired';
      if (!lastEdit) return 'lastedit';
      const ok = s.querySelector('[data-testid="confirmationSheetConfirm"]');
      if (ok && !confirmed) {
        confirmed = true;
        ok.click();
      }
      return null;
    }, 45000);
    if (step === 'alttext') return { ok: false, reason: 'alttext' };
    if (step === 'expired' || step === 'lastedit') {
      const s = sheet();
      const b = s && s.querySelector(step === 'expired' ? '[data-testid="confirmationSheetConfirm"]' : '[data-testid="confirmationSheetCancel"]');
      if (b) b.click();
      await waitFor(() => !sheet(), 1500);
      return { ok: false, reason: step };
    }
    const res = answer();
    if (!res) {
      const t = document.querySelector('[data-testid="toast"]');
      return { ok: false, reason: 'unsent', detail: t ? norm(t.innerText).slice(0, 200) : '' };
    }
    if (!res.id) {
      const e = res.error || {};
      return { ok: false, reason: 'xerror', detail: (e.message || 'HTTP ' + res.status) + (e.code ? ' (code ' + e.code + ')' : '') };
    }
    await waitFor(() => !composerOpen(), 3000);
    closePanel();
    return { ok: true, id: res.id, ids: [res.id] };
  }

  // Post i of a thread (i ≥ 1), after post i-1 is filled and active. X Pro
  // (module 89438) puts “Add post” (testID addButton) in the active post's
  // toolbar, adds the new box after it as tweetTextarea_i, and makes it
  // active, so its own toolbar and file input take the media.
  async function addPost(i, p) {
    const root = composerRoot();
    const add = root && root.querySelector('[data-testid="addButton"]');
    if (!add || add.disabled || add.getAttribute('aria-disabled') === 'true') return { ok: false, reason: 'nothread' };
    add.click();
    item = i;
    if (!(await waitFor(() => editor() && composerRoot(), 3000))) return { ok: false, reason: 'nothread' };
    const media = p.gif ? await attachGif(p.gif) : await attach(p.files);
    if (!media.ok) return media;
    const alt = await setAltTexts(altsOf(p.files));
    if (!alt.ok) return alt;
    const carried = await carry(p);
    if (!carried.ok) return carried;
    if (p.text && p.text.trim() && !(await paste(p.text))) return { ok: false, reason: 'mismatch' };
    if (p.styles && p.text && p.text.trim()) {
      const st = await applyStyles(p.text, p.styles);
      if (!st.ok) return st;
    }
    if (p.poll) {
      const pr = await setPoll(p.poll);
      if (!pr.ok) return pr;
    }
    return { ok: true };
  }

  // X Pro's reminder to describe images, shown at Post when the person
  // turned it on in X's settings and an image has no description (module
  // 89438, _renderAltTextPrompt): a confirmation sheet (608923) whose
  // confirm, “Add description(s)”, opens X Pro's media editor on its alt
  // text tab; whose cancel, “Not this time”, posts anyway; and whose mask
  // (259528, testID "mask") goes back to the composer with nothing sent.
  function altPrompt() {
    const sheet = document.querySelector('[data-testid="confirmationSheetDialog"]');
    const ok = sheet && sheet.querySelector('[data-testid="confirmationSheetConfirm"]');
    return ok && /^\s*Add descriptions?\s*$/.test(ok.textContent || '') ? sheet : null;
  }

  // The person's answer, from Sweeter: 'post' (X Pro's “Not this time”),
  // 'add' (X Pro's media editor, which Sweeter then shows), or 'back'.
  async function answerAltPrompt(choice) {
    const sheet = altPrompt();
    if (!sheet) return { ok: false, reason: 'nosheet' };
    if (choice === 'post') {
      const no = sheet.querySelector('[data-testid="confirmationSheetCancel"]');
      if (!no) return { ok: false, reason: 'nosheet' };
      const t0 = Date.now();
      no.click();
      // The sheet closes as X Pro sends; it is never a new stop here.
      await waitFor(() => !altPrompt(), 2500);
      return sent(t0, false, pendingPosts);
    }
    if (choice === 'add') {
      sheet.querySelector('[data-testid="confirmationSheetConfirm"]').click();
      return { ok: !!(await waitFor(() => !altPrompt(), 2500)) };
    }
    let box = sheet.parentElement;
    while (box && !box.querySelector('[data-testid="mask"]')) box = box.parentElement;
    const mask = box && box.querySelector('[data-testid="mask"]');
    if (mask) mask.click();
    return { ok: !!(await waitFor(() => !altPrompt(), 2500)) };
  }

  // After a press of Post: X Pro's own answers name the new posts (or X's
  // error), or, if they never arrive, the composer closes or resets to
  // empty. X Pro's image description reminder stops it first. A thread of
  // n posts is n answers in order; X Pro sends nothing after a refusal
  // (module 309505), and the posts before it are already live.
  async function sent(t0, watchAlt, n) {
    const count = n || 1;
    const answers = () => postResults.filter((r) => r.at >= t0);
    const answer = () => {
      const a = answers();
      return a.find((r) => !r.id) || (a.length >= count ? a[count - 1] : null);
    };
    // An emptied first box means a single post went; a thread's first box
    // can be empty all along (a photo-only post), so a thread counts only
    // X Pro's composer closing.
    const closed = () => !composerOpen() || (count === 1 && norm(editor().innerText) === '' && !postEnabled());
    const stop = () => watchAlt !== false && altPrompt();
    const done = await waitFor(() => answer() || closed() || stop(), 45000 + 15000 * (count - 1));
    if (!answer() && stop()) return { ok: false, reason: 'alttext' };
    // X's answer decides. The composer emptying is ambiguous (a photo-only
    // post starts empty), so when it comes first the answers get a moment
    // more before the fallback counts it as sent.
    const res = answer() || (done ? await waitFor(answer, 8000 + 4000 * (count - 1)) : null);
    if (res && !res.id) {
      const e = res.error || {};
      const detail = (e.message || 'HTTP ' + res.status) + (e.code ? ' (code ' + e.code + ')' : '');
      const posted = answers().filter((r) => r.id).length;
      return posted ? { ok: false, reason: 'partial', posted, of: count, detail } : { ok: false, reason: 'xerror', detail };
    }
    if (res || done) {
      await waitFor(() => !composerOpen(), 3000);
      closePanel();
      const ids = answers().filter((r) => r.id).map((r) => r.id);
      return { ok: true, id: ids[0] || null, ids };
    }
    // No answer at all: what X Pro shows, if anything.
    const t = document.querySelector('[data-testid="toast"]');
    return { ok: false, reason: 'unsent', detail: t ? norm(t.innerText).slice(0, 200) : '' };
  }

  // Hand over to X Pro’s own composer with text and media already in place,
  // and optionally open one of its tools (GIF, poll, schedule and so on).
  const TOOLS = {
    gif: '[data-testid="gifSearchButton"]',
    poll: '[data-testid="createPollButton"]',
    schedule: '[data-testid="scheduleOption"]',
    location: '[data-testid="geoButton"]',
    grok: '[data-testid="grokImgGen"]',
    disclosure: '[data-testid="contentDisclosureButton"]',
  };

  // ---------- GIFs, through X Pro’s own GIF search ----------
  // Verified 2026-10-05: the composer’s gifSearchButton opens a dialog at
  // /i/foundmedia/search. Its <input data-testid=gifSearchSearchInput> takes
  // a typed query (GraphQL GifSearch); it opens on trending
  // (GifEnumerateCategory). Each result is a gifSearchGifImage div, its
  // aria-label the GIF’s text and its background the GIF on GIPHY; pressing
  // its button attaches the GIF to the composer, with no request, as
  // [data-testid=attachments] [role=group]. The recorder passes the results.
  const gifCache = new Map(); // query ('' is trending) -> items, newest last
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__sweeter !== 1 || (d.op !== 'GifSearch' && d.op !== 'GifEnumerateCategory') || !d.body || !Array.isArray(d.body.items)) return;
    const q = d.op === 'GifSearch' ? String((d.vars && d.vars.query) || '') : '';
    gifCache.delete(q);
    gifCache.set(q, d.body.items);
    if (gifCache.size > 30) gifCache.delete(gifCache.keys().next().value);
  });
  const gifInput = () => document.querySelector('[data-testid="gifSearchSearchInput"]');
  function gifType(q) {
    const i = gifInput();
    if (!i) return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, String(q || ''));
    i.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  // The compose panel’s own GIF button (not an inline reply’s), found
  // without its editor, which X Pro loads a moment later.
  function gifButton() {
    // The post being filled first (in a thread, the active one).
    const own = composerRoot();
    const mine = own && own.querySelector(TOOLS.gif);
    if (mine) return mine;
    const all = Array.from(document.querySelectorAll(TOOLS.gif)).filter((b) => !b.closest('[data-testid^="inline_reply"], [data-testid="cellInnerDiv"]'));
    const drawer = all.filter((b) => b.closest('[data-testid="drawerAnimatedDiv"], [role="dialog"]'));
    return (drawer.length ? drawer : all).pop() || null;
  }
  async function gifDialogClose() {
    const i = gifInput();
    const d = i && i.closest('[role="dialog"]');
    const c = d && d.querySelector('[data-testid="app-bar-close"]');
    if (!c) return;
    c.click();
    await waitFor(() => !gifInput(), 1500);
  }
  // One search in X Pro’s GIF picker for Sweeter’s: the picker opens (from
  // the compose panel, opened for it when closed), gets the query, and
  // closes again once X has answered, so no X Pro dialog, and no focus trap,
  // stays open under Sweeter. Never lifted: X Pro stays hidden, so it cannot
  // take the focus from Sweeter’s search field. `opened` says Sweeter opened
  // the panel (gifClose closes it).
  async function gifSearchOnce(q) {
    q = String(q || '').trim();
    if (gifCache.has(q)) return { ok: true, opened: false, items: gifCache.get(q) };
    let opened = false;
    // A step that fails closes what it opened, so nothing stays up.
    const fail = async (reason) => {
      await gifClose(opened);
      return { ok: false, reason, opened: false };
    };
    if (!gifButton()) {
      const b = document.querySelector('[role="button"][aria-label="Compose post"], [data-testid="SideNav_NewTweet_Button"]');
      if (!b) return { ok: false, reason: 'nobutton' };
      b.click();
      opened = true;
      if (!(await waitFor(gifButton, 5000))) return fail('nogif');
    }
    if (!gifInput()) {
      gifButton().click();
      if (!(await waitFor(gifInput, 4000))) return fail('nogif');
      await wait(120);
    }
    if (q) gifType(q);
    const items = await waitFor(() => gifCache.get(q), 8000);
    await gifDialogClose();
    return items ? { ok: true, opened, items } : { ok: false, reason: 'noanswer', opened };
  }
  // Closes X Pro’s GIF picker if it is open, and the compose panel when
  // Sweeter opened it and it still holds nothing (its Done button, found
  // whether or not the GIF button is there yet).
  async function gifClose(panelToo) {
    await gifDialogClose();
    if (!panelToo) return;
    const e = editor();
    const root = composerRoot();
    if ((e && norm(e.innerText)) || (root && root.querySelector('[data-testid="attachments"]'))) return;
    const done = document.querySelector('[aria-label="Done"]');
    if (done) done.click();
  }
  // A GIF the person picked in Sweeter, attached to the composer now open:
  // X Pro’s GIF search again, with the same query, and that GIF pressed.
  async function attachGif(gif) {
    if (!gif || !gif.id) return { ok: true };
    given = true;
    const b = await waitFor(gifButton, 4000);
    if (!b) return { ok: false, reason: 'nogif' };
    b.click();
    if (!(await waitFor(gifInput, 4000))) return { ok: false, reason: 'nogif' };
    if (gif.query) gifType(gif.query);
    const key = '/' + String(gif.id).replace(/^giphy_/, '') + '/';
    const cell = await waitFor(() => Array.from(document.querySelectorAll('[data-testid="gifSearchGifImage"]')).find((x) => {
      const img = x.querySelector('img');
      if (img && (img.src || '').includes(key)) return true;
      const bg = x.style && x.style.backgroundImage;
      return !!(bg && bg.includes(key));
    }), 8000);
    if (!cell) {
      await gifDialogClose();
      return { ok: false, reason: 'gifgone' };
    }
    (cell.closest('button, [role="button"]') || cell).click();
    const att = await waitFor(() => {
      const r = composerRoot();
      return r && r.querySelector('[data-testid="attachments"] [role="group"]');
    }, 5000);
    return att ? { ok: true } : { ok: false, reason: 'gifgone' };
  }

  async function prefill(text, files, tool, gif, styles, poll, more, when, o) {
    await waitFor(editor, 3000);
    const x = o || {};
    // What X Pro doesn't take is left for the person to set there; Sweeter says which.
    const missed = [];
    const need = (r) => r.ok || missed.push(r.reason);
    need(await setCommunity(x.community));
    need(await setRecipients(x.leaveOut));
    if (files && files.length && (await attach(files)).ok) await setAltTexts(altsOf(files));
    if (gif) await attachGif(gif);
    need(await carry({ files, gif, marks: x.marks }));
    let styled = null;
    if (text && text.trim() && (await paste(text)) && styles) styled = (await applyStyles(text, styles)).ok;
    // A poll written in Sweeter goes over filled in. If that fails, X Pro's
    // poll is left open (or opened) for the person to finish there.
    if (poll && !(await setPoll(poll)).ok && !document.querySelector('input[name="Choice1"]')) {
      const root = composerRoot();
      const b = root && root.querySelector(TOOLS.poll);
      if (b) b.click();
    }
    // A thread goes over post by post; the tool opens on the last one, the
    // post X Pro has active.
    let added = 0;
    try {
      for (let i = 0; i < (more || []).length; i++) {
        if (!(await addPost(i + 1, more[i])).ok) break;
        added++;
      }
      // A time set in Sweeter goes over set; if that fails, X Pro's own
      // schedule dialog opens for the person to finish.
      if (when && !(await setSchedule(when)).ok) tool = 'schedule';
      if (tool && TOOLS[tool]) {
        const root = composerRoot();
        const b = root && root.querySelector(TOOLS[tool]);
        if (b) b.click();
      }
    } finally {
      item = 0;
    }
    // It is the person's from here on.
    given = false;
    return { ok: true, styled, missed, posts: 1 + added, of: 1 + (more || []).length };
  }

  // The compose drawer closes with “Done”; a reply or quote opens X Pro’s
  // Reply dialog, which closes with its own Close button (the first click
  // can go to the dialog’s focus handling, so it is pressed until it goes).
  // discard: only after Sweeter's own fill failed, when what X Pro holds is
  // Sweeter's copy. Anything else (a panel the person left open) is never
  // discarded here.
  async function closePanel(discard) {
    const was = aside;
    try {
      await shutPanel(discard);
    } finally {
      // Not when the next post has begun meanwhile.
      if (aside === was) aside = null;
    }
  }
  async function shutPanel(discard) {
    if (!editor()) return;
    if (discard === true) await takeBack();
    const done = !aside && document.querySelector('[aria-label="Done"]');
    if (done) {
      done.click();
      return discard === true ? discardSheet() : undefined;
    }
    for (let i = 0; i < 3 && editor(); i++) {
      const c = document.querySelector('[role="dialog"] [data-testid="app-bar-close"]');
      if (!c) return;
      c.click();
      await waitFor(() => !editor() || (discard === true && discardButton()), 800);
      if (discard === true && discardButton()) return discardSheet();
    }
  }
  // Closing a composer that still holds something (a thread, media) asks
  // “Discard post?” or “Discard thread?” (89438, _renderDiscardConfirmation).
  // Sweeter keeps the person's own copy, so X Pro's is discarded, never
  // saved as an X draft. Discard is the sheet's confirm or its cancel,
  // depending on the case, so it is found by its label.
  function discardButton() {
    return Array.from(document.querySelectorAll('[data-testid="confirmationSheetDialog"] [data-testid^="confirmationSheet"]')).find((x) => /^\s*Discard\s*$/.test(x.textContent || '')) || null;
  }
  async function discardSheet() {
    const b = await waitFor(discardButton, 1200);
    if (b) b.click();
  }

  // ---------- conversations ----------
  //
  // Verified 2026-09-28: clicking a post (or the quoted-post card, a
  // div[role=link] holding a User-Name) makes X Pro load TweetDetail and show
  // the conversation as a “stack” in the same column, closed by the button
  // with test ID “action-icon_Close stack”.
  //
  // `o.still()` says whether Sweeter still shows the conversation. Finding
  // the post can take seconds (X Pro’s column may need scrolling), and a
  // stack pressed after Sweeter closed its view would stay open: X Pro then
  // stops refreshing the column under it. The column’s scroll stays where
  // the search left it, as after a press: a newer open may be using it.

  async function openDetail(o) {
    const gone = () => !!o.still && !o.still();
    if (o.parentId) {
      const r = await reveal(o.parentId, o.mapping, o.hint, o.still);
      if (!r) return { ok: false, reason: 'notfound' };
      // The quote card is a div[role=link] holding the quoted author’s
      // User-Name. It often has no link to the quoted post (only photos
      // carry one, or none at all; verified), so match in order: a link to
      // the post, the author’s handle, or the only card.
      const cards = Array.from(r.art.querySelectorAll('div[role="link"]')).filter((d) => d.querySelector('[data-testid="User-Name"]'));
      const byHandle = (d) => o.handle && (d.querySelector('[data-testid="User-Name"]').textContent || '').toLowerCase().includes('@' + o.handle.toLowerCase());
      const card = cards.find((d) => o.id && d.querySelector('a[href*="/status/' + o.id + '"]')) || cards.find(byHandle) || (cards.length === 1 ? cards[0] : null);
      if (!card) return { ok: false, reason: 'nobutton' };
      if (gone()) return { ok: false, reason: 'closed' };
      card.click();
      return { ok: true };
    }
    const r = await reveal(o.id, o.mapping, o.hint, o.still);
    if (!r) return { ok: false, reason: 'notfound' };
    const time = r.art.querySelector('a[href*="/status/' + o.id + '"] time');
    const link = time && time.closest('a');
    if (!link) return { ok: false, reason: 'nobutton' };
    if (gone()) return { ok: false, reason: 'closed' };
    link.click();
    return { ok: true };
  }

  // X Pro’s timeline posts have no bookmark button (verified 2026-09-28:
  // reply, repost, like, views, share; the share menu offers only
  // “Bookmark to Folder”). The opened post of a conversation does have X’s
  // bookmark button, so open the conversation in the column, press it,
  // confirm it flipped, and close the conversation again.
  function focalArticle(id, scope) {
    return Array.from((scope || document).querySelectorAll('article')).find((a) => a.querySelector('a[href*="/status/' + id + '"]') && a.querySelector('[data-testid="bookmark"], [data-testid="removeBookmark"]') && (scope || allowed(a))) || null;
  }

  // `o.levels`: how many levels X Pro has open here for what Sweeter shows
  // over the column; `o.focal`: the top one is this post's own.
  async function setBookmarked(id, mapping, want, hint, o = {}) {
    const scope = scopeOf(mapping);
    if (scope === false) return { ok: false, reason: 'delegated' };
    const here = () => focalArticle(id, scope && scope.isConnected ? scope : scopeOf(mapping) || null);
    const stack = () => stackState(scopeOf(mapping) || null);
    // What the column has open already stays, so all of it is drawn before
    // anything opens over it. If it never is, nothing is pressed.
    const deep = () => ['', 'close', 'back'].indexOf(stack()) >= Math.min(o.levels || 0, 2);
    if (scope && !(await waitFor(deep, 4000))) return { ok: false, reason: 'behind' };
    const under = stack();
    let art = o.focal ? await waitFor(here, 5000) : here();
    const opened = !art && !o.focal;
    if (opened) {
      const r = await openDetail({ id, mapping, hint });
      if (!r.ok) return r;
      art = await waitFor(here, 5000);
    }
    try {
      if (!art) return { ok: false, reason: 'nobutton' };
      const btn = button(art, want ? 'bookmark' : 'removeBookmark');
      if (!btn) return button(art, want ? 'removeBookmark' : 'bookmark') ? { ok: true, already: true } : { ok: false, reason: 'nobutton' };
      btn.click();
      const done = await waitFor(() => {
        const a = here();
        return a && button(a, want ? 'removeBookmark' : 'bookmark');
      }, 3000);
      return { ok: !!done };
    } finally {
      // Closed before the answer, so what presses in this column next (Add to
      // Folder) finds its posts, not a conversation on its way out. Over what
      // the reader has open, only the opened post itself says that X Pro
      // opened it: without that, nothing closes. A level too many goes with
      // the rest; one too few takes away what the reader is in.
      if (opened && !under) {
        if (scope) await waitFor(stack, 1500);
        closeDetail(mapping);
        await waitFor(() => !stack(), 1500);
      } else if (opened && art && (await waitFor(() => stack() === 'back', 1500))) await popStack(mapping, 1);
    }
  }

  // ---------- articles ----------
  // Only a conversation carries an X Article's text (TweetDetail asks for
  // content_state; timelines carry the title, preview and cover), so the
  // reader opens the post's conversation in its column, lets X Pro load
  // it, and closes that one level again: whatever the column showed below
  // it (a conversation, a profile) stays. `o.ready` says when the store has
  // the body; the recorder hands it over on the way.
  // Only a level seen open is closed, in the column that shows it: the
  // opened post (with X's bookmark button, which only an opened post has)
  // names it. The body can arrive before X Pro draws the stack, so that is
  // waited for too; a stack never seen is left alone rather than guessed.
  async function loadArticle(o) {
    const scope = scopeOf(o.mapping);
    const here = () => focalArticle(o.id, scope && scope.isConnected ? scope : scopeOf(o.mapping) || null);
    const r = await openDetail(o);
    if (!r.ok) return r;
    let shown = await waitFor(here, 6000);
    try {
      if (!(await waitFor(o.ready, 10000))) return { ok: false, reason: 'nobody' };
      // The posts the article embeds: X Pro asks for them as it draws the
      // article (TweetResultsByRestIds), so the stack stays a little longer.
      if (o.settled) await waitFor(o.settled, 4000);
      return { ok: true };
    } finally {
      shown = here() || (shown && shown.isConnected ? shown : null);
      const w = wrapOf(shown);
      const b = w && stackButton(w);
      if (b) {
        b.click();
        await waitFor(() => stackButton(wrapOf(shown) || w) !== b || !shown.isConnected, 1500);
      }
    }
  }

  // ---------- profiles ----------
  // Clicking a person in X Pro opens their profile as a stack in that
  // column (verified 2026-09-28): UserByScreenName, then their posts. The
  // stack holds X’s own buttons: “{userId}-follow” or “-unfollow”,
  // “userActions” (the More menu), and the Posts, Replies and Media tabs.

  function hrefHandle(a) {
    const m = /^(?:https:\/\/(?:x|twitter)\.com)?\/([A-Za-z0-9_]{1,15})\/?$/.exec(a.getAttribute('href') || '');
    return m ? m[1].toLowerCase() : null;
  }

  // A link X Pro opens a person by. Those in a dialog (its list of tagged
  // people) only close it (seen 2026-12-23).
  const opens = (a, h) => hrefHandle(a) === h && allowed(a) && !a.closest('[role="dialog"]');

  // Whether X Pro shows this person, or a link to them, anywhere now:
  // without one, openProfile has no way in.
  function linksTo(handle) {
    const h = String(handle).toLowerCase();
    return !!profileName(h) || Array.from(document.querySelectorAll('a[href]')).some((a) => opens(a, h));
  }

  // The person’s name block in an open profile stack, and the stack itself
  // (the nearest ancestor holding a Close stack button).
  // Exact handle match (a name can contain “@other”; one handle can be the
  // start of another), and never inside a delegated column. The handle is a
  // text of its own, the last one that looks like one: “Follows you” comes
  // right after it, with no space (seen 2026-12-23).
  function profileName(h) {
    const at = '@' + String(h).toLowerCase();
    const said = (n) => (leaves(n, (t) => /^@\w{1,15}$/.test(t)).pop() || { textContent: '' }).textContent.trim().toLowerCase();
    return Array.from(document.querySelectorAll('[data-testid="UserName"]')).find((n) => said(n) === at && allowed(n)) || null;
  }

  function profileStack(h) {
    let box = profileName(h);
    for (let i = 0; i < 30 && box; i++) {
      if (box.querySelector && stackState(box)) return box; // “Go back” with levels below it
      box = box.parentElement;
    }
    return null;
  }

  // X Pro's own “Followed by Amy, Bob, and 3 others you follow” on an open
  // profile: its words and small pictures. null until it is drawn, or when
  // the reader follows nobody who follows them.
  function knownFollowers(handle) {
    const h = String(handle).toLowerCase();
    const stack = profileStack(h);
    const link = stack && Array.from(stack.querySelectorAll('a[href$="/followers_you_follow"]')).find((a) => ((hrefPath(a) || {}).pathname || '').toLowerCase() === '/' + h + '/followers_you_follow');
    const text = link ? (link.textContent || '').replace(/\s+/g, ' ').trim() : '';
    if (!text) return null;
    return { text, pics: Array.from(link.querySelectorAll('img')).map((i) => i.src).filter((s) => /^https:\/\/pbs\.twimg\.com\//.test(s)).slice(0, 3) };
  }

  // Which stack button a column shows: “back” while deeper than one level,
  // “close” at one, nothing with no stack.
  function stackState(w) {
    if (!w) return '';
    if (w.querySelector('[data-testid="action-icon_Go back in stack"]')) return 'back';
    return w.querySelector('[data-testid="action-icon_Close stack"]') ? 'close' : '';
  }

  // `o.still()` says whether Sweeter’s sheet still wants this profile (see
  // openDetail). The answer says whether X Pro `pushed` a stack level, and
  // in which column (`col`): the caller closes it, even when X Pro is too
  // slow to draw the person in time.
  async function openProfile(o) {
    await listAway();
    if (o.still && !o.still()) return { ok: false, reason: 'closed' };
    const h = String(o.handle).toLowerCase();
    if (profileName(h)) return { ok: true, already: true };
    const scope = scopeOf(o.mapping);
    if (scope === false) return { ok: false, reason: 'delegated' };
    const pick = (root) => {
      const links = Array.from(root.querySelectorAll('a[href]')).filter((a) => opens(a, h));
      return links.find((a) => a.closest('[data-testid="Tweet-User-Avatar"]')) || links[0] || null;
    };
    // Prefer an already-rendered link (0 ms, no scroll-search) before scrolling
    // X Pro to reveal o.postId; keep column locality when a scope is known.
    let link = scope ? pick(scope) : pick(document);
    let shown = null;
    if (!link && o.postId) {
      shown = await reveal(o.postId, o.mapping, o.hint, o.still);
      if (shown) {
        link = pick(shown.art);
        if (!link) shown.restore();
      }
    }
    if (!link && scope && (!o.still || o.still())) link = pick(document);
    if (!link) return { ok: false, reason: o.still && !o.still() ? 'closed' : 'notfound' };
    // Its column’s scroll stays as the search left it (see openDetail).
    if (o.still && !o.still()) {
      if (shown) shown.restore();
      return { ok: false, reason: 'closed' };
    }
    const w = wrapOf(link);
    const col = w ? w.getAttribute('data-rfd-draggable-id') : null;
    const before = stackState(w);
    link.click();
    if (await waitFor(() => profileName(h), 6000)) return { ok: true, pushed: true, col };
    return { ok: false, reason: 'noprofile', pushed: !!col && stackState(columnWrap(col)) !== before, col };
  }

  // `levels`: the profiles Sweeter pushed; with a conversation below them,
  // only those come off.
  function closeProfile(h, mapping, keepBelow, levels) {
    if (mapping && mapping.id && columnWrap(mapping.id) && stackButton(columnWrap(mapping.id))) {
      return popStack(mapping, keepBelow ? levels || 1 : true);
    }
    const stack = profileStack(String(h).toLowerCase());
    const b = stack && stack.querySelector('[data-testid="action-icon_Close stack"]');
    if (b) {
      pressClose(b);
      return true;
    }
    return closeDetail(mapping);
  }

  // The reader's own Following list, for @handle suggestions: their name in
  // a post opens their profile over that column, its Following link opens
  // the list over that (both seen 2026-12-22, and no column is added), and
  // scrolling it loads 50 people at a time. Then both close again. X Pro
  // links to the reader's profile only where a post names them, so there
  // may be no way in; `o.near`, posts that name the reader, { id, mapping,
  // hint }, are scrolled to when none is drawn. X Pro keeps what it loaded: opened again, the list
  // shows that part at once, without asking X. `o.got()` is what has come so far, { pages, end };
  // `o.still()` turns false when the reader is back, and the list closes.
  // What needs that column (reveal, openProfile) ends it and waits.
  let reading = null;
  let wanted = false;
  async function listAway() {
    wanted = true;
    if (reading) await reading;
  }
  function readFollowing(o) {
    if (reading) return Promise.resolve({ ok: false, reason: 'busy' });
    wanted = false;
    const still = o.still;
    const p = followingPages(Object.assign({}, o, { still: () => !wanted && still() })).catch(() => ({ ok: false, reason: 'error' }));
    reading = p;
    return p.finally(() => {
      reading = null;
    });
  }
  async function followingPages(o) {
    const h = String(o.handle).toLowerCase();
    if (viewerHandle() !== h) return { ok: false, reason: 'notfound' };
    const way = (root) => Array.from(root.querySelectorAll('a[href]')).find((a) => hrefHandle(a) === h && wrapOf(a) && allowed(a) && !stackState(wrapOf(a)));
    let link = way(document);
    let from = null; // where the column was, if it was searched
    for (const n of link ? [] : o.near || []) {
      const r = o.still() ? await revealNow(n.id, n.mapping, n.hint, o.still) : null;
      link = r && way(r.art);
      if (link && r.top != null) from = r;
      if (link) break;
      if (r) r.restore();
    }
    if (!o.still()) {
      if (from) from.restore();
      return { ok: false, reason: 'closed' };
    }
    if (!link) return { ok: false, reason: 'notfound' };
    const id = wrapOf(link).getAttribute('data-rfd-draggable-id');
    const col = () => columnWrap(id);
    // null once the reader is back, or after ms.
    const soon = async (fn, ms) => (await waitFor(() => !o.still() || fn(), ms)) && o.still();
    const list = () => col() && Array.from(col().querySelectorAll('a[href]')).find((a) => new RegExp('^(?:https://(?:x|twitter)\\.com)?/' + h + '/following/?$', 'i').test(a.getAttribute('href') || ''));
    link.click();
    try {
      if (!(await soon(list, 8000))) return { ok: false, reason: o.still() ? 'noprofile' : 'closed' };
      list().click();
      const cell = () => col() && col().querySelector('[data-testid="UserCell"]');
      if (!(await soon(cell, 8000))) return { ok: false, reason: o.still() ? 'nolist' : 'closed' };
      let misses = 0;
      for (let i = 0; !o.got().end && o.got().pages < o.max && misses < 2 && i < 3 * o.max; i++) {
        // A moment for X Pro to draw what came, and to go easy on X.
        await soon(() => false, 300);
        const n = o.got().pages;
        const sc = cell() && findScroller(cell());
        const was = sc ? sc.scrollHeight : 0;
        const longer = () => sc && sc.isConnected && sc.scrollHeight > was + 5;
        if (sc) {
          if (misses) sc.scrollTop = Math.max(0, sc.scrollHeight - 3 * sc.clientHeight);
          if (misses) await wait(120);
          sc.scrollTop = sc.scrollHeight;
        }
        if (await soon(() => o.got().pages > n || longer(), 2500)) misses = 0;
        else if (!o.still()) return { ok: false, reason: 'closed' };
        else misses++;
      }
      // capped: there is more, for another time.
      return { ok: true, capped: !o.got().end && misses < 2 };
    } finally {
      // X Pro may still be drawing the level just asked for.
      await waitFor(() => stackState(col()), 2500);
      await popStack({ id }, true);
      await wait(150);
      if (stackState(col())) await popStack({ id }, true);
      // X Pro may have drawn the column anew: its scroller of now.
      const sc = from && col() && findScroller(col().querySelector('[data-testid="multi-column-layout-column-content"]') || col());
      if (sc && !stackState(col())) sc.scrollTop = from.top;
    }
  }

  // Follow or unfollow with X Pro’s own button; X asks to confirm an
  // unfollow, and the reader already did in Sweeter.
  async function setFollowing(userId, want) {
    const sel = (s) => Array.from(document.querySelectorAll('[data-testid="' + userId + '-' + s + '"]')).find(allowed) || null;
    const btn = sel(want ? 'follow' : 'unfollow');
    if (!btn) return sel(want ? 'unfollow' : 'follow') ? { ok: true, already: true } : { ok: false, reason: 'nobutton' };
    btn.click();
    if (!want) {
      const c = await waitFor(() => document.querySelector('[data-testid="confirmationSheetConfirm"]'), 2500);
      if (c) c.click();
    }
    // A protected account answers with a pending request instead.
    const done = await waitFor(() => sel(want ? 'unfollow' : 'follow') || (want && sel('cancel')), 5000);
    return { ok: !!done, requested: !!done && want && !sel('unfollow') };
  }

  async function openProfileMenu(h) {
    const stack = profileStack(h);
    const more = stack && stack.querySelector('[data-testid="userActions"]');
    if (!more) return null;
    more.click();
    const menu = await waitFor(() => document.querySelector('[role="menu"]'), 2500);
    return menu ? { menu, more } : null;
  }

  // X Pro’s menus ignore a synthetic Escape (verified 2026-09-28); pressing
  // the button that opened one again closes it.
  async function closeMenu(more) {
    if (!document.querySelector('[role="menu"]')) return;
    more.click();
    await waitFor(() => !document.querySelector('[role="menu"]'), 1000);
  }

  // The More menu’s items as X Pro shows them right now (so Mute becomes
  // Unmute after a mute), then the menu closes again.
  async function readProfileMenu(handle) {
    const h = String(handle).toLowerCase();
    const open = await openProfileMenu(h);
    if (!open) return null;
    const items = Array.from(open.menu.querySelectorAll('[role="menuitem"]')).map((m) => ({ text: (m.textContent || '').trim(), testid: m.getAttribute('data-testid') || '' }));
    await closeMenu(open.more);
    return items;
  }

  // Picks one item by its text (any letter case). `confirm`: press X’s confirmation too
  // (the reader confirmed in Sweeter). Returns once the menu item was pressed.
  async function profileAction(handle, text, confirm) {
    const h = String(handle).toLowerCase();
    const open = await openProfileMenu(h);
    if (!open) return { ok: false, reason: 'nomenu' };
    const want = text.toLowerCase();
    const item = Array.from(open.menu.querySelectorAll('[role="menuitem"]')).find((m) => (m.textContent || '').trim().toLowerCase() === want);
    if (!item) {
      await closeMenu(open.more);
      return { ok: false, reason: 'nobutton' };
    }
    item.click();
    if (confirm) {
      const c = await waitFor(() => document.querySelector('[data-testid="confirmationSheetConfirm"]'), 2500);
      if (!c) return { ok: false, reason: 'noconfirm' };
      c.click();
    }
    return { ok: true };
  }

  // ---------- a post's menus ----------
  // X Pro's “More” (the caret) and “Share post” menus for one post, read as
  // X Pro shows them right now, and one item pressed. Opening a menu writes
  // nothing. Verified 2026-10-13 on another account's post: More holds
  // Follow @x, Add/remove from Lists, Mute, Mute this conversation, Leave
  // this conversation, Block @x (testid block), View post activity
  // (tweetEngagements), Embed post, Report post (report), Request Community
  // Note; Share holds Send via Chat, Copy link, Share post via …, Bookmark
  // to Folder. A person's own post has Delete, Pin, Edit and the rest (X Pro's
  // bundle, module 714377).
  const POST_MENU = {
    more: (art) => button(art, 'caret'),
    share: (art) => Array.from(art.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === 'Share post') || null,
  };

  async function openPostMenuIn(art, which) {
    const btn = POST_MENU[which](art);
    if (!btn) return null;
    btn.click();
    const menu = await waitFor(() => document.querySelector('[role="menu"]'), 2500);
    return menu ? { menu, btn } : null;
  }

  async function openPostMenu(id, mapping, hint, which) {
    const r = await reveal(id, mapping, hint);
    if (!r) return null;
    const open = await openPostMenuIn(r.art, which);
    if (!open) {
      r.restore();
      return null;
    }
    return { menu: open.menu, btn: open.btn, restore: r.restore };
  }

  const menuItems = (menu) => Array.from(menu.querySelectorAll('[role="menuitem"]'));

  // Both menus' items, in order: { menu: 'more' | 'share', text, testid }.
  // null when the post or its More menu can't be found.
  async function readPostMenu(id, mapping, hint) {
    const r = await reveal(id, mapping, hint);
    if (!r) return null;
    const out = [];
    const scope = scopeOf(mapping) || null;
    try {
      for (const which of ['more', 'share']) {
        const art = r.art.isConnected ? r.art : findArticle(id, scope);
        if (!art) {
          if (which === 'more') return null;
          continue;
        }
        const open = await openPostMenuIn(art, which);
        if (!open) {
          if (which === 'more') return null;
          continue;
        }
        for (const m of menuItems(open.menu)) out.push({ menu: which, text: (m.textContent || '').trim(), testid: m.getAttribute('data-testid') || '' });
        const down = which === 'more' && downButton(art.isConnected ? art : findArticle(id, scope) || document.createElement('i'));
        if (down) out.push({ menu: 'down', text: down.getAttribute('data-testid') === 'downvote' ? 'Downvote reply' : 'Undo downvote', testid: '' });
        await closeMenu(open.btn);
      }
      return out;
    } finally {
      r.restore();
    }
  }

  // Presses the item whose text is `match` (a string, or a RegExp) in one
  // menu. `confirm`: the person agreed in Sweeter, so X's own confirmation
  // is pressed too. `step` says what followed: 'done'; 'confirm' (X asks,
  // and Sweeter didn't: the question waits in X Pro); or 'dialog' (X Pro
  // opened something to finish in, such as a report or the lists).
  async function postAction(id, mapping, hint, which, match, confirm) {
    const open = await openPostMenu(id, mapping, hint, which);
    if (!open) return { ok: false, reason: 'nomenu' };
    const is = (t) => (typeof match === 'string' ? t === match : match.test(t));
    const item = menuItems(open.menu).find((m) => is((m.textContent || '').trim()));
    if (!item) {
      await closeMenu(open.btn);
      open.restore();
      return { ok: false, reason: 'nobutton' };
    }
    // Only a dialog or composer the click opened counts.
    const before = dialogOpen() || composerOpen();
    const sheet = () => document.querySelector('[data-testid="confirmationSheetConfirm"]');
    item.click();
    try {
      // A confirmation sheet, a dialog, X Pro's composer (Edit), or nothing.
      // An item Sweeter confirmed waits for X's sheet a little longer: X
      // asks for every one of them, so no sheet means nothing happened.
      const next = await waitFor(() => sheet() || (!before && (dialogOpen() || composerOpen()) ? 'dialog' : null), confirm ? 2500 : 1200);
      if (next === 'dialog') return { ok: true, step: 'dialog' };
      if (!confirm) return { ok: true, step: next ? 'confirm' : 'done' };
      if (!next) return { ok: false, reason: 'noconfirm' };
      next.click();
      const gone = await waitFor(() => !sheet(), 2500);
      return gone ? { ok: true, step: 'done' } : { ok: false, reason: 'noconfirm' };
    } finally {
      open.restore();
    }
  }

  // ---------- bookmark folders ----------
  // “Bookmark to Folder” opens X Pro's Add to Folder (/i/bookmarks/add; code
  // and page read 2026-12-28): a button per folder in a list cell, with a
  // check beside its name when the post is in it. A press adds the post or
  // takes it out, closes the dialog, and a toast says which. X Pro draws the
  // list it had first, checked for the post before: `sent()` is X's answer
  // for this one ({ items: [{ name, on }], more }), and only rows that agree
  // with it are read. `more`: some aren't drawn. Not `ok` but `open`: the
  // dialog is there, unread. pick, create and close all close it.
  async function openFolders(id, mapping, hint, sent) {
    // The last one may still be closing.
    if (!(await waitFor(() => !dialogOpen(), 2000))) return { ok: false, reason: 'busy' };
    const sheet = () => (/^\/i\/bookmarks\/(add|create_folder)$/.test(location.pathname) && document.querySelector('[role="dialog"]')) || null;
    const rows = () => (sheet() ? Array.from(sheet().querySelectorAll('[data-testid="cellInnerDiv"] button')).filter((b) => norm(b.textContent)) : []);
    const inIt = (b) => Array.from(b.children).some((e) => e.tagName.toLowerCase() === 'svg');
    const r = await postAction(id, mapping, hint, 'share', 'Bookmark to Folder');
    if (!r.ok) return r;
    const got = await waitFor(sent, 8000);
    const agree = () => !!sheet() && rows().every((b) => got.items.some((f) => norm(f.name) === norm(b.textContent) && f.on === inIt(b)));
    const all = () => agree() && rows().length >= got.items.length;
    if (!got || !((await waitFor(all, 3000)) || (agree() && rows().length))) return { ok: false, reason: 'nofolders', open: !!sheet() };
    const items = rows().map((b) => ({ name: norm(b.textContent), on: inIt(b) }));
    const close = async () => {
      for (let i = 0; i < 2 && sheet(); i++) {
        const at = location.pathname;
        const b = sheet().querySelector('[data-testid="app-bar-close"], [data-testid="app-bar-back"]');
        if (b) b.click();
        await waitFor(() => location.pathname !== at, 1500);
      }
      await waitFor(() => !dialogOpen(), 1500); // drawn a moment longer
    };
    const said = (text) => Array.from(document.querySelectorAll('[data-testid="toast"]')).some((t) => norm(t.textContent).includes(text));
    // `press` closes the dialog; the same words from a moment ago go first.
    const confirm = async (press, text) => {
      await waitFor(() => !said(text), 5000);
      press();
      const ok = !!(await waitFor(() => said(text), 6000));
      await close();
      return { ok, reason: ok ? '' : 'nochange' };
    };
    return {
      ok: true, items, more: got.more || items.length < got.items.length, close,
      pick: async (i) => {
        const b = rows()[i];
        const it = items[i];
        if (!b || norm(b.textContent) !== it.name || inIt(b) !== it.on) {
          await close();
          return { ok: false, reason: 'nochange' };
        }
        return confirm(() => b.click(), (it.on ? 'Removed from ' : 'Saved to ') + it.name);
      },
      create: async (name) => {
        const make = sheet() && named('Create a new Bookmark Folder', sheet());
        if (make) make.click();
        const field = make && (await waitFor(() => sheet() && sheet().querySelector('input[name="name"]'), 4000));
        if (field) setField(field, name, 'input');
        const done = field && (await waitFor(() => {
          const b = sheet() && named('Create', sheet());
          return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && field.value === name ? b : null;
        }, 2000));
        if (!done) {
          await close();
          return { ok: false, reason: 'nochange' };
        }
        return confirm(() => done.click(), 'Saved to ' + name);
      },
    };
  }

  // Posts, Replies, Photos or Videos: X Pro loads the tab when it is
  // chosen. Its media tab (seen 2026-10-14, linking to /media) reads
  // Photos or Videos, whichever was chosen last; pressed while selected,
  // it opens a menu of the two.
  // One choice at a time, and only the latest: one made while another is
  // still choosing waits for it, and those overtaken are skipped.
  let tabTurn = 0;
  let tabChain = Promise.resolve();
  function profileTab(handle, label) {
    const turn = ++tabTurn;
    const go = () => (turn === tabTurn ? chooseProfileTab(handle, label) : false);
    return (tabChain = tabChain.then(go, go));
  }
  async function chooseProfileTab(handle, label) {
    const h = String(handle).toLowerCase();
    const stack = profileStack(h);
    if (!stack) return false;
    // By how the tab's link ends ('/highlights'); one X Pro keeps in the
    // menu on Posts is chosen there.
    if (label[0] === '/') {
      const to = (end) => Array.from(stack.querySelectorAll('[role="tab"]')).find((t) => ((hrefPath(t) || {}).pathname || '').toLowerCase() === '/' + h + end) || null;
      const tab = to(label);
      if (tab) {
        if (tab.getAttribute('aria-selected') !== 'true') tab.click();
        return true;
      }
      if (label !== '/highlights') return false;
      // Selected, the tab links to whichever of the three shows.
      const posts = () => to('') || to('/all') || to('/highlights');
      if (!posts()) return false;
      if (posts().getAttribute('aria-selected') !== 'true') {
        posts().click();
        if (!(await waitFor(() => posts() && posts().getAttribute('aria-selected') === 'true', 3000))) return false;
      }
      posts().click();
      const item = await waitFor(() => Array.from(document.querySelectorAll('[role="menuitem"]')).find((m) => (m.textContent || '').trim() === 'Highlights') || null, 2000);
      if (!item) return false;
      item.click();
      return true;
    }
    const media = label === 'Photos' || label === 'Videos';
    const find = () => Array.from(stack.querySelectorAll('[role="tab"]')).find((t) => (media ? /\/media$/.test(t.getAttribute('href') || '') : (t.textContent || '').trim() === label)) || null;
    const on = (t) => t.getAttribute('aria-selected') === 'true';
    const tab = find();
    if (!tab) return false;
    if (!media || (tab.textContent || '').trim() === label) {
      if (!on(tab)) tab.click();
      return true;
    }
    // It shows the other one: select the tab, then choose from its menu.
    if (!on(tab)) {
      tab.click();
      if (!(await waitFor(() => (find() && on(find()) ? find() : null), 3000))) return false;
    }
    find().click();
    const item = await waitFor(() => Array.from(document.querySelectorAll('[role="menuitem"]')).find((m) => (m.textContent || '').trim() === label) || null, 2000);
    if (!item) return false;
    item.click();
    return true;
  }

  // A dialog, or X's confirmation sheet (which may be an alertdialog).
  function dialogOpen() {
    return !!document.querySelector('[role="dialog"], [role="alertdialog"], [data-testid="confirmationSheetConfirm"]');
  }

  // ---------- X's drafts ----------
  // X Pro's Drafts column (module 812560, verified 2026-10-14): a button per
  // draft around an unsentTweet cell, in the order FetchDraftTweets gave
  // (newest first). A cell carries no id, so a draft is named by its place
  // in that list ({ at, text, replyTo }), and the cell must show its text
  // (or, with none, who it answers). Pressed, a cell loads the draft into
  // X Pro's composer at /compose/post, which then saves over it or posts it
  // and deletes it. Edit makes each row a label with a checkbox, beside
  // Done, Select all and Delete; Delete asks first ("Discard Draft Posts")
  // and sends DeleteDraftTweets.
  function draftCells(colId) {
    const w = colId ? columnWrap(colId) : null;
    return w ? Array.from(w.querySelectorAll('[data-testid="unsentTweet"]')) : [];
  }
  // The Scheduled column (verified from module 576278, the same page with
  // its other tab) draws its cells and Edit the same way. Sweeter's list
  // can run ahead of the column's (an edit moves a scheduled post down
  // before X Pro lists them again), so a cell elsewhere is taken when it
  // is the only one that fits.
  function draftCell(colId, ref) {
    const cells = draftCells(colId);
    const first = norm(ref.text).slice(0, 40);
    const fits = (c) => {
      const shown = norm(c.innerText);
      if (first) return shown.includes(first);
      return !ref.replyTo || shown.includes('@' + ref.replyTo);
    };
    const c = cells[ref.at];
    if (c && fits(c)) return c;
    const all = cells.filter(fits);
    return all.length === 1 ? all[0] : null;
  }
  function draftButton(colId, text) {
    const w = columnWrap(colId);
    return w ? Array.from(w.querySelectorAll('[role="button"], button')).find((b) => norm(b.textContent) === text) || null : null;
  }

  // A draft saved to X from Sweeter's own. X Pro's compose panel never
  // saves one (Done only hides it, keeping what it holds); its composer at
  // /compose/post does: closed with something in it, it asks "Save post?",
  // and Save sends CreateDraftTweet, then X Pro lists the drafts again
  // (verified 2026-10-14). The panel and that composer hold one draft
  // between them, so the panel is looked at first: something the person
  // left there is theirs, and stays.
  let draftSaves = [];
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__sweeter !== 1 || d.op !== 'CreateDraftTweet' || !d.body) return;
    const id = d.body.data && d.body.data.tweet && d.body.data.tweet.rest_id;
    if (id) draftSaves = draftSaves.slice(-9).concat([{ at: Date.now(), id: String(id) }]);
  });
  // true: X Pro's composer holds something; null: the panel didn't open.
  async function panelHolds() {
    const b = document.querySelector('[role="button"][aria-label="Compose post"], [data-testid="SideNav_NewTweet_Button"]');
    if (!b) return null;
    // The button toggles the panel: one already up is only waited for.
    if (!(await panelUp())) b.click();
    const ed = await waitFor(editor, COMPOSER_MS);
    if (!ed) return null;
    const root = composerRoot();
    const held = !!norm(ed.innerText) || !!(root && root.querySelector('[data-testid="attachments"]'));
    const done = document.querySelector('[aria-label="Done"]');
    if (done) done.click();
    await waitFor(() => !editor(), 2000);
    return held;
  }
  // o: { text, styles, files, gif }. Returns the new draft's id.
  async function saveXDraft(o) {
    given = false;
    if (composerOpen() || dialogOpen()) return { ok: false, reason: 'busy' };
    const held = await panelHolds();
    if (held === null) return { ok: false, reason: 'noopen' };
    if (held) return { ok: false, reason: 'held' };
    history.pushState(history.state, '', '/compose/post');
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    const ed = await waitFor(() => {
      const e = editor();
      return e && e.closest('[role="dialog"]') ? e : null;
    }, 4000);
    if (!ed) return { ok: false, reason: 'noopen' };
    const fail = async (reason) => {
      clearEditor();
      await closePanel(true);
      return { ok: false, reason };
    };
    const media = o.gif ? await attachGif(o.gif) : await attach(o.files);
    if (!media.ok) return fail(media.reason || 'upload');
    if (!(await setAltTexts(altsOf(o.files))).ok) return fail('alt');
    const text = o.text || '';
    if (text.trim() && !(await paste(text))) return fail('mismatch');
    if (o.styles && text.trim() && !(await applyStyles(text, o.styles)).ok) return fail('styles');
    if (!(await waitFor(postEnabled, 4000))) return fail('disabled');
    const close = document.querySelector('[role="dialog"] [data-testid="app-bar-close"]');
    if (!close) return fail('noclose');
    const t0 = Date.now();
    close.click();
    const save = await waitFor(() => {
      const b = document.querySelector('[data-testid="confirmationSheetDialog"] [data-testid="confirmationSheetConfirm"]');
      return b && norm(b.textContent) === 'Save' ? b : null;
    }, 2500);
    if (!save) return fail('nosave');
    save.click();
    const got = await waitFor(() => draftSaves.find((x) => x.at >= t0) || null, 15000);
    return got ? { ok: true, id: got.id } : { ok: false, reason: 'unsaved' };
  }

  // The draft in X Pro's composer, for the person to finish there.
  async function openXDraft(colId, ref) {
    if (composerOpen() || dialogOpen()) return { ok: false, reason: 'busy' };
    if (draftButton(colId, 'Select all') || draftButton(colId, 'Deselect all')) draftButton(colId, 'Done').click();
    const c = await waitFor(() => draftCell(colId, ref), 3000);
    if (!c) return { ok: false, reason: 'nodraft' };
    (c.closest('[role="button"], button') || c).click();
    const ed = await waitFor(() => {
      const e = editor();
      return e && e.closest('[role="dialog"]') ? e : null;
    }, 4000);
    if (!ed) return { ok: false, reason: 'noopen' };
    // X Pro has opened a draft empty (seen once, cause unknown): then it
    // goes away again, and the draft stays on X as it was.
    const want = norm(ref.text);
    if (want && !(await waitFor(() => editor() && norm(editor().innerText) === want, 2500))) {
      await closePanel(true);
      return { ok: false, reason: 'noload' };
    }
    return { ok: true };
  }

  // Deletes drafts from X: Edit, tick each, Delete, and X Pro's own Delete.
  async function deleteXDrafts(colId, refs) {
    if (!columnWrap(colId)) return { ok: false, reason: 'nocolumn' };
    if (!refs.length || composerOpen() || dialogOpen()) return { ok: false, reason: 'busy' };
    const before = draftCells(colId).length;
    if (refs.some((r) => !draftCell(colId, r))) return { ok: false, reason: 'nodraft' };
    const editing = () => draftButton(colId, 'Select all') || draftButton(colId, 'Deselect all');
    const leave = () => {
      const d = editing() && draftButton(colId, 'Done');
      if (d) d.click();
    };
    if (!editing()) {
      const e = draftButton(colId, 'Edit');
      if (!e) return { ok: false, reason: 'noedit' };
      e.click();
      if (!(await waitFor(editing, 2000))) return { ok: false, reason: 'noedit' };
    }
    const box = (c) => {
      const l = c && c.closest('label');
      return l ? l.querySelector('input[type="checkbox"]') : null;
    };
    const mine = refs.map((r) => draftCell(colId, r));
    if (mine.some((c) => !box(c))) {
      leave();
      return { ok: false, reason: 'nodraft' };
    }
    for (const c of draftCells(colId)) if (box(c) && box(c).checked && !mine.includes(c)) box(c).click();
    for (const c of mine) if (!box(c).checked) box(c).click();
    const ticked = await waitFor(() => {
      const on = draftCells(colId).filter((c) => box(c) && box(c).checked);
      return on.length === mine.length && mine.every((c) => on.includes(c)) ? true : null;
    }, 1500);
    const del = draftButton(colId, 'Delete');
    if (!ticked || !del || del.getAttribute('aria-disabled') === 'true') {
      leave();
      return { ok: false, reason: 'notick' };
    }
    del.click();
    const yes = await waitFor(() => {
      const b = document.querySelector('[data-testid="confirmationSheetDialog"] [data-testid="confirmationSheetConfirm"]');
      return b && norm(b.textContent) === 'Delete' ? b : null;
    }, 2000);
    if (!yes) {
      leave();
      return { ok: false, reason: 'noconfirm' };
    }
    yes.click();
    const gone = await waitFor(() => draftCells(colId).length <= before - refs.length, 6000);
    leave();
    return gone ? { ok: true } : { ok: false, reason: 'nochange' };
  }

  // ---------- column management (Release 1) ----------
  // Verified on a throwaway deck, 2026-09-30.
  // Each function is one person’s command and presses X Pro’s own controls.

  // X Pro’s links point at x.com. X Pro handles its own clicks, but if it
  // ever did not, a programmatic click would leave X Pro: stop it then.
  function pressLink(a) {
    const guard = (e) => {
      if (!e.defaultPrevented) e.preventDefault();
    };
    window.addEventListener('click', guard, { once: true });
    try {
      a.click();
    } finally {
      setTimeout(() => window.removeEventListener('click', guard), 0);
    }
  }

  function headerReady(w) {
    return !!(w && w.querySelector('[aria-label^="Open column options - "]') && !w.querySelector('[aria-label="Delete column - Column Picker"]'));
  }

  // A placeholder column from the trailing “Add column” tile (it lands at
  // the end of the deck). Returns its wrapper id.
  const addTile = () => document.querySelector('a[aria-label="Add column"][href="/i/columns/picker"]');
  // Is there a deck to add to? Not for an account new to X Pro: X Pro first
  // has it set up its columns.
  const canAdd = () => !!addTile();
  async function newPicker() {
    const before = new Set(wrappers().map((w) => w.id));
    const tile = addTile();
    if (!tile) return null;
    pressLink(tile);
    const p = await waitFor(() => wrappers().find((w) => !before.has(w.id) && w.picker), 5000);
    return p ? p.id : null;
  }

  // Removes a placeholder column Sweeter made, and only while it is one.
  function removePicker(id) {
    const w = columnWrap(id);
    const b = w && w.querySelector('[aria-label="Delete column - Column Picker"]');
    if (!b) return false;
    b.click();
    return true;
  }

  // Home (X Pro picks Following), Notifications (All), Drafts (the
  // picker's "Draft posts", verified 2026-10-14), or Scheduled (its
  // "Scheduled posts", the next row, from its strings), at the end.
  async function addColumn(kind) {
    const href = { home: 'https://x.com/home', notifications: 'https://x.com/notifications', drafts: 'https://x.com/compose/post/unsent/drafts', scheduled: 'https://x.com/compose/post/unsent/scheduled' }[kind];
    if (!href) return { ok: false, reason: 'kind' };
    const id = await newPicker();
    if (!id) return { ok: false, reason: 'nopicker' };
    const row = columnWrap(id) && columnWrap(id).querySelector('a[role="menuitem"][href="' + href + '"]');
    if (!row) {
      removePicker(id);
      return { ok: false, reason: 'norow' };
    }
    pressLink(row);
    const done = await waitFor(() => headerReady(columnWrap(id)), 6000);
    return done ? { ok: true, id } : { ok: false, reason: 'nochange', pickerId: id };
  }

  // Lists: the picker’s list step shows the person’s lists by name.
  const listName = (cell) => (cell.textContent || '').split('·')[0].trim();
  async function openListPicker() {
    const id = await newPicker();
    if (!id) return { ok: false, reason: 'nopicker' };
    const row = columnWrap(id) && columnWrap(id).querySelector('a[role="menuitem"][href="/i/columns/picker/list"]');
    if (!row) {
      removePicker(id);
      return { ok: false, reason: 'norow' };
    }
    pressLink(row);
    const cells = await waitFor(() => {
      const w = columnWrap(id);
      const c = w ? Array.from(w.querySelectorAll('[data-testid="listCell"]')) : [];
      return c.length ? c : null;
    }, 6000);
    return { ok: true, pickerId: id, names: cells ? cells.map(listName) : [] };
  }

  async function chooseList(pickerId, name) {
    const w = columnWrap(pickerId);
    const cells = w ? Array.from(w.querySelectorAll('[data-testid="listCell"]')).filter((c) => listName(c) === name) : [];
    if (cells.length !== 1) return { ok: false, reason: cells.length ? 'ambiguous' : 'nolist' };
    cells[0].click();
    const done = await waitFor(() => headerReady(columnWrap(pickerId)), 6000);
    return done ? { ok: true, id: pickerId } : { ok: false, reason: 'nochange' };
  }

  // A search column from the sidebar’s Search field (a contenteditable
  // textbox, filled by a paste). Enter with no suggestion selected searches.
  async function addSearch(q) {
    const before = new Set(wrappers().map((w) => w.id));
    const open = () => document.querySelector('form[role="search"] [role="textbox"][aria-label="Search query"]');
    if (!open()) {
      const b = document.querySelector('button[aria-label="Search"], [role="button"][aria-label="Search"]');
      if (!b) return { ok: false, reason: 'nosearch' };
      b.click();
    }
    const box = await waitFor(open, 3000);
    if (!box) return { ok: false, reason: 'nosearch' };
    box.focus();
    const dt = new DataTransfer();
    dt.setData('text/plain', q);
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    const typed = await waitFor(() => (open() && open().innerText.trim() === q ? open() : null), 2500);
    if (!typed || document.querySelector('[role="option"][aria-selected="true"]')) return { ok: false, reason: 'notyped' };
    typed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    const w = await waitFor(() => wrappers().find((x) => !before.has(x.id) && !x.picker), 6000);
    return w ? { ok: true, id: w.id } : { ok: false, reason: 'nochange' };
  }

  // Mentions or For you: X Pro has no picker row for them. Its tab opens
  // a stack in the column; “Create separate column” makes it a column of
  // its own (next to this one); then the stack is closed again.
  async function addFromTab(mapping, tab) {
    const w = mapping && mapping.id ? columnWrap(mapping.id) : null;
    if (!w || isDelegated(w) || !headerReady(w)) return { ok: false, reason: 'nobase' };
    const link = Array.from(w.querySelectorAll('a[role="tab"]')).find((a) => (a.textContent || '').trim() === tab);
    if (!link) return { ok: false, reason: 'notab' };
    const before = new Set(wrappers().map((x) => x.id));
    pressLink(link);
    const sep = await waitFor(() => {
      const i = columnWrap(mapping.id) && columnWrap(mapping.id).querySelector('[data-testid="action-icon_Create separate column"]');
      return i ? i.closest('button,[role="button"]') || i : null;
    }, 4000);
    if (!sep) {
      await popStack(mapping, true);
      return { ok: false, reason: 'nostack' };
    }
    sep.click();
    const added = await waitFor(() => wrappers().find((x) => !before.has(x.id) && !x.picker), 6000);
    await popStack(mapping, true);
    return added ? { ok: true, id: added.id } : { ok: false, reason: 'nochange' };
  }

  // Removal: the column’s options drawer, then its “Delete column” button.
  // X Pro shows its own undo toast and commits RemoveColumn about 6 s later.
  async function removeColumn(id) {
    const w = columnWrap(id);
    if (!w) return { ok: false, reason: 'gone' };
    const del = () => Array.from((columnWrap(id) || w).querySelectorAll('button,[role="button"]')).find((b) => (b.textContent || '').trim() === 'Delete column');
    let opened = false;
    if (!del()) {
      const o = w.querySelector('[aria-label^="Open column options - "]');
      if (!o) return { ok: false, reason: 'nooptions' };
      (o.closest('button,[role="button"]') || o).click();
      opened = true;
    }
    const b = await waitFor(del, 3000);
    if (!b) {
      // Leave the column as it was: close the drawer Sweeter opened.
      const c = opened && (columnWrap(id) || w).querySelector('[aria-label^="Close column options - "]');
      if (c) (c.closest('button,[role="button"]') || c).click();
      return { ok: false, reason: 'nodelete', opened };
    }
    b.click();
    return { ok: true };
  }

  // ---------- Release 2 (verified on a throwaway deck, 2026-09-30) ----------

  const press = (el) => (el.closest('button,[role="button"]') || el).click();
  const optionsOf = (w) => w && w.querySelector('[aria-label^="Open column options - "], [aria-label^="Close column options - "]');
  // The drawer shows its own tabs (Options, and Search on a search column).
  // On its Search tab the header button reads “Open column options” again
  // (verified 2026-10-01), so the tabs are what say it is open.
  const drawerTab = (w) => w && Array.from(w.querySelectorAll('a[role="tab"]')).find((t) => t.textContent.trim() === 'Options' && t.offsetParent);
  const drawerOpen = (id) => {
    const w = columnWrap(id);
    const o = optionsOf(w);
    return (!!o && /^Close/.test(o.getAttribute('aria-label'))) || !!drawerTab(w);
  };
  // 'opened' when Sweeter opened it (and so closes it), 'was' when it
  // was open already, null when it would not open.
  async function openDrawer(id) {
    if (drawerOpen(id)) return 'was';
    const o = optionsOf(columnWrap(id));
    if (!o) return null;
    press(o);
    return (await waitFor(() => drawerOpen(id), 2500)) ? 'opened' : null;
  }
  function closeDrawer(id) {
    const w = columnWrap(id);
    const o = optionsOf(w);
    if (o && /^Close/.test(o.getAttribute('aria-label'))) return press(o);
    // The drawer’s own Close button (the header one may not say Close).
    const c = drawerTab(w) && Array.from(w.querySelectorAll('button')).find((b) => b.offsetParent && b.textContent.trim() === 'Close');
    if (c) c.click();
  }

  // Move a column: X Pro’s drag handle takes Space, arrows, Space (its
  // keyboard sensor reads keyCode and does not check isTrusted). X Pro
  // sends ReorderColumns itself on the drop. These keys go only to that
  // handle, because the person asked to move the column.
  async function moveColumn(id, delta) {
    const w = columnWrap(id);
    const h = w && w.querySelector('[aria-label^="Reorder column - "]');
    if (!h || !delta) return { ok: false, reason: 'nohandle' };
    if (isDelegated(w)) return { ok: false, reason: 'delegated' };
    const order = () => wrappers().map((x) => x.id).join('|');
    const before = order();
    // X Pro’s sensor reads keyCode in the page’s own script world, which
    // this content script cannot reach; the recorder (in that world) sends
    // the keys for it (recorder.js, sweeterKeys).
    const keys = [[32, ' ']];
    for (let i = 0; i < Math.abs(delta); i++) keys.push(delta > 0 ? [39, 'ArrowRight'] : [37, 'ArrowLeft']);
    keys.push([32, ' ']);
    const t0 = Date.now();
    window.postMessage({ __sweeterKeys: 1, column: id, keys }, location.origin);
    const moved = await waitFor(() => order() !== before, 1500 + keys.length * 160);
    // X Pro's order changes at the first arrow, but the rest of the keys and
    // the drop still follow, 150 ms apart (recorder.js). Return only after
    // they have all gone out: the caller's lift (X Pro visible, so the
    // handle keeps focus) must cover the whole drag.
    const rest = keys.length * 150 + 100 - (Date.now() - t0);
    if (rest > 0) await wait(rest);
    if (!moved) {
      window.postMessage({ __sweeterKeys: 1, column: id, keys: [[27, 'Escape']] }, location.origin); // cancel a drag X Pro did not finish
      return { ok: false, reason: 'nomove' };
    }
    return { ok: true };
  }

  // A stack (a profile or a conversation) becomes a column of its own,
  // next to this one; X Pro closes that stack level.
  async function stackToColumn(w) {
    const i = w && w.querySelector('[data-testid="action-icon_Create separate column"]');
    if (!i || isDelegated(w)) return { ok: false, reason: i ? 'delegated' : 'nostack' };
    const before = new Set(wrappers().map((x) => x.id));
    press(i);
    const added = await waitFor(() => wrappers().find((x) => !before.has(x.id) && !x.picker), 6000);
    return added ? { ok: true, id: added.id } : { ok: false, reason: 'nochange' };
  }
  // Only when the top of that column’s stack is the conversation Sweeter
  // shows; any levels below it are closed after.
  async function conversationToColumn(mapping, postId) {
    const w = scopeOf(mapping) || null;
    const id = String(postId || '');
    if (!w || !id || !(focalArticle(id, w) || findArticle(id, w))) return { ok: false, reason: 'nostack' };
    const r = await stackToColumn(w);
    if (r.ok) await popStack(mapping, true);
    return r;
  }
  function profileToColumn(h) {
    const box = profileStack(String(h).toLowerCase());
    return stackToColumn(box ? wrapOf(box) : null);
  }

  // Rename in X Pro: the drawer’s Rename switch, then its name field
  // (textarea[name=columnName], 25 characters). X Pro saves as it is typed.
  // X’s server keeps the last title when Rename is switched off, so an
  // empty name writes `fallback` (the column’s usual name) when there is one.
  // Watches for a matching successful GraphQL op from recorder.js. Listening
  // starts immediately so fast writes aren't missed, while the timeout starts
  // only when wait(ms) is called.
  function watchOp(op, match) {
    let done = false;
    let hit = false;
    let waiter = null;
    let timer = 0;
    const finish = (ok) => {
      if (done) return;
      done = true;
      hit = ok;
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      if (waiter) {
        const w = waiter;
        waiter = null;
        w(ok);
      }
    };
    const onMsg = (e) => {
      const d = e.data;
      if (e.source !== window || !d || d.__sweeter !== 1 || d.op !== op) return;
      if (d.body && (d.body.__status || (Array.isArray(d.body.errors) && d.body.errors.length))) return;
      if (!match || match(d)) finish(true);
    };
    window.addEventListener('message', onMsg);
    return {
      wait(ms) {
        if (done) return Promise.resolve(hit);
        return new Promise((resolve) => {
          waiter = resolve;
          timer = setTimeout(() => finish(false), ms);
        });
      },
      cancel() {
        finish(false);
      },
    };
  }

  async function renameColumn(id, title, fallback) {
    if (isDelegated(columnWrap(id))) return { ok: false, reason: 'delegated' };
    const opened = await openDrawer(id);
    if (!opened) return { ok: false, reason: 'nooptions' };
    try {
      const w = () => columnWrap(id);
      const sw = w() && w().querySelector('input[role="switch"][aria-label="Rename column"]');
      if (!sw) return { ok: false, reason: 'norename' };
      const colId = String(paired.get(id) || id);
      const hasServerId = !colId.startsWith('local-');
      const forCol = (d) => !!(d.vars && d.vars.columnId != null && String(d.vars.columnId) === colId);
      const want = String(title || fallback || '').trim().slice(0, 25);
      if (!want) {
        if (!sw.checked) return { ok: true };
        if (!hasServerId) {
          sw.click();
          await wait(1500);
          return { ok: true };
        }
        const saved = watchOp('UpdateColumn', (d) => forCol(d) && !(d.vars.title && String(d.vars.title).trim()));
        try {
          sw.click();
          await saved.wait(1500);
        } finally {
          saved.cancel();
        }
        return { ok: true };
      }
      const wasOn = sw.checked;
      if (!wasOn) sw.click();
      const box = await waitFor(() => w() && w().querySelector('textarea[name="columnName"]'), 2000);
      if (!box) {
        if (!wasOn && sw.checked) sw.click(); // put the switch back
        return { ok: false, reason: 'nofield' };
      }
      const saved = hasServerId
        ? watchOp('UpdateColumn', (d) => forCol(d) && String(d.vars.title || '').trim() === want)
        : null;
      try {
        const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        box.focus();
        set.call(box, want);
        box.dispatchEvent(new Event('input', { bubbles: true }));
        const t = await waitFor(() => {
          const tw = w() && w().querySelector('[data-testid="column-title-wrapper"]');
          return tw && tw.textContent.trim() === want;
        }, 3000);
        if (t) {
          if (saved) await saved.wait(2500);
          else await wait(2500);
        }
        return t ? { ok: true } : { ok: false, reason: 'nochange' };
      } finally {
        if (saved) saved.cancel();
      }
    } finally {
      if (opened === 'opened') closeDrawer(id);
    }
  }

  // ---------- Release 3 (verified on throwaway decks, 2026-10-01) ----------

  const drawerButton = (id, test) => {
    const w = columnWrap(id);
    return w ? Array.from(w.querySelectorAll('button,[role="button"]')).find((b) => b.offsetParent && test(b)) || null : null;
  };

  // Make a copy: the drawer’s “Make a copy” (CreateColumn right after this
  // one). X Pro opens the copy’s drawer too; both are closed after.
  async function makeCopy(id) {
    if (isDelegated(columnWrap(id))) return { ok: false, reason: 'delegated' };
    const opened = await openDrawer(id);
    if (!opened) return { ok: false, reason: 'nooptions' };
    const b = await waitFor(() => drawerButton(id, (x) => x.getAttribute('aria-label') === 'Make a copy'), 1500);
    if (!b) {
      if (opened === 'opened') closeDrawer(id);
      return { ok: false, reason: 'nocopy' };
    }
    const before = new Set(wrappers().map((w) => w.id));
    b.click();
    const added = await waitFor(() => wrappers().find((w) => !before.has(w.id) && !w.picker), 6000);
    if (added) {
      await waitFor(() => drawerOpen(added.id), 1500);
      closeDrawer(added.id);
    }
    if (opened === 'opened') closeDrawer(id);
    return added ? { ok: true, id: added.id } : { ok: false, reason: 'nochange' };
  }

  // Convert to search: the DRAWER’s “Search posts” (its text says
  // “Convert…”; the header button of the same name does the same, so only
  // the drawer one is pressed). X Pro then shows a toast with Change back.
  async function convertToSearch(id) {
    if (isDelegated(columnWrap(id))) return { ok: false, reason: 'delegated' };
    const opened = await openDrawer(id);
    if (!opened) return { ok: false, reason: 'nooptions' };
    const b = await waitFor(() => drawerButton(id, (x) => x.getAttribute('aria-label') === 'Search posts' && /Convert/.test(x.textContent || '')), 1500);
    if (!b) {
      if (opened === 'opened') closeDrawer(id);
      return { ok: false, reason: 'noconvert' };
    }
    b.click();
    const t = await waitFor(() => Array.from(document.querySelectorAll('[data-testid="toast"]')).find((x) => /Converted/.test(x.textContent || '')), 3000);
    if (opened === 'opened') closeDrawer(id);
    return t ? { ok: true } : { ok: false, reason: 'nochange' };
  }
  // X Pro’s own “Change back”, only while its toast is on screen.
  function changeBack() {
    const t = Array.from(document.querySelectorAll('[data-testid="toast"]')).find((x) => /Converted/.test(x.textContent || ''));
    const b = t && Array.from(t.querySelectorAll('button,[role="button"]')).find((x) => (x.textContent || '').trim() === 'Change back');
    if (!b) return false;
    b.click();
    return true;
  }

  // Move to another deck: the drawer’s Move, then the deck’s button in X
  // Pro’s “Move column to Deck” dialog (its text is the deck’s emoji and
  // title). X Pro makes the column anew there, removes this one, and shows
  // that deck on every device.
  async function moveToDeck(id, label) {
    if (isDelegated(columnWrap(id))) return { ok: false, reason: 'delegated' };
    const opened = await openDrawer(id);
    if (!opened) return { ok: false, reason: 'nooptions' };
    const tab = Array.from(columnWrap(id).querySelectorAll('a[role="tab"]')).find((t) => t.getAttribute('aria-label') === 'Move');
    if (!tab) {
      if (opened === 'opened') closeDrawer(id);
      return { ok: false, reason: 'nomove' };
    }
    tab.click();
    const dlg = await waitFor(() => Array.from(document.querySelectorAll('[role="dialog"]')).find((d) => /Move column to Deck/.test(d.textContent || '')), 3000);
    const rows = dlg ? Array.from(dlg.querySelectorAll('button')).filter((b) => (b.textContent || '').trim() === label) : [];
    if (rows.length !== 1) {
      const close = dlg && dlg.querySelector('[data-testid="app-bar-close"]');
      if (close) close.click();
      if (opened === 'opened') closeDrawer(id);
      return { ok: false, reason: rows.length ? 'ambiguous' : 'nodeck' };
    }
    const path = location.pathname;
    rows[0].click();
    const moved = await waitFor(() => location.pathname !== path || !columnWrap(id), 6000);
    return moved ? { ok: true } : { ok: false, reason: 'nochange' };
  }

  // Report List: X Pro’s own dialog, handed over to the person.
  // X Pro's Create List page (/i/lists/create: name, description, Make
  // private, then the people to add), for the person to fill in there.
  // X Pro's list Edit and Members pages draw empty when opened this way
  // (they need the state X's own navigation gives them; seen 2026-10-14).
  function openListCreate() {
    if (dialogOpen()) return false;
    history.pushState(history.state, '', '/i/lists/create');
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    return true;
  }

  async function openReportList(id) {
    if (isDelegated(columnWrap(id))) return { ok: false, reason: 'delegated' };
    const opened = await openDrawer(id);
    if (!opened) return { ok: false, reason: 'nooptions' };
    const b = await waitFor(() => drawerButton(id, (x) => (x.textContent || '').trim() === 'Report List'), 1500);
    if (!b) {
      if (opened === 'opened') closeDrawer(id);
      return { ok: false, reason: 'noreport' };
    }
    b.click();
    return { ok: true, opened };
  }

  // Bookmarks: the picker’s Bookmarked posts row, then All Bookmarks
  // (writes /i/bookmarks/all; folders are a later step).
  async function addBookmarks() {
    const id = await newPicker();
    if (!id) return { ok: false, reason: 'nopicker' };
    const row = columnWrap(id) && columnWrap(id).querySelector('a[role="menuitem"][href="/i/columns/picker/bookmarks"]');
    if (!row) {
      removePicker(id);
      return { ok: false, reason: 'norow' };
    }
    pressLink(row);
    const all = await waitFor(() => columnWrap(id) && columnWrap(id).querySelector('a[href="https://x.com/i/bookmarks/all"]'), 5000);
    if (!all) return { ok: false, reason: 'nochange', pickerId: id };
    pressLink(all);
    const done = await waitFor(() => headerReady(columnWrap(id)), 6000);
    return done ? { ok: true, id } : { ok: false, reason: 'nochange', pickerId: id };
  }

  const canClear = (m) => !!(m && m.id && columnWrap(m.id) && columnWrap(m.id).querySelector('button[aria-label="Clear posts"]'));

  // Clear in X Pro: the header’s own “Clear posts” (on every device).
  function clearInXPro(id) {
    const w = columnWrap(id);
    const b = w && w.querySelector('button[aria-label="Clear posts"]');
    if (!b || isDelegated(w)) return { ok: false, reason: b ? 'delegated' : 'noclear' };
    b.click();
    return { ok: true };
  }
  // Undo it: the drawer’s “Show latest posts”, there only while cleared.
  async function showLatestInXPro(id) {
    const opened = await openDrawer(id);
    if (!opened) return { ok: false, reason: 'nooptions' };
    try {
      const b = await waitFor(() => columnWrap(id) && columnWrap(id).querySelector('button[aria-label="Show latest posts"]'), 1500);
      if (!b) return { ok: false, reason: 'notcleared' };
      b.click();
      await wait(500);
      return { ok: true };
    } finally {
      if (opened === 'opened') closeDrawer(id);
    }
  }

  // Edit Search: the drawer’s Search tab. The person edits it in X Pro.
  async function openSearchEditor(id) {
    if (!(await openDrawer(id))) return { ok: false, reason: 'nooptions' };
    const tab = Array.from(columnWrap(id).querySelectorAll('a[role="tab"]')).find((t) => t.textContent.trim() === 'Search');
    if (!tab) {
      closeDrawer(id);
      return { ok: false, reason: 'nosearch' };
    }
    tab.click();
    return { ok: true };
  }

  // Paste over all of a Draft.js field’s text. Draft keeps its own
  // selection, takes a new one only from a select event, and ignores that
  // event until the render its focus handler asked for has run. So: focus,
  // a moment, select, a moment, paste (verified live 2026-10-05; a paste
  // straight after the select went beside the old text).
  async function pasteOver(box, text) {
    box.focus();
    await wait(50);
    window.getSelection().selectAllChildren(box);
    document.dispatchEvent(new Event('selectionchange'));
    await wait(50);
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }

  // Change a search column’s query: the drawer’s Search tab holds X Pro’s
  // own “Search query” field (Draft.js, like the sidebar’s). Its text is
  // replaced by a paste, and Enter searches, as a person does it. X Pro
  // also saves the field by itself about 2 s after any change (verified
  // 2026-10-05), so a text that came out wrong is put back to the old query
  // rather than left to be saved. The caller checks that X Pro saved the
  // new one (UpdateColumn in the deck model); if not, the drawer stays open
  // for the person to finish.
  async function editSearch(id, q) {
    if (isDelegated(columnWrap(id))) return { ok: false, reason: 'delegated' };
    const opened = await openDrawer(id);
    if (!opened) return { ok: false, reason: 'nooptions' };
    const tab = Array.from(columnWrap(id).querySelectorAll('a[role="tab"]')).find((t) => t.textContent.trim() === 'Search');
    if (!tab) {
      if (opened === 'opened') closeDrawer(id);
      return { ok: false, reason: 'nosearch' };
    }
    tab.click();
    const field = () => (columnWrap(id) && columnWrap(id).querySelector('[role="textbox"][aria-label="Search query"]')) || null;
    const box = await waitFor(field, 2500);
    if (!box) return { ok: false, reason: 'nosearch', opened };
    const before = box.innerText.trim();
    // Draft showed the pasted text within 300 ms (verified 2026-10-05), so
    // each check is short: two misses and the restore all land within
    // about 1 s, before X Pro’s own save of the wrong text.
    const put = async (text) => {
      for (let i = 0; i < 2; i++) {
        if (!field()) return null;
        await pasteOver(field(), text);
        const b = await waitFor(() => (field() && field().innerText.trim() === text ? field() : null), 300);
        if (b) return b;
      }
      return null;
    };
    const typed = await put(q);
    if (!typed) {
      if (before) await put(before);
      return { ok: false, reason: 'notyped', opened };
    }
    // With a suggestion selected, Enter would take the suggestion; X Pro’s
    // own save still comes, so the caller waits for it either way.
    if (!document.querySelector('[role="option"][aria-selected="true"]')) typed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    return { ok: true, opened };
  }

  // Decks. Switching presses the nav’s deck button, matched by its exact
  // label; two pinned decks with one name are not guessed between.
  function switchDeck(title) {
    const want = 'Unselected Deck ' + title;
    const bs = Array.from(document.querySelectorAll('[aria-label^="Unselected Deck "]')).filter((b) => b.getAttribute('aria-label') === want);
    if (bs.length !== 1) return { ok: false, reason: bs.length ? 'ambiguous' : 'nodeck' };
    press(bs[0]);
    return { ok: true };
  }
  function deckLink(label) {
    const a = document.querySelector('a[aria-label="' + label + '"]');
    if (!a) return false;
    pressLink(a);
    return true;
  }
  const deckDialogOpen = () => !!(document.querySelector('[role="dialog"]') || document.querySelector('input[name="deckTitle"]') || /\/i\/decks\/(new|manage|\d+\/edit)/.test(location.pathname));

  // Decks from Sweeter's own sheets, through X Pro's deck pages (verified
  // 2026-10-14, nothing saved): /i/decks/new and /i/decks/<id>/edit hold
  // the title (input deckTitle), "Change Emoji <emoji>", whose picker
  // searches by name ("Search emojis") and lists each emoji as an option,
  // and Done (and on Edit, Delete Deck). /i/decks/manage lists every deck
  // with Reorder Deck, Pin or Unpin Deck "<title>", and Done, which saves
  // the order and the pins; Close leaves them. X Pro's router follows a
  // pushed path and a popstate, as its own links do.
  function routeTo(path) {
    history.pushState(history.state, '', path);
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  }
  const named = (text, root) => Array.from((root || document).querySelectorAll('[role="button"], button')).find((b) => norm(b.textContent) === text && !b.getAttribute('aria-label')) || null;
  const noVS = (t) => String(t || '').replace(/\uFE0F/g, '');
  // Closes the deck page Sweeter opened, by its own Close or Back (the
  // columns' stacks use the same test IDs), or, when it never drew, by
  // going back from its path.
  function leaveDeckPage() {
    const mark = document.querySelector('input[name="deckTitle"], [data-rfd-droppable-id="gryphon-manage-decks"]');
    const dlg = mark && mark.closest('[role="dialog"]');
    const c = dlg && dlg.querySelector('[data-testid="app-bar-close"], [data-testid="app-bar-back"]');
    if (c) c.click();
    else if (/^\/i\/decks\/(new|manage|\d+\/edit)$/.test(location.pathname)) history.back();
  }
  // The deck's emoji from X Pro's picker: the one shown, or found by the
  // words given (its name, then keywords), and pressed.
  async function pickDeckEmoji(emoji, words) {
    const btn = () => document.querySelector('[role="button"][aria-label^="Change Emoji"]');
    const b = btn();
    if (!b) return false;
    if (noVS(b.getAttribute('aria-label').slice(13)) === noVS(emoji)) return true;
    b.click();
    const field = await waitFor(() => document.querySelector('input[placeholder="Search emojis"]'), 2000);
    if (!field) return false;
    const find = () => Array.from(document.querySelectorAll('[role="option"]')).find((o) => noVS(norm(o.textContent)) === noVS(emoji)) || null;
    let o = find();
    for (const w of o ? [] : words || []) {
      setField(field, w, 'input');
      if ((o = await waitFor(find, 1200))) break;
    }
    if (!o) {
      dismiss();
      await waitFor(() => !document.querySelector('input[placeholder="Search emojis"]'), 1000);
      return false;
    }
    o.click();
    return !!(await waitFor(() => btn() && noVS(btn().getAttribute('aria-label').slice(13)) === noVS(emoji), 1500));
  }
  // o: { id (to edit one), title, emoji, words }
  async function saveDeck(o) {
    if (dialogOpen()) return { ok: false, reason: 'busy' };
    routeTo(o.id ? '/i/decks/' + o.id + '/edit' : '/i/decks/new');
    const t = await waitFor(() => document.querySelector('input[name="deckTitle"]'), 4000);
    if (!t) {
      leaveDeckPage();
      return { ok: false, reason: 'noopen' };
    }
    const fail = (reason) => {
      leaveDeckPage();
      return { ok: false, reason };
    };
    if (o.emoji && !(await pickDeckEmoji(o.emoji, o.words))) return fail('noemoji');
    t.focus();
    setField(t, o.title, 'input');
    if (!(await waitFor(() => t.value === o.title, 1000))) return fail('notyped');
    const done = await waitFor(() => {
      const b = named('Done');
      return b && b.getAttribute('aria-disabled') !== 'true' ? b : null;
    }, 2000);
    if (!done) return fail('nodone');
    done.click();
    return (await waitFor(() => !document.querySelector('input[name="deckTitle"]'), 5000)) ? { ok: true } : { ok: false, reason: 'nochange' };
  }
  // Delete Deck on the deck's Edit page, then X Pro's own confirm (Sweeter
  // asked first).
  async function deleteDeck(id) {
    if (dialogOpen()) return { ok: false, reason: 'busy' };
    routeTo('/i/decks/' + id + '/edit');
    const del = await waitFor(() => document.querySelector('input[name="deckTitle"]') && named('Delete Deck'), 4000);
    if (!del) {
      leaveDeckPage();
      return { ok: false, reason: 'noopen' };
    }
    del.click();
    const yes = await waitFor(() => {
      const d = document.querySelector('[data-testid="confirmationSheetDialog"]');
      return d && /delete/i.test(d.innerText) ? d.querySelector('[data-testid="confirmationSheetConfirm"]') : null;
    }, 2500);
    if (!yes) {
      leaveDeckPage();
      return { ok: false, reason: 'noconfirm' };
    }
    yes.click();
    return (await waitFor(() => !document.querySelector('input[name="deckTitle"]') && !document.querySelector('[data-testid="confirmationSheetDialog"]'), 5000)) ? { ok: true } : { ok: false, reason: 'nochange' };
  }
  // Manage Decks: pin or unpin one deck, or move it up or down (delta),
  // then Done.
  async function manageDeck(id, op, delta) {
    if (dialogOpen()) return { ok: false, reason: 'busy' };
    routeTo('/i/decks/manage');
    const list = () => document.querySelector('[data-rfd-droppable-id="gryphon-manage-decks"]');
    const row = () => {
      const l = list();
      return l ? l.querySelector('[data-rfd-draggable-id="' + CSS.escape(id) + '"]') : null;
    };
    if (!(await waitFor(row, 4000))) {
      leaveDeckPage();
      return { ok: false, reason: 'noopen' };
    }
    if (op === 'pin' || op === 'unpin') {
      const b = row().querySelector('[aria-label^="' + (op === 'pin' ? 'Pin' : 'Unpin') + ' Deck "]');
      if (!b || b.getAttribute('aria-disabled') === 'true') {
        leaveDeckPage();
        return { ok: false, reason: op === 'unpin' ? 'lastpinned' : 'nopin' };
      }
      b.click();
      if (!(await waitFor(() => row() && row().querySelector('[aria-label^="' + (op === 'pin' ? 'Unpin' : 'Pin') + ' Deck "]'), 1500))) {
        leaveDeckPage();
        return { ok: false, reason: 'nochange' };
      }
    } else {
      const order = () => Array.from(list().querySelectorAll('[data-rfd-draggable-id]')).map((x) => x.getAttribute('data-rfd-draggable-id')).join('|');
      const before = order();
      const keys = [[32, ' ']];
      for (let i = 0; i < Math.abs(delta); i++) keys.push(delta > 0 ? [40, 'ArrowDown'] : [38, 'ArrowUp']);
      keys.push([32, ' ']);
      const t0 = Date.now();
      window.postMessage({ __sweeterKeys: 1, deck: id, keys }, location.origin);
      const moved = await waitFor(() => order() !== before, 1500 + keys.length * 160);
      const left = keys.length * 150 + 100 - (Date.now() - t0);
      if (left > 0) await wait(left);
      if (!moved) {
        window.postMessage({ __sweeterKeys: 1, deck: id, keys: [[27, 'Escape']] }, location.origin);
        leaveDeckPage();
        return { ok: false, reason: 'nomove' };
      }
    }
    const done = named('Done');
    if (!done) {
      leaveDeckPage();
      return { ok: false, reason: 'nodone' };
    }
    done.click();
    return (await waitFor(() => !list(), 4000)) ? { ok: true } : { ok: false, reason: 'nochange' };
  }

  function undoRemove() {
    const t = document.querySelector('[data-testid="undoDeleteToast"]');
    const b = t && Array.from(t.querySelectorAll('button,[role="button"]')).find((x) => (x.textContent || '').trim() === 'Undo');
    if (!b) return false;
    b.click();
    return true;
  }

  // Stacks: “Go back in stack” while deeper than one level, “Close stack”
  // at the last one. One level, `all` of them, or a number of levels.
  function stackButton(w) {
    const i = w && (w.querySelector('[data-testid="action-icon_Go back in stack"]') || w.querySelector('[data-testid="action-icon_Close stack"]'));
    return i ? i.closest('button,[role="button"]') || i : null;
  }
  async function popStack(mapping, all) {
    const at = () => (mapping && mapping.id ? columnWrap(mapping.id) : null) || wrapOf(mapping && mapping.dom && mapping.dom.el);
    let popped = false;
    const n = typeof all === 'number' ? Math.max(1, Math.min(8, all)) : all ? 20 : 1;
    for (let i = 0; i < n; i++) {
      const b = stackButton(at());
      if (!b) break;
      b.click();
      popped = true;
      await waitFor(() => stackButton(at()) !== b, 1500);
    }
    return popped;
  }

  // The test ID sits on the button’s <svg> icon, and an SVG element has no
  // click() method (verified): press the button around it.
  function pressClose(icon) {
    const btn = icon.closest('[role="button"], button');
    if (btn) btn.click();
    else icon.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }

  // X Pro replaces the column’s element when it opens a stack, so the one
  // Sweeter holds may be detached: fall back to the only open stack, then to
  // the column at the same position.
  function closeDetail(mapping) {
    if (mapping && mapping.id && columnWrap(mapping.id) && stackButton(columnWrap(mapping.id))) {
      popStack(mapping, true);
      return true;
    }
    // Upward from a column element, but never past its own wrapper.
    const from = (el) => {
      const top = wrapOf(el);
      let box = el;
      for (let i = 0; i < 12 && box; i++) {
        const b = box.querySelector && box.querySelector('[data-testid="action-icon_Close stack"]');
        if (b && allowed(b)) {
          pressClose(b);
          return true;
        }
        if (box === top) break;
        box = box.parentElement;
      }
      return false;
    };
    // The column is on the page and shows no stack: nothing to close.
    const wrap = mapping && mapping.id ? columnWrap(mapping.id) : null;
    if (wrap) return from(wrap.querySelector('[data-testid="multi-column-layout-column-content"]') || wrap);
    const dom = mapping && mapping.dom;
    if (dom && dom.el.isConnected && from(dom.el)) return true;
    const open = Array.from(document.querySelectorAll('[data-testid="action-icon_Close stack"]')).filter(allowed);
    if (open.length === 1) {
      pressClose(open[0]);
      return true;
    }
    const col = dom && typeof dom.idx === 'number' ? domColumns()[dom.idx] : null;
    return !!(col && from(col.el));
  }

  // While Sweeter covers X Pro, X Pro's page is visibility:hidden (app.js).
  // Focus, selections and innerText need it visible, so the few actions
  // that type into X Pro lift it for their duration (and a moment more for
  // keys sent after they return). Nested calls share one lift.
  let acting = 0;
  async function awake(fn, linger) {
    if (acting++ === 0) document.documentElement.classList.add('sweeter-acting');
    try {
      return await fn();
    } finally {
      setTimeout(() => {
        if (--acting === 0) document.documentElement.classList.remove('sweeter-acting');
      }, linger || 0);
    }
  }
  const lifted = (fn, linger) => (...args) => awake(() => fn(...args), linger);

  Sweeter.xpro = { sortReplies, translatePost, translateBio, openDownvote, undoDownvote, profileOffers, setBell, readAbout, canAdd, makeCopy, convertToSearch, changeBack, moveToDeck, openReportList, addBookmarks, canClear, moveColumn: lifted(moveColumn, 300), stackToColumn, conversationToColumn, profileToColumn, renameColumn: lifted(renameColumn), clearInXPro, showLatestInXPro, openSearchEditor, editSearch: lifted(editSearch), drawerOpen: (id) => drawerOpen(id), closeDrawer, switchDeck, newDeck: () => deckLink('New Deck'), editDeck: () => deckLink('Edit Deck'), manageDecks: () => deckLink('Manage Decks'), deckDialogOpen, addColumn, openListPicker, chooseList, removePicker, addSearch: lifted(addSearch), addFromTab, removeColumn, undoRemove, popStack, wrappers, columnWrap, delegated: (mapping) => scopeOf(mapping) === false, viewerHandle, linksTo, openProfile, closeProfile, readFollowing, setFollowing, readProfileMenu, profileAction, readPostMenu, postAction, openFolders, profileTab, dialogOpen, openDetail, closeDetail, loadArticle, editorPoint, order, loadOlder, moreReplies, openTag, openSpelling, openActivity, openPeople, openNotified, listTab, listToColumn, unstacked, stackedSoon: (m, ms) => waitFor(() => !!scopeOf(m) && !!stackState(scopeOf(m)), ms || 400), stacked: (m) => !!scopeOf(m) && !!stackState(scopeOf(m)), backTo, knownFollowers, viewer, domColumns, findArticle, setLiked, setReposted, setBookmarked, votePoll, openComposer: lifted(openComposer), warmComposer, composerOpen, gifSearchOnce, gifClose, fillAndPost: lifted(fillAndPost), answerAltPrompt: lifted(answerAltPrompt), prefill: lifted(prefill), clearEditor: lifted(clearEditor), closePanel, composeEnd, openXDraft: lifted(openXDraft), deleteXDrafts: lifted(deleteXDrafts), saveXDraft: lifted(saveXDraft), saveDeck: lifted(saveDeck), deleteDeck: lifted(deleteDeck), manageDeck: lifted(manageDeck, 300), openListCreate, readCommunities };
})(typeof globalThis !== 'undefined' ? globalThis : this);
