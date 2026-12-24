// The tooltips (wireTooltips in app.js), run with stand-ins for the page.
const path = require('path');
const fs = require('fs');
const app = fs.readFileSync(path.join(__dirname, '../extension/src/ui/app.js'), 'utf8');
const source = /\n    function wireTooltips\([\s\S]*?\n    \}\n/.exec(app)[0];

const LEFT = 'a.nm';
const card = (el, e) => !e.buttons && el.closest(LEFT);
function setUp(left, cardEl = { hidden: true }) {
  const on = {};
  const waits = [];
  const later = (fn) => waits.push(fn);
  const never = (i) => i && (waits[i - 1] = null);
  const wire = new Function('h', 'setTimeout', 'clearTimeout', 'window', 'cardEl', source + 'return wireTooltips;')(String, later, never, {}, cardEl);
  const tip = { hidden: true, textContent: '', style: {}, getBoundingClientRect: () => ({ width: 40, height: 20 }) };
  const scope = { addEventListener: (type, fn) => (on[type] = fn), contains: () => true };
  const link = (title, kind) => {
    const el = { title, dataset: {}, isConnected: true, tagName: 'A', hasAttribute: () => el.title != null, getAttribute: () => el.title, removeAttribute: () => (el.title = null) };
    el.closest = (q) => (q.includes('[title]') ? el : q === kind ? el : null);
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 50, bottom: 10 });
    return el;
  };
  return { tooltips: wire(scope, tip, null, left), tip, link, over: (el, e) => on.pointerover(Object.assign({ target: el }, e)), rest: () => waits.splice(0).forEach((fn) => fn && fn()) };
}

test('tooltips: a link shows its words after a rest', () => {
  const t = setUp(card);
  t.over(t.link('9:41', 'a.tm'));
  ok(t.tip.hidden, 'not at once');
  t.rest();
  eq([t.tip.hidden, t.tip.textContent], [false, '9:41']);
});

test('tooltips: a person’s link waits for the card to say it has none', () => {
  const t = setUp(card);
  const name = t.link('Lexigotchi', LEFT);
  t.over(t.link('9:41', 'a.tm'));
  t.rest();
  t.over(name);
  t.rest();
  ok(t.tip.hidden, 'the card may open');
  eq([name.title, name.dataset.tip], [null, 'Lexigotchi'], 'nor the system’s own');
  t.tooltips.show(name);
  eq([t.tip.hidden, t.tip.textContent], [false, 'Lexigotchi']);
  t.over(name);
  ok(!t.tip.hidden, 'it stays while the pointer does');
});

test('tooltips: where no card can open, a person’s link has its own', () => {
  const t = setUp(card);
  t.over(t.link('Lexigotchi', LEFT), { buttons: 1 });
  t.rest();
  eq([t.tip.hidden, t.tip.textContent], [false, 'Lexigotchi']);
});

test('tooltips: at once after another, but never beside a card', () => {
  const cardEl = { hidden: true };
  const t = setUp(card, cardEl);
  t.over(t.link('9:41', 'a.tm'));
  t.rest();
  t.over(t.link('Reply', 'button'));
  eq(t.tip.textContent, 'Reply');
  cardEl.hidden = false;
  t.over(t.link('9:42', 'a.tm'));
  ok(t.tip.textContent !== '9:42', 'it waits for the card to go');
  t.rest();
  eq(t.tip.textContent, '9:42');
});

test('tooltips: without a card, as in a column’s own window, a name has one', () => {
  const t = setUp();
  t.over(t.link('Lexigotchi', LEFT));
  t.rest();
  ok(!t.tip.hidden);
});

test('tooltips: the links with a card are the ones left to it', () => {
  ok(app.includes('const tooltips = wireTooltips(shadow, htipEl, window, cardAt);'), 'the page');
  ok(app.includes('const at = cardAt(t, e);'), 'one rule for both');
  ok(/function cardOver[\s\S]{0,900}return tooltips\.show\(at\);/.test(app), 'the card, when it has nothing to say');
});
