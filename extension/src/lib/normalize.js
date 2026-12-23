// Converts X’s GraphQL timeline responses into Sweeter’s own small models.
//
// Every path below was read off live X Pro responses captured 2026-09-28.
// Users no longer carry `legacy`:
// name and screen_name live in `core`, the avatar in `avatar.image_url`.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});
  const { escapeHtml, snowflakeMs } = Sweeter.util;
  const { richText, plainText, editableText } = Sweeter.text;
  const markdown = Sweeter.markdown;

  // ---------- sources (one per X Pro column) ----------

  const PEOPLE = { Followers: ['followers:', 'Followers'], BlueVerifiedFollowers: ['verifiedfollowers:', 'Verified followers'], Following: ['following:', 'Following'] };

  // X's own search for a post's quotes.
  const QUOTES = /^quoted_tweet_id:(\d+)$/;
  // A search “instead”, exactly as typed (X corrects the spelling of the
  // plain one): another answer to the same words, so a source of its own,
  // marked with “!”. X Pro's tabs keep the link's source, so each tab is one.
  // X Pro's link after a replaced search says correction_click, without
  // “revert” (its loader.spellingHandler, module 41080).
  const productOf = (v) => {
    const p = v.product || 'Top';
    return /^spelling_(\w+_revert|correction)_click$/.test(v.querySource || '') ? p + '!' : p;
  };
  function sourceFor(op, vars) {
    const v = vars || {};
    switch (op) {
      case 'HomeLatestTimeline':
        return { key: 'home', kind: 'home', title: 'Home' };
      case 'HomeTimeline':
        return { key: 'home-foryou', kind: 'home', title: 'For You' };
      case 'NotificationsTimeline': {
        const t = String(v.timeline_type || 'All');
        return t === 'Mentions'
          ? { key: 'mentions', kind: 'notifications', title: 'Mentions' }
          : { key: 'notifications:' + t.toLowerCase(), kind: 'notifications', title: t === 'All' ? 'Notifications' : t };
      }
      case 'ListLatestTweetsTimeline':
        return v.listId ? { key: 'list:' + v.listId, kind: 'list', title: 'List', listId: String(v.listId) } : null;
      // A list column ordered Top (X Pro's bundle, module 45428): ranked, so
      // a source of its own (never merged, which needs time order).
      case 'ListRankedTweetsTimeline':
        return v.listId ? { key: 'listtop:' + v.listId, kind: 'list', title: 'List', listId: String(v.listId) } : null;
      // A Community, Top or Latest (rankingMode), and the posts of all your
      // Communities (X Pro's bundle, module 899844).
      case 'CommunityTweetsTimeline':
        return v.communityId ? { key: 'community:' + v.communityId, kind: 'community', title: 'Community' } : null;
      case 'CommunitiesMainPageTimeline':
        return { key: 'communities', kind: 'community', title: 'Communities' };
      // A bookmark folder (module 426820: bookmark_collection_id).
      case 'BookmarkFolderTimeline':
        return v.bookmark_collection_id ? { key: 'folder:' + v.bookmark_collection_id, kind: 'bookmarks', title: 'Bookmark folder' } : null;
      case 'SearchTimeline': {
        if (!v.rawQuery) return null;
        const q = QUOTES.exec(String(v.rawQuery).trim());
        return q ? { key: 'quotes:' + q[1], kind: 'quotes', title: 'Quotes' } : { key: 'search:' + v.rawQuery + ':' + productOf(v), kind: 'search', title: v.rawQuery };
      }
      // The replies a post's author hid, and a post's versions.
      case 'ModeratedTimeline':
        return v.rootTweetId ? { key: 'hidden:' + v.rootTweetId, kind: 'hidden', title: 'Hidden replies' } : null;
      case 'TweetEditHistory':
        return v.tweetId ? { key: 'history:' + v.tweetId, kind: 'history', title: 'Edit history' } : null;
      case 'UserTweets':
      case 'UserTweetsAndReplies':
      case 'UserMedia':
      case 'UserRepliesTimeline':
      case 'UserPhotoTimeline':
      case 'UserVideoTimeline':
        return v.userId ? { key: op + ':' + v.userId, kind: 'user', title: 'Profile' } : null;
      case 'UserOriginalsTimeline':
        // A profile column (verified 2026-09-30: X Pro’s profile column).
        return v.userId ? { key: 'user:' + v.userId, kind: 'user', title: 'Profile' } : null;
      case 'Likes':
        return v.userId ? { key: 'likes:' + v.userId, kind: 'likes', title: 'Likes' } : null;
      case 'Bookmarks':
        return { key: 'bookmarks', kind: 'bookmarks', title: 'Bookmarks' };
      // A person's followers or following, as a column of people.
      case 'Followers':
      case 'BlueVerifiedFollowers':
      case 'Following':
        return v.userId ? { key: PEOPLE[op][0] + v.userId, kind: 'people', title: PEOPLE[op][1] } : null;
      default:
        return null;
    }
  }

  // A list X Pro opens over a column, which Sweeter shows in the same place
  // (app.js openList): its id, by what X Pro asked for. A search's is by its
  // words and its tab. null: not one of them.
  function listFor(op, vars) {
    const v = vars || {};
    if (op === 'Favoriters') return v.tweetId ? 'likers:' + v.tweetId : null;
    if (op === 'Retweeters') return v.tweetId ? 'reposters:' + v.tweetId : null;
    if (op === 'TweetEditHistory') return v.tweetId ? 'history:' + v.tweetId : null;
    if (op === 'ModeratedTimeline') return v.rootTweetId ? 'hidden:' + v.rootTweetId : null;
    if (op === 'FollowersYouKnow') return v.userId ? 'known:' + v.userId : null;
    if (PEOPLE[op]) return v.userId ? PEOPLE[op][0] + v.userId : null;
    if (op !== 'SearchTimeline' || !v.rawQuery) return null;
    const quotes = QUOTES.exec(String(v.rawQuery).trim());
    return quotes ? 'quotes:' + quotes[1] : 'search:' + String(v.rawQuery).trim().toLowerCase() + ':' + productOf(v);
  }

  // ---------- users ----------

  const createdMsCache = new Map();
  function parseCreatedMs(raw) {
    if (!raw) return null;
    if (createdMsCache.has(raw)) return createdMsCache.get(raw);
    const ms = Date.parse(raw) || null;
    if (createdMsCache.size >= 2000) createdMsCache.delete(createdMsCache.keys().next().value);
    createdMsCache.set(raw, ms);
    return ms;
  }

  // What X writes by a name so nobody is misled: a parody, commentary or fan
  // account ("None" on every other), or one a program runs.
  const ACCOUNT_LABELS = { Parody: 'Parody account', Commentary: 'Commentary account', Fan: 'Fan account' };
  function accountLabel(u, label) {
    return ACCOUNT_LABELS[u.parody_commentary_fan_label] || (label && label.userLabelType === 'AutomatedLabel' ? 'Automated account' : '');
  }

  function user(u) {
    if (!u || u.__typename !== 'User') return null;
    const core = u.core || {};
    const legacy = u.legacy || {}; // older shape, kept as a fallback
    const handle = core.screen_name || legacy.screen_name;
    if (!handle) return null;
    // Checkmarks as X draws them (verified on live data: verification.verified
    // is never set; the type decides gold or gray, otherwise blue for X Premium).
    const vt = u.verification && u.verification.verified_type;
    const label = u.affiliates_highlighted_label && u.affiliates_highlighted_label.label;
    return {
      id: u.rest_id || u.id,
      name: core.name || legacy.name || handle,
      handle,
      avatar: (u.avatar && u.avatar.image_url) || legacy.profile_image_url_https || '',
      verified: !!u.is_blue_verified,
      verifiedType: vt || null,
      badge: vt === 'Business' ? 'gold' : vt === 'Government' ? 'gray' : u.is_blue_verified ? 'blue' : null,
      affiliate: label && label.badge && label.badge.url ? { name: label.description || '', badge: label.badge.url, url: (label.url && label.url.url) || '' } : null,
      label: accountLabel(u, label),
      protected: !!(u.privacy && u.privacy.protected),
      // Organizations choose a square avatar (profile_image_shape 'Square';
      // 165 of 600 accounts in the captures), which X draws as a rounded square.
      square: u.profile_image_shape === 'Square',
      // How the signed-in account relates to this one (for the Mutuals filter).
      following: !!((u.relationship_perspectives && u.relationship_perspectives.following) || legacy.following),
      followedBy: !!((u.relationship_perspectives && u.relationship_perspectives.followed_by) || legacy.followed_by),
      // When the account was made, and whether it keeps X's default picture
      // (for the reply shield). core.created_at in timelines, legacy before.
      createdMs: parseCreatedMs(core.created_at || legacy.created_at || ''),
      // What the card beside a name says (app.js showCard).
      about: (u.profile_bio && u.profile_bio.description) || '',
      fans: u.relationship_counts && u.relationship_counts.followers != null ? Number(u.relationship_counts.followers) : null,
      follows: u.relationship_counts && u.relationship_counts.following != null ? Number(u.relationship_counts.following) : null,
      defaultAvatar: !!legacy.default_profile_image || /\/default_profile_images\//.test((u.avatar && u.avatar.image_url) || legacy.profile_image_url_https || ''),
    };
  }

  function userFromResults(r) {
    return r && r.result ? user(r.result) : null;
  }

  // ---------- posts ----------

  function unwrap(r) {
    if (!r) return null;
    if (r.__typename === 'TweetWithVisibilityResults') return r.tweet || null;
    return r;
  }

  function sourceName(html) {
    const m = /<a[^>]*>([^<]*)<\/a>/.exec(html || '');
    return m ? m[1] : html || '';
  }

  function media(legacy) {
    const list = (legacy.extended_entities && legacy.extended_entities.media) || (legacy.entities && legacy.entities.media) || [];
    return list.map((m) => {
      const out = {
        type: m.type === 'animated_gif' ? 'gif' : m.type,
        url: m.media_url_https,
        w: m.original_info && m.original_info.width,
        h: m.original_info && m.original_info.height,
        alt: m.ext_alt_text || '',
        link: m.expanded_url || '',
      };
      if (m.video_info) {
        const mp4 = (m.video_info.variants || []).filter((v) => v.content_type === 'video/mp4').sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
        out.videoUrl = mp4.length ? mp4[0].url : null;
        out.durationMs = m.video_info.duration_millis || null;
        // The same video as a stream, the only copy with captions.
        const hls = (m.video_info.variants || []).find((v) => v.content_type === 'application/x-mpegURL');
        if (hls && m.type === 'video') out.hls = hls.url;
      }
      // The people its author tagged, and whose video it is (another
      // account's, shared: X says “From Name” under it).
      const tags = ((m.features && m.features.all && m.features.all.tags) || []).filter((t) => t && t.type === 'user' && t.screen_name);
      if (tags.length) out.tags = tags.map((t) => ({ handle: String(t.screen_name), name: String(t.name || t.screen_name) }));
      const from = m.additional_media_info && userFromResults(m.additional_media_info.source_user && m.additional_media_info.source_user.user_results);
      if (from) out.from = from;
      return out;
    });
  }

  function bindingMap(card) {
    const map = {};
    for (const b of (card && card.legacy && card.legacy.binding_values) || []) map[b.key] = b.value;
    return map;
  }

  function card(r, urls) {
    if (!r.card || !r.card.legacy) return null;
    const name = r.card.legacy.name || '';
    const b = bindingMap(r.card);
    const str = (k) => (b[k] && b[k].string_value) || '';
    const img = (k) => (b[k] && b[k].image_value && b[k].image_value.url) || '';
    if (/^poll\d/.test(name)) {
      const choices = [];
      for (let i = 1; i <= 4; i++) {
        if (!b['choice' + i + '_label']) break;
        choices.push({ label: str('choice' + i + '_label'), count: Number(str('choice' + i + '_count') || 0) });
      }
      // counts_are_final is a boolean_value, and selected_choice the
      // reader's vote, from 1 (X Pro's poll card, module 153256).
      const fin = b.counts_are_final || {};
      const sel = Number(str('selected_choice'));
      return { kind: 'poll', choices, ends: str('end_datetime_utc'), final: fin.boolean_value === true || fin.string_value === 'true', selected: Number.isInteger(sel) && sel >= 1 && sel <= choices.length ? sel : null };
    }
    // A Space (<n>:audiospace, seen 2026-10-14): only its id. X Pro asks
    // AudioSpaceById for the rest as it draws the card (spaceInfo).
    if (/:audiospace$/.test(name)) {
      const id = str('id');
      return /^[A-Za-z0-9]+$/.test(id) ? { kind: 'space', id, url: 'https://x.com/i/spaces/' + id } : null;
    }
    // A live video on X (<n>:broadcast): its title, still, and whether it
    // was live when X sent the post.
    if (/:broadcast$/.test(name)) {
      const url = str('broadcast_url');
      if (!/^https:\/\/(x|twitter)\.com\/i\/broadcasts\//.test(url)) return null;
      return {
        kind: 'large',
        title: str('broadcast_title') || 'Live video',
        description: '',
        domain: str('broadcaster_display_name') || 'X',
        url,
        image: img('broadcast_thumbnail_large') || img('broadcast_thumbnail') || img('broadcast_thumbnail_small') || '',
        live: str('broadcast_state') === 'RUNNING',
        // The stream's key: it marks a live video's card (data-bkey).
        mediaKey: /^[A-Za-z0-9_-]+$/.test(str('broadcast_media_key')) ? str('broadcast_media_key') : '',
        play: true,
      };
    }
    const title = str('title');
    if (!title) return null;
    const tco = str('card_url') || r.card.legacy.url || '';
    const match = (urls || []).find((u) => u.url === tco);
    // A video page (YouTube and the like) is a player card, with its own still.
    const player = name === 'player';
    const out = {
      kind: name === 'summary_large_image' || (player && (b.player_image_large || b.player_image)) ? 'large' : 'summary',
      title,
      description: str('description'),
      domain: str('vanity_url') || str('domain'),
      url: (match && match.expanded_url) || tco,
      image: img('photo_image_full_size_small') || img('summary_photo_image_small') || img('player_image_large') || img('player_image') || img('thumbnail_image') || img('thumbnail_image_small') || '',
    };
    if (player) out.play = true;
    return out;
  }

  // AudioSpaceById, which X Pro asks for as it draws a Space's card (seen
  // 2026-10-14): data.audioSpace.metadata, with its state (Running, Ended,
  // NotStarted, and others), title, times, listeners, and its host.
  function space(body) {
    const m = body && body.data && body.data.audioSpace && body.data.audioSpace.metadata;
    if (!m || !m.rest_id) return null;
    const ms = (t) => {
      const n = Number(t);
      return isFinite(n) && n > 0 ? (n < 1e12 ? n * 1000 : n) : null;
    };
    const host = userFromResults(m.creator_results);
    return {
      id: String(m.rest_id),
      state: String(m.state || ''),
      title: String(m.title || ''),
      start: ms(m.scheduled_start),
      listeners: Number(m.total_live_listeners) || 0,
      replay: !!m.is_space_available_for_replay,
      host: host ? { name: host.name, handle: host.handle } : null,
    };
  }

  function article(r) {
    const a = r.article && r.article.article_results && r.article.article_results.result;
    if (!a || !a.title) return null;
    const cover = a.cover_media && a.cover_media.media_info;
    const out = {
      id: a.rest_id || a.id,
      title: a.title,
      preview: a.preview_text || '',
      image: cover ? cover.original_img_url : '',
      w: cover ? cover.original_img_width : null,
      h: cover ? cover.original_img_height : null,
      url: 'https://x.com/i/article/' + (a.rest_id || a.id),
    };
    const tone = Sweeter.util.articleTone(cover && cover.color_info && cover.color_info.palette);
    if (tone) out.tone = tone; // the card's color, from the cover's
    const body = articleBody(a);
    if (body) out.body = body;
    return out;
  }

  function noteMedia(text, media) {
    const out = [];
    const t = String(text || '');
    for (const m of media || []) {
      const i = m && m.url ? t.indexOf(m.url) : -1;
      if (i < 0) continue;
      const s = Array.from(t.slice(0, i)).length;
      out.push(Object.assign({}, m, { indices: [s, s + Array.from(m.url).length] }));
    }
    return out;
  }

  // X's own translation of a post. It arrives inside the post when X
  // translates it by itself, so Sweeter asks for nothing. Read as X Pro
  // reads it (its bundles, 2026-12-23): the text is escaped, the indices
  // count code points, preview_translation is the start of a long one, and
  // no media link is in it. An entity whose place doesn't hold its own words
  // is left out: drawn there, it would replace others. hide: links to drop
  // (the quoted post's, the article's, the media's); tags: the original's
  // smart tags, which the translation doesn't list. Its text on success, or
  // the field names X sent (odd), for the app's log.
  const UNNAMED_LANG = new Set(['mis', 'mul', 'qam', 'und', 'zxx']);
  let langNames = null;
  function langName(code) {
    if (!code || UNNAMED_LANG.has(code)) return '';
    try {
      langNames = langNames || new Intl.DisplayNames(['en'], { type: 'language' });
      const name = langNames.of(code);
      return name && name !== code && name.toLowerCase() !== 'root' ? name : '';
    } catch (e) {
      return '';
    }
  }
  function translation(r, original, hide, tags) {
    const g = r.grok_translated_post_with_availability;
    if (g && !g.is_available) return null;
    const d = g ? g.data : r.grok_translated_post;
    if (!g && !d) return null;
    const text = d && (d.translation || d.preview_translation);
    if (typeof text !== 'string' || !text.trim()) return { odd: Object.keys(g || {}).concat(Object.keys(d || {})).join(',').slice(0, 200) };
    if (text.trim() === String(original || '').trim()) return null;
    const cps = Array.from(text);
    // sigil: what stands before the words in the text (full width in some).
    const holds = (e, words, sigil) => {
      if (!e || !e.indices || !words) return false;
      const there = cps.slice(e.indices[0], e.indices[1]).join('').toLowerCase();
      const bare = String(words).toLowerCase();
      return sigil ? sigil.includes(there.charAt(0)) && there.slice(1) === bare : there === bare;
    };
    const es = d.entities || {};
    const entities = {
      hashtags: (es.hashtags || []).filter((e) => holds(e, e && e.text, '#＃')),
      symbols: (es.symbols || []).filter((e) => holds(e, e && e.text, '$＄')),
      urls: (es.urls || []).filter((e) => holds(e, e && e.url)),
      user_mentions: (es.user_mentions || []).filter((e) => holds(e, e && e.screen_name, '@＠')),
      media: noteMedia(text, hide.map((url) => ({ url }))),
      smarttags: noteMedia(text, (tags || []).map((t) => Object.assign({}, t, { url: t.text }))),
    };
    // The links html hides leave the plain text too (Copy Text, banners).
    let bare = plainText(text, null, entities);
    for (const u of hide) if (u) bare = bare.split(' ' + u).join('').split(u).join('');
    const html = richText(text, entities, null, { hideUrls: hide });
    // Nothing but hidden links: the author's own words show, with no line.
    if (!html || !bare.trim()) return null;
    return {
      html,
      plain: bare.trim(),
      from: String(d.localized_source_language || langName(d.source_language || (r.legacy || {}).lang) || ''),
      lang: String(d.destination_language || ''),
    };
  }

  // A translation the reader asked X Pro for, as X Pro drew it: pieces of
  // text, some of them links ({ t, href }). The same shape as translation().
  function asked(pieces, from) {
    const plain = pieces.map((x) => x.t).join('').trim();
    if (!plain) return null;
    const html = pieces
      .map((x) => {
        const words = escapeHtml(x.t).replace(/\n/g, '<br>');
        const url = x.href && safeLink(x.href);
        // As in a post's own words: a person, a tag, or a link.
        const who = /^@(\w{1,15})$/.exec(x.t.trim());
        const cls = who ? 'm' : /^[#＃$]\S+$/.test(x.t.trim()) ? 'h' : 'u';
        return url ? '<a class="' + cls + '" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer"' + (who ? ' data-user="' + who[1] + '"' : '') + '>' + words + '</a>' : words;
      })
      .join('');
    return { html, plain, from: from || '', lang: '' };
  }
  function safeLink(href) {
    try {
      const u = new URL(href, 'https://x.com');
      if (u.hostname === 'pro.x.com') u.hostname = 'x.com';
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
    } catch (e) {
      return '';
    }
  }

  // “About this account” (AboutAccountQuery, X Pro's bundle, 2026-12-23):
  // where it is based, when it was verified, its name changes, and how it
  // connects. { rows: [[label, words]], unsure }: unsure when X says the
  // country may be wrong. null: nothing to tell.
  function about(body) {
    const r = body && body.data && body.data.user_result_by_screen_name && body.data.user_result_by_screen_name.result;
    if (!r || r.__typename === 'UserUnavailable') return null;
    const a = r.about_profile || {};
    const day = (ms) => new Date(Number(ms)).toLocaleDateString([], { month: 'long', year: 'numeric' });
    const rows = [];
    const joined = Date.parse((r.core && r.core.created_at) || '');
    if (isFinite(joined)) rows.push(['Date joined', day(joined) + (a.created_country ? ', from ' + a.created_country : '')]);
    if (a.account_based_in) rows.push(['Account based in', String(a.account_based_in)]);
    const why = (r.verification_info && r.verification_info.reason) || {};
    if (Number(why.verified_since_msec)) {
      const y = Number(why.override_verified_year);
      rows.push([r.is_blue_verified ? 'Premium' : 'Verified', 'Since ' + (y && y < 0 ? Math.abs(y) + ' BCE' : day(why.verified_since_msec))]);
    }
    if (r.verification_info && r.verification_info.is_identity_verified) rows.push(['ID', 'Verified']);
    if (a.affiliate_username) rows.push(['Affiliated with', '@' + a.affiliate_username]);
    const ch = a.username_changes || {};
    if (Number(ch.count) && Number(ch.last_changed_at_msec)) rows.push(['Username changes', Number(ch.count) + ', the last in ' + day(ch.last_changed_at_msec)]);
    if (a.source) rows.push(['Connected via', String(a.source)]);
    return rows.length ? { rows, unsure: a.location_accurate === false || (!!a.created_country && a.created_country_accurate === false) } : null;
  }

  // Real bold and italic in a long post (note_tweet richtext, written with
  // X's composer formatting). Its tags count UTF-16 units, unlike the
  // entities beside them, which count code points: X's composer measures
  // them with string lengths, and only that reading starts each range on a
  // word in live posts with an emoji before them (verified 2026-10-06).
  // Returned as code point ranges for richText.
  function richtextStyles(text, richtext) {
    const tags = (richtext && richtext.richtext_tags) || [];
    if (!tags.length) return [];
    // UTF-16 offset -> code point index.
    const at = [];
    let cp = 0;
    for (const ch of String(text)) {
      for (let k = 0; k < ch.length; k++) at.push(cp);
      cp++;
    }
    at.push(cp);
    const idx = (u) => at[Math.max(0, Math.min(at.length - 1, u | 0))];
    const out = [];
    for (const t of tags) {
      const types = (t.richtext_types || []).map((x) => String(x).toLowerCase());
      const bold = types.includes('bold');
      const italic = types.includes('italic');
      if (!bold && !italic) continue;
      const s = idx(t.from_index);
      const e = idx(t.to_index);
      if (e > s) out.push({ s, e, bold, italic });
    }
    return out;
  }

  // ---------- article bodies ----------
  // Only a conversation carries an article's text: X Pro's TweetDetail asks
  // for content_state (withArticleRichContentState); timelines carry the
  // title, preview and cover alone (verified 2026-10-05). content_state is
  // Draft.js raw content as X stores it: entityMap is a list of {key, value},
  // a range names an entry by that key (not its place in the list), and
  // offsets and lengths count code points. X's own reader (verified in its
  // bundle) knows these block types and atomic entities; anything else is
  // read as a paragraph, or left out.
  const ART_BLOCKS = { unstyled: 'p', 'header-one': 'h1', 'header-two': 'h2', 'header-three': 'h3', 'unordered-list-item': 'ul', 'ordered-list-item': 'ol', blockquote: 'quote' };

  function articleMedia(info) {
    if (!info) return null;
    const alt = info.alt_text || '';
    if (info.__typename === 'ApiImage') return { type: 'photo', url: info.original_img_url || '', w: info.original_img_width || null, h: info.original_img_height || null, alt };
    if (info.__typename === 'ApiVideo' || info.__typename === 'ApiGif') {
      const p = info.preview_image || {};
      const mp4 = (info.variants || []).filter((v) => v && v.content_type === 'video/mp4').sort((x, y) => (y.bit_rate || 0) - (x.bit_rate || 0));
      const url = mp4.length ? mp4[0].url : null;
      if (!url) return null;
      return { type: info.__typename === 'ApiGif' ? 'gif' : 'video', url: p.original_img_url || '', w: p.original_img_width || null, h: p.original_img_height || null, alt: alt || p.alt_text || '', videoUrl: url };
    }
    return null;
  }

  // The people, tags and addresses X found in a block's text (its `data`),
  // as { s, e, open }: the range in code points and the link's tag. The
  // rules are X's own reader's (read in its bundle, 2026-12-22): a handle
  // opens the profile, a tag a search, and only a full web address links
  // (X marks a bare "main.py" or "example.com" too, and leaves it as text).
  // The range takes in the @, # or $ that `text` can leave out.
  // Addresses first: a # or @ inside one is part of it.
  const BLANK = '" target="_blank" rel="noopener noreferrer"';
  const ART_TAGS = {
    urls: (t) => (/^https?:\/\/[^\s/]/i.test(t) ? markdown.link(t, '').replace('</a>', '') : ''),
    mentions: (t) => (/^@?[A-Za-z0-9_]{1,15}$/.test(t) ? '<a class="m" href="https://x.com/' + t.replace('@', '') + BLANK + ' data-user="' + t.replace('@', '') + '">' : ''),
    hashtags: (t) => '<a class="h" href="https://x.com/hashtag/' + encodeURIComponent(t.replace(/^[#＃]/, '')) + BLANK + '>',
    cashtags: (t) => '<a class="h" href="https://x.com/search?q=%24' + encodeURIComponent(t.replace(/^\$/, '')) + BLANK + '>',
  };
  function articleTags(data, cps) {
    const out = [];
    for (const kind of Object.keys(ART_TAGS)) {
      const list = data && data[kind];
      for (const r of Array.isArray(list) ? list : []) {
        const t = String((r && r.text) || '');
        // fromIndex in the article data seen so far (2026-12-22), from_index
        // in what X's public web reader reads.
        const s = r && (r.fromIndex != null ? r.fromIndex : r.from_index);
        const e = r && (r.toIndex != null ? r.toIndex : r.to_index);
        if (!t || !Number.isInteger(s) || !Number.isInteger(e) || s < 0 || e <= s || e > cps.length) continue;
        // A range that isn't over its own text (an edit X didn't recount)
        // would link the wrong words.
        if (!cps.slice(s, e).join('').toLowerCase().includes(t.toLowerCase())) continue;
        const open = ART_TAGS[kind](t);
        if (open) out.push({ s, e, open });
      }
    }
    return out;
  }

  // One block's text as HTML: bold, italic, strikethrough and links.
  function articleInline(b, ents) {
    const cps = Array.from(b.text || '');
    const n = cps.length;
    const style = new Uint8Array(n);
    // Each character's link: one object per link, so two that touch stay two.
    const link = new Array(n).fill(null);
    const BITS = { bold: 1, italic: 2, strikethrough: 4 };
    for (const r of b.inlineStyleRanges || []) {
      const bit = BITS[String(r.style || '').toLowerCase()];
      if (bit) for (let i = Math.max(0, r.offset); i < Math.min(n, r.offset + r.length); i++) style[i] |= bit;
    }
    for (const r of b.entityRanges || []) {
      const e = ents.get(String(r.key));
      const url = e && e.type === 'LINK' && e.data && /^https?:\/\//i.test(e.data.url || '') ? e.data.url : null;
      if (url) link.fill({ open: markdown.link(url, '').replace('</a>', '') }, Math.max(0, r.offset), Math.max(0, Math.min(n, r.offset + r.length)));
    }
    // The author's own link wins over a tag inside it.
    for (const t of articleTags(b.data, cps)) if (link.slice(t.s, t.e).every((x) => !x)) link.fill(t, t.s, t.e);
    const text = (s) => escapeHtml(s).replace(/\n/g, '<br>');
    const styled = (s, m) => (m & 4 ? '<s>' : '') + (m & 2 ? '<em>' : '') + (m & 1 ? '<strong>' : '') + text(s) + (m & 1 ? '</strong>' : '') + (m & 2 ? '</em>' : '') + (m & 4 ? '</s>' : '');
    let html = '';
    let i = 0;
    while (i < n) {
      const at = link[i];
      let j = i;
      while (j < n && link[j] === at) j++;
      let inner = '';
      let k = i;
      while (k < j) {
        let m = k;
        while (m < j && style[m] === style[k]) m++;
        inner += styled(cps.slice(k, m).join(''), style[k]);
        k = m;
      }
      html += at ? at.open + inner + '</a>' : inner;
      i = j;
    }
    return html;
  }

  function articleBody(a) {
    let cs = a.content_state;
    if (typeof cs === 'string') {
      try {
        cs = JSON.parse(cs);
      } catch (e) {
        return null;
      }
    }
    if (!cs || !Array.isArray(cs.blocks)) return null;
    const ents = new Map();
    const list = Array.isArray(cs.entityMap) ? cs.entityMap : Object.keys(cs.entityMap || {}).map((key) => ({ key, value: cs.entityMap[key] }));
    for (const e of list) if (e && e.value) ents.set(String(e.key), e.value);
    const media = new Map();
    for (const m of a.media_entities || []) if (m && m.media_id) media.set(String(m.media_id), m.media_info);
    const out = [];
    let code = null; // the code block that lines of it are added to
    for (const b of cs.blocks) {
      if (!b) continue;
      // Draft.js's own code blocks hold one line each: X's reader joins them.
      if (b.type === 'code-block' || b.type === 'code') {
        if (code) code.text += '\n' + (b.text || '');
        else out.push((code = { t: 'code', text: b.text || '', lang: '' }));
        continue;
      }
      code = null;
      if (b.type === 'atomic') {
        const r = (b.entityRanges || [])[0];
        const e = r ? ents.get(String(r.key)) : null;
        const d = (e && e.data) || {};
        switch (e && e.type) {
          case 'MEDIA': {
            const items = (d.mediaItems || []).map((i) => articleMedia(media.get(String(i.mediaId)))).filter(Boolean);
            if (items.length) out.push({ t: 'media', items, caption: d.caption || '' });
            break;
          }
          case 'TWEET':
            if (/^\d+$/.test(String(d.tweetId || ''))) out.push({ t: 'post', id: String(d.tweetId) });
            break;
          case 'LINK':
            if (/^https?:\/\//i.test(d.url || '')) out.push({ t: 'link', url: d.url });
            break;
          case 'DIVIDER':
            out.push({ t: 'hr' });
            break;
          case 'MARKDOWN':
            out.push(...markdown.blocks(d.markdown));
            break;
          case 'LATEX':
            if (/\S/.test(b.text || '')) out.push({ t: 'code', text: b.text, lang: 'latex' });
            break;
          default:
            break;
        }
        continue;
      }
      const html = articleInline(b, ents);
      // An empty paragraph is spacing in X's editor, not content.
      if (!html && (b.type || 'unstyled') === 'unstyled') continue;
      out.push({ t: ART_BLOCKS[b.type] || 'p', html });
    }
    return out.length ? out : null;
  }

  // depth 0 = a timeline post; depth 1 = its quote (quotes of quotes are not expanded).
  // The token cards X attaches to a ticker (verified 2026-10-02): the text
  // holds "ethereum:0x3206…" with a smart tag giving its name and ticker;
  // cashtag_attachments lists the same ids. Native coins ("ripple:native")
  // and stocks ("$CRCL") have no contract, so no card. Price comes later.
  const TICKER_ID = /^([a-z0-9_-]+):(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/;
  function tickers(r, entities) {
    const sts = entities.smarttags;
    const cas = r.cashtag_attachments;
    if ((!sts || !sts.length) && (!cas || !cas.length)) return [];
    const out = [];
    const add = (id, info) => {
      const m = TICKER_ID.exec(String(id || ''));
      if (m && !out.some((t) => t.address === m[2])) out.push({ chain: m[1], address: m[2], symbol: String(info.ticker || ''), name: String(info.name || '') });
    };
    if (sts) for (const st of sts) add(st.text, (st.tag && st.tag.info && st.tag.info.info) || {});
    if (cas) for (const a of cas) add(a && a.rest_id, {});
    return out.slice(0, 4);
  }

  // ---------- what X says about a post besides its text ----------
  // Read the way X Pro's own tweet model reads them (its bundle, module
  // 336715, read 2026-10-13).

  // Edited posts. edit_control lists every version's id, oldest first; on
  // an edited post the list sits in edit_control.edit_control_initial
  // (verified in the captures). A post with more than one version is
  // edited, and it is an old version when its own id is not the last.
  function editInfo(r, id) {
    const ec = r.edit_control;
    if (!ec) return null;
    const ids = (ec.edit_control_initial && ec.edit_control_initial.edit_tweet_ids) || ec.edit_tweet_ids;
    if (!Array.isArray(ids) || !ids.length) return null;
    if (ids.length < 2 && ids.map(String).includes(String(id))) return null;
    const latest = String(ids[ids.length - 1]);
    const first = snowflakeMs(ids[0]);
    return { latest, stale: latest !== String(id), firstMs: isFinite(first) ? first : null };
  }

  // What X allows the author still: edits left and until when (ms), from
  // edit_control (or its edit_control_initial on an edited post), as X
  // Pro's own Edit reads them (module 714377). null when X says nothing.
  function editControl(r) {
    const ec = r.edit_control;
    const c = ec && (ec.edit_control_initial || ec);
    if (!c) return null;
    const left = c.edits_remaining != null ? Number(c.edits_remaining) : null;
    const until = c.editable_until_msecs != null ? Number(c.editable_until_msecs) : null;
    return { left: isFinite(left) ? left : null, until: isFinite(until) ? until : null };
  }

  // Who can reply: conversation_control's policy, and whether the signed-in
  // account may. X marks a reply it would refuse with the limited action
  // "Reply", on the post or on its TweetWithVisibilityResults wrapper.
  const REPLY_POLICIES = { Followers: 'followers', Community: 'community', ByInvitation: 'invited', Subscribers: 'subscribers', Verified: 'verified', MyNetwork: 'network' };

  function replyLimit(wrapper, r) {
    const cc = r.legacy && r.legacy.conversation_control;
    if (!cc) return null;
    const owner = cc.conversation_owner_results && cc.conversation_owner_results.result && cc.conversation_owner_results.result.core;
    const refuses = (l) => !!(l && Array.isArray(l.limited_actions) && l.limited_actions.some((a) => a && a.action === 'Reply'));
    return {
      policy: REPLY_POLICIES[cc.policy] || 'other',
      owner: (owner && owner.screen_name) || '',
      canReply: !(refuses(wrapper && wrapper.limitedActionResults) || refuses(r.limitedActionResults)),
    };
  }

  // URT rich text ({text, entities: [{fromIndex, toIndex, ref}]}), ranges in
  // code points as in notifications: the text with its web links.
  function urtText(text, entities) {
    const cps = Array.from(String(text || ''));
    const links = (entities || [])
      .filter((e) => e && e.ref && /^https?:\/\//i.test(e.ref.url || '') && e.toIndex > e.fromIndex)
      .sort((a, b) => a.fromIndex - b.fromIndex);
    let html = '';
    let at = 0;
    for (const e of links) {
      if (e.fromIndex < at) continue;
      html += escapeHtml(cps.slice(at, e.fromIndex).join(''));
      html += '<a class="u" href="' + escapeHtml(e.ref.url) + '" target="_blank" rel="noopener noreferrer" title="' + escapeHtml(e.ref.url) + '">' + escapeHtml(cps.slice(e.fromIndex, e.toIndex).join('')) + '</a>';
      at = e.toIndex;
    }
    return (html + escapeHtml(cps.slice(at).join(''))).replace(/\n/g, '<br>');
  }

  // A community note (birdwatch_pivot): X's short heading ("Readers added
  // context…"), the note with its links, and the note's page. A
  // "Tentative" note is one X shows only to Community Notes contributors.
  function communityNote(r) {
    const b = r.birdwatch_pivot;
    if (!b) return null;
    const sub = b.subtitle || {};
    if (!sub.text && !b.title) return null;
    const dest = String(b.destinationUrl || '');
    return {
      title: String(b.shorttitle || b.title || 'Readers added context'),
      html: urtText(sub.text, sub.entities),
      url: /^https?:\/\//i.test(dest) ? dest : dest.startsWith('/') ? 'https://x.com' + dest : '',
      tentative: b.visualStyle === 'Tentative',
    };
  }

  // Why a post can't be shown, in X's words: its own sentence when it sends
  // one (a tombstone's ends in a “Learn more” link), or its reason's.
  const GONE = {
    PremiumTweet: 'This post is only available to Subscribers.',
    Protected: 'This post is from a protected account.',
    Suspended: 'This post is from a suspended account.',
    Deactivated: 'This post is from an account that no longer exists.',
    BounceDeleted: 'This post violated the X Rules.',
    BounceRemoved: 'This post violated the X Rules.',
  };
  function goneWords(text) {
    return String(text || '').replace(/\s*(\{\w+\}|Learn more\.?)\s*$/i, '').trim();
  }
  function whyGone(r) {
    const t = r.tombstone && r.tombstone.text;
    const why = String(r.reason || r.unavailable_reason || '');
    return goneWords(t && (t.text || t)) || GONE[why] || (/^Nsfw/i.test(why) ? 'This post may contain sensitive content.' : '') || goneWords(r.message) || (r.__typename === 'TweetPreviewDisplay' ? GONE.PremiumTweet : '') || 'This post is unavailable.';
  }

  // What its author, or X, says about how a post was made or paid for.
  function disclosure(r) {
    const c = r.content_disclosure || {};
    const ai = !!(c.ai_generated_disclosure && c.ai_generated_disclosure.has_ai_generated_media);
    const paid = !!(c.advertising_disclosure && c.advertising_disclosure.is_paid_promotion);
    return ai || paid ? { ai, paid } : null;
  }

  // depth: 0 a post, 1 the one it quotes, 2 the one that quotes in turn.
  function post(result, depth) {
    const r = unwrap(result);
    if (!r) return null;
    if (r.__typename !== 'Tweet') {
      return r.__typename ? { unavailable: true, id: r.rest_id || null, reason: r.__typename, why: whyGone(r) } : null;
    }
    const legacy = r.legacy || {};
    const author = userFromResults(r.core && r.core.user_results);
    if (!author) return null;

    // A repost: show the original, remember who reposted it.
    if (legacy.retweeted_status_result && !depth) {
      const inner = post(legacy.retweeted_status_result.result, 0);
      if (inner && !inner.unavailable) {
        inner.repostedBy = { id: author.id, name: author.name, handle: author.handle };
        inner.repostId = r.rest_id;
        return inner;
      }
    }

    const note = r.note_tweet && r.note_tweet.note_tweet_results && r.note_tweet.note_tweet_results.result;
    const text = note ? note.text : legacy.full_text || '';
    const styles = note ? richtextStyles(text, note.richtext) : [];
    // A long post's media come from the short legacy text, and so do their
    // indices: they point into legacy.full_text, not the note's text, which
    // (in every capture, 29 posts) doesn't hold the media link at all.
    // Applied to the note they cut 23 letters from its middle. Only a media
    // link the note really contains is hidden, found by its own address.
    const entities = note ? Object.assign({}, note.entity_set, { media: noteMedia(note.text, (legacy.entities || {}).media) }) : legacy.entities || {};
    const range = note ? null : legacy.display_text_range;
    // The post it quotes. X sends a quoted post's own quote in a field of its
    // own (and for the ones further in, only an id).
    const inner = depth ? (depth === 1 && ((r.nested_quoted_tweet_results || {}).result || (r.quoted_status_result || {}).result)) || null : r.quoted_status_result ? r.quoted_status_result.result : null;
    const quoted = inner ? post(inner, depth ? 2 : 1) : null;
    const hideUrls = [];
    // One that isn't shown keeps its link in the text.
    if (legacy.quoted_status_permalink && legacy.quoted_status_permalink.url && quoted) hideUrls.push(legacy.quoted_status_permalink.url);
    // An X Article arrives as a bare x.com/i/article link in the text plus
    // its title, preview and cover in `article` (verified on live data).
    const art = article(r);
    if (art) for (const u of entities.urls || []) if (/\/i\/article\//.test(u.expanded_url || '')) hideUrls.push(u.url);

    const id = r.rest_id || legacy.id_str;
    const createdMs = snowflakeMs(id);
    const items = media(legacy);
    const tr = translation(r, text, hideUrls.concat(((legacy.entities || {}).media || []).map((m) => m.url).filter(Boolean)), entities.smarttags);

    return {
      id,
      url: 'https://x.com/' + author.handle + '/status/' + id,
      author,
      createdMs: isFinite(createdMs) ? createdMs : Date.parse(legacy.created_at),
      html: richText(text, entities, range, { hideUrls, styles, times: items.some((m) => m.type === 'video') }),
      plain: plainText(text, range, entities),
      // For an edit: the text as written, with its bold and italic.
      editable: editableText(text, range, entities, hideUrls, styles),
      lang: legacy.lang || '',
      // X's translation { html, plain, from, lang }, or null. html, plain, and
      // lang above stay the author's own.
      tr: tr && !tr.odd ? tr : null,
      trOdd: (tr && tr.odd) || '',
      // X can translate it when asked, but didn't by itself.
      canTr: !!r.is_translatable && !(tr && !tr.odd),
      source: sourceName(r.source),
      replyTo: legacy.in_reply_to_screen_name || null,
      replyToId: legacy.in_reply_to_status_id_str || null,
      conversationId: legacy.conversation_id_str || id,
      hashtags: (entities.hashtags || []).map((h) => String(h.text).toLowerCase()),
      // Web links in the text (the quote permalink and article link are not).
      links: (entities.urls || []).filter((u) => !hideUrls.includes(u.url)).map((u) => u.expanded_url || u.url),
      mentions: (entities.user_mentions || []).map((m) => String(m.screen_name).toLowerCase()),
      // The same people as X names them, for @handle suggestions.
      tagged: (entities.user_mentions || []).filter((m) => m.screen_name).map((m) => ({ handle: String(m.screen_name), name: String(m.name || m.screen_name) })),
      counts: {
        reply: legacy.reply_count || 0,
        repost: legacy.retweet_count || 0,
        like: legacy.favorite_count || 0,
        quote: legacy.quote_count || 0,
        bookmark: legacy.bookmark_count || 0,
        views: r.views && r.views.count ? Number(r.views.count) : null,
      },
      state: { liked: !!legacy.favorited, reposted: !!legacy.retweeted, bookmarked: !!legacy.bookmarked },
      sensitive: !!legacy.possibly_sensitive,
      media: items,
      disclosure: disclosure(r),
      place: (legacy.place && (legacy.place.full_name || legacy.place.name)) || '',
      card: card(r, (legacy.entities || {}).urls),
      tickers: tickers(r, entities),
      article: art,
      quote: quoted,
      edit: editInfo(r, id),
      editCtl: editControl(r),
      replyLimit: replyLimit(result !== r ? result : null, r),
      note: communityNote(r),
      repostedBy: null,
      repostId: null,
    };
  }

  // ---------- notifications ----------

  const ICONS = {
    heart_icon: 'like',
    retweet_icon: 'repost',
    person_icon: 'follow',
    bell_icon: 'bell',
    news_icon: 'news',
    list_icon: 'list',
    reply_icon: 'reply',
    milestone_icon: 'milestone',
  };

  function notification(ic) {
    const msg = ic.rich_message || { text: '' };
    // rich_message ranges are code points (verified); names become bold.
    const cps = Array.from(msg.text || '');
    const ranges = (msg.entities || []).filter((e) => e.ref && e.ref.type === 'TimelineRichTextUser').sort((a, b) => a.fromIndex - b.fromIndex);
    let html = '';
    const parts = [];
    let pos = 0;
    for (const r of ranges) {
      if (r.fromIndex < pos) continue;
      const before = cps.slice(pos, r.fromIndex).join('');
      const name = cps.slice(r.fromIndex, r.toIndex).join('');
      html += escapeHtml(before) + '<b>' + escapeHtml(name) + '</b>';
      if (before) parts.push({ text: before });
      parts.push({ text: name, user: userFromResults(r.ref.user_results) });
      pos = r.toIndex;
    }
    const rest = cps.slice(pos).join('');
    html += escapeHtml(rest);
    if (rest) parts.push({ text: rest });

    const tpl = ic.template || {};
    const users = (tpl.from_users || []).map((u) => userFromResults(u.user_results)).filter(Boolean);
    const targetObj = (tpl.target_objects || []).find((t) => t.tweet_results);
    return {
      id: ic.id,
      icon: ICONS[ic.notification_icon] || 'other',
      html,
      parts,
      plain: msg.text || '',
      users,
      target: targetObj ? post(targetObj.tweet_results.result, 1) : null,
      // Despite its name, timestamp_ms is an ISO date string (verified on live data).
      timeMs: /^\d+$/.test(String(ic.timestamp_ms)) ? Number(ic.timestamp_ms) : Date.parse(ic.timestamp_ms),
      url: (ic.notification_url && ic.notification_url.url) || '',
    };
  }

  // ---------- timelines ----------

  function findInstructions(body) {
    let found = null;
    (function walk(o, d) {
      if (found || !o || typeof o !== 'object' || d > 9) return;
      if (Array.isArray(o.instructions)) {
        found = o.instructions;
        return;
      }
      for (const k in o) walk(o[k], d + 1);
    })(body, 0);
    return found;
  }

  // A List or a Community X found, or null for anything else (X Pro's
  // bundle, 2026-12-22: TimelineTwitterList, TimelineCommunity).
  function found(ic) {
    if (!ic || ic.promotedMetadata) return null;
    const list = ic.itemType === 'TimelineTwitterList' ? ic.list : null;
    const com = ic.itemType === 'TimelineCommunity' ? ic.community_results && ic.community_results.result : null;
    const o = list || com;
    const id = o ? String(o.rest_id || o.id_str || '') : '';
    if (!/^\d+$/.test(id) || !o.name || (com && com.__typename && com.__typename !== 'Community')) return null;
    const banner = [o.custom_banner_media, o.default_banner_media, (o.custom_banner_media_results || {}).result, (o.default_banner_media_results || {}).result].map((b) => b && b.media_info && b.media_info.original_img_url).find(Boolean);
    const owner = list ? userFromResults(list.user_results || list.owner_results) : null;
    const members = o.member_count == null ? null : Number(o.member_count);
    return {
      type: list ? 'list' : 'community',
      id,
      url: 'https://x.com/i/' + (list ? 'lists/' : 'communities/') + id,
      name: String(o.name),
      about: String(o.description || ''),
      image: banner || '',
      members: isFinite(members) ? members : null,
      // “1.2K followers including @x”, in X's words.
      note: String(o.followers_context || ''),
      owner: owner ? { name: owner.name, handle: owner.handle } : null,
      locked: /^private$/i.test(o.mode || o.accessibility || ''),
    };
  }

  function block(entry) {
    const c = entry.content || {};
    const base = { key: entry.entryId, sortIndex: String(entry.sortIndex || '0') };
    if (c.entryType === 'TimelineTimelineCursor' || c.cursorType) {
      return Object.assign(base, { kind: 'cursor', cursorType: c.cursorType, value: c.value });
    }
    if (c.entryType === 'TimelineTimelineItem' && c.itemContent) {
      const ic = c.itemContent;
      if (ic.promotedMetadata) return null;
      // A conversation's cursors come as items (“Show more replies”).
      if (ic.itemType === 'TimelineTimelineCursor') return Object.assign(base, { kind: 'cursor', cursorType: ic.cursorType, value: ic.value });
      if (ic.itemType === 'TimelineTweet') {
        const p = post(ic.tweet_results && ic.tweet_results.result, 0);
        if (!p) return null;
        const ctx = ic.socialContext && ic.socialContext.text ? ic.socialContext.text : null;
        return Object.assign(base, { kind: 'post', post: p, context: ctx });
      }
      // A post X won't show, in a conversation, with X's sentence for why.
      if (ic.itemType === 'TimelineTombstone') {
        const t = ic.tombstoneInfo || {};
        return Object.assign(base, { kind: 'post', post: { unavailable: true, id: null, reason: 'TimelineTombstone', why: goneWords((t.richText && t.richText.text) || t.text) || 'This post is unavailable.' }, context: null });
      }
      if (ic.itemType === 'TimelineNotification') {
        return Object.assign(base, { kind: 'notification', n: notification(ic) });
      }
      // A person: People search, Followers, Following (the same User a
      // profile carries; verified in a capture 2026-10-13). Home's "Who to
      // follow" people come in a module, which stays out.
      if (ic.itemType === 'TimelineUser') {
        const u = profileOf(ic.user_results && ic.user_results.result);
        return u ? Object.assign(base, { kind: 'person', person: u }) : null;
      }
      // “Did you mean”: another spelling, which X searched (Expand, Replace)
      // or only suggests.
      if (ic.itemType === 'TimelineSpelling') {
        const words = String((ic.spellingResult && ic.spellingResult.text) || '');
        const typed = String(ic.originalQuery || '');
        const did = ic.spellingAction === 'Suggest' ? '' : ic.spellingAction === 'Expand' ? 'added' : 'replaced';
        return words && (typed || !did) ? Object.assign(base, { kind: 'spell', words, typed, did }) : null;
      }
      const f = found(ic);
      return f ? Object.assign(base, { kind: 'found', items: [f] }) : null;
    }
    // Lists or Communities among search results, several together.
    if (c.entryType === 'TimelineTimelineModule' && c.displayType !== 'VerticalConversation') {
      const items = (c.items || []).map((i) => found(i.item && i.item.itemContent)).filter(Boolean);
      return items.length ? Object.assign(base, { kind: 'found', items }) : null;
    }
    if (c.entryType === 'TimelineTimelineModule' && c.displayType === 'VerticalConversation') {
      const items = (c.items || []).map((i) => i.item && i.item.itemContent);
      const posts = items
        .filter((ic) => ic && ic.itemType === 'TimelineTweet' && !ic.promotedMetadata)
        .map((ic) => post(ic.tweet_results && ic.tweet_results.result, 0))
        .filter((p) => p && !p.unavailable);
      if (!posts.length) return null;
      // “Show replies”: X holds back the rest of this thread.
      const more = items.find((ic) => ic && ic.itemType === 'TimelineTimelineCursor' && /^ShowMore/.test(ic.cursorType || ''));
      return Object.assign(base, { kind: 'thread', posts }, more ? { more: (more.displayTreatment && more.displayTreatment.actionText) || 'Show replies' } : null);
    }
    return null;
  }

  // The button X puts under a conversation's first replies: its word, and
  // the sentence beside it, if any. Its cursor is what X Pro asks X with when
  // it is pressed.
  function moreReplies(entry) {
    const c = entry.content || {};
    const t = (c.itemContent && c.itemContent.displayTreatment) || c.displayTreatment || {};
    return { action: String(t.actionText || 'Show more replies'), label: String(t.labelText || ''), cursor: String((c.itemContent && c.itemContent.value) || c.value || '') };
  }

  // Returns the normalized instruction list for one response.
  function timeline(body) {
    const raw = findInstructions(body) || [];
    const out = [];
    for (const ins of raw) {
      switch (ins.type) {
        case 'TimelineClearCache':
          out.push({ type: 'clear' });
          break;
        case 'TimelineAddEntries':
        case 'TimelineAddToModule': {
          const blocks = [];
          const cursors = {};
          // “Show additional replies”: X holds these back behind a button.
          let more = null;
          for (const e of ins.entries || ins.moduleItems || []) {
            const b = block(e);
            if (!b) continue;
            if (b.kind === 'cursor') {
              cursors[String(b.cursorType).toLowerCase()] = b.value;
              if (/^ShowMoreThreads/.test(b.cursorType || '')) more = moreReplies(e);
            } else blocks.push(b);
          }
          out.push(Object.assign({ type: 'add', blocks, cursors }, more ? { more } : null));
          break;
        }
        case 'TimelineReplaceEntry': {
          const b = ins.entry ? block(ins.entry) : null;
          if (b && b.kind === 'cursor') out.push(Object.assign({ type: 'cursor', cursorType: String(b.cursorType).toLowerCase(), value: b.value }, /^ShowMoreThreads/.test(b.cursorType || '') ? { more: moreReplies(ins.entry) } : null));
          else if (b) {
            // The new one first: a conversation, which X orders itself, puts
            // it where the old one is (store.js).
            const old = String(ins.entry_id_to_replace || b.key);
            out.push({ type: 'add', blocks: [b], cursors: {}, replaces: old });
            if (old !== b.key) out.push({ type: 'remove', keys: [old] });
          }
          break;
        }
        // Posts X takes out of the timeline again.
        case 'TimelineRemoveEntries': {
          const keys = (ins.entry_ids || ins.entryIds || (ins.entries || []).map((e) => e && (e.entryId || e.entry_id || e))).filter((k) => typeof k === 'string');
          if (keys.length) out.push({ type: 'remove', keys });
          break;
        }
        case 'TimelinePinEntry': {
          const b = ins.entry ? block(ins.entry) : null;
          if (b && b.kind !== 'cursor') out.push({ type: 'pin', block: b });
          break;
        }
        case 'TimelineMarkEntriesUnreadGreaterThanSortIndex':
          out.push({ type: 'unreadAbove', sortIndex: String(ins.sort_index) });
          break;
        case 'TimelineClearEntriesUnreadState':
          out.push({ type: 'clearUnread' });
          break;
        default:
          break;
      }
    }
    return out;
  }

  function listInfo(body) {
    const l = body && body.data && body.data.list;
    const owner = l && l.user_results ? userFromResults(l.user_results) : null;
    return l && l.name ? { id: String(l.id_str || ''), name: l.name, owner: owner ? owner.handle : null } : null;
  }

  // ---------- profiles ----------

  // UserByScreenName (verified 2026-09-28): no `legacy` block; each part
  // has its own object (profile_bio, relationship_counts, banner, website).
  function profile(body) {
    return profileOf(body && body.data && body.data.user && body.data.user.result);
  }

  // “Born May 3, 1990”, with only the parts X sends (each has its own
  // audience, which X applies; “Self” is the reader's own, for them alone).
  function born(b) {
    if (!b) return '';
    const day = Number(b.day);
    const month = Number(b.month);
    const year = Number(b.year);
    if (!(month && day)) return year ? 'Born ' + year : '';
    return 'Born ' + new Date(year || 2000, month - 1, day).toLocaleDateString([], Object.assign({ month: 'long', day: 'numeric' }, year ? { year: 'numeric' } : null));
  }

  // One User, as a profile: also what a person row shows.
  function profileOf(r) {
    const u = user(r);
    if (!u) return null;
    const bio = r.profile_bio || {};
    const counts = r.relationship_counts || {};
    const rel = r.relationship_perspectives || {};
    let banner = (r.banner && r.banner.image_url) || '';
    if (banner && !/\/\d+x\d+$/.test(banner)) banner += '/1500x500';
    const created = Date.parse((r.core && r.core.created_at) || '');
    // The website arrives as a t.co link; its entity (when X sends one)
    // holds the real address.
    const site = (r.website && r.website.url) || '';
    const ents = [].concat(((bio.entities || {}).url || {}).urls || [], ((bio.entities || {}).description || {}).urls || []);
    const siteEnt = site ? ents.find((x) => x.url === site) : null;
    const pro = r.professional && r.professional.category && r.professional.category[0];
    return Object.assign(u, {
      category: (pro && String(pro.name || '').trim()) || '',
      born: born(r.legacy_extended_profile && r.legacy_extended_profile.birthdate),
      bio: bio.description ? richText(bio.description, { urls: ((bio.entities || {}).description || {}).urls || [] }, null, {}) : '',
      bioPlain: bio.description || '',
      banner,
      location: (r.location && r.location.location) || '',
      website: siteEnt ? siteEnt.expanded_url || site : site,
      websiteLabel: siteEnt ? siteEnt.display_url || siteEnt.expanded_url : /^https?:\/\/t\.co\//.test(site) ? 'Website' : site.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''),
      joinedMs: isFinite(created) ? created : null,
      followers: counts.followers == null ? null : Number(counts.followers),
      followingCount: counts.following == null ? null : Number(counts.following),
      posts: r.tweet_counts && r.tweet_counts.tweets != null ? Number(r.tweet_counts.tweets) : null,
      blocking: !!rel.blocking,
      blockedBy: !!rel.blocked_by,
      muting: !!rel.muting,
      requested: !!r.follow_request_sent,
      subscribe: !!r.super_follow_eligible && !r.super_following,
      canMessage: r.can_dm !== false && !(r.dm_permissions && r.dm_permissions.can_dm === false),
      notifications: !!(r.notifications_settings && r.notifications_settings.notifications_enabled),
    });
  }

  // ---------- X's drafts ----------
  // FetchDraftTweets, which X Pro's Drafts column sends as it opens and on
  // its poll (verified 2026-10-14): data.viewer.draft_list.response_data,
  // newest first. Each is what X's composer saved: the text, bold and italic
  // as richtext tags in UTF-16 units (compose.styles' own units), the media
  // X already holds, the post it answers or quotes, and a thread's later
  // posts. X keeps no time, but the id is a snowflake: when it was saved.
  // null: not a drafts list.
  function drafts(body) {
    const dl = body && body.data && body.data.viewer && body.data.viewer.draft_list;
    const list = dl && dl.response_data;
    if (!Array.isArray(list)) return null;
    return list.map(unsent).filter(Boolean);
  }

  // FetchScheduledTweets, which X Pro's Scheduled column sends (its API
  // module 957178, read 2026-10-14): data.viewer.scheduled_tweet_list, the
  // soonest first (X Pro asks with ascending: true). Each is a draft's
  // shape plus scheduling_info: execute_at in ms (X Pro reads it with
  // new Date) and a state, “Failed” for one X couldn't send.
  function scheduled(body) {
    const list = body && body.data && body.data.viewer && body.data.viewer.scheduled_tweet_list;
    if (!Array.isArray(list)) return null;
    const out = [];
    for (const d of list) {
      const one = unsent(d);
      if (!one) continue;
      const info = d.scheduling_info || {};
      const at = Number(info.execute_at);
      // Seconds would read as 1970: X sends ms, but its writes take seconds.
      one.when = isFinite(at) && at > 0 ? (at < 1e12 ? at * 1000 : at) : null;
      one.failed = info.state === 'Failed';
      out.push(one);
    }
    return out;
  }

  // One unsent post (a draft, or a scheduled one) as X's composer keeps it.
  function unsent(d) {
    const req = d && d.tweet_create_request;
    if (!d || !d.rest_id || !req || req.type !== 'PostTweetRequest') return null;
    const tags = (req.richtext_options && req.richtext_options.richtext_tags) || [];
    const ranges = (type) =>
      tags
        .filter((t) => (t.richtext_types || []).some((x) => String(x).toLowerCase() === type))
        .map((t) => [t.from_index | 0, t.to_index | 0])
        .filter(([s, e]) => e > s);
    const answered = unwrap(d.replied_tweet_results && d.replied_tweet_results.result);
    const author = answered && answered.core ? userFromResults(answered.core.user_results) : null;
    const media = (d.media_entities || [])
      .map((m) => {
        const i = (m && m.media_info) || {};
        const type = i.__typename === 'ApiVideo' ? 'video' : i.__typename === 'ApiGif' ? 'gif' : 'photo';
        const still = i.original_img_url || (i.preview_image && i.preview_image.original_img_url) || '';
        return { type, url: /^https:\/\/pbs\.twimg\.com\//.test(still) ? still : '', alt: String(m.alt_text || '') };
      })
      .filter((m) => m.url || m.type !== 'photo');
    const id = String(d.rest_id);
    return {
      id,
      at: snowflakeMs(id) || 0,
      text: String(req.status || ''),
      styles: { bold: ranges('bold'), italic: ranges('italic') },
      reply: req.in_reply_to_status_id ? String(req.in_reply_to_status_id) : null,
      replyTo: author ? author.handle : null,
      quote: req.attachment_url ? String(req.attachment_url) : null,
      media,
      more: (req.thread_tweets || []).map((t) => String((t && t.status) || '')),
    };
  }

  Sweeter.normalize = { sourceFor, listFor, user, post, notification, timeline, listInfo, profile, profileOf, about, asked, drafts, scheduled, space, PEOPLE_OPS: Object.keys(PEOPLE) };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sweeter.normalize;
})(typeof globalThis !== 'undefined' ? globalThis : this);
