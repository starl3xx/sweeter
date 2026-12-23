// Ivory-style timeline filters and Find. Both work on the posts a column
// has already loaded (Sweeter never asks X for more), and both only choose
// what to show: mutes still apply first.
//
// A column can have several filters on at once; a post must pass all of
// them. Quick filters are built in. A custom filter has words to include
// and exclude, plus rules matched All or Any, as in Ivory.
//
// Notification columns have their own type filters (NOTE_QUICK): those
// choose whole notifications by kind, and any one selected type shows.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  // Any post that answers another one, a thread’s own continuations
  // included, so “No replies” leaves only posts that start something.
  function isReply(p) {
    return !!p.replyTo;
  }

  // The media the reader sees: the post’s own, then the quoted post’s.
  function hasMedia(p) {
    if (p.media && p.media.length > 0) return true;
    const q = p.quote;
    return !!(q && !q.unavailable && q.media && q.media.length > 0);
  }

  // A GIF plays like a video, so it counts as one.
  function isVideo(m) {
    return m.type === 'video' || m.type === 'gif';
  }
  function hasVideo(p) {
    if (p.media && p.media.some(isVideo)) return true;
    const q = p.quote;
    return !!(q && !q.unavailable && q.media && q.media.some(isVideo));
  }

  // What a rule can test on one post. ctx carries what the post alone
  // cannot say (today only ctx.unread(p), from the column).
  const TESTS = {
    media: hasMedia,
    video: hasVideo,
    links: (p) => (p.links && p.links.length > 0) || !!(p.card && p.card.kind !== 'poll'),
    // Mentions in the text the reader sees, not X’s hidden reply prefix.
    mentions: (p) => /(^|[^\w@])@\w{1,15}/.test(p.plain || ''),
    hashtags: (p) => p.hashtags.length > 0,
    // A quote of a deleted post is still a quote.
    quotes: (p) => !!p.quote,
    reposts: (p) => !!p.repostedBy,
    replies: isReply,
    // Any checkmark: blue, gold or gray.
    verified: (p) => !!(p.author.verified || p.author.badge),
    following: (p) => !!p.author.following,
    followers: (p) => !!p.author.followedBy,
    // Without a ctx nothing is known to be unread, so nothing passes.
    unread: (p, ctx) => !!(ctx && ctx.unread && ctx.unread(p)),
  };

  const CRITERIA = [
    ['media', 'Media'],
    ['video', 'Video'],
    ['links', 'Links'],
    ['mentions', 'Mentions'],
    ['hashtags', 'Hashtags'],
    ['quotes', 'Quotes'],
    ['reposts', 'Reposts'],
    ['replies', 'Replies'],
    ['verified', 'Verified accounts'],
    ['following', 'People you follow'],
    ['followers', 'People who follow you'],
  ];

  // New quick filters go at the end, so ⌥1 to ⌥5 keep their meaning.
  const QUICK = [
    { id: 'q:media', name: 'Media only', short: 'Media', rules: [{ k: 'media' }] },
    { id: 'q:links', name: 'Links only', short: 'Links', rules: [{ k: 'links' }] },
    { id: 'q:noReposts', name: 'No reposts', short: 'No reposts', rules: [{ k: 'reposts', not: true }] },
    { id: 'q:noReplies', name: 'No replies', short: 'No replies', rules: [{ k: 'replies', not: true }] },
    { id: 'q:mutuals', name: 'Mutuals', short: 'Mutuals', match: 'all', rules: [{ k: 'following' }, { k: 'followers' }] },
    { id: 'q:video', name: 'Video only', short: 'Video', rules: [{ k: 'video' }] },
    { id: 'q:noQuotes', name: 'No quotes', short: 'No quotes', rules: [{ k: 'quotes', not: true }] },
    { id: 'q:unread', name: 'Unread only', short: 'Unread', rules: [{ k: 'unread' }] },
  ];

  // Notification types. A block is { kind: 'notification', n }, or a post
  // or thread (X sends mentions and replies as plain posts).
  const noteIcon = (b) => (b.kind === 'notification' && b.n ? b.n.icon : null);
  const KNOWN_ICONS = ['reply', 'like', 'repost', 'follow'];
  const NOTE_QUICK = [
    { id: 'n:mentions', name: 'Mentions and replies', short: 'Mentions', match: (b) => b.kind === 'post' || b.kind === 'thread' || noteIcon(b) === 'reply' },
    { id: 'n:likes', name: 'Likes', short: 'Likes', match: (b) => noteIcon(b) === 'like' },
    { id: 'n:reposts', name: 'Reposts', short: 'Reposts', match: (b) => noteIcon(b) === 'repost' },
    { id: 'n:follows', name: 'Follows', short: 'Follows', match: (b) => noteIcon(b) === 'follow' },
    { id: 'n:other', name: 'Everything else', short: 'Other', match: (b) => b.kind === 'notification' && !KNOWN_ICONS.includes(noteIcon(b)) },
    // Not a type: it narrows whichever types are on (buildNote).
    { id: 'n:following', name: 'From people you follow', short: 'Following', match: (b) => (b.kind === 'notification' && b.n ? b.n.users.some((u) => u.following) : b.kind === 'post' ? !!b.post.author.following : b.kind === 'thread' ? b.posts.some((p) => p.author.following) : false) },
  ];

  // Everything a word can match: the text, the author, link addresses (so a
  // domain works as a word), the link card and the quoted post. Cached per
  // immutable post object across filters, Find keystrokes, and re-renders.
  // A translated post matches in both languages, whichever one shows.
  const hayCache = new WeakMap();
  function haystack(p) {
    let hit = hayCache.get(p);
    if (hit !== undefined) return hit;
    const parts = [p.plain || '', p.author.name, '@' + p.author.handle];
    if (p.tr) parts.push(p.tr.plain);
    if (p.links && p.links.length) parts.push(p.links.join(' '));
    if (p.card && p.card.kind !== 'poll') parts.push(p.card.url || '', p.card.domain || '', p.card.title || '');
    if (p.article) parts.push(p.article.title || '');
    if (p.quote && !p.quote.unavailable) parts.push(p.quote.plain || '', p.quote.tr ? p.quote.tr.plain : '', '@' + p.quote.author.handle);
    hit = parts.join(' \n ').toLowerCase();
    hayCache.set(p, hit);
    return hit;
  }

  // A term made of word characters matches whole words (“art” does not
  // match “start”), like the mute filters; anything else is a substring.
  function term(w) {
    const t = w.toLowerCase();
    if (/^\w+$/.test(t)) {
      const re = new RegExp('(^|[^\\w])' + t + '(?![\\w])');
      return (hay) => re.test(hay);
    }
    return (hay) => hay.includes(t);
  }

  // “a, b OR c” is three alternatives.
  function words(s) {
    return String(s || '')
      .split(/,|\s+OR\s+/)
      .map((x) => x.trim())
      .filter(Boolean);
  }

  // At least so many likes, reposts, or replies: X Pro offers these only
  // inside a search query (min_faves and the rest). The counts are X's,
  // as of the post's last fetch. { like, repost, reply }, 0 for none.
  const MINS = [
    ['like', 'likes'],
    ['repost', 'reposts'],
    ['reply', 'replies'],
  ];
  function mins(f) {
    const out = {};
    for (const [k] of MINS) {
      const n = Math.floor(Number(f && f.min && f.min[k]));
      if (n > 0) out[k] = n;
    }
    return out;
  }
  // Languages as X tags posts (its lang codes: en, ja, pt, zh-tw...).
  // X tags a post with no words to read zxx, and one it can't tell und;
  // those (and its q* codes for media, cashtags and the like) always pass,
  // so “English” keeps photos.
  function langs(s) {
    return String(s || '')
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((x) => /^[a-z]{2,3}(-[a-z0-9]{2,4})?$/.test(x));
  }
  const WORDLESS = /^(zxx|und|art|q[a-z]{2})$/;
  function inLangs(p, list) {
    const l = String(p.lang || '').toLowerCase();
    if (!l || WORDLESS.test(l)) return true;
    return list.some((x) => l === x || l.startsWith(x + '-') || x.startsWith(l + '-'));
  }

  // ctx is optional; see TESTS.
  function compile(f, ctx) {
    if (!f) return null;
    const inc = words(f.include).map(term);
    const exc = words(f.exclude).map(term);
    const rules = (f.rules || []).filter((r) => TESTS[r.k]);
    const any = f.match === 'any';
    const least = Object.entries(mins(f));
    const ls = langs(f.langs);
    return (p) => {
      if (inc.length || exc.length) {
        const hay = haystack(p);
        if (inc.length && !inc.some((t) => t(hay))) return false;
        if (exc.some((t) => t(hay))) return false;
      }
      for (const [k, n] of least) if (!p.counts || (p.counts[k] || 0) < n) return false;
      if (ls.length && !inLangs(p, ls)) return false;
      if (!rules.length) return true;
      if (any) {
        for (let i = 0; i < rules.length; i++) if (TESTS[rules[i].k](p, ctx) !== !!rules[i].not) return true;
        return false;
      }
      for (let i = 0; i < rules.length; i++) if (TESTS[rules[i].k](p, ctx) === !!rules[i].not) return false;
      return true;
    };
  }

  // Every filter a column can offer, in menu order (⌥1 is the first).
  function all(custom) {
    return QUICK.concat((custom || []).filter((f) => f && f.id));
  }

  // One test for the filters that are on, or null when none are.
  function build(ids, custom, ctx) {
    if (!ids || !ids.length) return null;
    const list = all(custom).filter((f) => ids.includes(f.id));
    if (!list.length) return null;
    const tests = list.map((f) => compile(f, ctx));
    return (p) => tests.every((t) => t(p));
  }

  // One test for a notification column’s type filters, or null when none
  // are on. Unlike post filters, a block shows when it is ANY selected type.
  // From people you follow narrows the types instead: a block shows when
  // it is a selected type (or any, with none) and comes from someone followed.
  function buildNote(ids) {
    if (!ids || !ids.length) return null;
    const list = NOTE_QUICK.filter((f) => ids.includes(f.id));
    if (!list.length) return null;
    const types = list.filter((f) => f.id !== 'n:following');
    const fol = list.find((f) => f.id === 'n:following');
    return (b) => !!b && (!types.length || types.some((f) => f.match(b))) && (!fol || fol.match(b));
  }

  // Find: every word must appear somewhere in the post (a substring, so a
  // partial word finds as you type).
  function terms(query) {
    return String(query || '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
  }

  function find(query) {
    const ts = terms(query);
    if (!ts.length) return null;
    return (p) => {
      const hay = haystack(p);
      return ts.every((t) => hay.includes(t));
    };
  }

  function findNote(query) {
    const ts = terms(query);
    if (!ts.length) return null;
    return (n) => {
      const hay = ((n.plain || '') + ' \n ' + (n.target && !n.target.unavailable ? (n.target.plain || '') + (n.target.tr ? ' \n ' + n.target.tr.plain : '') : '') + ' \n ' + (n.users || []).map((u) => u.name + ' @' + u.handle).join(' ')).toLowerCase();
      return ts.every((t) => hay.includes(t));
    };
  }

  function label(f) {
    return f.short || f.name || 'Filter';
  }

  // A notification column's digest: X's like and repost notifications for
  // one post within one clock hour become one row (the newest one's place,
  // time, and post), naming the first people and counting the rest. X's
  // own rows grow as more people like a post, so a count is the largest
  // any of them gave (its names plus its “and N others”), never less than
  // the people named. Everything else passes as it is.
  const DIGEST_OTHERS_RE = /^(.*?) and ([\d,]+) others?\b/;
  const DIGEST_NOUN_RE = /(?:liked|reposted) your (\w+)/;

  function digestNotes(list) {
    const esc = Sweeter.util.escapeHtml;
    const groups = new Map();
    const out = [];
    for (const item of list) {
      const b = item.b;
      const n = b.kind === 'notification' ? b.n : null;
      if (!n || (n.icon !== 'like' && n.icon !== 'repost') || !n.target || !n.target.id || !n.timeMs) {
        out.push(item);
        continue;
      }
      const k = n.target.id + ':' + Math.floor(n.timeMs / 3600000);
      let g = groups.get(k);
      if (!g) {
        g = { k, first: b, rows: [], at: out.length };
        groups.set(k, g);
        out.push(g);
      }
      g.rows.push(n);
    }
    return out.map((x) => {
      if (!x.rows) return x;
      if (x.rows.length === 1) return { b: x.first, posts: null };
      const tally = (icon) => {
        const rows = x.rows.filter((n) => n.icon === icon);
        const seen = new Map();
        let most = 0;
        for (const n of rows) {
          for (const u of n.users) if (u && u.handle && !seen.has(u.handle)) seen.set(u.handle, u);
          // “A, B and 3 others liked…”: the names in the text, then the rest
          // (X sends more avatars than it names, so they can't be added).
          const m = DIGEST_OTHERS_RE.exec(n.plain || '');
          most = Math.max(most, m ? m[1].split(/,\s*/).length + Number(m[2].replace(/,/g, '')) : n.users.length);
        }
        const users = Array.from(seen.values());
        return { users, count: Math.max(most, users.length), noun: rows.length ? (DIGEST_NOUN_RE.exec(rows[0].plain || '') || [])[1] || 'post' : 'post' };
      };
      const likes = tally('like');
      const reposts = tally('repost');
      // As X's own rows: parts, names linked to their profiles.
      const who = (t, verb) => {
        const named = t.users.slice(0, t.count > 3 ? 1 : 2);
        const rest = t.count - named.length;
        const out = [];
        named.forEach((u, i) => {
          if (i) out.push({ text: rest > 0 ? ', ' : ' and ' });
          out.push({ text: u.name, user: u });
        });
        if (rest > 0) out.push({ text: (named.length === 2 ? ',' : '') + ' and ' + rest + (rest === 1 ? ' other ' : ' others ') + verb });
        else out.push({ text: ' ' + verb });
        return out;
      };
      const noun = likes.count ? likes.noun : reposts.noun;
      const parts = likes.count && reposts.count
        ? who(likes, 'liked').concat([{ text: ' your ' + noun + ', and ' }], who(reposts, 'reposted'), [{ text: ' it' }])
        : who(likes.count ? likes : reposts, likes.count ? 'liked' : 'reposted').concat([{ text: ' your ' + noun }]);
      const html = parts.map((x) => (x.user ? '<b>' + esc(x.text) + '</b>' : esc(x.text))).join('');
      const newest = x.first.n;
      const likeHandles = new Set(likes.users.map((l) => l.handle));
      const users = likes.users.concat(reposts.users.filter((u) => !likeHandles.has(u.handle)));
      const n = Object.assign({}, newest, { id: 'digest:' + x.k, icon: likes.count >= reposts.count ? 'like' : 'repost', html, parts, plain: parts.map((x) => x.text).join(''), users: users.slice(0, 12) });
      return { b: Object.assign({}, x.first, { key: 'digest:' + x.k, n, digest: x.rows.length }), posts: null };
    });
  }

  Sweeter.filters = { digestNotes, TESTS, CRITERIA, MINS, mins, langs, QUICK, NOTE_QUICK, compile, build, buildNote, all, find, findNote, terms, label, isReply };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sweeter.filters;
})(typeof globalThis !== 'undefined' ? globalThis : this);
