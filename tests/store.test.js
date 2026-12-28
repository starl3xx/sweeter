const F = require('./fixtures');
const createStore = globalThis.Sweeter.createStore;

function homeMsg(entries, cursors) {
  return { op: 'HomeLatestTimeline', vars: {}, body: F.home(entries.concat(cursors || [])) };
}

test('first load starts all-read; later posts count as unread', () => {
  const s = createStore();
  s.ingest(homeMsg([F.tweetEntry(F.tweet({ text: 'a' }), '100'), F.tweetEntry(F.tweet({ text: 'b' }), '90')]));
  const col = s.get('home');
  eq(col.readSort, '100');
  eq(col.sorted.filter((b) => s.isUnread(col, b)).length, 0);
  s.ingest(homeMsg([F.tweetEntry(F.tweet({ text: 'c' }), '110'), F.tweetEntry(F.tweet({ text: 'd' }), '120')]));
  eq(col.sorted.map((b) => b.sortIndex), ['120', '110', '100', '90']);
  eq(col.sorted.filter((b) => s.isUnread(col, b)).length, 2);
});

test('markRead only moves forward and saves the time of the post it reached', () => {
  const seen = [];
  const s = createStore({ onRead: (k, v) => seen.push([k, v]) });
  const a = F.tweet({ at: 10 });
  const b = F.tweet({ at: 20 });
  const c = F.tweet({ at: 30 });
  s.ingest(homeMsg([F.tweetEntry(a, '100')]));
  s.ingest(homeMsg([F.tweetEntry(b, '200'), F.tweetEntry(c, '300')]));
  ok(s.markRead('home', '200'));
  ok(!s.markRead('home', '150'));
  ok(s.markAllRead('home'));
  const ms = (t) => globalThis.Sweeter.util.snowflakeMs(t.rest_id);
  eq(seen, [['home', ms(b)], ['home', ms(c)]]);
});

test('a saved position survives a restart, though X numbers the entries afresh', () => {
  const old = F.tweet({ at: 10 });
  const read = F.tweet({ at: 20 });
  const fresh = F.tweet({ at: 30 });
  const t = globalThis.Sweeter.util.snowflakeMs(read.rest_id);
  // After a reload the same posts come back with new, larger sortIndexes.
  const s = createStore({ readPositions: { home: t } });
  s.ingest(homeMsg([F.tweetEntry(fresh, '9000'), F.tweetEntry(read, '8000'), F.tweetEntry(old, '7000')]));
  const col = s.get('home');
  eq(col.readSort, '8000');
  eq(col.sorted.filter((b) => s.isUnread(col, b)).length, 1);
});

test('a pre-0.15 saved sortIndex reads as the time it was made', () => {
  const read = F.tweet({ at: 20 });
  const fresh = F.tweet({ at: 3600 });
  // A timeline sortIndex is a Snowflake made at fetch time, just after `read`.
  const legacy = String(BigInt(read.rest_id) + (5000n << 22n));
  const s = createStore({ readPositions: { home: legacy } });
  s.ingest(homeMsg([F.tweetEntry(fresh, '9000'), F.tweetEntry(read, '8000')]));
  eq(s.get('home').readSort, '8000');
});

test('when every loaded post is newer than the saved position, all are unread', () => {
  const s = createStore({ readPositions: { home: 1 } });
  s.ingest(homeMsg([F.tweetEntry(F.tweet({ at: 10 }), '200'), F.tweetEntry(F.tweet({ at: 5 }), '100')]));
  const col = s.get('home');
  eq(col.sorted.filter((b) => s.isUnread(col, b)).length, 2);
});

test('duplicate entries replace, not repeat', () => {
  const s = createStore();
  const t = F.tweet({ text: 'same' });
  s.ingest(homeMsg([F.tweetEntry(t, '100')]));
  s.ingest(homeMsg([F.tweetEntry(t, '100')]));
  eq(s.get('home').sorted.length, 1);
});

test('list titles come from ListByRestId, in either order', () => {
  const s = createStore();
  s.ingest({ op: 'ListLatestTweetsTimeline', vars: { listId: '7' }, body: F.list([F.tweetEntry(F.tweet(), '5')]) });
  eq(s.get('list:7').title, 'List');
  s.ingest({ op: 'ListByRestId', vars: { listId: '7' }, body: { data: { list: { id_str: '7', name: 'Mac Devs' } } } });
  eq(s.get('list:7').title, 'Mac Devs');
  s.ingest({ op: 'ListByRestId', vars: { listId: '8' }, body: { data: { list: { id_str: '8', name: 'Builders' } } } });
  s.ingest({ op: 'ListLatestTweetsTimeline', vars: { listId: '8' }, body: F.list([F.tweetEntry(F.tweet(), '5')]) });
  eq(s.get('list:8').title, 'Builders');
});

test('notifications start at X’s own unread marker', () => {
  const s = createStore();
  const u = F.user('halfpixel', 'Theo');
  s.ingest({
    op: 'NotificationsTimeline',
    vars: { timeline_type: 'All' },
    body: F.notifications(
      [F.notificationEntry('person_icon', 'Theo followed you', [u], '1790000000300'), F.notificationEntry('heart_icon', 'Theo liked your post', [u], '1790000000200')],
      '1790000000250',
    ),
  });
  const col = s.get('notifications:all');
  eq(col.sorted.filter((b) => s.isUnread(col, b)).length, 1);
});

test('a clear instruction empties the column first', () => {
  const s = createStore();
  const u = F.user('a', 'A');
  const msg = (si) => ({ op: 'NotificationsTimeline', vars: { timeline_type: 'All' }, body: F.notifications([F.notificationEntry('person_icon', 'A followed you', [u], si)], si) });
  s.ingest(msg('10'));
  s.ingest(msg('20'));
  eq(s.get('notifications:all').sorted.map((b) => b.sortIndex), ['20']);
});

test('cursors: bottom follows the latest page; top keeps the first', () => {
  const s = createStore();
  s.ingest(homeMsg([F.tweetEntry(F.tweet(), '100')], [F.cursor('Top', 'T1', '101'), F.cursor('Bottom', 'B1', '99')]));
  s.ingest(homeMsg([F.tweetEntry(F.tweet(), '50')], [F.cursor('Top', 'T2', '51'), F.cursor('Bottom', 'B2', '49')]));
  eq(s.get('home').cursors, { top: 'T1', bottom: 'B2' });
});

test('unknown operations are ignored', () => {
  const s = createStore();
  eq(s.ingest({ op: 'ViewerBadgeCounts', vars: {}, body: {} }), null);
  eq(s.all().length, 0);
});

test('a conversation keeps X’s order and grows with more replies', () => {
  const s = createStore();
  const focal = F.tweet({ text: 'focal' });
  const r1 = F.tweet({ text: 'reply one' });
  const r2 = F.tweet({ text: 'reply two' });
  const body = (entries) => ({ data: { threaded_conversation_with_injections_v2: { instructions: [{ type: 'TimelineAddEntries', entries }] } } });
  const seen = [];
  s.subscribe((k) => seen.push(k));
  s.ingest({ op: 'TweetDetail', vars: { focalTweetId: focal.rest_id }, body: body([F.tweetEntry(focal, '9'), F.conversation([r1], '1')]) });
  s.ingest({ op: 'TweetDetail', vars: { focalTweetId: focal.rest_id, cursor: 'c' }, body: body([F.conversation([r2], '5'), F.conversation([r1], '1')]) });
  const d = s.detail(focal.rest_id);
  eq(d.blocks.map((b) => (b.kind === 'post' ? b.post.html : b.posts.map((p) => p.html).join('+'))), ['focal', 'reply one', 'reply two']);
  eq(seen, ['detail:' + focal.rest_id, 'detail:' + focal.rest_id]);
  eq(s.all().length, 0);
});

test('a conversation keeps X’s button for held replies until they load, and replaces a reply in its place', () => {
  const s = createStore();
  const focal = F.tweet({ text: 'focal' });
  const entry = (key, text) => Object.assign(F.conversation([F.tweet({ text })], '5'), { entryId: key });
  const prompt = (value) => ({ entryId: 'cursor-showmorethreadsprompt-' + value, sortIndex: '1', content: { entryType: 'TimelineTimelineItem', itemContent: { itemType: 'TimelineTimelineCursor', cursorType: 'ShowMoreThreadsPrompt', value, displayTreatment: { actionText: 'Show' } } } });
  const send = (cursor, instructions) => s.ingest({ op: 'TweetDetail', vars: Object.assign({ focalTweetId: focal.rest_id }, cursor ? { cursor } : null), body: { data: { threaded_conversation_with_injections_v2: { instructions } } } });
  const add = (...entries) => [{ type: 'TimelineAddEntries', entries }];
  const more = () => (s.detail(focal.rest_id).more || { cursor: null }).cursor;
  const texts = () => s.detail(focal.rest_id).blocks.map((b) => (b.kind === 'post' ? b.post : b.posts[0]).html);

  send('', add(F.tweetEntry(focal, '9'), entry('a', 'one'), entry('b', 'two')));
  eq(more(), null);
  send('page2', add(entry('c', 'three'), prompt('held')));
  eq(more(), 'held');
  const same = s.detail(focal.rest_id).more;
  // The first page again, a thread's own replies, a replacement: it stays.
  send('', add(F.tweetEntry(focal, '9'), entry('a', 'one')));
  send('inthread', [{ type: 'TimelineAddToModule', moduleEntryId: 'a', moduleItems: [] }]);
  send('page2b', [{ type: 'TimelineReplaceEntry', entry_id_to_replace: 'b', entry: entry('b', 'two, edited') }]);
  eq(more(), 'held');
  eq(texts(), ['focal', 'one', 'two, edited', 'three']);
  send('page2b', [{ type: 'TimelineReplaceEntry', entry_id_to_replace: 'a', entry: entry('a2', 'one, new') }]);
  eq(texts(), ['focal', 'one, new', 'two, edited', 'three']);
  // Both the old and the new one are here: one is left, in the old one's place.
  send('page2b', [{ type: 'TimelineReplaceEntry', entry_id_to_replace: 'a2', entry: entry('c', 'three, moved') }]);
  eq(texts(), ['focal', 'three, moved', 'two, edited']);
  send('page2b', [{ type: 'TimelineReplaceEntry', entry_id_to_replace: 'c', entry: entry('a2', 'one, new') }]);
  send('page2b', add(entry('c', 'three')));
  // A part of its own page: it stays.
  send('page2', [{ type: 'TimelineReplaceEntry', entry_id_to_replace: 'c', entry: entry('c', 'three') }]);
  eq(more(), 'held');
  // Its own page again: the same button.
  send('page2', add(entry('c', 'three'), prompt('held')));
  ok(s.detail(focal.rest_id).more === same);
  // Its own page, whole, without it: gone.
  send('page2', add(entry('c', 'three')));
  eq(more(), null);
  send('page2', add(entry('c', 'three'), prompt('held')));
  // Loaded: gone.
  send('held', add(entry('d', 'four')));
  eq(more(), null);
  eq(texts(), ['focal', 'one, new', 'two, edited', 'three', 'four']);
});

test('a conversation column draws the conversation X Pro fetched for it', () => {
  const s = createStore();
  const focal = F.tweet({ text: 'focal' });
  const r1 = F.tweet({ text: 'reply one' });
  const body = (entries) => ({ data: { threaded_conversation_with_injections_v2: { instructions: [{ type: 'TimelineAddEntries', entries }] } } });
  s.ingest({ op: 'TweetDetail', vars: { focalTweetId: focal.rest_id }, body: body([F.tweetEntry(focal, '9'), F.conversation([r1], '1')]) });
  eq(s.get('conv:' + focal.rest_id), undefined); // no column, no source
  s.declare({ key: 'conv:' + focal.rest_id, kind: 'conversation', title: 'Conversation' });
  eq(s.get('conv:' + focal.rest_id).sorted.length, 2);
});

test('a block’s time is its post’s (or repost’s) Snowflake, or a notification’s sortIndex', () => {
  const s = createStore();
  const p = F.tweet({ at: 42 });
  s.ingest(homeMsg([F.tweetEntry(p, '5')]));
  const b = s.get('home').sorted[0];
  eq(s.timeOf('home', b), globalThis.Sweeter.util.snowflakeMs(p.rest_id));
});

test('a post answer from the recorder (CreateTweet) passes through the store harmlessly', () => {
  const s = globalThis.Sweeter.createStore();
  s.ingest({ op: 'CreateTweet', vars: {}, body: { status: 200, id: '2104599248595714999', error: null } });
  s.ingest({ op: 'CreateNoteTweet', vars: {}, body: { status: 403, id: null, error: { code: 226, message: 'automated' } } });
  ok(true);
});

test('a quiet poll (cursors only) updates the clock but emits nothing; new posts emit', () => {
  const F = require('./fixtures');
  const s = globalThis.Sweeter.createStore();
  const seen = [];
  s.subscribe((k) => seen.push(k));
  s.ingest({ op: 'HomeLatestTimeline', vars: {}, body: F.home([F.tweetEntry(F.tweet({ text: 'one' }), '5')]) });
  eq(seen.length, 1, 'first load emits');
  const key = seen[0];
  const before = s.get(key).updated;
  s.ingest({ op: 'HomeLatestTimeline', vars: {}, body: F.home([F.cursor('Top', 'c1', '9')]) });
  eq(seen.length, 1, 'a poll with nothing new does not emit');
  ok(s.get(key).updated >= before, 'the stale clock still moves');
  s.ingest({ op: 'HomeLatestTimeline', vars: {}, body: F.home([F.tweetEntry(F.tweet({ text: 'two' }), '6')]) });
  eq(seen.length, 2, 'a new post emits');
});

test('a refused refresh is remembered for the stale clock and changes nothing else', () => {
  const F = require('./fixtures');
  const s = globalThis.Sweeter.createStore();
  const seen = [];
  s.subscribe((k) => seen.push(k));
  s.ingest({ op: 'HomeLatestTimeline', vars: {}, body: F.home([F.tweetEntry(F.tweet({ text: 'one' }), '5')]) });
  const key = seen[0];
  const good = s.get(key).updated;
  s.ingest({ op: 'HomeLatestTimeline', vars: {}, body: { __status: 429 } });
  eq(s.get(key).lastError.status, 429);
  eq(s.get(key).updated, good, 'the last good refresh time stays');
  eq(s.get(key).sorted.length, 1, 'posts stay');
  eq(seen.length, 1, 'no redraw');
  s.ingest({ op: 'HomeLatestTimeline', vars: {}, body: F.home([F.cursor('Top', 'c2', '9')]) });
  eq(s.get(key).lastError, null, 'a good refresh clears it');
});

test('a refused column write never reaches the deck model', () => {
  const s = globalThis.Sweeter.createStore();
  s.ingest({ op: 'ViewerAccountSync', vars: {}, body: { data: { viewer_v2: { accountsync_client_config: { active_deck_id: '900' }, decks: [{ rest_id: '900', config: { title: 'Main' }, deck_columns_v2: [{ rest_id: '1', pathname: '/home' }] }] } } } });
  s.ingest({ op: 'UpdateColumn', vars: { columnId: '1', pathname: '/notifications' }, body: { __status: 403 } });
  eq(s.decks.column('1').pathname, '/home');
});

test('posts X Pro looks up by id are kept by id (an article’s embedded posts, verified 2026-10-06)', () => {
  const F = require('./fixtures');
  const store = Sweeter.createStore({});
  const seen = [];
  store.subscribe((k) => seen.push(k));
  const a = F.tweet({ text: 'Embedded one' });
  const b = F.tweet({ text: 'Embedded two' });
  eq(store.ingest({ op: 'TweetResultsByRestIds', vars: { tweetIds: [a.rest_id, b.rest_id] }, body: { data: { tweetResult: [{ result: a }, { result: b }, { result: { __typename: 'TweetTombstone' } }] } } }), 'posts');
  eq(store.post(a.rest_id).plain, 'Embedded one');
  eq(store.post(b.rest_id).plain, 'Embedded two');
  // The single lookup: one result, not a list.
  const c = F.tweet({ text: 'Single' });
  eq(store.ingest({ op: 'TweetResultByRestId', vars: { tweetId: c.rest_id }, body: { data: { tweetResult: { result: c } } } }), 'posts');
  eq(store.post(c.rest_id).plain, 'Single');
  eq(seen, ['posts', 'posts']);
  // Nothing usable: no event.
  eq(store.ingest({ op: 'TweetResultsByRestIds', vars: {}, body: { data: { tweetResult: [] } } }), null);
  eq(store.post('404'), null);
});

test('a reply the reader posts shows in the open conversation of the post it answers', () => {
  const s = createStore();
  const focal = F.tweet({ text: 'focal' });
  const r1 = F.tweet({ text: 'reply one' });
  const r1b = F.tweet({ text: 'reply one, part two' });
  const r2 = F.tweet({ text: 'reply two' });
  const r3 = F.tweet({ text: 'reply three' });
  const body = (entries) => ({ data: { threaded_conversation_with_injections_v2: { instructions: [{ type: 'TimelineAddEntries', entries }] } } });
  const mine = (text, to) => {
    const t = F.tweet({ text, user: F.user('starl3xx', 'starl3xx') });
    t.legacy.in_reply_to_status_id_str = to.rest_id;
    t.legacy.in_reply_to_screen_name = 'nadiabuilds';
    t.legacy.conversation_id_str = focal.rest_id;
    return t;
  };
  const posted = (t) => ({ op: 'CreateTweet', vars: {}, body: { status: 200, id: t.rest_id, post: t, error: null } });
  const text = () => s.detail(focal.rest_id).blocks.map((b) => (b.kind === 'post' ? b.post.html : b.posts.map((p) => p.html).join('+')));
  s.ingest({ op: 'TweetDetail', vars: { focalTweetId: focal.rest_id }, body: body([F.tweetEntry(focal, '100'), F.conversation([r1, r1b], '90'), F.conversation([r2], '80'), F.conversation([r3], '70')]) });
  s.declare({ key: 'conv:' + focal.rest_id, kind: 'conversation', title: 'Conversation' });
  const seen = [];
  s.subscribe((k) => seen.push(k));

  // To the focal post: first among the replies.
  const a = mine('mine to focal', focal);
  eq(s.ingest(posted(a)), 'detail:' + focal.rest_id);
  eq(text(), ['focal', 'mine to focal', 'reply one+reply one, part two', 'reply two', 'reply three']);
  eq(seen, ['detail:' + focal.rest_id, 'conv:' + focal.rest_id, 'posted']);
  eq(s.lastPosted().shown, true);
  // The conversation column (sorted) puts it in the same place.
  eq(s.get('conv:' + focal.rest_id).sorted.map((b) => (b.kind === 'post' ? b.post.html : b.posts[0].html)), ['focal', 'mine to focal', 'reply one', 'reply two', 'reply three']);

  // To the last post of a thread: it continues that thread.
  s.ingest(posted(mine('mine to part two', r1b)));
  eq(text()[2], 'reply one+reply one, part two+mine to part two');

  // To a post inside a thread: under that thread.
  s.ingest(posted(mine('mine to reply one', r1)));
  eq(text().slice(2, 4), ['reply one+reply one, part two+mine to part two', 'mine to reply one']);

  // The same answer again, a post that isn't a reply, a reply elsewhere: no change.
  const before = JSON.stringify(text());
  eq(s.ingest(posted(a)), null);
  eq(s.ingest(posted(F.tweet({ text: 'not a reply' }))), null);
  eq(s.ingest(posted(mine('elsewhere', F.tweet({ text: 'not here' })))), null);
  eq(s.ingest({ op: 'CreateTweet', vars: {}, body: { status: 200, id: '1', error: null } }), null);
  eq(JSON.stringify(text()), before);

  // X Pro's next page of the conversation, with the reply in a block of its own: not shown twice.
  s.ingest({ op: 'TweetDetail', vars: { focalTweetId: focal.rest_id, cursor: 'c' }, body: body([F.conversation([a], '95'), F.conversation([r3], '70')]) });
  eq(JSON.stringify(text()), before);

  // A later page whose block sorts between the focal post and the first reply
  // that was loaded: the reply still sorts right under the focal post.
  const r4 = F.tweet({ text: 'reply four' });
  s.ingest({ op: 'TweetDetail', vars: { focalTweetId: focal.rest_id, cursor: 'd' }, body: body([F.conversation([r4], '97')]) });
  eq(s.get('conv:' + focal.rest_id).sorted.slice(0, 3).map((b) => (b.kind === 'post' ? b.post.html : b.posts[0].html)), ['focal', 'mine to focal', 'reply four']);
});

test('a posted reply without the __typename fields X’s answer may leave out still shows', () => {
  const s = createStore();
  const focal = F.tweet({ text: 'focal' });
  const body = (entries) => ({ data: { threaded_conversation_with_injections_v2: { instructions: [{ type: 'TimelineAddEntries', entries }] } } });
  s.ingest({ op: 'TweetDetail', vars: { focalTweetId: focal.rest_id }, body: body([F.tweetEntry(focal, '100')]) });
  const t = F.tweet({ text: 'mine', user: F.user('starl3xx', 'starl3xx') });
  t.legacy.in_reply_to_status_id_str = focal.rest_id;
  delete t.__typename;
  delete t.core.user_results.result.__typename;
  eq(s.ingest({ op: 'CreateTweet', vars: {}, body: { status: 200, id: t.rest_id, post: t, error: null } }), 'detail:' + focal.rest_id);
  eq(s.detail(focal.rest_id).blocks[1].posts[0].author.handle, 'starl3xx');
  ok(/typename=undefined/.test(s.lastPosted().shape) && /usertype=undefined/.test(s.lastPosted().shape), s.lastPosted().shape);
  // A reply to a post no open conversation holds: the log says so, by field names only.
  const u = F.tweet({ text: 'secret words', user: F.user('starl3xx', 'starl3xx') });
  u.legacy.in_reply_to_status_id_str = '1';
  eq(s.ingest({ op: 'CreateTweet', vars: {}, body: { status: 200, id: u.rest_id, post: u, error: null } }), null);
  eq(s.lastPosted().why, 'no open conversation has its post');
  // An answer without the post: logged too.
  s.ingest({ op: 'CreateTweet', vars: {}, body: { status: 200, id: '9', error: null } });
  eq(s.lastPosted().why, 'no post in X’s answer');
  s.ingest({ op: 'CreateTweet', vars: {}, body: { status: 403, id: null, error: { code: 226, message: 'x' } } });
  eq(s.lastPosted().why, 'X didn’t take the post');
  ok(!/secret|starl3xx/.test(s.lastPosted().shape), 'no content in the log line');
});

test('an edit the reader made takes the old version’s place, as a repost and a quote too', () => {
  const s = createStore();
  const v1 = F.tweet({ text: 'teh first' });
  const other = F.tweet({ text: 'stays' });
  const rt = F.tweet({ text: 'RT', retweetOf: v1, user: F.user('ivycodes', 'Ivy Chen') });
  const qt = F.tweet({ text: 'look', quote: v1, user: F.user('ivycodes', 'Ivy Chen') });
  s.ingest(homeMsg([F.tweetEntry(v1, '100'), F.tweetEntry(other, '90'), F.tweetEntry(rt, '80'), F.tweetEntry(qt, '70')]));
  const v2 = F.tweet({ text: 'the first' });
  v2.edit_control = { edit_control_initial: { edit_tweet_ids: [v1.rest_id, v2.rest_id], editable_until_msecs: '1', edits_remaining: '4', is_edit_eligible: true } };
  const seen = [];
  s.subscribe((k) => seen.push(k));
  eq(s.ingest({ op: 'CreateTweet', vars: {}, body: { status: 200, id: v2.rest_id, post: v2, error: null } }), 'edited');
  const home = s.get('home').sorted;
  eq(home.map((b) => b.post.plain), ['the first', 'stays', 'the first', 'look']);
  eq(home.map((b) => b.sortIndex), ['100', '90', '80', '70']);
  eq(home[0].post.id, v2.rest_id);
  ok(home[2].post.repostedBy, 'still a repost');
  eq(home[3].post.quote.plain, 'the first');
  eq(home[0].post.editCtl, { left: 4, until: 1 });
  ok(seen.includes('home') && seen.includes('posted'));
  // A new post (one version) is not an edit.
  const fresh = F.tweet({ text: 'new' });
  fresh.edit_control = { edit_tweet_ids: [fresh.rest_id], editable_until_msecs: '5', edits_remaining: '5', is_edit_eligible: true };
  eq(s.ingest({ op: 'CreateTweet', vars: {}, body: { status: 200, id: fresh.rest_id, post: fresh, error: null } }), null);
  eq(s.get('home').sorted.length, 4);
});

test('forget: a deleted post leaves every column, and a repost of it too', () => {
  const s = createStore();
  const mine = F.tweet({ text: 'oops' });
  const other = F.tweet({ text: 'stays' });
  const rt = F.tweet({ text: 'RT', retweetOf: mine, user: F.user('ivycodes', 'Ivy Chen') });
  s.ingest(homeMsg([F.tweetEntry(mine, '100'), F.tweetEntry(other, '90'), F.tweetEntry(rt, '80')]));
  const seen = [];
  s.subscribe((k) => seen.push(k));
  s.forget(mine.rest_id);
  eq(s.get('home').sorted.map((b) => b.post.plain), ['stays']);
  ok(seen.includes('home'), 'the column redraws');
  s.forget('123');
  eq(s.get('home').sorted.length, 1);
});

test('forget: an open conversation drops the post, and a later page keeps it out', () => {
  const s = createStore();
  const body = (entries) => ({ data: { threaded_conversation_with_injections_v2: { instructions: [{ type: 'TimelineAddEntries', entries }] } } });
  const focal = F.tweet({ text: 'focal' });
  const r1 = F.tweet({ text: 'reply one' });
  const r2 = F.tweet({ text: 'reply two' });
  s.ingest({ op: 'TweetDetail', vars: { focalTweetId: focal.rest_id }, body: body([F.tweetEntry(focal, '9'), F.conversation([r1], '1'), F.conversation([r2], '2')]) });
  s.forget(r1.rest_id);
  const texts = () => s.detail(focal.rest_id).blocks.flatMap((b) => (b.kind === 'thread' ? b.posts : [b.post])).map((p) => p.plain);
  eq(texts(), ['focal', 'reply two']);
  s.ingest({ op: 'TweetDetail', vars: { focalTweetId: focal.rest_id, cursor: 'c' }, body: body([F.conversation([r1], '1')]) });
  eq(texts(), ['focal', 'reply two']);
  // The conversation of the deleted post itself keeps it in place (the UI
  // draws a note there).
  s.forget(focal.rest_id);
  eq(texts(), ['focal', 'reply two']);
});

test('a Community and a bookmark folder fill their columns, in X’s response shapes', () => {
  const s = createStore();
  const t1 = F.tweet({ text: 'in the community' });
  const t2 = F.tweet({ text: 'in the folder' });
  const ins = (entries) => ({ instructions: [{ type: 'TimelineAddEntries', entries }] });
  // X Pro's parse paths (module 899844 / 426820).
  s.ingest({ op: 'CommunityTweetsTimeline', vars: { communityId: '17', rankingMode: 'Recency' }, body: { data: { communityResults: { result: { __typename: 'Community', ranked_community_timeline: { timeline: ins([F.tweetEntry(t1, '5')]) } } } } } });
  s.ingest({ op: 'BookmarkFolderTimeline', vars: { bookmark_collection_id: '18' }, body: { data: { bookmark_collection_timeline: { timeline: ins([F.tweetEntry(t2, '5')]) } } } });
  eq(s.get('community:17').sorted.map((b) => b.post.plain), ['in the community']);
  eq(s.get('folder:18').sorted.map((b) => b.post.plain), ['in the folder']);
  eq(s.get('folder:18').kind, 'bookmarks');
});

test('a list’s owner, from ListByRestId', () => {
  const s = createStore();
  eq(s.listOwner('7'), null);
  s.ingest({ op: 'ListByRestId', vars: { listId: '7' }, body: { data: { list: { id_str: '7', name: 'WL', user_results: { result: { __typename: 'User', rest_id: '1', core: { screen_name: 'starl3xx', name: 'starl3xx' } } } } } } });
  eq([s.listName('7'), s.listOwner('7')], ['WL', 'starl3xx']);
});

test('a Following list Sweeter reads for itself stays out of the columns', () => {
  const s = createStore({});
  const person = (n) => ({ __typename: 'User', rest_id: String(100 + n), core: { name: 'P' + n, screen_name: 'p' + n }, avatar: { image_url: '' } });
  const page = (from, cursor) => ({ op: 'Following', vars: Object.assign({ userId: '42' }, cursor ? { cursor } : {}), body: { data: { user: { result: { timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries: [0, 1].map((i) => ({ entryId: 'user-' + (from + i), sortIndex: String(900 - from - i), content: { entryType: 'TimelineTimelineItem', itemContent: { itemType: 'TimelineUser', user_results: { result: person(from + i) } } } })) }] } } } } } } });
  s.ingest({ op: 'UserByScreenName', vars: {}, body: { data: { user: { result: Object.assign(person(0), { rest_id: '42', core: { name: 'Me', screen_name: 'Me_1' } }) } } } });
  // The reader's own Following column, before and after.
  s.ingest(page(1));
  eq(s.get('following:42').sorted.length, 2);
  const g = s.gatherFollowing('me_1');
  s.ingest(page(3, 'c1'));
  eq([g.pages, s.get('following:42').sorted.length], [1, 2]);
  const names = () => Array.from(s.followingOf('42').people.keys());
  eq(names(), ['p1', 'p2', 'p3', 'p4'], 'what X Pro had loaded before counts too');
  // X's last page says so with its cursor; a refresh of the top starts over.
  const last = page(5, 'c2');
  last.body.data.user.result.timeline.timeline.instructions[0].entries.push({ entryId: 'cursor-bottom-1', sortIndex: '1', content: { entryType: 'TimelineTimelineCursor', cursorType: 'Bottom', value: '0|123' } });
  s.ingest(last);
  eq([g.end, s.followingOf('42').end, names().length], [true, true, 6]);
  s.ingest(page(1));
  eq([g.end, s.followingOf('42').end, names().length], [false, false, 6], 'and nobody is dropped');
  s.leaveFollowing('P3');
  s.gatherFollowing(null);
  s.ingest(page(7, 'c3'));
  eq([g.pages, s.get('following:42').sorted.length, names(), s.followingOf('9').people.size], [3, 4, ['p1', 'p2', 'p4', 'p5', 'p6', 'p7', 'p8'], 0]);
});

test('a complete read of a Following list drops who isn’t followed any more; a part of one doesn’t', () => {
  const s = createStore({});
  const user = (n) => ({ __typename: 'User', rest_id: String(100 + n), core: { name: 'P' + n, screen_name: 'p' + n }, avatar: { image_url: '' } });
  const page = (cursor, people, bottom) =>
    s.ingest({ op: 'Following', vars: Object.assign({ userId: '42' }, cursor ? { cursor } : {}), body: { data: { user: { result: { timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries: people.map((n) => ({ entryId: 'user-' + n, sortIndex: String(900 - n), content: { entryType: 'TimelineTimelineItem', itemContent: { itemType: 'TimelineUser', user_results: { result: user(n) } } } })).concat([{ entryId: 'cursor-bottom', sortIndex: '1', content: { entryType: 'TimelineTimelineCursor', cursorType: 'Bottom', value: bottom } }]) }] } } } } } } });
  const now = () => [Array.from(s.followingOf('42').people.keys()).map((x) => +x.slice(1)).sort((a, b) => a - b), !!s.followingOf('42').whole];
  page('', [1, 2], 'a1');
  page('a1', [3, 4], 'a2');
  eq(now(), [[1, 2, 3, 4], false], 'not all of it yet');
  page('a2', [5], '0|9');
  eq(now(), [[1, 2, 3, 4, 5], true]);
  // Read again: 2 and 4 are gone, but only the end shows it.
  page('', [1], 'b1');
  page('b1', [3], 'b2');
  eq(now()[0], [1, 2, 3, 4, 5]);
  // The top alone, asked for again meanwhile, has someone new.
  page('', [6, 1], 'c1');
  page('b2', [5], '0|9');
  eq(now(), [[1, 3, 5, 6], true]);
  // A page of the newer read, after that end, is no end.
  page('c1', [3], 'c2');
  eq(now()[0], [1, 3, 5, 6]);
  // The end of a read whose start is unknown only adds.
  page('zz', [8], '0|9');
  eq(now()[0], [1, 3, 5, 6, 8]);
  // An earlier complete read doesn't make a later, short one complete.
  s.ingest({ op: 'UserByScreenName', vars: {}, body: { data: { user: { result: Object.assign(user(0), { rest_id: '42', core: { name: 'Me', screen_name: 'me_1' } }) } } } });
  page('', [1], 'd1');
  const g = s.gatherFollowing('me_1');
  page('d1', [3], 'd2');
  eq([g.pages, g.end, g.done, now()[1]], [1, false, false, true]);
  page('d2', [5], '0|9');
  eq([g.end, g.done, now()[0]], [true, true, [1, 3, 5]]);
  eq(s.gatherFollowing('me_1').done, true, 'X Pro shows it again without asking X');
});

test('a list open in Sweeter keeps what X Pro got for it, and is no column', () => {
  const s = createStore();
  const page = (vars, entries) => ({ op: 'SearchTimeline', vars, body: { data: { search_by_raw_query: { search_timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries }] } } } } } });
  const id = 'search:#sweeter:Top';
  const vars = { rawQuery: '#Sweeter', product: 'Top' };
  s.openList(id);
  eq(s.ingest(page(vars, [F.tweetEntry(F.tweet({ text: 'a' }), '90'), F.tweetEntry(F.tweet({ text: 'b' }), '100')])), 'detail:' + id);
  const texts = () => s.detail(id).blocks.map((b) => b.post.plain);
  eq(texts(), ['b', 'a']);
  eq(s.all().length, 0, 'no column of it');
  s.ingest(page(Object.assign({ cursor: 'x' }, vars), [F.tweetEntry(F.tweet({ text: 'c' }), '80')]));
  eq(texts(), ['b', 'a', 'c'], 'the next page follows');
  s.ingest(page(vars, [F.tweetEntry(F.tweet({ text: 'd' }), '200')]));
  eq(texts(), ['d'], 'opened again: from the top');
  // Open twice, closed once: still listening.
  s.openList(id);
  s.closeList(id);
  s.ingest(page(vars, [F.tweetEntry(F.tweet({ text: 'e' }), '200')]));
  eq(texts(), ['e']);
  s.closeList(id);
  s.ingest(page(vars, [F.tweetEntry(F.tweet({ text: 'f' }), '300')]));
  eq(texts(), ['e'], 'closed: a search again');
  eq(s.all().length, 1);
});

test('a list that is a column too stays both', () => {
  const s = createStore();
  const page = (entries) => ({ op: 'SearchTimeline', vars: { rawQuery: '$BTC', product: 'Latest' }, body: { data: { search_by_raw_query: { search_timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries }] } } } } } });
  s.ingest(page([F.tweetEntry(F.tweet({ text: 'a' }), '90')]));
  const key = s.all()[0].key;
  s.openList('search:$btc:Latest');
  s.ingest(page([F.tweetEntry(F.tweet({ text: 'b' }), '100')]));
  eq([s.get(key).sorted.length, s.detail('search:$btc:Latest').blocks.length], [2, 1]);
});

test('a post’s edits come as a list of posts', () => {
  const s = createStore();
  s.openList('history:5');
  s.ingest({ op: 'TweetEditHistory', vars: { tweetId: '5' }, body: { data: { tweet_result_by_rest_id: { result: { edit_history_timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries: [F.tweetEntry(F.tweet({ text: 'now' }), '9'), F.tweetEntry(F.tweet({ text: 'before' }), '8')] }] } } } } } } });
  eq(s.detail('history:5').blocks.map((b) => b.post.plain), ['now', 'before']);
});

test('replies sorted another way start anew, and late pages of the old order are dropped', () => {
  const s = createStore();
  const focal = F.tweet({ text: 'focal' });
  const [a, b, c] = ['a', 'b', 'c'].map((text) => F.tweet({ text }));
  const body = (entries) => ({ data: { threaded_conversation_with_injections_v2: { instructions: [{ type: 'TimelineAddEntries', entries }] } } });
  const send = (rankingMode, entries, cursor) => s.ingest({ op: 'TweetDetail', vars: Object.assign({ focalTweetId: focal.rest_id, rankingMode }, cursor ? { cursor } : null), body: body(entries) });
  const now = () => s.detail(focal.rest_id).blocks.map((x) => (x.post || x.posts[0]).plain);
  send('Relevance', [F.tweetEntry(focal, '9'), F.conversation([a], '8')]);
  send('Recency', [F.tweetEntry(focal, '9'), F.conversation([b], '8')]);
  eq(now(), ['focal', 'b']);
  eq(s.detail(focal.rest_id).rank, 'Recency');
  send('Relevance', [F.conversation([c], '7')], 'late');
  eq(now(), ['focal', 'b']);
  send('Recency', [F.conversation([c], '7')], 'next');
  eq(now(), ['focal', 'b', 'c']);
});

test('what X says about an account is kept by handle', () => {
  const s = createStore();
  eq(s.about('Amy'), null);
  s.ingest({ op: 'AboutAccountQuery', vars: { screenName: 'Amy' }, body: { data: { user_result_by_screen_name: { result: { core: {}, about_profile: { account_based_in: 'Canada' } } } } } });
  eq(s.about('amy').rows, [['Account based in', 'Canada']]);
});

test('folders: X’s answer to Add to Folder, for the post and the press it was asked for', () => {
  const s = createStore();
  const send = (seq, vars, items, next) => s.ingest({ op: 'BookmarkFoldersSlice', seq, vars, body: { data: { viewer: { user_results: { result: { bookmark_collections_slice: { items, slice_info: next ? { next_cursor: next } : {} } } } } } } });
  send(100, { tweet_id: '7' }, [{ id: '1', name: 'Best of', contains_requested_tweet: false }, { id: '2', name: 'Memes', contains_requested_tweet: true }]);
  eq(s.folders('7', 100), { id: '7', at: 100, items: [{ name: 'Best of', on: false }, { name: 'Memes', on: true }], more: false });
  eq(s.folders('8', 100), null, 'another post');
  eq(s.folders('7', 101), null, 'asked before this press, however late it came');
  const was = s.folders('7', 100);
  send(110, { tweet_id: '7', cursor: 'b' }, []);
  send(110, {}, []);
  send(90, { tweet_id: '7' }, []);
  ok(s.folders('7', 100) === was, 'a later page, the list alone, or an older request changes nothing');
  send(120, { tweet_id: '7' }, [], 'b');
  eq(s.folders('7', 101), { id: '7', at: 120, items: [], more: true });
});
