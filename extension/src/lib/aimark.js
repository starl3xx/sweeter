// Whether a photo or video says it was made with AI: its Content Credentials
// (a C2PA manifest), which X's own composer reads from every file it is given
// to put “Made with AI” on the post. Read so that Sweeter can say so before
// the post goes, and so that a photo Sweeter changed (Fit, Split, Crop), which
// loses the manifest, keeps the label. Nothing is taken out of a file.
//
// Only looked for, not checked: X also wants the signature to be whole. The
// formats' containers are as read in Post Preview for X (MIT; its license is
// in carousel.js).
(function (root) {
  'use strict';
  const Sweeter = root.Sweeter || (root.Sweeter = {});

  // X's rule (its composer, _runC2paDetectionForMedia, read 2026-12-28): one
  // of these sources, unless a tool X lets by made it.
  const SOURCE = /digitalsourcetype\/(?:algorithmicMedia|compositeSynthetic|compositeWithTrainedAlgorithmicMedia|trainedAlgorithmicMedia)/;
  const LET_BY = /softwareAgent[\s\S]{0,120}?(?:Adobe Photoshop|Adobe Firefly|Canva AI)/i;
  const VIDEO_MOST = 0x9600000; // 150 MB: X looks at no larger video
  const VIDEO_HEAD = 0x1000000; // a video has its manifest near its start
  const STORE = [0x6a, 0x75, 0x6d, 0x64, 0x63, 0x32, 0x70, 0x61]; // jumdc2pa

  const u32 = (b, at) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;

  // A JPEG holds it in pieces (APP11), each with a header of its own: joined.
  function jpegBoxes(b) {
    const parts = [];
    for (let at = 2; at + 4 <= b.length && b[at] === 0xff; ) {
      const mark = b[at + 1];
      if (mark === 0xff) {
        at++;
        continue;
      }
      if (mark === 0xda || mark === 0xd9) break;
      const end = at + 2 + ((b[at + 2] << 8) | b[at + 3]);
      if (mark === 0xeb && b[at + 4] === 0x4a && b[at + 5] === 0x50) {
        // 'JP', its number (2), its place (4), then the box's size and type,
        // which every piece repeats: kept in the first.
        parts.push(b.subarray(at + (u32(b, at + 8) === 1 ? 12 : 20), end));
      }
      at = Math.max(end, at + 4);
    }
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let n = 0;
    for (const p of parts) {
      out.set(p, n);
      n += p.length;
    }
    return out;
  }

  // The manifest's own bytes, or null: a box (its size, 'jumb') whose first
  // box describes it as C2PA's.
  function manifest(b) {
    for (let at = b.indexOf(STORE[0]); at >= 0; at = b.indexOf(STORE[0], at + 1)) {
      if (at < 12 || STORE.some((x, i) => b[at + i] !== x)) continue;
      if (u32(b, at - 8) !== 0x6a756d62) continue;
      return b.subarray(at - 12, at - 12 + u32(b, at - 12));
    }
    return null;
  }

  // b: a file's bytes (a video's first ones).
  function aiMark(b) {
    const m = manifest(b[0] === 0xff && b[1] === 0xd8 ? jpegBoxes(b) : b);
    if (!m) return false;
    const s = new TextDecoder('latin1').decode(m);
    return SOURCE.test(s) && !LET_BY.test(s);
  }
  async function aiMarkOf(file) {
    const video = /^video\//.test(file.type);
    if (video && file.size > VIDEO_MOST) return false;
    try {
      return aiMark(new Uint8Array(await (video ? file.slice(0, VIDEO_HEAD) : file).arrayBuffer()));
    } catch (e) {
      return false;
    }
  }

  Sweeter.aiMark = aiMark;
  Sweeter.aiMarkOf = aiMarkOf;
})(typeof globalThis !== 'undefined' ? globalThis : this);
