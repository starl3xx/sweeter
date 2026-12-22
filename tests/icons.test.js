// The compose window's icons (icons.js) and the Mac app's copies of them.
const fs = require('fs');
const path = require('path');
require('../extension/src/ui/icons.js');
const S = globalThis.Sweeter;
const SETS = path.join(__dirname, '../safari/Sweeter/Sweeter/Assets.xcassets/Compose');

test('compose icons: the Mac app has the same drawings (scripts/compose-icons.mjs)', () => {
  const names = Object.keys(S.COMPOSE_ICONS);
  eq(fs.readdirSync(SETS).filter((f) => f.endsWith('.imageset')).sort(), names.map((n) => 'compose-' + n + '.imageset').sort());
  for (const n of names) {
    const svg = fs.readFileSync(path.join(SETS, 'compose-' + n + '.imageset', 'compose-' + n + '.svg'), 'utf8');
    ok(svg.includes('>' + S.COMPOSE_ICONS[n].replaceAll('currentColor', '#000') + '</svg>'), n + ' differs: run node scripts/compose-icons.mjs');
  }
});

test('compose icons: every tool in both windows has one', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const used = Array.from(read('extension/src/ui/app.js').matchAll(/composeIcon\('(\w+)'\)/g), (m) => m[1]);
  eq(used, ['media', 'gif', 'emoji', 'bold', 'italic', 'poll', 'schedule']);
  for (const n of used) ok(/<(path|text|rect|circle)/.test(S.composeIcon(n)), n);
  const mac = Array.from(read('safari/Sweeter/Sweeter/ComposeWindow.swift').matchAll(/\.drawing\("(\w+)"\)/g), (m) => m[1]);
  eq(mac.sort(), Object.keys(S.COMPOSE_ICONS).sort());
});
