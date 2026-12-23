// Post HTML for the fields X sends besides the text (render.js runs without a DOM).
const path = require('path');
for (const f of ['symbols', 'icons', 'render']) require(path.join(__dirname, '../extension/src/ui', f + '.js'));
const R = globalThis.Sweeter.render;
const N = globalThis.Sweeter.normalize;
const F = require('./fixtures');

const ctx = (extra) => Object.assign({ settings: { badges: true, counts: true, media: 'full', cards: 'medium', actions: 'always', dateFormat: 'relative', fontSize: 14 }, now: Date.now() }, extra || {});

test('who can reply reads as X Pro words it', () => {
  eq(R.replyLimitText({ policy: 'community', owner: 'nadiabuilds' }), 'Accounts @nadiabuilds follows or mentioned can reply');
  eq(R.replyLimitText({ policy: 'invited', owner: 'nadiabuilds' }), 'Accounts @nadiabuilds mentioned can reply');
  eq(R.replyLimitText({ policy: 'other', owner: 'nadiabuilds' }), 'Only some accounts can reply.');
});

test('a refused reply dims the button and says who can reply; the opened post says it too', () => {
  const t = F.tweet({ text: 'limited' });
  t.legacy.conversation_control = { policy: 'Verified', conversation_owner_results: { result: { __typename: 'User', core: { screen_name: 'nadiabuilds' } } } };
  const w = { __typename: 'TweetWithVisibilityResults', tweet: t, limitedActionResults: { limited_actions: [{ action: 'Reply' }] } };
  const p = N.post(w, 0);
  const html = R.post(p, ctx());
  ok(html.includes('data-act="reply" class="off" aria-disabled="true" title="Who can reply? Verified accounts or accounts mentioned by @nadiabuilds can reply"'), 'dimmed reply');
  ok(!html.includes('class="rlim'), 'timeline posts have no line');
  ok(R.post(p, ctx({ focal: true })).includes('<b>Who can reply?</b> Verified accounts'), 'opened post');
});

test('edited, old-version, community note and square avatar markup', () => {
  const t = F.tweet({ text: 'v1', user: F.user('acme', 'Acme', { profile_image_shape: 'Square' }) });
  t.edit_control = { edit_control_initial: { edit_tweet_ids: [t.rest_id, '2104599248595719999'] } };
  t.birdwatch_pivot = { title: 'Readers added context', subtitle: { text: 'Context.', entities: [] }, destinationUrl: 'https://x.com/i/birdwatch/n/1', visualStyle: 'Tentative' };
  const html = R.post(N.post(t, 0), ctx());
  ok(html.includes('<img class="av sq"'), 'square avatar');
  ok(html.includes('class="edt"'), 'pencil');
  ok(html.includes('href="https://x.com/i/status/2104599248595719999"'), 'latest version link');
  ok(html.includes('<div class="bw tentative">') && html.includes('<div class="bw-tx">Context.</div>'), 'note');
});

test('a person row: name, bio, followers, and how they relate to you', () => {
  const u = N.profileOf(F.user('acme', 'Acme', { profile_bio: { description: 'Maps.' }, relationship_counts: { followers: 12345 }, relationship_perspectives: { followed_by: true, following: true } }));
  const html = R.block({ kind: 'person', person: u, key: 'user-1', sortIndex: '1' }, ctx());
  ok(html.startsWith('<article class="cell person" data-person="acme">'), 'row');
  ok(html.includes('<div class="tx">Maps.</div>'), 'bio');
  ok(html.includes('<b>12K</b> followers · Follows you · You follow them') || html.includes('<b>12.3K</b> followers · Follows you · You follow them'), 'stats');
});

test('engagement counts: on, every count shows; off, a column keeps the buttons and an opened post keeps the counts', () => {
  const p = N.post(F.tweet({ text: 'counted' }), 0);
  const on = ctx();
  const off = ctx({ settings: Object.assign({}, on.settings, { counts: false }) });
  const cnt = (html) => (html.match(/class="cnt"/g) || []).length;
  eq(cnt(R.post(p, on)), 3, 'repost, like and views (no replies yet)');
  const html = R.post(p, off);
  eq(cnt(html), 0, 'no numbers in a column');
  ok(!html.includes('class="vw"'), 'no view count');
  for (const a of ['reply', 'repost', 'like', 'bookmark']) ok(html.includes('data-act="' + a + '"'), a + ' button stays');
  const open = R.post(p, Object.assign({}, off, { focal: true }));
  eq(cnt(open), 3, 'opened post');
  ok(open.includes('class="fcounts"'), 'opened post, in words');
});

test('up to 20 photos and videos: a row holds them all, the grid shows four and +N', () => {
  const tiles = (html) => (html.match(/class="m"/g) || []).length;
  const of = (n) => N.post(F.tweet({ text: 'album', media: Array.from({ length: n }, (_, i) => F.media(i === 3 ? 'video' : 'photo')) }), 0);
  const as = (media, extra) => ctx(Object.assign({ settings: Object.assign({}, ctx().settings, { media }) }, extra));
  eq(of(20).media.length, 20, 'every item is kept');
  const row = R.post(of(20), as('full'));
  eq(tiles(row), 20, 'row');
  ok(row.includes('class="media row" style="padding-bottom:calc(') && row.includes('aria-label="20 photos and videos"'), 'row markup');
  ok(row.includes('data-mnav="next"') && !row.includes('mmore'), 'arrows, no +N');
  ok(R.post(of(1), as('full')).includes('class="media full one"'), 'one photo stays whole');
  const grid = R.post(of(20), as('cropped'));
  eq(tiles(grid), 4, 'grid');
  ok(/data-i="3"(?:(?!class="m").)*<span class="mmore" title="16 more">\+16<\/span>/.test(grid), '+16 on the fourth');
  const open = R.post(of(20), as('cropped', { focal: true }));
  eq(tiles(open), 20, 'grid, opened');
  ok(!open.includes('mmore'), 'grid, opened: no +N');
  ok(!R.post(of(4), as('cropped')).includes('mmore'), 'four fit');
  ok(!R.post(of(4), as('cropped', { focal: true })).includes(' many'), 'four keep the usual grid');
  ok(R.post(of(20), as('small')).includes('title="20 items"'), 'the small thumbnail counts them all');
});

test('a post box says how much of a photo the row leaves out', () => {
  const C = globalThis.Sweeter.carousel;
  const near = (a, b, msg) => ok(Math.abs(a - b) < 0.005, msg + ': ' + a + ' for ' + b);
  const three = C([4 / 3, 2 / 3, 1]);
  near(three.cuts[0], 0.118, 'a 4:3 photo held at 80% of the width');
  eq(three.cuts.slice(1), [0, 0]);
  near(C([4000 / 900, 1, 1]).cuts[0], 0.735, 'a panorama');
  eq(C([null, 1, NaN]).cuts, [0, 0, 0]);
  // The order decides what is cut only through the row's own size.
  eq(C([1, 2 / 3, 4 / 3]).cuts.length, 3);
});

test('Fit and Split leave nothing for X to crop, within four photos', () => {
  const S = globalThis.Sweeter;
  const cutsOf = (l) => S.carousel(l).cuts;
  const none = (cuts, msg) => ok(cuts.every((c) => c < 0.002), msg + ': ' + cuts.map((c) => c.toFixed(4)));
  // Fit: the padded photo shows whole, wherever it is and whatever is beside it.
  for (const a of [1.3, 16 / 9, 2.35, 4.4, 20]) for (const others of [[1], [0.5], [2 / 3, 1], [0.5, 0.5], [16 / 9, 0.75, 1], [0.4, 3, 0.4]]) for (let i = 0; i <= others.length; i++) {
    const list = others.slice(0, i).concat(a, others.slice(i));
    const fit = S.photoRow(list, 4).fits[i];
    if (fit == null) {
      ok(cutsOf(list)[i] < 0.05, 'no Fit only where little is cut: ' + list);
      continue;
    }
    const now = list.slice();
    now[i] = fit;
    ok(cutsOf(now)[i] < 0.002, 'fitted ' + list + ' at ' + i + ' still cut ' + cutsOf(now)[i]);
    ok(fit < a, 'padded above and below, not at the sides: ' + list);
  }
  eq(S.photoRow([4], 4).fits, [null]); // one alone shows whole
  // Split: as many pieces as it takes, in order, with the same thin strip
  // left out at each of X's gaps, and the picture's two ends kept.
  const split = (list, i) => S.photoRow(list, 4).splits[i];
  for (const [list, i] of [[[2.4], 0], [[3.5], 0], [[4.4], 0], [[3.2, 1], 0], [[0.5, 3], 1], [[0.4, 2.5], 1], [[2.5, 0.4], 0]]) {
    const parts = split(list, i);
    ok(parts && parts.length >= 2 && parts.length + list.length - 1 <= 4, 'splits ' + list);
    const a = parts[0].w * list[i];
    const now = list.slice(0, i).concat(parts.map(() => a), list.slice(i + 1));
    none(cutsOf(now).slice(i, i + parts.length), 'pieces of ' + list);
    ok(Math.abs(parts[0].x) < 1e-9 && Math.abs(parts[parts.length - 1].x + parts[parts.length - 1].w - 1) < 1e-9, 'end to end: ' + list);
    const row = S.carousel(now);
    const strip = (parts[1].x - parts[0].w) * list[i] * (row.k * 516 + row.px - 2);
    ok(Math.abs(strip - 6) < 0.2, 'the strip is X’s gap: ' + strip);
  }
  eq(split([2.3], 0), null); // not a panorama
  eq(split([6], 0), null); // too wide for four
  eq(split([4.4, 1], 0), null); // four, and one beside them
  eq(split([3, 1, 1], 0), null); // two others leave two
  eq(split([null], 0), null);
});

test('a flat edge gives its color, a photo gives none', () => {
  const px = (f) => Array.from({ length: 128 }, (_, i) => f(i)).flat();
  const S = globalThis.Sweeter;
  eq(S.flatColor(px(() => [21, 32, 43, 255])), 'rgb(21,32,43)');
  eq(S.flatColor(px((i) => (i < 8 ? [255, 0, 0, 255] : [255, 255, 255, 255]))), 'rgb(255,255,255)');
  eq(S.flatColor(px((i) => [i * 2, 90, 200, 255])), '');
  eq(S.flatColor(px(() => [0, 0, 0, 0])), '');
});

test('the row is sized as x.com sizes it', () => {
  const C = globalThis.Sweeter.carousel;
  const at = (shapes, w) => { const c = C(shapes); return { h: c.k * w + c.px, w: c.shapes.map((s) => s * (c.k * w + c.px)) }; };
  const near = (a, b, msg) => ok(Math.abs(a - b) <= 1.5, msg + ': ' + a.toFixed(1) + ' for ' + b);
  // Measured on x.com, 2026-12-22, in a 516 px text column.
  const wide = at(Array(20).fill(4 / 3), 516);
  near(wide.h, 350.2, 'twenty 4:3, height');
  near(wide.w[0], 412.4, 'twenty 4:3, held at 80%');
  const mixed = at([3 / 4, 600 / 242, 4 / 3, 0.48], 516);
  near(mixed.h, 350.2, 'mixed, height');
  near(mixed.w[0], 262.2, 'mixed, a tall photo keeps its shape');
  near(mixed.w[3], 168.1, 'mixed, the tallest');
  // Two that fit share the width exactly, with the gap.
  const two = at([1, 1], 516);
  near(two.w[0] + two.w[1] + 4, 516, 'two squares');
  // One of the two held at 80%: still no space left over, at any width.
  for (const pair of [[2.37, 0.24], [0.24, 2.37]]) for (const w of [280, 351, 516]) {
    const { w: [x, y] } = at(pair, w);
    ok(!C(pair).scrolls && Math.abs(x + y + 4 - w) < 0.01, 'held pair at ' + w + ': ' + (x + y + 4).toFixed(2));
  }
  // Read off x.com's own script: a photo of unknown shape caps the height.
  eq(C([0.29, null, 0.21]).height, 'calc(80% - 0px)', 'unknown among tall ones');
  ok(!C([1, 1]).scrolls && C(Array(5).fill(1)).scrolls, 'scrolls only when it must');
  eq(C([null, null]).shapes, [1, 1], 'unknown shapes count as square');
});

test('an article card takes its color from the cover, as x.com does', () => {
  const U = globalThis.Sweeter.util;
  const pal = (...list) => list.map(([percentage, red, green, blue]) => ({ percentage, rgb: { red, green, blue } }));
  // Pairs read off x.com on 2026-12-22 (--article-tone, --article-tone-dark).
  const live = (r, g, b) => { const t = U.articleTone(pal([60, r, g, b])); return [t.light.bg, t.dark.bg]; };
  eq(live(242, 235, 222), ['rgb(242,235,222)', 'rgb(242,235,222)'], 'a light cover stays');
  eq(live(5, 5, 5), ['rgb(5,5,5)', 'rgb(5,5,5)'], 'a black one too');
  eq(live(55, 55, 55), ['rgb(55,55,55)', 'rgb(41,41,41)'], 'a dark gray goes darker in Dark');
  // The most common color wins, wherever it is in the list.
  eq(U.articleTone(pal([10, 255, 0, 0], [70, 250, 250, 250])).light, { bg: 'rgb(250,250,250)', ink: '#000' });
  // Whatever the cover, the quietest words (70% ink) read at 4.5:1.
  for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) {
    const t = U.articleTone(pal([50, r, g, b]));
    for (const x of [t.light, t.dark]) {
      const bg = x.bg.match(/\d+/g).map(Number);
      const ink = x.ink === '#fff' ? 255 : 0;
      const c = U.contrast(bg, bg.map((v) => ink * 0.7 + v * 0.3));
      ok(c >= 4.5, [r, g, b] + ' on ' + x.bg + ': ' + c.toFixed(2));
    }
  }
  for (const bad of [undefined, null, [], [{}], [{ percentage: 1, rgb: { red: 'x' } }]]) eq(U.articleTone(bad), null);

  const t = F.tweet({ text: 'read' });
  const info = { original_img_url: 'https://pbs.twimg.com/media/c.jpg', original_img_width: 1200, original_img_height: 480, color_info: { palette: pal([57, 12, 15, 6]) } };
  t.article = { article_results: { result: { rest_id: '2104', title: 'T', preview_text: 'P', cover_media: { media_info: info } } } };
  const as = (cards) => R.post(N.post(t, 0), ctx({ settings: Object.assign({}, ctx().settings, { cards }) }));
  ok(as('medium').includes('class="card article tone medium"') && as('medium').includes('--tl:rgb(12,15,6);--tli:#fff;'), 'medium');
  ok(as('large').includes('class="card article tone"'), 'large');
  ok(!as('compact').includes('tone') && !as('none').includes('tone'), 'compact and none stay plain');
  delete info.color_info;
  ok(!as('large').includes('tone') && as('large').includes('<img src='), 'no palette: the plain card');
});

test('action bar stamps narrow-column drop breakpoints instead of relying on :has()', () => {
  const p = N.post(F.tweet({ text: 'bar' }), 0);
  const all = R.acts(p, ctx());
  ok(all.includes('data-act="open" data-drop="6"'), '8 items: open drops at cap 6');
  ok(all.includes('data-act="copy" data-drop="6"'), '8 items: copy drops at cap 6');
  ok(all.includes('class="vw" data-drop="5"'), '8 items: views drop at cap 5');
  const noOpen = R.acts(p, ctx({ settings: Object.assign({}, ctx().settings, { barOpen: false }) }));
  ok(noOpen.includes('data-act="copy" data-drop="6"'), '7 items w/o open: copy drops at cap 6');
  ok(noOpen.includes('class="vw" data-drop="5"'), '7 items w/o open: views drop at cap 5');
  const five = R.acts(p, ctx({ settings: Object.assign({}, ctx().settings, { barOpen: false, barCopy: false, barMore: false }) }));
  ok(five.includes('class="vw" data-drop="4"'), '5 items: views drop at cap 4');
  const four = R.acts(p, ctx({ settings: Object.assign({}, ctx().settings, { barOpen: false, barCopy: false, barMore: false, barBookmark: false }) }));
  ok(!four.includes('data-drop='), '4 items: nothing drops');
});

test('an article’s tables and code (render.js)', () => {
  const post = (body) => Object.assign(N.post(F.tweet({ text: 'x' }), 0), { article: { title: 'T', preview: '', image: null, body } });
  const long = 'A longer remark that wraps';
  const html = R.articlePage(post([
    { t: 'h3', html: 'Small' },
    { t: 'table', align: ['', 'right', ''], head: ['A', 'B', 'C'], rows: [['1', '&amp;', long], ['日本語日本語日本', '2', '']] },
    { t: 'code', text: 'if a < 1: pass', lang: 'py' },
    { t: 'code', text: '<b>', lang: '"><i>' },
  ]), ctx());
  ok(html.includes('<h4>Small</h4>'), html);
  ok(html.includes('<thead><tr><th scope="col">A</th><th class="right short" scope="col">B</th><th scope="col">C</th></tr></thead><tbody><tr><td>1</td><td class="right short">&amp;</td><td>' + long + '</td></tr>'), html);
  ok(html.includes('<span>Python</span><button type="button" data-cmd="rd-copy"'), html);
  ok(html.includes('<code><span class="kk">if</span> a &lt; <span class="kn">1</span>: <span class="kk">pass</span></code>'), html);
  ok(html.includes('<span>&quot;&gt;&lt;i&gt;</span>') && html.includes('<code>&lt;b&gt;</code>') && !html.includes('<i>'), html);
  // A table's words count in the reading time; no header row, no thead.
  const words = R.articlePage(post([{ t: 'table', align: [''], head: null, rows: [['word '.repeat(460)]] }]), ctx());
  ok(words.includes('2 min read') && !words.includes('<thead>'), 'reading time');
});

test('a sensitive picture in a quoted post is covered, and why a post is gone is said', () => {
  const inner = F.tweet({ text: 'look', media: [F.media('photo')] });
  inner.legacy.possibly_sensitive = true;
  const p = N.post(F.tweet({ text: 'outer', quote: inner }), 0);
  const html = (o) => R.post(p, ctx({ settings: Object.assign(ctx().settings, { quoteMedia: true }, o) }));
  ok(html({ obscureSensitive: true }).includes('class="qm cover"'));
  ok(!html({ obscureSensitive: false }).includes('cover'));
  const gone = N.post(F.tweet({ text: 'outer', quote: { __typename: 'TweetUnavailable', reason: 'Suspended' } }), 0);
  ok(R.post(gone, ctx()).includes('<div class="quote gone">This post is from a suspended account.</div>'));
});

test('one line for whose video it is, who is tagged, and how it was made', () => {
  const m = F.media('photo');
  m.ext_alt_text = 'A <cat>';
  m.features = { all: { tags: ['a', 'b', 'c', 'd'].map((x) => ({ type: 'user', name: x.toUpperCase(), screen_name: x })) } };
  const t = F.tweet({ media: [m] });
  t.content_disclosure = { ai_generated_disclosure: { has_ai_generated_media: true } };
  const p = N.post(t, 0);
  const html = R.post(p, ctx());
  eq(html.split('class="mnote"').length, 2);
  ok(html.includes('>2 others</span>') && html.includes('title="C (@c)\nD (@d)"'), 'two names, the rest counted');
  ok(!R.post(p, ctx({ focal: true })).includes('others'), 'all of them in the opened post');
  ok(html.includes('Made with AI') && html.includes('data-act="alt"'));
  ok(!R.post(N.post(F.tweet({ text: 'x' }), 0), ctx()).includes('mnote'), 'nothing to say, no line');
});

test('“Show replies” opens the thread’s last reply', () => {
  const posts = [N.post(F.tweet({ text: 'one' }), 0), N.post(F.tweet({ text: 'two' }), 0)];
  const html = R.block({ kind: 'thread', key: 'k', sortIndex: '1', posts, more: 'Show replies' }, ctx(), posts);
  ok(html.includes('data-cmd="thread-more" data-id="' + posts[1].id + '">Show replies</button></div>'));
});

test('an opened post’s counts open their lists: likes only on your own', () => {
  const p = N.post(F.tweet({ text: 'hi' }));
  p.counts.repost = 3;
  p.counts.quote = 1;
  p.counts.like = 9;
  const lists = (viewer) => Array.from(R.post(p, ctx({ focal: true, viewer })).matchAll(/data-cmd="activity" data-v="(\w+)"/g)).map((m) => m[1]);
  eq(lists({ handle: 'someone_else' }), ['retweets', 'quotes']);
  eq(lists({ handle: p.author.handle.toUpperCase() }), ['retweets', 'quotes', 'likes']);
  p.edit = { at: 1 };
  eq(lists(null), ['history', 'retweets', 'quotes']);
  eq((R.post(p, ctx({})).match(/data-cmd="activity"/g) || []).length, 0, 'in the feed they are plain');
});

test('an opened post X can translate offers it, and only that one', () => {
  const p = N.post(F.tweet({ text: 'Bonjour' }));
  const asks = (x) => R.post(p, ctx(Object.assign({ focal: true }, x))).includes('data-act="tr-ask"');
  eq(asks(), false);
  p.canTr = true;
  eq(asks(), true);
  eq(R.post(p, ctx()).includes('tr-ask'), false, 'not in the feed');
  eq(asks({ settings: Object.assign({}, ctx().settings, { translations: false }) }), false, 'setting off');
  p.trAsk = 'wait';
  ok(R.post(p, ctx({ focal: true })).includes('Translating…') && !asks());
  p.trAsk = 'failed';
  ok(asks() && R.post(p, ctx({ focal: true })).includes('Try again'));
  p.tr = { html: 'Hello', plain: 'Hello', from: 'French', lang: '' };
  ok(!asks() && R.post(p, ctx({ focal: true })).includes('Translated from French'));
});

test('search results: another spelling, Lists and Communities', () => {
  const item = (ic, k) => ({ entryId: k, sortIndex: '9', content: { entryType: 'TimelineTimelineItem', itemContent: ic } });
  const blocks = (entries) => N.timeline({ data: { x: { instructions: [{ type: 'TimelineAddEntries', entries }] } } })[0].blocks;
  const spell = (spellingAction) => item({ itemType: 'TimelineSpelling', spellingAction, originalQuery: 'swet<er', spellingResult: { text: 'sweeter', hitHighlights: [] } }, 'spelling-1');
  const [a] = blocks([spell('Expand')]);
  const html = R.block(a, ctx());
  ok(html.includes('Including results for “sweeter”') && html.includes('data-spell="swet&lt;er"') && html.includes('data-exact="1"'), 'searched the other one');
  const swap = R.block(blocks([spell('Replace')])[0], ctx());
  ok(swap.includes('Showing results for “sweeter”') && swap.includes('data-exact="1"'), 'searched it instead');
  const [b] = blocks([spell('Suggest')]);
  ok(R.block(b, ctx()).includes('Did you mean “') && R.block(b, ctx()).includes('data-spell="sweeter"') && !R.block(b, ctx()).includes('data-exact'), 'only suggests it');
  const list = { itemType: 'TimelineTwitterList', list: { id_str: '42', name: 'Mac <apps>', description: 'Good ones', member_count: 1, mode: 'Private', followers_context: '1.2K followers', user_results: { result: F.user('amy', 'Amy') } } };
  const com = { itemType: 'TimelineCommunity', community_results: { result: { __typename: 'Community', rest_id: '77', name: 'Makers', member_count: 2300, custom_banner_media: { media_info: { original_img_url: 'https://pbs.twimg.com/community_banner_img/1/a.jpg' } } } } };
  const found = blocks([item(list, 'list-42'), { entryId: 'm', sortIndex: '8', content: { entryType: 'TimelineTimelineModule', displayType: 'Vertical', items: [{ item: { itemContent: com } }, { item: { itemContent: { itemType: 'TimelineUser' } } }] } }]);
  eq(found.map((f) => [f.kind, f.items.map((x) => x.url)]), [['found', ['https://x.com/i/lists/42']], ['found', ['https://x.com/i/communities/77']]]);
  const l = R.block(found[0], ctx());
  ok(l.includes('Mac &lt;apps&gt;') && l.includes('List · @amy · 1 member · 1.2K followers'), 'list row');
  ok(R.block(found[1], ctx()).includes('Community · 2.3K members') && R.block(found[1], ctx()).includes('community_banner_img'), 'community row');
  // Still out: people X slips into a timeline, a List without a name, an ad.
  eq(blocks([{ entryId: 'w', sortIndex: '7', content: { entryType: 'TimelineTimelineModule', displayType: 'Vertical', items: [{ item: { itemContent: { itemType: 'TimelineUser' } } }] } }, item({ itemType: 'TimelineTwitterList', list: { id_str: '1' } }, 'l'), item(Object.assign({ promotedMetadata: {} }, list), 'p')]).length, 0);
});

test('the Go menu and the command palette list the same pages of x.com', () => {
  const fs = require('fs');
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const rows = (s, from, to, re) => Array.from(s.slice(s.indexOf(from), s.indexOf(to, s.indexOf(from))).matchAll(re)).map((m) => [m[1], m[2]]);
  const app = rows(read('extension/src/ui/app.js'), 'const X_AREAS', '];', /\['([^']+)', '(\/[^']+)'/g);
  const mac = rows(read('safari/Sweeter/Sweeter/AppDelegate.swift'), 'let xAreas', '\n    ]', /\("([^"]+)", "(\/[^"]+)"/g);
  ok(app.length > 5);
  const syms = read('extension/src/ui/symbols.js');
  const areas = read('extension/src/ui/app.js').split('const X_AREAS')[1].split('];')[0];
  for (const m of areas.matchAll(/\['[^']+', '\/[^']+', '(\w+)'/g)) ok(syms.includes('\n    ' + m[1] + ':'), 'icon ' + m[1]);
  eq(mac, app);
});
