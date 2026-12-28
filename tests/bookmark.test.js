// A bookmark and its message (doBookmark in app.js), run with stand-ins.
const path = require('path');
const fs = require('fs');
const app = fs.readFileSync(path.join(__dirname, '../extension/src/ui/app.js'), 'utf8');
const source = /\n    let bookmarking = 0;\n    async function addToFolder\([\s\S]*?\n    async function doBookmark\([\s\S]*?\n    \}\n/.exec(app)[0];
const rules = /\n    const XPOST = \[[\s\S]*?\n    \];/.exec(app)[0] + /\n    const xRule = [^\n]+/.exec(app)[0];
const has = /\n    function blockHas\([\s\S]*?\n    \}\n/.exec(app)[0];

// What doBookmark says and presses. X Pro answers at once here, so the whole
// run ends without a wait. `col` is the column; `list` and `talk` are the ids
// in it and in its open conversation.
function bookmark(bookmarked, answer, col = {}, list = ['7'], talk = {}) {
  const said = [];
  const pressed = [];
  const blocks = (ids) => (ids || []).map((id) => ({ post: { id } }));
  const p = { id: '7', state: { bookmarked }, counts: { bookmark: 1 }, author: { handle: 'amy' } };
  const env = {
    refuseDelegated: () => false, findPost: () => p, flipPost: (id, act, flip) => flip(p), updatePost: (id, flip) => flip(p), playSound: () => {},
    holds: new Set(), target: () => ({ m: {}, key: 'k', col }), hintFor: () => null, setTimeout: () => {}, FAIL: {},
    detailMap: () => null, store: { get: () => ({ sorted: blocks(list) }), detail: (id) => talk[id] && { blocks: blocks(talk[id]) } },
    cols: new Map(), xpro: { setBookmarked: () => answer }, toast: (msg, kind, act) => said.push({ msg, kind, act }), runPostX: (...a) => pressed.push(a),
    // The wait for another bookmark: it is done after this many looks.
    pause: () => env.busy(-1), busy: null,
  };
  const now = has + source.replace(/async function/g, 'function').replace(/await new Promise\(.*100\)\);/, 'pause();').replace(/await Promise\.resolve\(([\w.]+)\)\.catch\(.*?\);/g, '$1;').replace(/await /g, '');
  const api = new Function(...Object.keys(env).filter((k) => k !== 'busy'), 'let waits = 0;' + rules + now + 'return { doBookmark, more: (n) => { bookmarking += n; waits++; return waits; } };')(...Object.entries(env).filter(([k]) => k !== 'busy').map(([, v]) => v));
  env.busy = api.more;
  api.doBookmark('7', 'k');
  return { p, said, pressed, col, more: api.more };
}

test('bookmark: its message offers X Pro’s folders', () => {
  const { p, said, pressed } = bookmark(false, { ok: true });
  eq([p.state.bookmarked, said.length, said[0].msg, said[0].act.label], [true, 1, 'Bookmarked', 'Add to Folder']);
  eq(pressed.length, 0, 'nothing pressed before a click');
  said[0].act.run();
  const [post, key, menu, item, rule] = pressed[0];
  eq([post.id, key, menu, item, rule[1]], ['7', 'k', 'share', 'Bookmark to Folder', 'folders'], 'the item in X Pro’s Share menu, in Sweeter’s menu');
});

test('bookmark: the folders wait for a bookmark X Pro is still working on', () => {
  const b = bookmark(false, { ok: true });
  b.more(2);
  b.said[0].act.run();
  eq([b.more(0), b.pressed.length], [4, 1], 'two looks, then the press');
});

test('bookmark: a reply’s folders need its conversation', () => {
  const at = (id) => ({ detail: { id } });
  const ask = (list, talk, then) => {
    const b = bookmark(false, { ok: true }, at('1'), list, talk);
    b.col.detail = then;
    b.said[0].act.run();
    return [b.pressed.length, b.said.length > 1 && b.said[1].kind];
  };
  const talk = { 1: ['1', '7'], 2: ['2'], 3: ['3', '7'] };
  eq(ask([], talk, { id: '1' }), [1, false], 'still open');
  eq(ask([], talk, null), [0, 'info'], 'closed');
  eq(ask([], talk, { id: '2' }), [0, 'info'], 'another without it');
  eq(ask([], talk, { id: '3' }), [1, false], 'another with it');
  eq(ask(['7'], talk, null), [1, false], 'in the column too');
});

test('bookmark: no folders when it is removed, or refused', () => {
  const off = bookmark(true, { ok: true });
  eq([off.p.state.bookmarked, off.said[0].msg, off.said[0].act], [false, 'Bookmark removed', undefined]);
  const no = bookmark(false, { ok: false });
  eq([no.p.state.bookmarked, no.said.length, no.said[0].act], [false, 1, undefined]);
});

// setBookmarked (xpro.js) on a column with `open` levels of X Pro's stack.
// `drawn`: looks between one of those levels and the next, as X Pro draws
// them; `late`: looks until it draws the button of the one the bookmark opens;
// `plain`: that one has no bookmark button Sweeter knows.
const press = /\n  async function setBookmarked\([\s\S]*?\n  \}\n/.exec(fs.readFileSync(path.join(__dirname, '../extension/src/content/xpro.js'), 'utf8'))[0];
function levels(open, { comes = true, focal = false, drawn = 0, late = 0, plain = false } = {}) {
  let n = open;
  let tick = 0;
  let asked = 0; // when the bookmark's own level was opened
  let marked = false;
  const col = { isConnected: true };
  const shown = () => (drawn ? Math.min(open, Math.floor(tick / drawn)) : open);
  const seen = () => (n > open && tick >= asked + late ? n : Math.min(n, shown()));
  const env = {
    scopeOf: () => col, stackState: () => ['', 'close'][seen()] || (seen() > 1 ? 'back' : ''),
    focalArticle: () => (focal ? shown() === open && {} : n > open && !plain && {}) || null,
    openDetail: () => ((asked = tick), comes && n++, { ok: true }),
    waitFor: (fn) => {
      for (let i = 0; i < 9; i++, tick++) if (fn()) return fn();
      return null;
    },
    button: (a, k) => ((k === 'removeBookmark') === marked ? { click: () => (marked = true) } : null),
    closeDetail: () => seen() && (n = 0), popStack: () => seen() && n--,
  };
  const r = new Function(...Object.keys(env), press.replace('async function', 'function').replace(/await /g, '') + 'return setBookmarked;')(...Object.values(env))('7', {}, true, null, { levels: open, focal });
  return [r.ok, n, r.reason];
}

test('bookmark: X Pro closes the conversation it opened, and nothing under it', () => {
  for (const n of [0, 1, 2, 3]) {
    eq(levels(n), [true, n, undefined], n + ' open');
    eq(levels(n, { late: 4 }), [true, n, undefined], n + ' open, the new one’s button drawn late');
    eq(levels(n, { comes: false }), [false, n, 'nobutton'], n + ' open, the new one never came');
  }
  eq(levels(1, { focal: true }), [true, 1, undefined], 'the opened post itself');
  // Without its post on screen: closed over the column alone. Over another it
  // stays, since it can't be told from one the reader has open.
  eq([0, 1, 2].map((n) => levels(n, { plain: true })[1]), [0, 2, 3], 'one without a bookmark button');
});

test('bookmark: what is open is drawn first, or nothing is pressed', () => {
  for (const n of [1, 2]) {
    eq(levels(n, { drawn: 3 }), [true, n, undefined], n + ' drawn in time');
    eq(levels(n, { drawn: 3, comes: false }), [false, n, 'nobutton'], n + ' drawn in time, and no new one');
    eq(levels(n, { drawn: 3, focal: true }), [true, n, undefined], n + ' drawn in time, the post itself');
    eq(levels(n, { drawn: 40 }), [false, n, 'behind'], n + ' not drawn');
  }
});

// stackUnder (app.js): what X Pro has open for what Sweeter shows.
const under = /\n    async function stackUnder\([\s\S]*?\n    \}\n/.exec(app)[0];
test('bookmark: Sweeter counts what it opened in X Pro', () => {
  const count = (detail, sibling) => {
    const col = { id: 'a', detail };
    const cols = new Map([['a', col], ['b', { id: 'b', detail: sibling }]]);
    // Its waits, on answers that are here already.
    const now = under.replace('async function', 'function').replace(/await Promise\.resolve\(([\w.]+)\)\.catch\(.*?\);/g, '$1;');
    const r = new Function('cols', 'detailMap', now + 'return stackUnder;')(cols, () => ({ id: 'x1' }))({ col, m: { id: 'x1' } }, '7');
    return [r.levels, r.focal];
  };
  const ok = { ok: true };
  eq(count(null), [0, false], 'nothing open');
  eq(count({ id: '7', asked: ok }), [1, true], 'its own conversation');
  eq(count({ id: '9', asked: ok, back: { id: '7', asked: ok } }), [2, false], 'one over it');
  eq(count({ id: '7', asked: { ok: false } }), [0, false], 'one X Pro never opened');
  eq(count({ id: '9', asked: { ok: true, levels: 2 }, over: 1 }), [3, false], 'one that took more levels');
  eq(count(null, { id: '7', asked: ok }), [1, true], 'open in a view on the same column');
  const sorting = { id: '7', asked: ok };
  Object.defineProperty(sorting, 'turned', { get: () => (sorting.over = 1) });
  eq(count(sorting), [2, true], 'a sort X Pro is still working on is waited for');
});

// showFolders (app.js): X Pro's folders in Sweeter's menu. `reads` are the
// answers of openFolders, one a time; `choice` is what the reader picks;
// `name`, what they type.
const sync = (src) => src.replace(/async function/g, 'function').replace(/async \(/g, '(').replace(/await /g, '');
const folderMenu = sync(/\n    const FOLDERS_BUSY = [\s\S]*?\n    async function showFolders\([\s\S]*?\n    \}\n/.exec(app)[0]);
function folders(reads, choice, name) {
  const did = [];
  let menu = null;
  const read = (r) => (r.ok === false ? r : { ok: true, items: r, close: () => did.push('close'), pick: (i) => (did.push('pick ' + r[i].name), { ok: !r[i].stuck }), create: (n) => (did.push('create ' + n), { ok: true }) });
  const env = {
    toastEl: { hidden: true, textContent: '' }, toast: (msg, kind) => did.push(msg + (kind === 'warn' ? ' (warn)' : '')), toastFor: () => {}, target: () => ({ m: {}, key: 'k' }), hintFor: () => null, store: { folders: () => null }, XPOST_FAIL: {}, tidy: (x) => x.filter(Boolean),
    xpro: { openFolders: () => read(reads.shift()) }, xproHandoff: () => did.push('X Pro'), askText: (q, v, done) => done(name), pop: {}, placePop: () => {}, app: {}, icon: () => '', h: (x) => x,
    native: { menu: ({ items }) => ((menu = items.map((it) => (it.separator ? '-' : (it.checked ? '✓ ' : '') + it.title))), { then: (run) => run(choice) }) },
  };
  new Function(...Object.keys(env), folderMenu + 'showFolders({ id: "7" }, "k");')(...Object.values(env));
  return { menu, did: did.filter((x) => x !== 'Getting your folders…') };
}

test('folders: X Pro’s list in Sweeter’s menu, and the one picked', () => {
  const list = () => [{ name: 'Best of', on: false }, { name: 'Memes', on: true }];
  const add = folders([list()], 'f0');
  eq(add.menu, ['Best of', '✓ Memes', '-', 'New Folder…']);
  eq(add.did, ['pick Best of', 'Saved to Best of']);
  eq(folders([list()], 'f1').did, ['pick Memes', 'Removed from Memes'], 'one it is in');
  eq(folders([list()], null).did, ['close'], 'nothing picked');
  eq(folders([[{ name: 'Best of', stuck: true }]], 'f0').did, ['pick Best of', 'X Pro didn’t confirm that. Look in your bookmarks. (warn)']);
});

test('folders: a new one is asked for with X Pro’s window closed', () => {
  const list = () => [{ name: 'Best of', on: false }];
  eq(folders([list(), list()], 'new', '  To  read ').did, ['close', 'create To read', 'Saved to To read']);
  eq(folders([list()], 'new', 'best of').did, ['close', 'You already have a folder named best of. (warn)']);
  eq(folders([list(), list()], 'new', 'a'.repeat(30)).did[1], 'create ' + 'a'.repeat(25), 'X’s limit');
});

test('folders: a list Sweeter can’t read shows in X Pro', () => {
  eq(folders([{ ok: false, open: true }]).did, ['X Pro']);
  eq(folders([{ ok: false }]).did, ['X Pro didn’t show your folders. Try again. (warn)']);
});

// openFolders (xpro.js) on X Pro's dialog: `drawn` its rows, `sent` X's
// answer for this post (the same, unless said).
const openFolders = /\n  async function openFolders\([\s\S]*?\n  \}\n/.exec(fs.readFileSync(path.join(__dirname, '../extension/src/content/xpro.js'), 'utf8'))[0];
function dialog(drawn, sent = { items: drawn.slice(), more: false }) {
  let open = false;
  let toast = '';
  const location = { pathname: '/i/decks/1' };
  const shut = () => ((open = false), (location.pathname = '/i/decks/1'));
  const button = (f) => ({ textContent: f.name, children: [{ tagName: 'DIV' }].concat(f.on ? [{ tagName: 'svg' }] : []), click: () => ((toast = (f.on ? 'Removed from ' : 'Saved to ') + f.name), shut()) });
  const box = { querySelectorAll: () => drawn.map(button), querySelector: () => ({ click: shut }) };
  const env = {
    location, dialogOpen: () => open, document: { querySelector: () => (open ? box : null), querySelectorAll: () => (toast ? [{ textContent: toast }] : []) },
    postAction: () => ((open = true), (location.pathname = '/i/bookmarks/add'), { ok: true }), waitFor: (fn) => fn() || null, norm: (t) => t.trim(), named: () => null, setField: () => {}, sent: () => sent,
  };
  const f = new Function(...Object.keys(env), sync(openFolders) + 'return openFolders("7", {}, null, sent);')(...Object.values(env));
  return { f, open: () => open };
}

test('folders: X Pro’s dialog, read and pressed', () => {
  const two = () => [{ name: 'Best of', on: false }, { name: 'Memes', on: true }];
  const d = dialog(two());
  eq([d.f.items, d.f.more], [two(), false]);
  eq([d.f.pick(1), d.open()], [{ ok: true, reason: '' }, false]);
  const rows = two();
  const moved = dialog(rows);
  rows.reverse();
  eq([moved.f.pick(0).ok, moved.open()], [false, false], 'another folder in that place now: not pressed');
  eq(dialog([]).f.items, [], 'no folders yet');
});

test('folders: only rows that agree with X’s answer for this post are read', () => {
  const on = (name, yes) => ({ name, on: yes });
  const read = (d) => [d.f.ok, !!d.f.open];
  eq(read(dialog([on('Memes', true)], { items: [on('Memes', false)], more: false })), [false, true], 'checked for the post before: X Pro shows it');
  eq(read(dialog([on('Memes', false)], null)), [false, true], 'no answer');
  eq(read(dialog([], { items: [on('Memes', false)], more: false })), [false, true], 'nothing drawn');
  eq(dialog([on('Memes', false)], { items: [on('Memes', false), on('Later', false)], more: false }).f.more, true, 'one not drawn');
  eq(dialog([on('Memes', false)], { items: [on('Memes', false)], more: true }).f.more, true, 'X has another page');
});
