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
    store: { get: () => ({ sorted: blocks(list) }), detail: (id) => talk[id] && { blocks: blocks(talk[id]) } },
    xpro: { setBookmarked: () => answer }, toast: (msg, kind, act) => said.push({ msg, kind, act }), runPostX: (...a) => pressed.push(a),
    // The wait for another bookmark: it is done after this many looks.
    pause: () => env.busy(-1), busy: null,
  };
  const now = has + source.replace(/async function/g, 'function').replace(/await new Promise\(.*100\)\);/, 'pause();').replace(/await /g, '');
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
// `drawn`: how many looks until X Pro has drawn those levels; `late`: until it
// draws the button of the one the bookmark opens; `plain`: that one has no
// bookmark button Sweeter knows.
const press = /\n  async function setBookmarked\([\s\S]*?\n  \}\n/.exec(fs.readFileSync(path.join(__dirname, '../extension/src/content/xpro.js'), 'utf8'))[0];
function levels(open, { comes = true, focal = false, drawn = 0, late = 0, plain = false } = {}) {
  let n = open;
  let tick = 0;
  let asked = 0; // when the bookmark's own level was opened
  let marked = false;
  const col = { isConnected: true };
  const seen = () => (tick < drawn ? 0 : n > open && tick < asked + late ? open : n);
  const env = {
    scopeOf: () => col, stackState: () => ['', 'close'][seen()] || (seen() > 1 ? 'back' : ''),
    focalArticle: () => (tick >= drawn && (focal || (n > open && !plain)) ? {} : null),
    openDetail: () => ((asked = tick), comes && n++, { ok: true }),
    waitFor: (fn) => {
      for (let i = 0; i < 9; i++, tick++) if (fn()) return fn();
      return null;
    },
    button: (a, k) => ((k === 'removeBookmark') === marked ? { click: () => (marked = true) } : null),
    closeDetail: () => seen() && (n = 0), popStack: () => seen() && n--,
  };
  const o = { over: open > 0, focal, loaded: () => n > open };
  const r = new Function(...Object.keys(env), press.replace('async function', 'function').replace(/await /g, '') + 'return setBookmarked;')(...Object.values(env))('7', {}, true, null, o);
  return [r.ok, n];
}

test('bookmark: X Pro closes the conversation it opened, and nothing under it', () => {
  eq(levels(0), [true, 0], 'from the column');
  eq(levels(1), [true, 1], 'a reply, from a conversation');
  eq(levels(2), [true, 2], 'from a conversation over another');
  eq(levels(1, { focal: true }), [true, 1], 'the opened post itself');
  for (const n of [1, 2]) eq(levels(n, { comes: false }), [false, n], 'X Pro never opened it');
});

test('bookmark: what X Pro draws late is waited for', () => {
  eq(levels(1, { focal: true, drawn: 4 }), [true, 1], 'the opened post, not drawn yet');
  eq(levels(1, { drawn: 4 }), [true, 1], 'the conversation under a reply');
  for (const n of [0, 1, 2]) eq(levels(n, { late: 4 }), [true, n], 'the button of the one it opened');
  for (const n of [0, 1, 2]) eq(levels(n, { plain: true }), [false, n], 'one without a bookmark button closes too');
});
