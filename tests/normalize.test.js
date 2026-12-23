const N = globalThis.Sweeter.normalize;
const F = require('./fixtures');

test('sources map operations to columns', () => {
  eq(N.sourceFor('HomeLatestTimeline', {}).key, 'home');
  eq(N.sourceFor('ListLatestTweetsTimeline', { listId: '42' }).key, 'list:42');
  eq(N.sourceFor('NotificationsTimeline', { timeline_type: 'All' }).key, 'notifications:all');
  eq(N.sourceFor('NotificationsTimeline', { timeline_type: 'Mentions' }).key, 'mentions');
  eq(N.sourceFor('ViewerBadgeCounts', {}), null);
  eq(N.sourceFor('ListRankedTweetsTimeline', { listId: '42' }).key, 'listtop:42');
  eq(N.sourceFor('CommunityTweetsTimeline', { communityId: '17', rankingMode: 'Recency' }).key, 'community:17');
  eq(N.sourceFor('CommunitiesMainPageTimeline', {}).key, 'communities');
  eq(N.sourceFor('BookmarkFolderTimeline', { bookmark_collection_id: '18' }).key, 'folder:18');
});

test('a post keeps author, text, counts, client and time', () => {
  const p = N.post(F.tweet({ text: 'Shipped it.', source: 'X for iPhone' }), 0);
  eq(p.author.handle, 'nadiabuilds');
  eq(p.author.name, 'Nadia Okafor');
  eq(p.html, 'Shipped it.');
  eq(p.source, 'X for iPhone');
  eq(p.counts.like, 3);
  eq(p.counts.views, 1234);
  ok(p.url.endsWith('/nadiabuilds/status/' + p.id));
  ok(Math.abs(p.createdMs - Date.parse('2026-09-28T12:00:00Z')) < 86400e3);
});

test('users without legacy still resolve (2025+ shape)', () => {
  const u = N.user(F.user('ivycodes', 'Ivy Chen'));
  eq([u.handle, u.name], ['ivycodes', 'Ivy Chen']);
  ok(!('legacy' in F.user('x')));
});

test('checkmarks: gold for Business, gray for Government, blue for Premium', () => {
  eq(N.user(F.user('a', 'A', { verification: { verified: false, verified_type: 'Business' }, is_blue_verified: false })).badge, 'gold');
  eq(N.user(F.user('b', 'B', { verification: { verified: false, verified_type: 'Government' } })).badge, 'gray');
  eq(N.user(F.user('c', 'C', { is_blue_verified: true })).badge, 'blue');
  eq(N.user(F.user('d', 'D')).badge, null);
});

test('organization affiliation keeps its name and badge', () => {
  const u = N.user(F.user('e', 'E', { affiliates_highlighted_label: { label: { badge: { url: 'https://pbs.twimg.com/b.png' }, description: 'Acme', url: { url: 'https://x.com/acme', urlType: 'DeepLink' }, userLabelType: 'BusinessLabel' } } }));
  eq(u.affiliate, { name: 'Acme', badge: 'https://pbs.twimg.com/b.png', url: 'https://x.com/acme' });
});

test('TweetWithVisibilityResults unwraps', () => {
  eq(N.post(F.tweet({ text: 'limited', visibility: true }), 0).html, 'limited');
});

test('a repost shows the original with “Reposted by”', () => {
  const orig = F.tweet({ text: 'original', user: F.user('baseblocks', 'Base Blocks') });
  const rt = F.tweet({ text: 'RT @baseblocks: original', user: F.user('priya', 'Priya Raman'), retweetOf: orig });
  const p = N.post(rt, 0);
  eq(p.author.handle, 'baseblocks');
  eq(p.html, 'original');
  eq(p.repostedBy.name, 'Priya Raman');
  eq(p.repostId, rt.rest_id);
});

test('quotes nest one level and hide their permalink', () => {
  const inner = F.tweet({ text: 'three columns', user: F.user('halfpixel', 'Theo Marsh') });
  const outer = F.tweet({
    text: 'this https://t.co/quote123',
    quote: inner,
    entities: { urls: [{ url: 'https://t.co/quote123', expanded_url: 'https://x.com/q/status/1', display_url: 'x.com/q', indices: [5, 26] }] },
  });
  const p = N.post(outer, 0);
  eq(p.html, 'this');
  eq(p.quote.author.handle, 'halfpixel');
  eq(p.quote.quote, null);
});

test('long posts use note_tweet text', () => {
  const p = N.post(F.tweet({ text: 'short…', note: { text: 'the whole long post' } }), 0);
  eq(p.html, 'the whole long post');
  eq(p.plain, 'the whole long post');
});

test('media: photos keep size and alt text; videos pick the best mp4', () => {
  const p = N.post(
    F.tweet({
      media: [
        { type: 'photo', media_url_https: 'https://pbs.twimg.com/media/a.jpg', original_info: { width: 1200, height: 800 }, ext_alt_text: 'a lake' },
        {
          type: 'video',
          media_url_https: 'https://pbs.twimg.com/v.jpg',
          original_info: { width: 720, height: 720 },
          video_info: {
            duration_millis: 9000,
            variants: [
              { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/v.m3u8' },
              { content_type: 'video/mp4', bitrate: 432000, url: 'https://video.twimg.com/low.mp4' },
              { content_type: 'video/mp4', bitrate: 1280000, url: 'https://video.twimg.com/high.mp4' },
            ],
          },
        },
      ],
    }),
    0,
  );
  eq(p.media[0], { type: 'photo', url: 'https://pbs.twimg.com/media/a.jpg', w: 1200, h: 800, alt: 'a lake', link: '' });
  eq(p.media[1].videoUrl, 'https://video.twimg.com/high.mp4');
  eq(p.media[1].durationMs, 9000);
});

test('link cards read binding values', () => {
  const p = N.post(
    F.tweet({
      text: 'read https://t.co/card',
      entities: { urls: [{ url: 'https://t.co/card', expanded_url: 'https://example.com/a', display_url: 'example.com/a', indices: [5, 22] }] },
      card: {
        name: 'summary_large_image',
        url: 'https://t.co/card',
        values: [
          { key: 'title', value: { type: 'STRING', string_value: 'A title' } },
          { key: 'domain', value: { type: 'STRING', string_value: 'example.com' } },
          { key: 'card_url', value: { type: 'STRING', string_value: 'https://t.co/card' } },
          { key: 'photo_image_full_size_small', value: { type: 'IMAGE', image_value: { url: 'https://pbs.twimg.com/card.jpg', width: 386, height: 202 } } },
        ],
      },
    }),
    0,
  );
  eq(p.card, { kind: 'large', title: 'A title', description: '', domain: 'example.com', url: 'https://example.com/a', image: 'https://pbs.twimg.com/card.jpg' });
});

test('home timeline: posts, threads and cursors', () => {
  const a = F.tweet({ text: 'one', at: 10 });
  const b = F.tweet({ text: 'two', at: 20 });
  const c = F.tweet({ text: 'three', at: 30 });
  const body = F.home([F.cursor('Top', 'TOP', '9'), F.tweetEntry(a, '300'), F.conversation([b, c], '200'), F.cursor('Bottom', 'BOTTOM', '1')]);
  const ins = N.timeline(body);
  eq(ins.length, 1);
  eq(ins[0].cursors, { top: 'TOP', bottom: 'BOTTOM' });
  eq(ins[0].blocks.map((x) => x.kind), ['post', 'thread']);
  eq(ins[0].blocks[1].posts.map((p) => p.html), ['two', 'three']);
});

test('notifications: bold names by code point, users, target, unread marker', () => {
  const theo = F.user('halfpixel', '🦋 Theo');
  const mara = F.user('maralind', 'Mara');
  const target = F.tweet({ text: 'my post' });
  const body = F.notifications([F.notificationEntry('heart_icon', '🦋 Theo and Mara liked your post', [theo, mara], '1790610459401', target)], '1790610459400');
  const ins = N.timeline(body);
  eq(ins.map((i) => i.type), ['clear', 'add', 'clearUnread', 'unreadAbove']);
  const n = ins[1].blocks[0].n;
  eq(n.icon, 'like');
  eq(n.html, '<b>🦋 Theo</b> and <b>Mara</b> liked your post');
  eq(n.parts.map((x) => (x.user ? '[' + x.user.handle + ']' : x.text)), ['[halfpixel]', ' and ', '[maralind]', ' liked your post']);
  eq(n.users.map((u) => u.handle), ['halfpixel', 'maralind']);
  eq(n.target.html, 'my post');
  eq(ins[3].sortIndex, '1790610459400');
  eq(n.timeMs, 1790610459401);
});

test('promoted entries are dropped', () => {
  const e = F.tweetEntry(F.tweet({ text: 'ad' }), '5');
  e.content.itemContent.promotedMetadata = { advertiser_results: {} };
  eq(N.timeline(F.home([e]))[0].blocks.length, 0);
});

test('tombstones become unavailable posts', () => {
  const why = (r) => N.post(r, 1).why;
  eq(N.post({ __typename: 'TweetTombstone' }, 1), { unavailable: true, id: null, reason: 'TweetTombstone', why: 'This post is unavailable.' });
  eq(why({ __typename: 'TweetTombstone', tombstone: { text: { text: 'This Post is from a suspended account. {learnmore}' } } }), 'This Post is from a suspended account.');
  eq(why({ __typename: 'TweetUnavailable', reason: 'Protected' }), 'This post is from a protected account.');
  eq(why({ __typename: 'TweetUnavailable', reason: 'NsfwLoggedOut' }), 'This post may contain sensitive content.');
  eq(why({ __typename: 'TweetUnavailable', reason: 'SomethingNew' }), 'This post is unavailable.');
});

const only = (entries) => N.timeline(F.home(entries))[0];

test('a post X won’t show in a conversation says why', () => {
  const b = only([{ entryId: 'tombstone-1', sortIndex: '5', content: { entryType: 'TimelineTimelineItem', itemContent: { itemType: 'TimelineTombstone', tombstoneInfo: { richText: { text: 'This Post was deleted by the Post author. Learn more' } } } } }]).blocks;
  eq(b.length, 1);
  eq(b[0].post.why, 'This Post was deleted by the Post author.');
});

test('a quoted post keeps the one it quotes; one X sends only an id for keeps its link', () => {
  const inner = F.tweet({ text: 'innermost' });
  const mid = F.tweet({ text: 'middle https://t.co/quote123', entities: { urls: [{ url: 'https://t.co/quote123', expanded_url: 'https://x.com/a/status/1', display_url: 'x.com/a/status/1', indices: [7, 28] }] } });
  mid.legacy.quoted_status_permalink = { url: 'https://t.co/quote123' };
  mid.nested_quoted_tweet_results = { result: inner };
  const p = N.post(F.tweet({ text: 'outer', quote: mid }), 0);
  eq(p.quote.quote.plain, 'innermost');
  ok(!p.quote.html.includes('x.com/a/status'), 'its link is hidden');
  mid.nested_quoted_tweet_results = { result: { __typename: 'Tweet', rest_id: '1' } };
  const q = N.post(F.tweet({ text: 'outer', quote: mid }), 0).quote;
  eq(q.quote, null);
  ok(q.html.includes('x.com/a/status/1'), 'the link stays');
});

test('labels: made with AI, paid partnership, parody and automated accounts', () => {
  const t = F.tweet({ user: F.user('notelon', 'Not Elon', { parody_commentary_fan_label: 'Parody' }) });
  t.content_disclosure = { advertising_disclosure: { is_paid_promotion: true }, ai_generated_disclosure: { has_ai_generated_media: true } };
  const p = N.post(t, 0);
  eq(p.disclosure, { ai: true, paid: true });
  eq(p.author.label, 'Parody account');
  eq(N.user(F.user('bot', 'Bot', { affiliates_highlighted_label: { label: { description: 'Automated', userLabelType: 'AutomatedLabel' } } })).label, 'Automated account');
  const plain = N.post(F.tweet({ user: F.user('amy', 'Amy', { parody_commentary_fan_label: 'None' }) }), 0);
  eq([plain.disclosure, plain.author.label, plain.place], [null, '', '']);
});

test('media: the people tagged, and whose video it is', () => {
  const m = F.media('video');
  m.features = { all: { tags: [{ type: 'user', user_id: '1', name: 'Amy', screen_name: 'amy' }] } };
  m.additional_media_info = { source_user: { user_results: { result: F.user('swordcat', 'Sword Cat') } } };
  const got = N.post(F.tweet({ media: [m] }), 0).media[0];
  eq(got.tags, [{ handle: 'amy', name: 'Amy' }]);
  eq(got.from.name, 'Sword Cat');
});

test('times in a long post are buttons only when it has a video', () => {
  const note = { text: 'Start 4:11 here', entities: { timestamps: [{ indices: [6, 10], seconds: 251, text: '4:11' }] } };
  ok(N.post(F.tweet({ note, media: [F.media('video')] }), 0).html.includes('data-vt="251"'));
  eq(N.post(F.tweet({ note, media: [F.media('photo')] }), 0).html, 'Start 4:11 here');
});

test('X taking posts out, and holding replies back', () => {
  const home = F.home([]);
  const list = home.data.home.home_timeline_urt.instructions;
  list.push({ type: 'TimelineRemoveEntries', entry_ids: ['tweet-1', 'tweet-2'] });
  eq(N.timeline(home).pop(), { type: 'remove', keys: ['tweet-1', 'tweet-2'] });
  const add = only([
    { entryId: 'conversationthread-1', sortIndex: '9', content: { entryType: 'TimelineTimelineModule', displayType: 'VerticalConversation', items: [
      { item: { itemContent: { itemType: 'TimelineTweet', tweet_results: { result: F.tweet({ text: 'a reply' }) } } } },
      { item: { itemContent: { itemType: 'TimelineTimelineCursor', cursorType: 'ShowMore', value: 'x', displayTreatment: { actionText: 'Show replies' } } } },
    ] } },
    { entryId: 'cursor-showmorethreadsprompt-2', sortIndex: '1', content: { entryType: 'TimelineTimelineItem', itemContent: { itemType: 'TimelineTimelineCursor', cursorType: 'ShowMoreThreadsPrompt', value: 'y', displayTreatment: { actionText: 'Show', labelText: 'Show probable spam' } } } },
  ]);
  eq(add.blocks[0].more, 'Show replies');
  eq(add.more, { action: 'Show', label: 'Show probable spam', cursor: 'y' });
});

test('a profile: its category, and only the parts of a birthday X sends', () => {
  const born = (b) => N.profileOf(F.user('amy', 'Amy', { legacy_extended_profile: { birthdate: b } })).born;
  eq([born({ day: 3, month: 5, year: 1990 }), born({ day: 29, month: 2 }), born({ year: 1990 }), born(undefined)], ['Born May 3, 1990', 'Born February 29', 'Born 1990', '']);
  eq(N.profileOf(F.user('acme', 'Acme', { professional: { category: [{ id: 1, name: 'Nonprofit Organization ' }] } })).category, 'Nonprofit Organization');
});

test('X Articles become a card and their bare link leaves the text', () => {
  const t = F.tweet({
    text: 'A new kind of workforce https://t.co/art',
    entities: { urls: [{ url: 'https://t.co/art', expanded_url: 'https://x.com/i/article/2104', display_url: 'x.com/i/article/2104…', indices: [24, 40] }] },
  });
  t.article = { article_results: { result: { rest_id: '2104', title: 'The Agentic Workforce', preview_text: 'Why teams of agents…', cover_media: { media_info: { original_img_url: 'https://pbs.twimg.com/media/cover.jpg', original_img_width: 1200, original_img_height: 480 } } } } };
  const p = N.post(t, 0);
  eq(p.html, 'A new kind of workforce');
  eq(p.article, { id: '2104', title: 'The Agentic Workforce', preview: 'Why teams of agents…', image: 'https://pbs.twimg.com/media/cover.jpg', w: 1200, h: 480, url: 'https://x.com/i/article/2104' });
});

test('a conversation carries the article body: blocks, styles, links and media (X shapes, 2026-10-05)', () => {
  const t = F.tweet({ text: 'https://t.co/art' });
  // As X sends it: entityMap a list, ranges naming entries by key (not
  // position), offsets in code points, inline styles capitalized.
  t.article = { article_results: { result: {
    rest_id: '2104', title: 'Inside IMD', preview_text: 'A rising AI project…',
    content_state: {
      entityMap: [
        { key: '12', value: { type: 'LINK', mutability: 'Mutable', data: { url: 'https://explorer.imd.fun/' } } },
        { key: '3', value: { type: 'MEDIA', mutability: 'Immutable', data: { mediaItems: [{ mediaId: '77', mediaCategory: 'DraftTweetImage' }], caption: 'The swarm' } } },
        { key: '4', value: { type: 'TWEET', mutability: 'Immutable', data: { tweetId: '2102134245086941640' } } },
        { key: '5', value: { type: 'DIVIDER', mutability: 'Immutable', data: {} } },
        { key: '6', value: { type: 'MEDIA', mutability: 'Immutable', data: { mediaItems: [{ mediaId: '88', mediaCategory: 'AmplifyVideo' }] } } },
        { key: '7', value: { type: 'LINK', mutability: 'Mutable', data: { url: 'javascript:alert(1)' } } },
      ],
      blocks: [
        { type: 'unstyled', text: '🚀 There is a <rising> project', inlineStyleRanges: [{ offset: 0, length: 7, style: 'Bold' }, { offset: 4, length: 3, style: 'Italic' }], entityRanges: [{ key: 12, offset: 13, length: 8 }], data: {} },
        { type: 'unstyled', text: '', inlineStyleRanges: [], entityRanges: [], data: {} },
        { type: 'header-two', text: 'What it does', inlineStyleRanges: [], entityRanges: [], data: {} },
        { type: 'atomic', text: ' ', inlineStyleRanges: [], entityRanges: [{ key: 3, offset: 0, length: 1 }], data: {} },
        { type: 'unordered-list-item', text: 'People trade $IMD.', inlineStyleRanges: [{ offset: 0, length: 18, style: 'Strikethrough' }], entityRanges: [{ key: 7, offset: 0, length: 6 }], data: { cashtags: [] } },
        { type: 'atomic', text: ' ', inlineStyleRanges: [], entityRanges: [{ key: 4, offset: 0, length: 1 }], data: {} },
        { type: 'atomic', text: ' ', inlineStyleRanges: [], entityRanges: [{ key: 5, offset: 0, length: 1 }], data: {} },
        { type: 'atomic', text: ' ', inlineStyleRanges: [], entityRanges: [{ key: 6, offset: 0, length: 1 }], data: {} },
        { type: 'some-new-type', text: 'Still read', inlineStyleRanges: [], entityRanges: [], data: {} },
      ],
    },
    media_entities: [
      { media_id: '77', media_info: { __typename: 'ApiImage', original_img_url: 'https://pbs.twimg.com/media/a.jpg', original_img_width: 2400, original_img_height: 1350 } },
      { media_id: '88', media_info: { __typename: 'ApiVideo', preview_image: { original_img_url: 'https://pbs.twimg.com/v.jpg', original_img_width: 1280, original_img_height: 720 }, variants: [{ content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/v.m3u8' }, { content_type: 'video/mp4', bit_rate: 832000, url: 'https://video.twimg.com/lo.mp4' }, { content_type: 'video/mp4', bit_rate: 2176000, url: 'https://video.twimg.com/hi.mp4' }] } },
    ],
  } } };
  const b = N.post(t, 0).article.body;
  eq(b.map((x) => x.t), ['p', 'h2', 'media', 'ul', 'post', 'hr', 'media', 'p']);
  // 🚀 is one code point (two UTF-16 units): the ranges still land.
  eq(b[0].html, '<strong>🚀 Th</strong><em><strong>ere</strong></em> is a <a class="u" href="https://explorer.imd.fun/" target="_blank" rel="noopener noreferrer" title="https://explorer.imd.fun/">&lt;rising&gt;</a> project');
  eq(b[1].html, 'What it does');
  eq(b[2], { t: 'media', items: [{ type: 'photo', url: 'https://pbs.twimg.com/media/a.jpg', w: 2400, h: 1350, alt: '' }], caption: 'The swarm' });
  eq(b[3].html, '<s>People trade $IMD.</s>'); // a javascript: link is dropped
  eq(b[4], { t: 'post', id: '2102134245086941640' });
  eq(b[6].items[0].videoUrl, 'https://video.twimg.com/hi.mp4');
  eq(b[6].items[0].url, 'https://pbs.twimg.com/v.jpg');
  eq(b[7].html, 'Still read');
  // Timelines carry no content_state: no body, the card as before.
  const t2 = F.tweet({ text: 'x' });
  t2.article = { article_results: { result: { rest_id: '9', title: 'T', preview_text: 'P' } } };
  ok(!('body' in N.post(t2, 0).article));
});

test('an article’s mentions, tags, addresses, tables and code (X shapes, 2026-12-22)', () => {
  const body = (blocks, entityMap) => {
    const t = F.tweet({ text: 'x' });
    t.article = { article_results: { result: { rest_id: '1', title: 'T', preview_text: 'P', content_state: { entityMap: entityMap || [], blocks } } } };
    return N.post(t, 0).article.body;
  };
  const strip = (h) => h.replace(/ (target|rel|title)="[^"]*"/g, '');
  const p = (text, data, o) => Object.assign({ type: 'unstyled', text, inlineStyleRanges: [], entityRanges: [], data }, o);
  const at = (text, what, word) => {
    const i = Array.from(text.slice(0, text.indexOf(what))).length;
    return { fromIndex: i, toIndex: i + Array.from(what).length, text: word || what };
  };
  // The range takes in the @, # or $; `text` leaves it out. Code points: 🚀.
  let s = '🚀 @maralind@halfpixel on #日本 and $IMD at https://example.com/a?b=1&c or main.py';
  let html = body([p(s, {
    mentions: [at(s, '@maralind', 'maralind'), at(s, '@halfpixel', 'halfpixel')], hashtags: [at(s, '#日本', '日本')], cashtags: [at(s, '$IMD', 'IMD')],
    urls: [at(s, 'https://example.com/a?b=1&c'), at(s, 'main.py')],
  })])[0].html;
  eq(strip(html), '🚀 <a class="m" href="https://x.com/maralind" data-user="maralind">@maralind</a><a class="m" href="https://x.com/halfpixel" data-user="halfpixel">@halfpixel</a>' +
    ' on <a class="h" href="https://x.com/hashtag/%E6%97%A5%E6%9C%AC">#日本</a> and <a class="h" href="https://x.com/search?q=%24IMD">$IMD</a>' +
    ' at <a class="u" href="https://example.com/a?b=1&amp;c">https://example.com/a?b=1&amp;c</a> or main.py');
  // X's public reader spells the range from_index; a styled mention keeps its style.
  s = 'by @maralind';
  html = body([p(s, { mentions: [{ from_index: 3, to_index: 12, text: 'maralind' }] }, { inlineStyleRanges: [{ offset: 0, length: 12, style: 'Bold' }] })])[0].html;
  eq(strip(html), '<strong>by </strong><a class="m" href="https://x.com/maralind" data-user="maralind"><strong>@maralind</strong></a>');
  // A tag inside an address is part of the address.
  s = 'https://example.com/#menu';
  eq(strip(body([p(s, { hashtags: [at(s, '#menu', 'menu')], urls: [at(s, s)] })])[0].html), '<a class="u" href="https://example.com/#menu">https://example.com/#menu</a>');
  // The author's link wins over the whole tag; a range that isn't over its
  // text, or isn't a handle, is left as text.
  s = 'see @maralind now';
  eq(strip(body([p(s, { mentions: [at(s, '@maralind', 'maralind')] }, { entityRanges: [{ key: 0, offset: 0, length: 8 }] })], [{ key: '0', value: { type: 'LINK', data: { url: 'https://example.com/' } } }])[0].html), '<a class="u" href="https://example.com/">see @mar</a>alind now');
  for (const m of [{ fromIndex: 0, toIndex: 5, text: 'maralind' }, { fromIndex: 4, toIndex: 99, text: 'maralind' }, { fromIndex: -1, toIndex: 13, text: 'maralind' }, { text: 'maralind' }, null, { fromIndex: 0, toIndex: 17, text: s }]) eq(body([p(s, { mentions: [m] })])[0].html, s);
  for (const d of [undefined, null, [], { mentions: null, urls: {} }]) eq(body([p('x', d)])[0].html, 'x');

  const md = (key) => ({ type: 'atomic', text: ' ', entityRanges: [{ key, offset: 0, length: 1 }] });
  const b = body([
    md(0), md(1), { type: 'atomic', text: 'e = mc^2', entityRanges: [{ key: 2, offset: 0, length: 1 }] },
    p('Small', {}, { type: 'header-three' }), p('a = 1', {}, { type: 'code-block' }), p('', {}, { type: 'code-block' }), p('b = 2', {}, { type: 'code-block' }), md(3),
  ], [
    { key: '0', value: { type: 'MARKDOWN', data: { markdown: '| A | B |\n|---|--:|\n| **1** | 2 |' } } },
    { key: '1', value: { type: 'MARKDOWN', data: { markdown: '```python\nx = 1\n```' } } },
    { key: '2', value: { type: 'LATEX', data: {} } }, { key: '3', value: { type: 'MARKDOWN', data: {} } },
  ]);
  eq(b, [
    { t: 'table', align: ['', 'right'], head: ['A', 'B'], rows: [['<strong>1</strong>', '2']] }, { t: 'code', text: 'x = 1', lang: 'python' }, { t: 'code', text: 'e = mc^2', lang: 'latex' },
    { t: 'h3', html: 'Small' }, { t: 'code', text: 'a = 1\n\nb = 2', lang: '' },
  ]);
});

test('smart tags and cashtag attachments become ticker cards; the text shows $TICKER', () => {
  const F = require('./fixtures');
  const N = globalThis.Sweeter.normalize;
  const id = 'ethereum:0x320623b8e4ff03373931769a31fc52a4e78b5d70';
  const text = 'hot in here ' + id + ' and $XRP';
  const r = F.tweet({ text, entities: { smarttags: [{ indices: [12, 12 + id.length], text: id, tag: { info: { info: { name: 'Reserve Rights', ticker: 'RSR' } } } }] } });
  r.cashtag_attachments = [{ rest_id: id }, { rest_id: 'ripple:native' }, { rest_id: '$CRCL' }];
  const p = N.post(r);
  eq(p.tickers, [{ chain: 'ethereum', address: '0x320623b8e4ff03373931769a31fc52a4e78b5d70', symbol: 'RSR', name: 'Reserve Rights' }]);
  ok(p.html.includes('class="ca tkl"') && p.html.includes('>$RSR</a>') && !p.html.includes('ethereum:'), p.html);
  eq(p.plain, 'hot in here $RSR and $XRP');
  eq(N.post(F.tweet({ text: 'plain' })).tickers, []);
});

test('a long post’s real bold and italic show; its tags count UTF-16 units (live shape, 2026-10-06)', () => {
  const text = 'Burn 🔥\n\n→ High burn: for @nadiabuilds now. Quiet end';
  // UTF-16 offsets, as X's composer writes them: 🔥 and → count 2 and 1.
  const u = (s) => text.indexOf(s);
  const t = F.tweet({ text: 'short' });
  t.note_tweet = { is_expandable: true, note_tweet_results: { result: {
    id: 'n1', text,
    entity_set: { user_mentions: [{ screen_name: 'nadiabuilds', indices: [Array.from(text.slice(0, u('@nadia'))).length, Array.from(text.slice(0, u('@nadia'))).length + 12] }], urls: [], hashtags: [], symbols: [] },
    richtext: { richtext_tags: [
      { from_index: u('High'), to_index: u('High burn') + 9, richtext_types: ['Bold'] },
      { from_index: u('for'), to_index: u(' now'), richtext_types: ['Bold', 'Italic'] },
      { from_index: u('Quiet'), to_index: u('Quiet') + 5, richtext_types: ['Italic'] },
      { from_index: 0, to_index: 4, richtext_types: ['Underline'] },
    ] },
  } } };
  const p = N.post(t, 0);
  ok(p.html.includes('→ <strong>High burn</strong>:'), p.html);
  ok(p.html.includes('<em><strong>for </strong></em><em><strong><a class="m"'), p.html);
  ok(p.html.includes('<em>Quiet</em> end'), p.html);
  ok(p.html.startsWith('Burn 🔥'), 'unknown types are ignored');
  // A post without richtext is unchanged.
  ok(!N.post(F.tweet({ text: 'plain' }), 0).html.includes('<strong>'));
});

test('a long post with media keeps its whole text: legacy media indices point into the short text (live, 2026-10-06)', () => {
  const long = 'First line.\n\nIf the protocol burns nothing, nothing unlocks. And more text after that to make it long.';
  const t = F.tweet({ text: 'First line. https://t.co/media1' });
  t.legacy.entities.media = [{ url: 'https://t.co/media1', indices: [12, 31], type: 'photo', media_url_https: 'https://pbs.twimg.com/media/x.jpg', original_info: { width: 10, height: 10 } }];
  t.note_tweet = { note_tweet_results: { result: { id: 'n2', text: long, entity_set: { urls: [], user_mentions: [], hashtags: [], symbols: [] } } } };
  const p = N.post(t, 0);
  ok(p.html.includes('If the protocol burns nothing, nothing unlocks.'), p.html);
  // When the note does hold the media link, it is still hidden.
  t.note_tweet.note_tweet_results.result.text = long + ' https://t.co/media1';
  ok(!N.post(t, 0).html.includes('t.co/media1'));
});

// What X says about a post besides its text (shapes from the captures and
// X Pro's own tweet model, read 2026-10-13).
test('edited posts: the latest version is marked, an old version points to it', () => {
  const t = F.tweet({ text: 'v2' });
  const first = String(BigInt(t.rest_id) - 4194304000n * 60n);
  t.edit_control = { initial_tweet_id: first, edit_control_initial: { edit_tweet_ids: [first, t.rest_id], editable_until_msecs: '1', edits_remaining: '4', is_edit_eligible: true } };
  const p = N.post(t, 0);
  eq([p.edit.latest, p.edit.stale], [t.rest_id, false]);
  ok(p.edit.firstMs < p.createdMs, 'first version is older');
  const old = F.tweet({ text: 'v1' });
  old.edit_control = { initial_tweet_id: old.rest_id, edit_control_initial: { edit_tweet_ids: [old.rest_id, '2104599248595719999'] } };
  eq([N.post(old, 0).edit.latest, N.post(old, 0).edit.stale], ['2104599248595719999', true]);
  const plain = F.tweet({ text: 'never edited' });
  plain.edit_control = { edit_tweet_ids: [plain.rest_id], editable_until_msecs: '1', edits_remaining: '5', is_edit_eligible: true };
  eq(N.post(plain, 0).edit, null);
});

test('who can reply: the policy, its owner, and whether X refuses this account', () => {
  const t = F.tweet({ text: 'limited' });
  t.legacy.conversation_control = { policy: 'Community', conversation_owner_results: { result: { __typename: 'User', core: { screen_name: 'nadiabuilds' } } } };
  eq(N.post(t, 0).replyLimit, { policy: 'community', owner: 'nadiabuilds', canReply: true });
  const w = { __typename: 'TweetWithVisibilityResults', tweet: t, limitedActionResults: { limited_actions: [{ action: 'Reply', prompt: { __typename: 'CtaLimitedActionPrompt' } }] } };
  eq(N.post(w, 0).replyLimit.canReply, false);
  t.legacy.conversation_control.policy = 'SomethingNew';
  eq(N.post(t, 0).replyLimit.policy, 'other');
  eq(N.post(F.tweet({ text: 'open' }), 0).replyLimit, null);
});

test('community notes: heading, text with links, and the note page', () => {
  const t = F.tweet({ text: 'a claim' });
  t.birdwatch_pivot = {
    title: 'Readers added context they thought people might want to know',
    shorttitle: 'Readers added context',
    subtitle: { text: 'The photo is from 2019. reuters.com/x', entities: [{ fromIndex: 24, toIndex: 37, ref: { type: 'TimelineUrl', url: 'https://t.co/n1', urlType: 'ExternalUrl' } }] },
    destinationUrl: '/i/birdwatch/n/123',
    visualStyle: 'Default',
  };
  const n = N.post(t, 0).note;
  eq(n.title, 'Readers added context');
  eq(n.html, 'The photo is from 2019. <a class="u" href="https://t.co/n1" target="_blank" rel="noopener noreferrer" title="https://t.co/n1">reuters.com/x</a>');
  eq([n.url, n.tentative], ['https://x.com/i/birdwatch/n/123', false]);
  t.birdwatch_pivot.subtitle = { text: '<b>not html</b>', entities: [{ fromIndex: 0, toIndex: 3, ref: { url: 'javascript:alert(1)' } }] };
  eq(N.post(t, 0).note.html, '&lt;b&gt;not html&lt;/b&gt;');
});

test('square avatars: organizations choose them', () => {
  eq(N.user(F.user('acme', 'Acme', { profile_image_shape: 'Square' })).square, true);
  eq(N.user(F.user('ivy', 'Ivy', { profile_image_shape: 'Circle' })).square, false);
});

test('a person row: People search and Followers carry Users as timeline items', () => {
  const u = F.user('acme', 'Acme', { profile_image_shape: 'Square', profile_bio: { description: 'Maps. https://t.co/x', entities: { description: { urls: [{ url: 'https://t.co/x', expanded_url: 'https://acme.example', display_url: 'acme.example', indices: [6, 20] }] } } }, relationship_counts: { followers: 12345, following: 10 }, relationship_perspectives: { following: false, followed_by: true } });
  const entry = { entryId: 'user-' + u.rest_id, sortIndex: '7', content: { entryType: 'TimelineTimelineItem', itemContent: { itemType: 'TimelineUser', user_results: { result: u } } } };
  const ins = N.timeline({ data: { search_by_raw_query: { search_timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries: [entry] }] } } } } });
  const b = ins[0].blocks[0];
  eq([b.kind, b.person.handle, b.person.square, b.person.followers, b.person.followedBy], ['person', 'acme', true, 12345, true]);
  ok(b.person.bio.includes('acme.example'), 'bio with its real link');
  eq(N.sourceFor('Followers', { userId: '9' }), { key: 'followers:9', kind: 'people', title: 'Followers' });
  eq(N.sourceFor('Following', { userId: '9' }).key, 'following:9');
});

test('a list X Pro opens is named by what it asked for', () => {
  const f = globalThis.Sweeter.normalize.listFor;
  eq(
    [f('Favoriters', { tweetId: '1' }), f('Retweeters', { tweetId: '1' }), f('TweetEditHistory', { tweetId: '1' }), f('Followers', { userId: '7' }), f('BlueVerifiedFollowers', { userId: '7' }), f('FollowersYouKnow', { userId: '7' }), f('SearchTimeline', { rawQuery: 'quoted_tweet_id:1', product: 'Latest' }), f('SearchTimeline', { rawQuery: ' #Swé', product: 'People' }), f('SearchTimeline', { rawQuery: '$BTC' }), f('HomeTimeline', {}), f('Followers')],
    ['likers:1', 'reposters:1', 'history:1', 'followers:7', 'verifiedfollowers:7', 'known:7', 'quotes:1', 'search:#swé:People', 'search:$btc:Top', null, null],
  );
});

test('a translation read from X Pro keeps its links, as in a post', () => {
  const t = N.asked([{ t: 'Hi ', href: '' }, { t: '@amy', href: '/amy' }, { t: ' ', href: '' }, { t: '#go', href: '/hashtag/go' }, { t: ' <b>\n', href: '' }, { t: 'a.com', href: 'https://t.co/x' }, { t: '!', href: 'javascript:x' }], 'French');
  eq(t.plain, 'Hi @amy #go <b>\na.com!');
  eq(t.from, 'French');
  ok(t.html.includes('<a class="m" href="https://x.com/amy"') && t.html.includes('data-user="amy"'), 'person');
  ok(t.html.includes('<a class="h" href="https://x.com/hashtag/go"'), 'tag');
  ok(t.html.includes('&lt;b&gt;<br>'), 'words, not markup');
  ok(!t.html.includes('javascript'), 'only web links');
  eq(N.asked([{ t: ' ', href: '' }], 'French'), null);
});

test('about an account: what X says of it, and when it is not sure', () => {
  const body = (r) => ({ data: { user_result_by_screen_name: { result: r } } });
  const a = N.about(body({ core: { created_at: '2015-03-04T12:00:00Z' }, about_profile: { account_based_in: 'Canada', location_accurate: false, source: 'Web', username_changes: { count: '2', last_changed_at_msec: '1650000000000' } } }));
  eq(a.rows.map((r) => r[0]), ['Date joined', 'Account based in', 'Username changes', 'Connected via']);
  eq(a.unsure, true);
  eq(N.about(body({ core: {}, about_profile: { account_based_in: 'Canada' } })).unsure, false);
  eq(N.about(body({ __typename: 'UserUnavailable' })), null);
  eq(N.about({}), null);
});
