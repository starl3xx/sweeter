// X's own translations of posts: read, drawn, filtered, and muted.
const F = require('./fixtures');
const S = globalThis.Sweeter;
const N = S.normalize;
const R = S.render || (require('../extension/src/ui/render.js'), S.render);

const post = (o) => N.post(F.tweet(o), 0);
const ctx = (settings, extra) => Object.assign({ settings: Object.assign({ badges: true, counts: true, media: 'full', cards: 'medium', actions: 'always', dateFormat: 'relative', fontSize: 14 }, settings), now: Date.now() }, extra);
const TRAIN = { text: '新的夜班火车下周开通', tr: { translation: 'The new night train opens next week' } };

test('a translation arrives beside the original, which stays as it was', () => {
  const p = post(TRAIN);
  eq([p.plain, p.html, p.lang], [TRAIN.text, TRAIN.text, 'en']);
  eq(p.tr, { html: 'The new night train opens next week', plain: 'The new night train opens next week', from: 'Chinese', lang: '' });
  eq(p.editable.text, TRAIN.text);
});

test('no translation: unavailable, absent, empty, or the same words', () => {
  const none = F.tweet({ text: 'Guten Tag' });
  none.grok_translated_post_with_availability = { is_available: false };
  eq([N.post(none, 0).tr, N.post(none, 0).trOdd], [null, '']);
  eq([post({ text: 'hi' }).tr, post({ text: 'hi' }).trOdd], [null, '']);
  eq(post({ text: 'Hola', tr: { translation: 'Hola ' } }).tr, null);
  // Fields Sweeter doesn't read: their names, for the log, never the words.
  const odd = F.tweet({ text: 'x' });
  odd.grok_translated_post_with_availability = { is_available: true, data: { translated_text: 'secret words' } };
  eq([N.post(odd, 0).tr, N.post(odd, 0).trOdd], [null, 'is_available,data,translated_text']);
});

test('the language: X’s name for it, else the code’s, else only “Translated”', () => {
  const from = (tr) => post({ text: 'x', tr: Object.assign({ translation: 'y' }, tr) }).tr.from;
  eq(from({}), 'Chinese');
  eq(from({ localized_source_language: null, source_language: 'ja' }), 'Japanese');
  eq(from({ localized_source_language: null, source_language: 'und' }), '');
  ok(R.trLine('1', '', false).includes('<span>Translated</span>'));
  ok(R.trLine('1', '<b>', false).includes('from &lt;b&gt;'), 'escaped');
});

test('links, mentions, tags, and escapes in a translation; indices count code points', () => {
  const p = post({ text: '原文', tr: {
    translation: '🎉🎉 @mei &lt;says&gt; #train $TSLA https://t.co/a &amp; more',
    entities: {
      user_mentions: [{ screen_name: 'mei', indices: [3, 7] }],
      hashtags: [{ text: 'train', indices: [21, 27] }],
      symbols: [{ text: 'TSLA', indices: [28, 33] }],
      urls: [{ url: 'https://t.co/a', expanded_url: 'https://example.com/a', display_url: 'example.com/a', indices: [34, 48] }],
    },
  } });
  eq(p.tr.plain, '🎉🎉 @mei <says> #train $TSLA https://t.co/a & more');
  ok(p.tr.html.startsWith('🎉🎉 <a class="m" href="https://x.com/mei"'), p.tr.html);
  ok(p.tr.html.includes('</a> &lt;says&gt; <a class="h"') && p.tr.html.includes('>#train</a> <a class="h"') && p.tr.html.includes('>$TSLA</a> <a class="u" href="https://example.com/a"') && p.tr.html.endsWith('</a> &amp; more'), p.tr.html);
});

test('an entity in the wrong place is left out, so it covers no other words', () => {
  const p = post({ text: '原文', tr: { translation: 'See the #train today', entities: { hashtags: [{ text: 'train', indices: [0, 6] }], urls: [{ url: 'https://t.co/a' }, null] } } });
  eq(p.tr.html, 'See the #train today');
  // One that starts too early, or misses its #, is in the wrong place too.
  const near = (indices) => post({ text: '原文', tr: { translation: 'See the #train today', entities: { hashtags: [{ text: 'train', indices }] } } }).tr.html;
  eq([near([4, 14]), near([9, 14])], ['See the #train today', 'See the #train today']);
  ok(near([8, 14]).includes('>#train</a> today'));
});

test('the quoted post’s link and media links are dropped, as in the original', () => {
  const p = post({ text: '看 https://t.co/quote123', quote: F.tweet({ text: 'q' }), entities: { media: [{ url: 'https://t.co/pic', indices: [2, 4] }] }, tr: {
    translation: 'Look https://t.co/pic https://t.co/quote123',
    entities: { urls: [{ url: 'https://t.co/quote123', expanded_url: 'https://x.com/q/status/1', display_url: 'x.com/q/status/1', indices: [22, 43] }] },
  } });
  eq([p.tr.html, p.tr.plain], ['Look', 'Look']);
  // Nothing but hidden links: the author's own words, with no line.
  const only = post({ text: '看 https://t.co/quote123', quote: F.tweet({ text: 'q' }), tr: { translation: 'https://t.co/quote123' } });
  eq(only.tr, null);
  ok(R.text(only, ctx()).includes('看'));
});

test('a long post: the whole translation, folded like any long post', () => {
  const long = 'Night trains are back. '.repeat(20).trim();
  const p = post({ text: '短', note: { text: '夜车回来了。'.repeat(60) }, tr: { translation: long, preview_translation: 'Night trains' } });
  eq(p.tr.plain, long);
  const html = R.text(p, ctx());
  ok(html.includes('class="tx long"') && html.includes('Show more'), html);
  ok(!R.text(p, ctx(null, { focal: true })).includes('more-text'), 'opened: in full');
  eq(post({ text: '短', tr: { translation: '', preview_translation: 'Short' } }).tr.plain, 'Short');
});

test('the line above a translated post, “Show original”, and the setting', () => {
  const p = post(TRAIN);
  const on = R.text(p, ctx());
  ok(on.startsWith('<div class="wds" data-w="' + p.id + '"><div class="trl">') && on.includes('<span>Translated from Chinese</span>') && on.includes('data-tr="' + p.id + '">Show original</button></div><div class="tx">The new night train'), on);
  const own = R.text(p, ctx(null, { originals: new Set([p.id]) }));
  ok(own.includes('>Show translation</button></div><div class="tx" lang="en">' + TRAIN.text) && !own.includes('Translated from'), own);
  const off = R.text(p, ctx({ translations: false }));
  eq(off, '<div class="tx" lang="en">' + TRAIN.text + '</div>');
  // A post with no translation draws exactly as before.
  eq(R.text(post({ text: 'hi' }), ctx()), '<div class="tx" lang="en">hi</div>');
});

test('a quoted post has its own line and switch', () => {
  const q = F.tweet(Object.assign({ user: F.user('mei', 'Mei') }, TRAIN));
  const p = post({ text: 'Good news', quote: q });
  const html = R.post(p, ctx());
  eq(html.split('class="trl"').length, 2);
  ok(html.includes('data-tr="' + q.rest_id + '">Show original'), html);
  ok(R.post(p, ctx(null, { originals: new Set([p.id]) })).includes('The new night train'), 'the host’s switch is not the quote’s');
  ok(R.post(p, ctx(null, { originals: new Set([q.rest_id]) })).includes(TRAIN.text));
});

test('a repost carries the original post’s translation', () => {
  const p = N.post(F.tweet({ user: F.user('rt', 'RT'), text: 'RT', retweetOf: F.tweet(TRAIN) }), 0);
  eq([p.repostedBy.handle, p.tr.plain], ['rt', TRAIN.tr.translation]);
});

test('a notification shows the translated words of its post', () => {
  const nadia = F.user('sam', 'Sam');
  const s = S.createStore({});
  s.ingest({ op: 'NotificationsTimeline', vars: {}, body: F.notifications([F.notificationEntry('heart_icon', 'Sam liked your post', [nadia], '1790000000000', F.tweet(TRAIN))], '0') });
  const n = s.all()[0].sorted[0].n;
  ok(R.notification(n, ctx()).includes('data-w="' + n.target.id + '"'), 'the switch finds it');
  ok(R.notification(n, ctx()).includes('>The new night train opens next week</div>'));
  ok(R.notification(n, ctx({ translations: false })).includes('>' + TRAIN.text + '</div>'));
});

test('filters and mutes match both languages; the language filter keeps the original’s', () => {
  const X = S.filters;
  const M = S.mutes;
  const raw = F.tweet(TRAIN);
  raw.legacy.lang = 'zh';
  const p = N.post(raw, 0);
  const host = post({ text: 'Look', quote: raw });
  for (const w of ['night', '火车']) {
    const pass = X.compile({ include: w });
    eq([p, host, post({ text: 'other' })].map(pass), [true, true, false], w);
    // A word mute matches whole words, and Chinese has no spaces: a regex.
    const hit = M.compile([M.parse('/' + w + '/')]);
    eq([p, host, post({ text: 'other' })].map((x) => !!hit(x)), [true, true, false], w);
  }
  eq([X.compile({ langs: 'zh' })(p), X.compile({ langs: 'en' })(p)], [true, false]);
});
