// When the reader's scrolling asks X Pro for the next page of older posts:
// one for columns, one for open conversations and lists, one for profiles
// (app.js). X Pro sends the request itself, once its own column is scrolled
// to its end (xpro.js loadOlder), and every page answers one scroll of the
// reader's: a redraw never asks, and pages never follow each other alone.
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  const GAP = 1000; // ms between two requests, however fast the answer

  // o.floor, o.most: px from the end, the least and the most, within which a
  //   scroll down asks. (o.floor alone for a scroll up, or when o.sure says
  //   nobody knows if there is more.)
  // o.wait: ms after which a page that hasn't come is given up.
  // o.box(): the element that scrolls. o.id(): what it shows; another one
  //   starts afresh. o.can(): asking makes sense now.
  // o.mark(): names the oldest post there is: a page has come when it changes.
  // o.ask(): has X Pro load a page; false when it can't.
  // o.show(on): “Loading…” at the end, on or off.
  function createPager(o) {
    const now = o.now || Date.now;
    const later = o.later || ((fn, ms) => setTimeout(fn, ms));
    let id;
    let top = 0; // where the reader's last scroll, or a redraw, left it
    let askedAt = 0;
    let asked = null; // o.mark() at the last request
    let owed = false; // the reader scrolled on while a page was on its way

    // Another list than the last time: true, and it starts where it is now.
    function fresh() {
      const k = o.id();
      if (k === id) return false;
      const b = o.box();
      id = k;
      top = b ? b.scrollTop : 0;
      askedAt = 0;
      asked = null;
      owed = false;
      return true;
    }
    const waiting = () => askedAt > 0 && now() - askedAt < o.wait && o.mark() === asked;

    function check(down) {
      const b = o.box();
      if (!b || !o.can()) return;
      const sure = o.sure();
      const left = b.scrollHeight - b.clientHeight - b.scrollTop;
      // Never more than part of the way: a short list keeps the least.
      const reach = down && sure ? Math.max(o.floor, Math.min(4 * b.clientHeight, o.most, 0.4 * b.scrollHeight)) : o.floor;
      if (left >= reach) return;
      const since = now() - askedAt;
      if (sure ? waiting() : since < o.wait) {
        owed = sure;
        return;
      }
      if (since < GAP) return again(GAP - since);
      owed = false;
      const mark = o.mark();
      if (!o.ask()) return;
      askedAt = now();
      asked = mark;
      if (!sure) return;
      o.show(true);
      const mine = askedAt;
      later(() => {
        if (o.id() !== id || askedAt !== mine || o.mark() !== asked) return;
        // Nothing came: the next scroll may ask again.
        owed = false;
        o.show(false);
      }, o.wait);
    }
    // Once more for a scroll that came too early, if it still is near the end.
    let due = false;
    function again(ms) {
      if (due) return;
      due = true;
      const k = id;
      later(() => {
        due = false;
        if (o.id() === k) check(true);
      }, Math.max(0, ms));
    }

    return {
      // A page is on its way.
      busy() {
        fresh();
        return waiting();
      },
      // The scroll event.
      scrolled() {
        fresh();
        const b = o.box();
        if (!b) return;
        const by = b.scrollTop - top;
        top = b.scrollTop;
        // Sweeter's own scroll, after a redraw, is none of the reader's.
        if (Math.abs(by) >= 1) check(by > 0);
      },
      // Sweeter put it elsewhere (back to where it was read, say).
      rest() {
        fresh();
        const b = o.box();
        if (b) top = b.scrollTop;
      },
      // After every redraw. by: how far the redraw itself scrolled.
      drawn(by) {
        if (fresh()) return;
        top += by;
        if (!owed || !askedAt || o.mark() === asked) return;
        owed = false;
        again(GAP - (now() - askedAt));
      },
    };
  }

  Sweeter.pager = { createPager, GAP };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sweeter.pager;
})(typeof globalThis !== 'undefined' ? globalThis : this);
