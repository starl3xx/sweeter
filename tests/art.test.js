// The drawings in Settings (ui/art.js), and what the settings rows ask of them.
const fs = require('fs');
const path = require('path');
const S = globalThis.Sweeter;
const app = fs.readFileSync(path.join(__dirname, '../extension/src/ui/app.js'), 'utf8');
// [key, [values]] of each row drawn as cards.
const rows = [...app.matchAll(/\{ k: 'tiles', key: '(\w+)', label: '[^']*', opts: (\[\[.*?\]\])[,. ]/g)].map((m) => [m[1], [...m[2].matchAll(/\['([^']+)'/g)].map((x) => x[1])]);
const theme = ['theme', ['classic', ...Object.keys(S.PALETTES)]];
const all = rows.filter((r) => r[0] !== 'theme').concat([theme]);

test('every choice shown as a card has its own drawing', () => {
  eq(all.map((r) => r[0]).sort(), ['cards', 'density', 'fit', 'media', 'skin', 'theme']);
  for (const [key, values] of all) {
    const made = values.map((v) => S.art(key, v));
    ok(made.every((x) => x.startsWith('<svg') && x.endsWith('</svg>')), key + ' misses one');
    eq(new Set(made).size, made.length, key + ' has two alike');
    // One ink follows the theme; the rest bring colors.
    ok(made.every((x) => x.includes('currentColor') !== S.ART_COLOR.has(key)), key + ' ink');
  }
  eq(S.art('media', 'nothing'), '');
  eq(S.art('nothing', 'x'), '');
});

test('the drawings of photos show a video too, at every size, and inside the picture', () => {
  const video = (svg) => [...svg.matchAll(/<path fill-rule="evenodd"[^>]*zM([\d.]+) ([\d.]+)v([\d.]+)L([\d.]+) /g)];
  for (const v of ['full', 'cropped']) {
    eq(video(S.art('media', v)).length, 1, v);
    for (let size = 0.3; size < 1.01; size += 0.05) {
      const at = video(S.sizeArt(size, v));
      ok(at.length > 0, v + ' has no video at ' + size.toFixed(2));
      for (const m of at) ok(+m[4] < 220 && +m[2] + +m[3] < 150, v + ' ' + size.toFixed(2) + ' ' + m[0]);
    }
  }
});

test('the media settings name videos as well as photos', () => {
  for (const key of ['media', 'mediaSize']) ok(/video/i.test(new RegExp("key: '" + key + "', label: '([^']*)'").exec(app)[1]), key);
});

test('a play button is laid out by its video, not by its icon', () => {
  const css = fs.readFileSync(path.join(__dirname, '../extension/src/ui/styles.js'), 'utf8');
  ok(/\.media \.play\{[^}]*grid-template:100%\/100%/.test(css));
});

test('smaller photos show more posts in the drawing of their size', () => {
  const posts = (size, mode) => (S.sizeArt(size, mode).match(/width="16"/g) || []).length;
  for (const mode of ['full', 'cropped']) {
    ok(posts(0.3, mode) > posts(0.6, mode) && posts(0.6, mode) >= posts(1, mode), mode);
    // Nothing reaches past the picture.
    for (const size of [0.3, 0.45, 0.8, 1]) for (const m of S.sizeArt(size, mode).matchAll(/x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) ok(+m[1] + +m[3] <= 220.02 && +m[2] + +m[4] <= 150.02, mode + ' ' + size + ' ' + m[0]);
  }
});
