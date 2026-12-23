// @handle suggestions for the compose window: the handle being typed, and
// the people Sweeter has seen who match it, best first. The people come
// from posts and notifications X Pro already loaded; nothing is asked of X.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  // The @handle the caret is in: where it starts (its @), where it ends,
  // and what is typed up to the caret. null when there is none: an email
  // address or a link's /@name is not a mention, and X's handles are up to
  // 15 letters, digits and underscores.
  function handleAt(text, caret) {
    const m = /(^|[^\w@./:=&+-])@(\w{0,15})$/.exec(text.slice(Math.max(0, caret - 17), caret));
    if (!m) return null;
    const rest = /^\w*/.exec(text.slice(caret))[0].length;
    if (m[2].length + rest > 15) return null;
    // The cut at 17 may hide what comes before the @.
    const start = caret - m[2].length - 1;
    if (start > 0 && /[\w@./:=&+-]/.test(text[start - 1])) return null;
    return { start, end: caret + rest, q: m[2] };
  }

  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const WORD_SPLIT = /[^\p{L}\p{N}_]+/u;
  // Cache folded handle + display-name words per person object so typing
  // @handles across 5,000+ people avoids 5,000 NFD normalizes per keystroke.
  const indexCache = new WeakMap();
  function indexOf(p) {
    let entry = indexCache.get(p);
    if (entry && entry.handle === p.handle && entry.name === p.name) return entry;
    const hl = p.handle.toLowerCase();
    const name = p.name || '';
    const words = name ? fold(name).split(WORD_SPLIT).filter(Boolean) : [];
    entry = { handle: p.handle, name, hl, words };
    indexCache.set(p, entry);
    return entry;
  }

  // How well a person matches: 4 the handle itself, 3 the start of the
  // handle or the name, 2 the start of a later word in the name, 1 inside
  // the handle, 0 not at all.
  function match(idx, q) {
    if (!q) return 3;
    const hl = idx.hl;
    if (hl === q) return 4;
    const words = idx.words;
    if (hl.startsWith(q) || (words.length && words[0].startsWith(q))) return 3;
    for (let i = 1; i < words.length; i++) if (words[i].startsWith(q)) return 2;
    return q.length > 1 && hl.includes(q) ? 1 : 0;
  }

  function cmpRow(a, b) {
    return (
      b.m - a.m ||
      b.near - a.near ||
      b.used - a.used ||
      b.tie - a.tie ||
      a.hl.length - b.hl.length ||
      (a.hl < b.hl ? -1 : a.hl > b.hl ? 1 : 0)
    );
  }

  // The people who match, best first. Each is { handle, name, following,
  // followedBy, … }. o.here: handles in the post being answered, nearest
  // first; o.recent: handles mentioned before, newest first; o.me: the
  // reader's own handle, left out; o.seen: handle -> how often seen.
  function suggest(people, q, o) {
    o = o || {};
    const ql = String(q || '').toLowerCase();
    const max = o.max || 6;
    const at = (list) => new Map((list || []).map((x, i) => [String(x).toLowerCase(), i]));
    const here = at(o.here);
    const recent = at(o.recent);
    const me = String(o.me || '').toLowerCase();
    // Bounded top-K insertion: keeps at most `max` sorted best rows in O(P * K)
    // instead of allocating and sorting up to 5,000 matches just to slice 6.
    const top = [];
    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      const idx = indexOf(p);
      const hl = idx.hl;
      if (hl === me) continue;
      const m = match(idx, ql);
      if (!m) continue;
      const seen = (o.seen && o.seen.get(hl)) || 0;
      const near = here.has(hl) ? 1000 - here.get(hl) : 0;
      const used = recent.has(hl) ? 200 - recent.get(hl) : 0;
      const row = { p, hl, m, near, used, tie: (p.following ? 40 : 0) + (p.followedBy ? 20 : 0) + Math.min(19, seen) };
      if (top.length < max) {
        let pos = top.length;
        while (pos > 0 && cmpRow(row, top[pos - 1]) < 0) pos--;
        top.splice(pos, 0, row);
      } else if (cmpRow(row, top[max - 1]) < 0) {
        let pos = max - 1;
        while (pos > 0 && cmpRow(row, top[pos - 1]) < 0) pos--;
        top.splice(pos, 0, row);
        top.length = max;
      }
    }
    return top.map((r) => r.p);
  }

  // The handles a post's text mentions, once each, as written.
  function handlesIn(text) {
    const out = new Map();
    for (const m of String(text || '').matchAll(/(^|[^\w@./:=&+-])@(\w{1,15})(?!\w)/g)) if (!out.has(m[2].toLowerCase())) out.set(m[2].toLowerCase(), m[2]);
    return Array.from(out.values());
  }

  // Where a post being written mentions someone, as X will link it: [start,
  // end) in UTF-16 units. “.@name” and “RT@name” count; an email address and
  // a handle too long for X don't. links: draftLinks' ranges, whose @ is the address's.
  function mentionRanges(text, links) {
    const out = [];
    for (const m of String(text || '').matchAll(/(^|[^\w!#$%&*@＠]|(?:^|[^\w+~.-])[Rr][Tt])[@＠]\w{1,15}(?![\w@＠À-ÖØ-öø-ɏ]|:\/\/)/g)) {
      const start = m.index + m[1].length;
      const end = m.index + m[0].length;
      if (!(links || []).some((l) => start < l.end && end > l.start)) out.push({ start, end });
    }
    return out;
  }

  // ---------- #hashtags and $cashtags ----------
  // Where a post being written holds one, as X will link it: a hashtag has a
  // letter in it and nothing joined on before it; a cashtag is one to six
  // letters (and .X or _X), on its own.
  function tagRanges(text, links) {
    const out = [];
    const t = String(text || '');
    const add = (start, end) => {
      if (!(links || []).some((l) => start < l.end && end > l.start)) out.push({ start, end });
    };
    for (const m of t.matchAll(/(^|[^&\p{L}\p{M}\p{N}_/#＃])([#＃](?=[\p{N}_]*\p{L})[\p{L}\p{M}\p{N}_]+)(?![#＃]|:\/\/)/gu)) add(m.index + m[1].length, m.index + m[0].length);
    for (const m of t.matchAll(/(^|\s)(\$[a-z]{1,6}(?:[._][a-z]{1,2})?)(?=$|\s|[.,;:!?)"'’”](?![a-z0-9]))/gi)) add(m.index + m[1].length, m.index + m[0].length);
    return out.sort((a, b) => a.start - b.start);
  }

  // The tag the caret is in, as handleAt: null until a letter follows the #
  // or $ (a price is no cashtag).
  function tagAt(text, caret) {
    const m = /(^|[^&\p{L}\p{M}\p{N}_/#＃$])([#＃][\p{L}\p{M}\p{N}_]{1,50}|\$[a-z]{1,6})$/iu.exec(text.slice(Math.max(0, caret - 53), caret));
    if (!m || (m[2][0] !== '$' && !/\p{L}/u.test(m[2]))) return null;
    const rest = (m[2][0] === '$' ? /^[a-z]*/i : /^[\p{L}\p{M}\p{N}_]*/u).exec(text.slice(caret))[0].length;
    return { start: caret - m[2].length, end: caret + rest, q: m[2].replace('＃', '#') };
  }

  // The tags in texts, most used first: [{ tag, n }], each as it is written
  // most often.
  function countTags(texts) {
    const all = new Map();
    for (const t of texts) {
      const s = String(t || '');
      if (!/[#＃$]/.test(s)) continue;
      const once = new Set();
      for (const r of tagRanges(s)) {
        const tag = s.slice(r.start, r.end).replace('＃', '#');
        const k = tag.toLowerCase();
        if (once.has(k)) continue;
        once.add(k);
        const e = all.get(k) || { n: 0, as: new Map() };
        e.n++;
        e.as.set(tag, (e.as.get(tag) || 0) + 1);
        all.set(k, e);
      }
    }
    return Array.from(all.values(), (e) => ({ tag: Array.from(e.as).sort((a, b) => b[1] - a[1])[0][0], n: e.n })).sort((a, b) => b.n - a.n);
  }

  // Up to five that go on from what is typed; the tag typed whole isn't one.
  function suggestTags(tags, q) {
    const k = q.toLowerCase();
    return tags.filter((t) => t.tag.length > q.length && t.tag.toLowerCase().startsWith(k)).slice(0, 5);
  }

  // ---------- the people the reader follows, as saved ----------
  // { account: { next, at, list: Map(handle -> person) } }, per signed-in
  // account, both keys lowercase. Saved as one string of short rows, as
  // it can hold thousands: [handle, name, picture, badge, bits]. next: when
  // to read the whole list again; at: when the account was last here (the
  // ones used longest ago go first).
  const PIC = 'https://pbs.twimg.com/profile_images/';
  const BADGES = ['', 'blue', 'gold', 'gray'];
  const FOLLOWS_MAX = 4000;
  const ACCOUNTS_MAX = 4;

  function followed(u) {
    return { handle: u.handle, name: u.name || u.handle, avatar: u.avatar || '', badge: u.badge || null, square: !!u.square, following: true, followedBy: !!u.followedBy };
  }

  function packFollows(all) {
    const out = {};
    for (const [me, f] of Object.entries(all).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, ACCOUNTS_MAX)) {
      const rows = Array.from(f.list.values()).slice(0, FOLLOWS_MAX);
      out[me] = { next: f.next, at: f.at || 0, list: rows.map((u) => [u.handle, u.name === u.handle ? '' : u.name, u.avatar.startsWith(PIC) ? u.avatar.slice(PIC.length) : u.avatar, Math.max(0, BADGES.indexOf(u.badge || '')), (u.square ? 1 : 0) + (u.followedBy ? 2 : 0)]) };
    }
    return JSON.stringify(out);
  }

  function unpackFollows(text) {
    const all = {};
    let o = null;
    try {
      o = JSON.parse(text || '{}');
    } catch (e) {}
    for (const [me, f] of Object.entries(o || {})) {
      if (!f || !Array.isArray(f.list)) continue;
      const list = new Map();
      for (const r of f.list) {
        if (!Array.isArray(r) || !/^\w{1,15}$/.test(r[0])) continue;
        const pic = String(r[2] || '');
        list.set(r[0].toLowerCase(), followed({ handle: r[0], name: String(r[1] || ''), avatar: pic && !/^https:/.test(pic) ? PIC + pic : pic, badge: BADGES[r[3]] || null, square: !!(r[4] & 1), followedBy: !!(r[4] & 2) }));
      }
      all[me] = { next: Number(f.next) || 0, at: Number(f.at) || 0, list };
    }
    return all;
  }

  Sweeter.people = { handleAt, suggest, handlesIn, mentionRanges, tagRanges, tagAt, countTags, suggestTags, followed, packFollows, unpackFollows, FOLLOWS_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sweeter.people;
})(typeof globalThis !== 'undefined' ? globalThis : this);
