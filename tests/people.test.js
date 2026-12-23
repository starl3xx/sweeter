const P = globalThis.Sweeter.people;
const who = (handle, name, o) => Object.assign({ handle, name: name || handle, following: false, followedBy: false }, o);
const names = (list) => list.map((p) => p.handle);
// The caret is at the |.
const at = (s) => P.handleAt(s.replace('|', ''), s.indexOf('|'));

test('people: the handle the caret is in', () => {
  eq(at('@|'), { start: 0, end: 1, q: '' });
  eq(at('gm @ja|'), { start: 3, end: 6, q: 'ja' });
  eq(at('gm @ja|ke ok'), { start: 3, end: 8, q: 'ja' });
  eq(at('(@ja|)'), { start: 1, end: 4, q: 'ja' });
  eq(at('a\n@ja|'), { start: 2, end: 5, q: 'ja' });
  eq(at('é @ja|'), { start: 2, end: 5, q: 'ja' });
});

test('people: not an email, a link, a plain word, or a name too long', () => {
  for (const s of ['jake@ja|', 'x.com/@ja|', '@@ja|', 'ja|', '@ja |', '|@ja', 'a.b@ja|', '@abcdefghijklmnop|', '@abcdefgh|ijklmnop', 'verylongmailbox@abcdefghijklmno|']) eq(at(s), null, s);
  eq(at('x @abcdefghijklmno|').q, 'abcdefghijklmno');
});

test('people: matches the handle or any word of the name, accents aside', () => {
  const all = [who('zed', 'José Álvarez'), who('jacko', 'Zed'), who('ninja_1', 'N'), who('bob', 'Bob')];
  eq(names(P.suggest(all, 'jo')), ['zed']);
  eq(names(P.suggest(all, 'AL')), ['zed']);
  eq(names(P.suggest(all, 'ja')), ['jacko', 'ninja_1']);
  eq(names(P.suggest(all, 'j')), ['zed', 'jacko']);
  eq(P.suggest(all, 'qq'), []);
  eq(names(P.suggest([who('irongang', 'Iron Paw', { following: true }), who('pangram')], 'pa')), ['pangram', 'irongang']);
});

test('people: the exact handle, then this conversation, used before, followed, seen often', () => {
  const all = [who('sam_often'), who('sam_follow', '', { following: true }), who('sam_used'), who('sam_here'), who('sam')];
  eq(names(P.suggest(all, 'sam', { here: ['SAM_here'], recent: ['sam_used'], seen: new Map([['sam_often', 9]]) })), ['sam', 'sam_here', 'sam_used', 'sam_follow', 'sam_often']);
});

test('people: leaves the reader out and keeps to the most', () => {
  const all = Array.from({ length: 20 }, (_, i) => who('a' + i)).concat(who('Me'));
  eq(P.suggest(all, '', { me: 'me' }).length, 6);
  eq(P.suggest([who('Me')], 'm', { me: '@me'.slice(1) }), []);
});

test('people: the handles in a post', () => {
  eq(P.handlesIn('hi @Bob and (@amy) @bob mail a@b.co x.com/@no'), ['Bob', 'amy']);
  eq(P.handlesIn(''), []);
});

test('people: the saved following list comes back as it was, per account', () => {
  const u = (o) => P.followed(Object.assign({ name: '', avatar: '' }, o));
  const list = [u({ handle: 'Amy', name: 'Amy “A” Ü', avatar: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg', badge: 'blue', followedBy: true }), u({ handle: 'org_1', avatar: 'https://abs.twimg.com/x.png', badge: 'gold', square: true }), u({ handle: 'bob' })];
  const text = P.packFollows({ me: { next: 5, at: 7, list: new Map(list.map((x) => [x.handle.toLowerCase(), x])) }, other: { next: 0, list: new Map() } });
  const back = P.unpackFollows(text);
  eq(Array.from(back.me.list.values()), list);
  eq([back.me.next, back.me.at, back.me.list.has('amy'), back.other.list.size], [5, 7, true, 0]);
  ok(!text.includes('profile_images'), 'the usual picture address is left out');
});

test('people: a following list that can’t be read is empty', () => {
  for (const s of ['', undefined, 'x', '[]', '{"me":1}', '{"me":{"list":2}}']) eq(Object.keys(P.unpackFollows(s)).length, 0, s);
  eq(P.unpackFollows('{"me":{"list":[["bad handle"],3,["ok"]]}}').me.list.size, 1);
});

test('people: of many accounts, the ones used last are kept', () => {
  const all = {};
  for (let i = 1; i <= 6; i++) all['a' + i] = { next: 100 - i, at: i, list: new Map() };
  eq(Object.keys(P.unpackFollows(P.packFollows(all))).sort(), ['a3', 'a4', 'a5', 'a6']);
});

test('mentions in a post being written, as X links them', () => {
  const at = (s, links) => P.mentionRanges(s, links).map((r) => s.slice(r.start, r.end));
  eq(at('@Council_of_LP is a legend'), ['@Council_of_LP']);
  eq(at('.@taylor_ (@amy), “@bob” @a/@b 🔥@zoe'), ['@taylor_', '@amy', '@bob', '@a', '@b', '@zoe']);
  eq(at('mail a@b.co, @, @@x, #@y, @sixteen_letters_'), []);
  eq(at('RT@amy: hi, rt@bob, RT @zoe, START@no, .RT@no, ＠taylor_, @josé, @a://b'), ['@amy', '@bob', '@zoe', '＠taylor_']);
  const s = 'https://medium.com/@me and @you';
  eq(at(s, globalThis.Sweeter.text.draftLinks(s)), ['@you']);
  const u = 'HTTPS://medium.com/@me see:medium.com/@me index.html/@amy @you';
  eq(at(u, globalThis.Sweeter.text.draftLinks(u)), ['@amy', '@you']);
});

test('#hashtags and $cashtags in a post being written', () => {
  const at = (s, links) => P.tagRanges(s, links).map((r) => s.slice(r.start, r.end));
  eq(at('#Sweeter is out, #été too (#2026goals) $AAPL $brk.b, and $TSLA!'), ['#Sweeter', '#été', '#2026goals', '$AAPL', '$brk.b', '$TSLA']);
  eq(at('#2026 a#b x/#y &#39; ##no $5 $100k US$AAPL $TOOLONGG #'), []);
  eq(at('see https://a.com/#top now', [{ start: 4, end: 21 }]), []);
  eq(P.tagAt('go #swe', 7), { start: 3, end: 7, q: '#swe' });
  eq(P.tagAt('go #sweeter', 7), { start: 3, end: 11, q: '#swe' });
  eq(P.tagAt('buy $AA', 7), { start: 4, end: 7, q: '$AA' });
  eq([P.tagAt('go #', 4), P.tagAt('$5', 2), P.tagAt('#1', 2), P.tagAt('a#b', 3), P.tagAt('plain', 5)], [null, null, null, null, null]);
  const tags = P.countTags(['#Sweeter #sweeter', 'I like #Sweeter', '#sweets $SWE', '#Sweeter $swe', '#sweeter']);
  eq(tags.map((t) => t.tag + ' ' + t.n), ['#Sweeter 4', '$SWE 2', '#sweets 1']);
  eq(P.suggestTags(tags, '#swe').map((t) => t.tag), ['#Sweeter', '#sweets']);
  eq(P.suggestTags(tags, '#sweeter'), []);
});
