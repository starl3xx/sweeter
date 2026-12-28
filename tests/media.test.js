// A post's photos, videos, and GIFs: how many it takes, Fit All, “Made with
// AI” read from the files, and what X Pro's media editor is asked to do.
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const S = globalThis.Sweeter;

const cat = (...p) => Buffer.concat(p.map((x) => (typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x))));
const u32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const box = (type, ...body) => {
  const b = cat(...body);
  return cat(u32(b.length + 8), type, b);
};
const store = (source, agent) => box('jumb', box('jumd', 'c2pa', Array(13).fill(0), 'c2pa\0'), box('cbor', 'softwareAgent\xa1dnamek' + agent, 'qdigitalSourceTypexThttp://cv.iptc.org/newscodes/digitalsourcetype/' + source + 'x'));
const png = (m) => cat([0x89], 'PNG\r\n\x1a\n', Array(25).fill(7), u32(m.length), 'caBX', m, u32(0), 'IEND');
// Over several pieces, as a long one is, each repeating the box's header.
const jpeg = (m, cut) => {
  const segs = [];
  for (let i = 8, n = 1; i < m.length; i += cut, n++) {
    const d = cat('JP', [0, 7], u32(n), m.subarray(0, 8), m.subarray(i, i + cut));
    segs.push(cat([0xff, 0xeb, (d.length + 2) >> 8, (d.length + 2) & 255], d));
  }
  return cat([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1], ...segs, [0xff, 0xda, 0, 2, 9, 9]);
};
const bytes = (b) => new Uint8Array(b);

test('a file that says it was made with AI is known by its Content Credentials, as X’s composer reads them', () => {
  const ai = store('trainedAlgorithmicMedia', 'Image Maker');
  ok(S.aiMark(bytes(png(ai))), 'PNG');
  // Cut anywhere, also in the middle of the words looked for.
  for (const cut of [17, 40, 61, 1000]) ok(S.aiMark(bytes(jpeg(ai, cut))), 'JPEG in pieces of ' + cut);
  ok(S.aiMark(bytes(cat(box('ftyp', 'mp42'), box('uuid', Array(37).fill(1), ai), box('mdat', 'x')))), 'MP4');
  ok(S.aiMark(bytes(png(store('compositeWithTrainedAlgorithmicMedia', 'x')))), 'partly made with AI');
  // A camera's, a tool X lets by, and a file without one.
  ok(!S.aiMark(bytes(png(store('digitalCapture', 'Some Camera')))), 'a camera');
  ok(!S.aiMark(bytes(png(store('trainedAlgorithmicMedia', 'Adobe Firefly 3')))), 'let by');
  ok(!S.aiMark(bytes(cat([0x89], 'PNG digitalsourcetype/trainedAlgorithmicMedia jumdc2pa'))), 'the words alone');
  ok(!S.aiMark(new Uint8Array(0)) && !S.aiMark(bytes([0xff, 0xd8, 0xff])), 'nothing to read');
  // The Mac window reads them by the same rule.
  const swift = read('safari/Sweeter/Sweeter/AIMark.swift');
  const js = read('extension/src/lib/aimark.js');
  const kinds = /digitalsourcetype\\\/\(\?:([^)]+)\)/.exec(js)[1].split('|');
  eq(/sources = \[([^\]]+)\]/.exec(swift)[1].match(/\w+/g), kinds);
  eq(/letBy = \[([^\]]+)\]/.exec(swift)[1].match(/[^",]*[a-z]/g).map((x) => x.trim()), /softwareAgent.*?\(\?:([^)]+)\)/.exec(js)[1].toLowerCase().split('|'));
});

test('“Made with AI”: as the person chose, or else as the media say', () => {
  const T = S.text;
  const at = (m, ai) => T.marksFor(m, { media: true, photo: true, ai });
  eq(at(null, true), { ai: true, paid: false, warn: [], tags: [] }, 'nothing chosen');
  eq(at(null, false), null);
  eq(at({ aiOff: true }, true), null, 'turned off');
  eq(at({ ai: true }, false).ai, true, 'turned on by hand');
  eq(at({ paid: true, aiOff: true }, true), { ai: false, paid: true, warn: [], tags: [] });
  // Kept in a draft only when set, and never beside “on”.
  eq(T.marksOf({ aiOff: true }), { ai: false, paid: false, warn: [], tags: [], aiOff: true });
  eq('aiOff' in T.marksOf({ ai: true, aiOff: true }), false);
});

const app = read('extension/src/ui/app.js');
const cutOut = (src, name, indent) => new RegExp('\\n' + indent + '(?:async )?function ' + name + '\\([\\s\\S]*?\\n' + indent + '\\}\\n').exec(src)[0].replace(/\basync /g, '').replace(/\bawait /g, '');

test('a post takes up to 20 photos, or 4 with a video or a GIF among them', () => {
  const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime'];
  const check = new Function('compose', 'ACCEPT', 'Sweeter', 'MEDIA_MOST', cutOut(app, 'mediaCheck', '    ') + 'return mediaCheck;')({ kind: 'new' }, ACCEPT, S, 'most');
  const n = (count, type) => Array.from({ length: count }, () => ({ type }));
  const took = (have, more) => check(have, more).take.length;
  eq([took([], n(20, 'image/jpeg')), took([], n(21, 'image/jpeg')), took(n(19, 'image/png'), n(1, 'image/webp')), took(n(20, 'image/png'), n(1, 'image/png'))], [20, 0, 1, 0]);
  eq([took([], n(4, 'video/mp4')), took(n(3, 'image/jpeg'), n(1, 'video/mp4')), took(n(4, 'image/jpeg'), n(1, 'video/mp4')), took(n(5, 'image/jpeg'), n(1, 'image/gif')), took(n(4, 'image/gif'), n(1, 'image/jpeg'))], [4, 1, 0, 0, 0]);
  eq(check(n(4, 'image/jpeg'), n(1, 'video/mp4')).msg, 'most');
  eq(took([], n(1, 'image/heic')), 0);
  eq(S.text.mediaWords(['image/jpeg', 'photo', 'video/mp4', 'image/gif', 'animated_gif']), '2 photos, 1 video, 2 GIFs');
  eq(S.text.mediaWords(['image/png']), '1 photo');
});

test('Fit All leaves no photo cut, up to 20, and leaves videos and GIFs alone', () => {
  const after = (list, all) => S.carousel(list.map((a, i) => (all[i] == null ? a : all[i]))).cuts;
  for (const list of [[1.9, 2.5], [3, 0.5, 2], [1.3, 1.4, 0.7, 2.2], Array.from({ length: 20 }, (_, i) => [1.9, 2.5, 0.7, 1.4, 3, 1][i % 6])]) {
    const { all } = S.photoRow(list, 20);
    ok(all && all.length === list.length, 'offered for ' + list);
    ok(after(list, all).every((c) => c < 0.05), 'none cut: ' + list);
    all.forEach((a, i) => ok(a == null || (a < list[i] && after(list, all)[i] < 0.002), 'fitted whole: ' + list[i]));
  }
  // One alone has its own Fit; a shape not known yet moves the rest.
  eq([S.photoRow([2.5, 0.6], 4).all, S.photoRow([0.6, 0.7, 0.6], 4).all, S.photoRow([2.5], 4).all, S.photoRow([2.5, null, 2], 4).all], [null, null, null, null]);
  const mixed = S.photoRow([2.5, 2.5, 2], 4, (i) => i !== 1);
  eq([mixed.fits[1], mixed.splits[1], mixed.all[1]], [null, null, null]);
  ok(mixed.all[0] && mixed.all[2]);
});

const xpro = read('extension/src/content/xpro.js');
const V = (name, srt) => ({ type: 'video/mp4', name, __srt: srt });
const P = (alt) => ({ type: 'image/jpeg', name: 'p.jpg', __alt: alt });
class File {
  constructor(name) {
    this.name = name;
  }
}

test('descriptions go to the images, in order, past any video', () => {
  const isVideo = /const isVideo = .*;/.exec(xpro)[0];
  const altsOf = new Function(isVideo + /const altsOf = .*;/.exec(xpro)[0] + 'return altsOf;')();
  eq(altsOf([P('one'), V('v'), { type: 'image/gif', __alt: 'two' }, P()]), ['one', 'two', '']);
});

// X Pro's media editor as it steps through a post's videos (seen 2026-12-28).
function editor(names) {
  const x = { at: 0, got: {}, left: null, moved: 0 };
  const input = () => (x.got[x.at] ? null : { set files(f) { this.f = f; }, dispatchEvent() { x.got[x.at] = this.f[0].name; } });
  x.scr = {
    querySelectorAll: () => [{ children: [], textContent: names[x.at] + ': Upload caption file (.srt)' }],
    querySelector: (q) => (/file/.test(q) ? input() : { disabled: x.at >= names.length - 1, click() { x.at++; } }),
  };
  return x;
}
const captions = (videos, ed) => new Function('File', 'DataTransfer', 'Event', 'openMediaEditor', 'waitFor', 'wait', 'norm', 'isOff', cutOut(xpro, 'videoNames', '  ') + cutOut(xpro, 'setCaptions', '  ') + 'return setCaptions;')(
  File,
  class { constructor() { this.files = []; this.items = { add: (f) => this.files.push(f) }; } },
  class {},
  (tab, reason, video) => (ok(video), { ok: true, scr: () => ed.scr, leave: (done) => ((ed.left = done ? 'done' : 'back'), true) }),
  (f) => f(),
  () => {},
  (t) => t,
  (b) => b.disabled,
)(videos);

test('each video gets its own captions, and the editor is left by its back button', () => {
  let ed = editor(['a.mp4']);
  eq([captions([V('a.mp4', new File('a.srt'))], ed), ed.got, ed.left], [{ ok: true }, { 0: 'a.srt' }, 'back']);
  // Done would trim a later one to the first one's length.
  ed = editor(['a.mp4', 'b.mp4', 'c.mp4']);
  eq([captions([V('a.mp4'), V('b.mp4', new File('b.srt')), V('c.mp4', new File('c.srt'))], ed), ed.got, ed.left], [{ ok: true }, { 1: 'b.srt', 2: 'c.srt' }, 'back']);
  eq(captions([V('a.mp4'), V('b.mp4')], null), { ok: true });
  // An editor that stays on the first one gets no second file.
  ed = editor(['a.mp4', 'a2.mp4']);
  ed.scr.querySelector = (q) => (/file/.test(q) ? { dispatchEvent() { ed.got.wrong = true; } } : { click() {} });
  eq([captions([V('a.mp4'), V('b.mp4', new File('b.srt'))], ed).reason, ed.got], ['nocaptions', {}]);
  // Nor when its name holds the next one's, or is the same (they are numbered).
  for (const [shown, second] of [['my-a.mp4', 'a.mp4'], ['1-a.mp4', 'my-a.mp4']]) {
    ed = editor([shown, shown]);
    eq([captions([V('my-a.mp4'), V(second, new File('b.srt'))], ed).reason, ed.got], ['nocaptions', {}]);
  }
  ed = editor(['1-a.mp4', '2-a.mp4']);
  eq([captions([V('a.mp4'), V('a.mp4', new File('b.srt'))], ed).ok, ed.got], [true, { 1: 'b.srt' }]);
});

test('a content warning goes on the images and on one video, never on two', () => {
  const isVideo = (f) => /^video/.test(f.type);
  const run = (files) => {
    const on = [];
    const r = new Function('isVideo', 'warnOn', cutOut(xpro, 'setWarnings', '  ') + 'return setWarnings;')(isVideo, (n, w, video) => (n && on.push([n, video]), { ok: true }))(files, ['other']);
    return [r.ok, on];
  };
  eq(run([P(), P(), V('a')]), [true, [[2, false], [1, true]]]);
  eq(run([V('a')]), [true, [[1, true]]]);
  eq(run([V('a'), V('b')]), [false, []]);
});

test('X Pro taking only some of the files stops the post', () => {
  const run = (took, ready, item) => new Function('Sweeter', 'composerRoot', 'DataTransfer', 'Event', 'mediaCount', 'postEnabled', 'holds', 'waitFor', 'item', 'let given;' + /const isVideo = .*;/.exec(xpro)[0] + cutOut(xpro, 'videoNames', '  ') + cutOut(xpro, 'attach', '  ') + 'return attach;')(
    S,
    () => ({ querySelector: () => ({ dispatchEvent() {} }) }),
    class { constructor() { this.items = { add() {} }; } },
    class {},
    () => took,
    () => ready,
    (f) => f(),
    (f) => f(),
    item,
  )([P(), P(), V('a')]);
  for (const item of [0, 1]) eq([run(3, true, item).ok, run(3, false, item).reason, run(0, true, item).reason], [true, 'upload', 'mediacount']);
});

// X Pro's media editor: a tab pressed in the videos' one is a step of its own.
function screens(video) {
  const x = { steps: ['composer', 'Captions'], pressed: [] };
  const at = () => x.steps[x.steps.length - 1];
  const go = (what) => ({ click() { x.pressed.push(what); if (what === 'tab') { if (video) x.steps.push('Content warning'); } else x.steps.pop(); } });
  const scr = { querySelector: () => go('back') };
  x.open = (tab) => new Function('waitFor', 'composerRoot', 'document', 'screenOf', 'wait', 'doneIn', 'isOff', 'leaveScreen', cutOut(xpro, 'openMediaEditor', '  ') + 'return openMediaEditor;')(
    (f) => f(),
    () => ({ querySelector: () => ({ click() {} }) }),
    { querySelectorAll: () => (at() === 'composer' ? [] : [go('tab')]), querySelector: () => null, createElement: () => null },
    () => scr,
    () => {},
    () => go('done'),
    (b) => !b,
    (s, done) => (go(done ? 'done' : 'back').click(), at() === 'composer'),
  )(tab, 'no', video);
  x.here = () => at() === 'Content warning';
  return x;
}
test('the media editor is left for good, whichever tab was used', () => {
  const run = (video, tab, done) => {
    const x = screens(video);
    const left = x.open(tab).leave(done, x.here);
    return [left, x.steps, x.pressed];
  };
  eq(run(true, 'Captions', false), [true, ['composer'], ['back']]);
  eq(run(true, 'Content warning', true), [true, ['composer'], ['tab', 'done', 'back']]);
  eq(run(false, 'Content warning', true), [true, ['composer'], ['tab', 'done']]);
});

test('labels are set where they are missing, and a left-over paid one goes', () => {
  const run = (shown, m, fresh, files, marked) => {
    let set = null;
    new Function('isVideo', 'waitFor', 'labelShown', 'switchLabels', 'markAi', cutOut(xpro, 'setLabels', '  ') + 'return setLabels;')((f) => /^video/.test(f.type), (f) => f(), (n) => shown.includes(n), (s) => (set = s), (video) => marked === video)(m, files || [], fresh);
    return set;
  };
  const AI = 'Made with AI';
  const PAID = 'Paid partnership';
  eq(run([], { ai: true, paid: true }, true), [[AI, true], [PAID, true]]);
  eq(run([AI, PAID], { ai: true, paid: true }, true), []);
  // With media, the AI label is set in X Pro's media editor: the videos' one
  // when the post has only videos. If that fails, by its switch.
  eq(run([], { ai: true }, true, [P(), V('a')], false), []);
  eq(run([], { ai: true }, true, [V('a')], true), []);
  eq(run([], { ai: true }, true, [P()], 'no'), [[AI, true]]);
  // X Pro's own AI label stays; an edited post keeps its paid one.
  eq(run([AI, PAID], {}, true), [[PAID, false]]);
  eq(run([AI, PAID], {}, false), []);
});

test('a label counts only when it is the post\'s own', () => {
  const leaf = (inEditor, inQuote) => ({ closest: () => inEditor, contains: () => false, querySelector: () => inQuote, parentElement: null });
  const run = (e) => new Function('composerRoot', 'leaves', 'editor', cutOut(xpro, 'labelShown', '  ') + 'return labelShown;')(() => ({}), () => (e ? [e] : []), () => null)('Made with AI');
  eq([run(leaf(false, false)), run(leaf(true, false)), run(leaf(false, true)), run(null)], [true, false, false, false]);
});

test('what Sweeter put in X Pro is taken out again, labels too', () => {
  const run = (given, dialog) => {
    const log = [];
    let left = 2;
    const box = { querySelector: () => (left ? { click() { left--; log.push('media'); } } : null) };
    new Function('editor', 'screenOf', 'document', 'waitFor', 'LABELS', 'labelShown', 'switchLabels', 'let given = ' + given + ';' + cutOut(xpro, 'takeBack', '  ') + 'return takeBack;')(() => ({ closest: () => box }), () => (dialog ? box : null), box, () => {}, ['a', 'b'], (n) => n === 'b', (s) => log.push(s))();
    return log;
  };
  eq(run(true), ['media', 'media', [['b', false]]]);
  eq(run(true, true), ['media', 'media']);
  eq(run(false), []);
});
