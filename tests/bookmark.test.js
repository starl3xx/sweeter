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
  eq([post.id, key, menu, item, rule[1]], ['7', 'k', 'share', 'Bookmark to Folder', 'xpro'], 'the item in X Pro’s Share menu, finished in X Pro');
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
