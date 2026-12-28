// A bookmark and its message (doBookmark in app.js), run with stand-ins.
const path = require('path');
const fs = require('fs');
const app = fs.readFileSync(path.join(__dirname, '../extension/src/ui/app.js'), 'utf8');
const source = /\n    async function doBookmark\([\s\S]*?\n    \}\n/.exec(app)[0];
const rules = /\n    const XPOST = \[[\s\S]*?\n    \];/.exec(app)[0] + /\n    const xRule = [^\n]+/.exec(app)[0];

// What doBookmark says and presses. X Pro answers at once here, so the whole
// run ends without a wait: `then` calls straight through.
function bookmark(bookmarked, answer) {
  const said = [];
  const pressed = [];
  const p = { id: '7', state: { bookmarked }, counts: { bookmark: 1 }, author: { handle: 'amy' } };
  const env = {
    refuseDelegated: () => false, findPost: () => p, flipPost: (id, act, flip) => flip(p), updatePost: (id, flip) => flip(p), playSound: () => {},
    holds: new Set(), target: () => ({ m: {}, key: 'k' }), hintFor: () => null, setTimeout: () => {}, FAIL: {},
    xpro: { setBookmarked: () => answer }, toast: (msg, kind, act) => said.push({ msg, act }), runPostX: (...a) => pressed.push(a),
  };
  const now = source.replace('async function', 'function').replace('await ', '');
  new Function(...Object.keys(env), rules + now + 'return doBookmark;')(...Object.values(env))('7', 'k');
  return { p, said, pressed };
}

test('bookmark: its message offers X Pro’s folders', () => {
  const { p, said, pressed } = bookmark(false, { ok: true });
  eq([p.state.bookmarked, said.length, said[0].msg, said[0].act.label], [true, 1, 'Bookmarked', 'Add to Folder']);
  eq(pressed.length, 0, 'nothing pressed before a click');
  said[0].act.run();
  const [post, key, menu, item, rule] = pressed[0];
  eq([post.id, key, menu, item, rule[1]], ['7', 'k', 'share', 'Bookmark to Folder', 'xpro'], 'the item in X Pro’s Share menu, finished in X Pro');
});

test('bookmark: no folders when it is removed, or refused', () => {
  const off = bookmark(true, { ok: true });
  eq([off.p.state.bookmarked, off.said[0].msg, off.said[0].act], [false, 'Bookmark removed', undefined]);
  const no = bookmark(false, { ok: false });
  eq([no.p.state.bookmarked, no.said.length, no.said[0].act], [false, 1, undefined]);
});
