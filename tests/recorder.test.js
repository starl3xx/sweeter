// The page script (page/recorder.js), run against a stand-in for X Pro's page.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../extension/src/page/recorder.js'), 'utf8');

function page(covered) {
  const loads = [];
  const plays = [];
  const doc = {
    documentElement: {
      classList: { contains: (c) => !!covered && c === 'sweeter-cover' },
    },
  };
  class HTMLMediaElement {
    constructor(o) {
      Object.assign(this, { networkState: 0, currentSrc: '', srcObject: null, attrs: {}, sources: 0, muted: false, preload: 'auto' }, o);
    }
    hasAttribute(k) {
      return k in this.attrs;
    }
    querySelector(sel) {
      return sel === 'source' && this.sources ? {} : null;
    }
    getRootNode() {
      return this._root || doc;
    }
    load() {
      loads.push(this);
    }
    play() {
      plays.push(this);
      return Promise.resolve();
    }
  }
  function XMLHttpRequest() {}
  XMLHttpRequest.prototype = { open() {}, send() {} };
  const window = { HTMLMediaElement, name: '', open() {}, addEventListener() {}, postMessage() {} };
  vm.runInNewContext(src, { window, location: { hostname: 'pro.x.com', href: 'https://pro.x.com/', origin: 'https://pro.x.com' }, document: doc, XMLHttpRequest, URL, console, setTimeout });
  return { loads, plays, HTMLMediaElement };
}

test('load() on a video with nothing to load is skipped, and no other', () => {
  const { loads, HTMLMediaElement } = page(false);
  new HTMLMediaElement().load();
  new HTMLMediaElement({ networkState: 3 }).load(); // after pause()
  eq(loads.length, 0);
  const real = [{ attrs: { src: 'https://video.twimg.com/a.mp4' } }, { srcObject: {} }, { sources: 1 }, { networkState: 1 }, { networkState: 3, currentSrc: 'blob:x' }].map((o) => new HTMLMediaElement(o));
  for (const v of real) v.load();
  eq(loads.length, 5);
  ok(real.every((v, i) => loads[i] === v), 'each on its own element');
});

test('muted X Pro videos do not start playing or reload detached while covered', () => {
  const { loads, plays, HTMLMediaElement } = page(true);
  const hiddenMuted = new HTMLMediaElement({ muted: true, attrs: { src: 'https://video.twimg.com/a.mp4' } });
  hiddenMuted.play();
  eq(plays.length, 0, 'muted X Pro play blocked');
  eq(hiddenMuted.preload, 'none', 'preload disabled');
  const detachedMuted = new HTMLMediaElement({ muted: true, isConnected: false, attrs: { src: 'https://video.twimg.com/a.mp4' } });
  detachedMuted.load();
  eq(loads.length, 0, 'detached muted load skipped while covered');
  const unmuted = new HTMLMediaElement({ muted: false, attrs: { src: 'https://video.twimg.com/a.mp4' } });
  unmuted.play();
  eq(plays.length, 1, 'unmuted audio/video still plays');
  const inShadow = new HTMLMediaElement({ muted: true, _root: { shadow: true }, attrs: { src: 'https://video.twimg.com/a.mp4' } });
  inShadow.play();
  eq(plays.length, 2, 'Sweeter shadow DOM video still plays');
});
