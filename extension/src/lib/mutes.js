// Tweetbot-style mute filters: users, keywords, regular expressions,
// hashtags and clients, each with an optional expiry (1 day, 1 week,
// 1 month or forever). Like Tweetbot’s default, they apply to timelines
// and lists, not to notifications, unless the caller asks (compileNote).
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  const DURATIONS = { day: 864e5, week: 7 * 864e5, month: 30 * 864e5, forever: null };

  // Turns one typed token into a rule, or null when it cannot be one.
  //   airdrop        keyword
  //   /^gm\b/i       regular expression
  //   @someone       user
  //   #tag           hashtag
  //   via:Client     client (the post’s source app)
  function parse(token, duration, now) {
    const t = String(token || '').trim();
    if (!t) return null;
    const ms = DURATIONS[duration || 'forever'];
    const expires = ms ? (now || Date.now()) + ms : null;
    const base = { id: Math.random().toString(36).slice(2, 10), expires, created: now || Date.now() };
    const re = /^\/(.+)\/([imsu]*)$/.exec(t);
    if (re) {
      try {
        new RegExp(re[1], re[2]);
      } catch {
        return null;
      }
      return Object.assign(base, { kind: 'regex', value: re[1], flags: re[2] });
    }
    if (/^via:/i.test(t)) return t.slice(4).trim() ? Object.assign(base, { kind: 'client', value: t.slice(4).trim() }) : null;
    if (t[0] === '@') return t.length > 1 ? Object.assign(base, { kind: 'user', value: t.slice(1).toLowerCase() }) : null;
    if (t[0] === '#') return t.length > 1 ? Object.assign(base, { kind: 'hashtag', value: t.slice(1).toLowerCase() }) : null;
    return Object.assign(base, { kind: 'keyword', value: t });
  }

  function label(rule) {
    switch (rule.kind) {
      case 'regex':
        return '/' + rule.value + '/' + (rule.flags || '');
      case 'client':
        return 'via:' + rule.value;
      case 'user':
        return '@' + rule.value;
      case 'hashtag':
        return '#' + rule.value;
      default:
        return rule.value;
    }
  }

  function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // A keyword made of word characters matches whole words only, so “art”
  // does not mute “start”. Anything else matches as a substring.
  const WORD_KW_RE = /^[\p{L}\p{N}_](.*[\p{L}\p{N}_])?$/u;
  function keywordSpec(value) {
    const v = String(value);
    if (WORD_KW_RE.test(v)) {
      const escaped = escapeRe(v);
      const re = new RegExp('(^|[^\\p{L}\\p{N}_])' + escaped + '(?=$|[^\\p{L}\\p{N}_])', 'iu');
      return { raw: true, word: escaped, test: (s) => re.test(s) };
    }
    const low = v.toLowerCase();
    return { raw: false, word: null, test: (s) => s.includes(low) };
  }

  // Every text of a post a reader sees: its own words, X's translation of
  // them (whichever of the two shows), each image's
  // description, its poll's choices, its link card's title and
  // description, its X Article's title, and the same for the post it
  // quotes. Each is tested on its own, so /^gm/ still means a start.
  // Cached per immutable post object so repeated filter/render passes and
  // multiple mute rules avoid rebuilding the same array.
  const seenCache = new WeakMap();
  function seenEntry(p) {
    let entry = seenCache.get(p);
    if (entry) return entry;
    const raw = [];
    const add = (q) => {
      if (!q || q.unavailable) return;
      if (q.plain) raw.push(q.plain);
      if (q.tr) raw.push(q.tr.plain);
      const media = q.media;
      if (media) for (let i = 0; i < media.length; i++) if (media[i] && media[i].alt) raw.push(media[i].alt);
      const c = q.card;
      if (c && c.kind === 'poll') {
        const ch = c.choices;
        if (ch) for (let i = 0; i < ch.length; i++) if (ch[i] && ch[i].label) raw.push(ch[i].label);
      } else if (c) {
        if (c.title) raw.push(c.title);
        if (c.description) raw.push(c.description);
      }
      if (q.article && q.article.title) raw.push(q.article.title);
    };
    add(p);
    add(p.quote);
    // The one the quoted post quotes, which shows as a small preview.
    add(p.quote && p.quote.quote);
    entry = { raw, low: null };
    seenCache.set(p, entry);
    return entry;
  }
  function seenText(p) {
    return seenEntry(p).raw;
  }
  function seenLow(entry) {
    if (!entry.low) entry.low = entry.raw.map((s) => s.toLowerCase());
    return entry.low;
  }
  const quoted = (p) => (p.quote && !p.quote.unavailable ? p.quote : null);

  // Returns a function post -> matching rule (or null). Preserves first-rule-
  // wins ordering while evaluating user, hashtag, and client mutes in O(1)
  // and reusing cached seenText across all text rules.
  function compile(rules, now) {
    const t = now || Date.now();
    const live = (rules || []).filter((r) => !r.expires || r.expires > t);
    if (!live.length) return () => null;
    const userMap = new Map();
    const hashMap = new Map();
    const clientMap = new Map();
    const textTests = [];
    const wordPatterns = [];
    for (let i = 0; i < live.length; i++) {
      const r = live[i];
      switch (r.kind) {
        case 'user':
          if (!userMap.has(r.value)) userMap.set(r.value, i);
          break;
        case 'hashtag':
          if (!hashMap.has(r.value)) hashMap.set(r.value, i);
          break;
        case 'client': {
          const c = r.value.toLowerCase();
          if (!clientMap.has(c)) clientMap.set(c, i);
          break;
        }
        case 'regex': {
          let re;
          try {
            re = new RegExp(r.value, r.flags || '');
          } catch {
            break;
          }
          textTests.push({
            idx: i,
            raw: true,
            isWord: false,
            test: (s) => {
              re.lastIndex = 0;
              return re.test(s);
            },
          });
          break;
        }
        default: {
          const spec = keywordSpec(r.value);
          if (spec.word) wordPatterns.push(spec.word);
          textTests.push({ idx: i, raw: spec.raw, isWord: !!spec.word, test: spec.test });
          break;
        }
      }
    }
    const anyWordRe = wordPatterns.length > 1
      ? new RegExp('(^|[^\\p{L}\\p{N}_])(?:' + wordPatterns.join('|') + ')(?=$|[^\\p{L}\\p{N}_])', 'iu')
      : null;
    const hasUsers = userMap.size > 0;
    const hasHashes = hashMap.size > 0;
    const hasClients = clientMap.size > 0;
    const hasText = textTests.length > 0;
    return function match(p) {
      if (!p || p.unavailable) return null;
      let best = Infinity;
      const q = hasUsers || hasHashes ? quoted(p) : null;
      if (hasUsers) {
        let hit = userMap.get(p.author.handle.toLowerCase());
        if (hit !== undefined && hit < best) best = hit;
        if (p.repostedBy) {
          hit = userMap.get(p.repostedBy.handle.toLowerCase());
          if (hit !== undefined && hit < best) best = hit;
        }
        for (let x = q; x; x = quoted(x)) {
          hit = userMap.get(String(x.author.handle).toLowerCase());
          if (hit !== undefined && hit < best) best = hit;
        }
      }
      if (hasHashes) {
        const ph = p.hashtags;
        if (ph) for (let i = 0; i < ph.length; i++) {
          const hit = hashMap.get(ph[i]);
          if (hit !== undefined && hit < best) best = hit;
        }
        for (let x = q; x; x = quoted(x)) for (const tag of x.hashtags || []) {
          const hit = hashMap.get(tag);
          if (hit !== undefined && hit < best) best = hit;
        }
      }
      if (hasClients && p.source) {
        const hit = clientMap.get(String(p.source).toLowerCase());
        if (hit !== undefined && hit < best) best = hit;
      }
      if (hasText && best > textTests[0].idx) {
        const entry = seenEntry(p);
        const raw = entry.raw;
        if (raw.length) {
          let low = null;
          let wordHit = null;
          for (let i = 0; i < textTests.length; i++) {
            const tt = textTests[i];
            if (tt.idx >= best) break;
            if (tt.isWord && anyWordRe) {
              if (wordHit === null) {
                wordHit = false;
                for (let j = 0; j < raw.length; j++) {
                  if (anyWordRe.test(raw[j])) {
                    wordHit = true;
                    break;
                  }
                }
              }
              if (!wordHit) continue;
            }
            const arr = tt.raw ? raw : (low || (low = seenLow(entry)));
            for (let j = 0; j < arr.length; j++) {
              if (tt.test(arr[j])) {
                best = tt.idx;
                break;
              }
            }
          }
        }
      }
      return best < Infinity ? live[best] : null;
    };
  }

  // Returns a function notification -> true when the mutes hide it: its
  // post is muted, or (for @user rules) anyone who acted on it is muted.
  // A like by a muted user and an unmuted one hides both, as one row.
  function compileNote(rules, now) {
    const t = now || Date.now();
    const match = compile(rules, t);
    const users = new Set((rules || []).filter((r) => r.kind === 'user' && (!r.expires || r.expires > t)).map((r) => r.value));
    return function hidden(n) {
      if (!n) return false;
      if (n.target && match(n.target)) return true;
      return (n.users || []).some((u) => u && users.has(String(u.handle).toLowerCase()));
    };
  }

  Sweeter.mutes = { parse, compile, compileNote, label, seenText, DURATIONS };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sweeter.mutes;
})(typeof globalThis !== 'undefined' ? globalThis : this);
