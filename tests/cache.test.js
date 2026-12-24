// Saved posts (lib/cache.js): the newest posts of each column, for the next
// start. The Mac app keeps the file (SavedPosts, ViewController.swift).
const fs = require('fs');
const path = require('path');
const F = require('./fixtures');
const { Sweeter } = globalThis;
const C = Sweeter.cache;
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const NOW = 1.8e12;

function blocks(n, from) {
  const s = Sweeter.createStore();
  const entries = Array.from({ length: n }, (_, i) => F.tweetEntry(F.tweet({ text: 'post ' + i, media: i === 0 ? [F.media('photo')] : undefined }), String((from || 9000) - i)));
  s.ingest({ op: 'HomeLatestTimeline', vars: {}, body: F.home(entries) });
  return s.get('home').sorted;
}
const col = (key, b, at) => ({ key, kind: 'home', title: 'Home', at: at || NOW, blocks: b });
const pack = (cols, more) => C.pack(Object.assign({ viewer: 'Jane', now: NOW, cols }, more));

test('cache: what is saved comes back the same, and draws the same', () => {
  const b = blocks(4);
  const o = C.open(pack([col('home', b)], { ids: { sam: '12' }, lists: { 7: 'Pals' } }), 'jane', NOW + 5000);
  eq(o.cols.home.sorted, b);
  eq([o.ids, o.lists, o.viewer], [{ sam: '12' }, { 7: 'Pals' }, 'jane']);
  eq([o.cols.home.key, o.cols.home.kind, o.cols.home.title, o.cols.home.at, o.cols.home.readSort], ['home', 'home', 'Home', NOW, null]);
  const ctx = { settings: Sweeter.DEFAULTS || {}, now: NOW, viewer: null, expanded: new Set(), originals: new Set() };
  if (Sweeter.render) b.forEach((x, i) => eq(Sweeter.render.block(o.cols.home.sorted[i], ctx), Sweeter.render.block(x, ctx)));
});

test('cache: another account, another version, or a broken file shows nothing', () => {
  const text = pack([col('home', blocks(2))]);
  ok(C.open(text, 'jane', NOW));
  for (const [t, who] of [[text, 'bob'], [text, null], [text.replace('"v":1', '"v":0'), 'jane'], [text.slice(0, -9), 'jane'], ['', 'jane'], ['null', 'jane']]) eq(C.open(t, who, NOW), null);
});

test('cache: a column saved more than a day ago stays out, and one from the future', () => {
  const b = blocks(2);
  const text = pack([col('home', b, NOW - C.MAX_AGE - 1), col('mentions', b, NOW - 1000)]);
  eq(Object.keys(C.open(text, 'jane', NOW).cols), ['mentions']);
  eq(C.open(pack([col('home', b, NOW + 3600000)]), 'jane', NOW), null);
});

test('cache: a view of a column saves the posts the column lacks, in order', () => {
  const b = blocks(6);
  const o = C.open(pack([col('home', [b[0], b[1], b[4]]), col('home', [b[1], b[3]])]), 'jane', NOW);
  eq(o.cols.home.sorted.map((x) => x.key), [b[0], b[1], b[3], b[4]].map((x) => x.key));
  eq(pack([col('home', [])]), null, 'nothing to save');
  eq(C.pack({ viewer: '', now: NOW, cols: [col('home', b)] }), null, 'nobody known to be signed in');
});

test('cache: a profile’s column and a list’s name are there before X Pro says them', () => {
  const s = Sweeter.createStore();
  s.remember({ sam: '12' }, { 7: 'Pals' });
  eq(s.userId('Sam'), '12');
  s.declare({ key: 'list:7', kind: 'list', title: 'List', listId: '7' });
  eq(s.get('list:7').title, 'Pals');
});

test('cache: a column’s first answer is always news: empty, or refused', () => {
  const s = Sweeter.createStore();
  const said = [];
  s.subscribe((k) => said.push(k));
  s.declare({ key: 'home', kind: 'home', title: 'Home' });
  const refused = { op: 'HomeLatestTimeline', vars: {}, body: { __status: 429 } };
  const empty = { op: 'HomeLatestTimeline', vars: {}, body: F.home([]) };
  s.ingest(refused);
  eq(said, ['home']);
  eq(s.get('home').lastError.status, 429);
  s.ingest(empty);
  eq(said, ['home', 'home']);
  ok(s.get('home').refreshed);
  // After that, only a change is.
  s.ingest(empty);
  s.ingest(refused);
  eq(said, ['home', 'home']);
});

test('cache: the page and the app agree', () => {
  const app = read('safari/Sweeter/Sweeter/ViewController.swift');
  ok(app.includes('maxAge: TimeInterval = 24 * 60 * 60') && C.MAX_AGE === 24 * 60 * 60 * 1000, 'how long posts are kept');
  for (const n of ['cacheGet', 'cacheSet', 'cacheClear', 'cacheEmpty']) ok(app.includes(n + ': (') && app.includes('case "' + n + '":'), n);
  // Signed out, or removed: that account's posts go.
  ok(/if offXPro, [^\n]+account\.posts\.delete\(\)/.test(app), 'sign-out keeps the posts');
  ok(read('safari/Sweeter/Sweeter/Accounts.swift').includes('vc.account.posts.delete()'), 'a removed account keeps them');
  // Only the caches: never a sign-in, or what a site saved.
  const types = read('safari/Sweeter/Sweeter/Accounts.swift').match(/static func emptyCache\(\)[\s\S]*?\n    \}/)[0].match(/WKWebsiteDataType\w+/g);
  eq(types, ['WKWebsiteDataTypeDiskCache', 'WKWebsiteDataTypeMemoryCache']);
});

test('store: where an open conversation ends', () => {
  const s = Sweeter.createStore();
  const page = (cursor, entries) => ({ op: 'TweetDetail', vars: Object.assign({ focalTweetId: '5' }, cursor ? { cursor } : null), body: { data: { threaded_conversation_with_injections_v2: { instructions: [{ type: 'TimelineAddEntries', entries }] } } } });
  const post = (si) => F.tweetEntry(F.tweet({}), si);
  s.ingest(page('', [post('90'), F.cursor('Bottom', 'c1', '1')]));
  eq(s.detail('5').bottom, 'c1');
  // A part of the page (“Show replies” in a thread) says nothing of its end.
  s.ingest(page('inner', [post('80')]));
  eq(s.detail('5').bottom, 'c1');
  s.ingest(page('c1', [post('70'), F.cursor('Bottom', 'c2', '1')]));
  eq(s.detail('5').bottom, 'c2');
  s.ingest(page('c2', [post('60')]));
  eq(s.detail('5').bottom, '');
});

test('store: a column holds 600 posts, and says when it is full', () => {
  const s = Sweeter.createStore();
  const many = (n, from) => F.home(Array.from({ length: n }, (_, i) => F.tweetEntry(F.tweet({}), String(from - i))));
  s.ingest({ op: 'HomeLatestTimeline', vars: {}, body: many(599, 9000) });
  ok(!s.full('home') && !s.full('nothing'));
  s.ingest({ op: 'HomeLatestTimeline', vars: {}, body: many(5, 100) });
  ok(s.full('home'));
  eq(s.get('home').sorted.length, 600);
});
