// The page script (page/recorder.js), run against a stand-in for X Pro's page.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../extension/src/page/recorder.js'), 'utf8');

function page() {
  const loads = [];
  class HTMLMediaElement {
    constructor(o) {
      Object.assign(this, { networkState: 0, currentSrc: '', srcObject: null, attrs: {}, sources: 0 }, o);
    }
    hasAttribute(k) {
      return k in this.attrs;
    }
    querySelector(sel) {
      return sel === 'source' && this.sources ? {} : null;
    }
    load() {
      loads.push(this);
    }
  }
  function XMLHttpRequest() {}
  XMLHttpRequest.prototype = { open() {}, send() {} };
  const window = { HTMLMediaElement, name: '', open() {}, addEventListener() {}, postMessage() {} };
  vm.runInNewContext(src, { window, location: { hostname: 'pro.x.com', href: 'https://pro.x.com/', origin: 'https://pro.x.com' }, document: {}, XMLHttpRequest, URL, console, setTimeout });
  return { loads, HTMLMediaElement };
}

test('load() on a video with nothing to load is skipped, and no other', () => {
  const { loads, HTMLMediaElement } = page();
  new HTMLMediaElement().load();
  new HTMLMediaElement({ networkState: 3 }).load(); // after pause()
  eq(loads.length, 0);
  const real = [{ attrs: { src: 'https://video.twimg.com/a.mp4' } }, { srcObject: {} }, { sources: 1 }, { networkState: 1 }, { networkState: 3, currentSrc: 'blob:x' }].map((o) => new HTMLMediaElement(o));
  for (const v of real) v.load();
  eq(loads.length, 5);
  ok(real.every((v, i) => loads[i] === v), 'each on its own element');
});
