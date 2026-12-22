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

test('smaller images show more posts in the drawing of the image size', () => {
  const posts = (size, mode) => (S.sizeArt(size, mode).match(/width="16"/g) || []).length;
  for (const mode of ['full', 'cropped']) {
    ok(posts(0.3, mode) > posts(0.6, mode) && posts(0.6, mode) >= posts(1, mode), mode);
    // Nothing reaches past the picture.
    for (const size of [0.3, 0.45, 0.8, 1]) for (const m of S.sizeArt(size, mode).matchAll(/x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) ok(+m[1] + +m[3] <= 220.02 && +m[2] + +m[4] <= 150.02, mode + ' ' + size + ' ' + m[0]);
  }
});
