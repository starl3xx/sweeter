// The loading screen's bird (scripts/bird.sh, scripts/loader.sh): one strip
// of square frames, which the page steps through by a count written in CSS.
const fs = require('fs');
const path = require('path');
require('../extension/src/ui/loader.js');
const S = globalThis.Sweeter;
const UI = path.join(__dirname, '../extension/src/ui');

// A WebP's canvas size, from its VP8X header (the strip has alpha, so it has one).
function size(buf) {
  eq(buf.toString('latin1', 0, 4) + buf.toString('latin1', 8, 16), 'RIFFWEBPVP8X');
  return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
}

test('loader: the page and the Mac app show the same strip', () => {
  const file = fs.readFileSync(path.join(UI, 'loader.webp'));
  ok(S.LOADER.startsWith('data:image/webp;base64,'));
  ok(Buffer.from(S.LOADER.slice(23), 'base64').equals(file));
});

test('loader: .boot-bird steps through every frame of the strip', () => {
  const { w, h } = size(fs.readFileSync(path.join(UI, 'loader.webp')));
  eq(w % h, 0);
  const frames = w / h;
  const css = fs.readFileSync(path.join(UI, 'styles.js'), 'utf8');
  const bird = /\.boot-bird\{width:(\d+)px;height:(\d+)px/.exec(css);
  const strip = /\.boot-bird i\{display:block;width:(\d+)px;height:(\d+)px;background:0 0\/(\d+)px (\d+)px no-repeat;[^}]*steps\((\d+)\)/.exec(css);
  const slide = /@keyframes sweeter-flap\{to\{transform:translateX\(-(\d+)px\)\}\}/.exec(css);
  ok(bird && strip && slide);
  const cell = Number(bird[1]);
  eq(Number(bird[2]), cell);
  eq(strip.slice(1).map(Number), [cell * frames, cell, cell * frames, cell, frames]);
  eq(Number(slide[1]), cell * frames);
  // Drawn at 2x the size it shows at.
  eq(h, cell * 2);
});
