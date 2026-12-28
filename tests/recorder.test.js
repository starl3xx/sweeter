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
  function XMLHttpRequest() {
    this._listeners = {};
  }
  XMLHttpRequest.prototype = {
    open() {},
    send() {},
    addEventListener(ev, fn) {
      (this._listeners[ev] || (this._listeners[ev] = [])).push(fn);
    },
    _fire(ev) {
      for (const fn of this._listeners[ev] || []) fn.call(this);
    },
  };
  const posted = [];
  const window = {
    HTMLMediaElement,
    name: '',
    open() {},
    addEventListener() {},
    postMessage(msg, origin) {
      posted.push({ msg, origin });
    },
  };
  vm.runInNewContext(src, { window, location: { hostname: 'pro.x.com', href: 'https://pro.x.com/', origin: 'https://pro.x.com' }, document: doc, XMLHttpRequest, URL, console, setTimeout });
  return { loads, plays, posted, HTMLMediaElement, XMLHttpRequest };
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

test('responseType json strips noise for Sweeter without mutating live XHR response', () => {
  const { posted, XMLHttpRequest } = page(true);
  const live = {
    data: {
      home: {
        home_timeline_urt: {
          instructions: [
            {
              entries: [
                { entryId: 'ad-1', content: { itemContent: { promotedMetadata: { impressionId: 'x' } }, clientEventInfo: { component: 'ad' } } },
                { entryId: 'tweet-1', content: { itemContent: { tweet_results: { result: { rest_id: '1' } } }, clientEventInfo: { component: 'tweet' } } },
              ],
            },
          ],
        },
      },
    },
  };
  const xhr = new XMLHttpRequest();
  xhr.responseType = 'json';
  xhr.status = 200;
  xhr.response = live;
  xhr.open('GET', 'https://pro.x.com/i/api/graphql/abc123/HomeTimeline?variables=%7B%7D');
  xhr.send();
  xhr._fire('load');
  eq(posted.length, 1, 'message posted');
  eq(posted[0].origin, 'https://pro.x.com', 'scoped to location.origin');
  const sentEntries = posted[0].msg.body.data.home.home_timeline_urt.instructions[0].entries;
  eq(sentEntries.length, 1, 'promoted entry stripped in posted message');
  eq(sentEntries[0].entryId, 'tweet-1');
  eq(sentEntries[0].content.clientEventInfo, undefined, 'clientEventInfo stripped in posted message');
  const liveEntries = live.data.home.home_timeline_urt.instructions[0].entries;
  eq(liveEntries.length, 2, 'live XHR response entries untouched');
  eq(liveEntries[1].content.clientEventInfo.component, 'tweet', 'live XHR response clientEventInfo untouched');
});

test('a request is numbered with the time it was sent, never the same twice', () => {
  const { posted, XMLHttpRequest } = page(true);
  const from = Date.now();
  const ask = () => {
    const xhr = new XMLHttpRequest();
    Object.assign(xhr, { responseType: 'json', status: 200, response: { data: {} } });
    xhr.open('GET', 'https://pro.x.com/i/api/graphql/abc123/BookmarkFoldersSlice?variables=' + encodeURIComponent('{"tweet_id":"7"}'));
    xhr.send();
    return xhr;
  };
  const [a, b] = [ask(), ask()];
  b._fire('load');
  a._fire('load');
  const [second, first] = posted.map((p) => p.msg);
  ok(first.seq >= from && first.seq <= Date.now() + 1 && second.seq > first.seq, 'by sending, not by answer');
  eq(first.vars, { tweet_id: '7' });
});
