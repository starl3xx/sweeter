// When a scroll asks X Pro for older posts (lib/pager.js): early, one page
// for one scroll, and never from a redraw.
const { createPager, GAP } = globalThis.Sweeter.pager;

// A list 800 px high on screen, `rows` posts of 300 px long.
function rig(over) {
  const t = { now: 100000, asks: 0, said: [], timers: [], rows: 100, id: 'a', can: true, sure: true, works: true };
  t.box = { scrollTop: 0, clientHeight: 800, get scrollHeight() { return t.rows * 300; } };
  t.pager = createPager(Object.assign({
    floor: 900, most: 4600, wait: 5000,
    box: () => t.box, id: () => t.id, can: () => t.can, sure: () => t.sure, mark: () => t.rows,
    ask: () => t.works && !!++t.asks, show: (on) => t.said.push(on),
    now: () => t.now, later: (fn, ms) => t.timers.push([t.now + ms, fn]),
  }, over));
  t.pager.drawn(0);
  t.to = (left) => { t.box.scrollTop = t.box.scrollHeight - 800 - left; t.pager.scrolled(); };
  t.wait = (ms) => {
    t.now += ms;
    const due = t.timers.filter((x) => x[0] <= t.now);
    t.timers = t.timers.filter((x) => x[0] > t.now);
    for (const [, fn] of due) fn();
  };
  // X Pro's page came, and was drawn: nothing on screen moves.
  t.page = () => { t.rows += 20; t.pager.drawn(0); };
  return t;
}

test('pager: a scroll down asks four screens before the end, once', () => {
  const t = rig();
  t.to(3300);
  eq(t.asks, 0);
  t.to(3100);
  eq(t.asks, 1);
  eq(t.said, [true]);
  ok(t.pager.busy());
  t.to(2000);
  t.to(1000);
  eq(t.asks, 1, 'one at a time');
});

test('pager: a short list keeps the old distance, and so does a scroll up', () => {
  const t = rig();
  t.rows = 8; // 2400 px: 40% is 960
  t.to(1000);
  eq(t.asks, 0);
  t.to(950);
  eq(t.asks, 1);
  const up = rig();
  up.to(4000);
  up.to(3300);
  up.box.scrollTop -= 1;
  up.pager.scrolled();
  eq(up.asks, 0);
  up.box.scrollTop += 2500;
  up.pager.rest();
  up.box.scrollTop -= 5;
  up.pager.scrolled();
  eq(up.asks, 1, 'within 900 px a scroll up asks, as before');
});

test('pager: a reader who got to the end while a page came gets the next one, without another scroll', () => {
  const t = rig();
  t.to(3000);
  t.wait(300);
  t.to(0);
  eq(t.asks, 1);
  t.wait(300);
  t.rows += 5; // 1500 px more
  t.pager.drawn(0);
  eq(t.asks, 1, 'a second between requests');
  t.wait(GAP);
  eq(t.asks, 2);
  // That was for the one scroll: no more pages come by themselves.
  t.wait(1500);
  t.rows += 5;
  t.pager.drawn(0);
  t.wait(20000);
  eq(t.asks, 2, 'pages never follow each other alone');
});

test('pager: a page that fills the way ahead is enough', () => {
  const t = rig();
  t.to(3000);
  t.to(2900);
  t.wait(1200);
  t.page(); // 6000 px more
  t.wait(5000);
  eq(t.asks, 1);
});

test('pager: a redraw is not a scroll', () => {
  const t = rig();
  t.box.scrollTop = 26000;
  t.pager.drawn(26000);
  t.pager.scrolled(); // the scroll event that redraw makes
  eq(t.asks, 0);
  // The reader's own scroll, just before a redraw moved things, still counts.
  t.box.scrollTop += 400;
  t.box.scrollTop += 600;
  t.pager.drawn(600);
  t.pager.scrolled();
  eq(t.asks, 1);
});

test('pager: a list drawn for the first time starts where that draw left it', () => {
  const t = rig();
  t.id = 'b';
  t.box.scrollTop = 25000;
  t.pager.drawn(25000);
  t.box.scrollTop = 26100; // 3100 px from the end
  t.pager.scrolled();
  eq(t.asks, 1, 'a scroll down, not up');
  const up = rig();
  up.id = 'b';
  up.box.scrollTop = 26500;
  up.pager.drawn(-2000);
  up.box.scrollTop = 26400;
  up.pager.scrolled();
  eq(up.asks, 0, 'a scroll up, not down');
});

test('pager: nothing came: it says so no longer, and only a scroll asks again', () => {
  const t = rig();
  t.to(500);
  t.to(400);
  t.wait(5000);
  eq(t.said, [true, false]);
  eq(t.asks, 1);
  ok(!t.pager.busy());
  t.to(300);
  eq(t.asks, 2);
});

test('pager: X Pro has no list to scroll: nothing is said, and the next scroll tries again', () => {
  const t = rig();
  t.works = false;
  t.to(500);
  eq(t.said, []);
  t.works = true;
  t.to(490);
  eq(t.asks, 1);
});

test('pager: not known to have more: only near the end, silently, once per wait', () => {
  const t = rig();
  t.sure = false;
  t.to(2000);
  eq(t.asks, 0);
  t.to(500);
  t.to(400);
  t.wait(1500);
  t.page();
  t.wait(1500);
  t.to(300);
  eq(t.asks, 1);
  t.wait(2500);
  t.to(200);
  eq([t.asks, t.said], [2, []]);
});

test('pager: another list, or none that can grow, starts afresh', () => {
  const t = rig();
  t.to(500);
  t.id = 'b';
  t.box.scrollTop = 0;
  ok(!t.pager.busy());
  t.to(500);
  eq(t.asks, 2);
  t.can = false;
  t.wait(6000);
  t.to(100);
  eq(t.asks, 2);
});
