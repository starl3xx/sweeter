const path = require('path');
const P = require(path.join(__dirname, '../scripts/public.js'));
const F = P.facts(P.disk);

test('public: the README and the policies are right for this source', () => {
  eq(P.readme(P.disk, F), []);
});

test('public: the facts come out of the source', () => {
  ok(F.macOS >= 14, 'macOS');
  eq(F.themes.map((t) => t.name).slice(0, 2), ['Classic', 'Sweeter']);
  ok(F.themes.every((t) => /^#/.test(t.light.bg) && /^#/.test(t.dark.bg)), 'colors');
  ok(F.panes.length >= 6 && F.panes.every((p) => p.title), 'pages of Settings');
  ok(F.panes.find((p) => p.title === 'General').rows.includes('Theme'), 'a setting');
  ok(F.intents.includes('New Post'), 'Shortcuts actions');
  ok(F.servers.includes('api.dexscreener.com'), 'servers');
  const keys = P.keySet(F);
  for (const k of ['j', '⌥X', '⇧⌘P', '⌥⌘→', '1', '9', '⌘F', '/']) ok(keys.has(k), k);
  // Ranges and chords the descriptions name, whole and key by key.
  for (const k of ['⌥3', '⌥⌘2', '⌥⌘9', '⌃⌘0', '⌃⌘2', 'c0', 'c2', 'd3', 'gn', 'g', 'dm', 'e']) ok(keys.has(k), k);
  for (const k of ['⌥Z', '⌥⌘0', 'cz', 'co1']) ok(!keys.has(k), k);
});

test('public: words about what Sweeter no longer has are found', () => {
  const bad = (s) => P.wording('x', s, F).length;
  eq(bad('Get the Safari extension.'), 1);
  eq(bad('Sweeter 0.26.1 was the last with a Safari extension.'), 0);
  eq(bad('Add to Safari’s Reading List. There is no version for Safari.'), 0);
  eq(bad('In the Mac app, press p.'), 1);
});

test('public: a path in Settings must exist', () => {
  const bad = (s) => P.wording('x', s, F).length;
  eq(bad('Turn it off in Settings ▸ General ▸ **Usage data**.'), 0);
  eq(bad('Settings ▸ Filters & Mutes'), 0);
  eq(bad('System Settings ▸ Privacy & Security'), 0);
  eq(bad('Settings ▸ Media ▸ Nothing'), 1);
  eq(bad('Settings ▸ Advanced'), 1);
});

test('public: the website is read against the release', () => {
  const themes = F.themes.map((t) => t.name).join(', ');
  const md = (o) => '- Latest version: ' + (o.v || '1.2.3') + ', released today\n- macOS ' + (o.os || F.macOS) + ' Sonoma or later\n' + themes + '\n' + F.intents.join(', ') +
    '\n\n## Your hands stay on the keys\n\n- `' + (o.key || '⌥X') + '`: a key\n- `1` – `9`: a column\n\n## And more\n';
  const colors = F.themes.flatMap((t) => [t.light, t.dark].flatMap((s) => Object.values(s))).join(' ');
  eq(P.website(md({}), colors, F, '1.2.3'), []);
  eq(P.website(md({ v: '1.2.2' }), colors, F, '1.2.3').length, 1);
  eq(P.website(md({ os: 13 }), colors, F, '1.2.3').length, 1);
  eq(P.website(md({ key: '⌥Z' }), colors, F, '1.2.3').length, 1);
  eq(P.website(md({}), '', F, '1.2.3').length, F.themes.length);
});

test('public: the GitHub page', () => {
  const repo = { topics: ['macos'], description: 'For X Pro on the Mac.', homepage: 'https://starl3xx.fun/sweeter' };
  const release = { assets: [{ name: 'Sweeter-1.2.3.zip' }, { name: 'appcast.xml' }] };
  eq(P.github(repo, release, '1.2.3'), []);
  eq(P.github(Object.assign({}, repo, { topics: ['safari-extension'] }), { assets: [] }, '1.2.3').length, 3);
});

test('public: pictures of a version that is not out yet are not old', () => {
  const old = (version, changed) => P.pictures({ pictures: { version, readme: '', site: [] } }, '', changed, '1.2.0').filter((l) => !l.includes('on record')).length;
  const untagged = { known: false, lines: 0, files: [] };
  eq(old('1.3.0', untagged), 0);
  eq(old('1.1.5', untagged), 1);
  eq(old('1.1.0', { known: true, lines: 5, files: ['styles.js'] }), 0);
  eq(old('1.1.0', { known: true, lines: 500, files: ['styles.js'] }), 1);
});

test('public: a change in the app is listed until the words are reviewed', () => {
  const now = P.lines(F);
  eq(P.words({ words: { facts: now } }, F, F), []);
  const [out] = P.words({ words: { facts: now.slice(1).concat('Key: ⌥ Z: gone') } }, F, F);
  ok(out.includes('new: ' + now[0]) && out.includes('gone: Key: ⌥ Z: gone'), out);
  // Reviewed ahead of the release that ships it: nothing to say.
  const next = Object.assign({}, F, { intents: F.intents.concat('Fly') });
  eq(P.words({ words: { facts: P.lines(next) } }, F, next), []);
});
