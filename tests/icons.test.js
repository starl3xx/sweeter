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

test('lazy UI assets: core symbols + picker symbols + emoji-data.json stay in sync', () => {
  require('../extension/src/ui/symbols.js');
  const core = S.SYMBOLS || {};
  const picker = JSON.parse(fs.readFileSync(path.join(__dirname, '../extension/src/ui/symbols-picker.json'), 'utf8'));
  const emoji = JSON.parse(fs.readFileSync(path.join(__dirname, '../extension/src/ui/emoji-data.json'), 'utf8'));
  for (const name of S.MASK_ICONS) ok(typeof core[name] === 'string' && core[name].length > 0, 'core has mask icon ' + name);
  for (const name of Object.keys(picker)) ok(!(name in core), 'no duplicate between core and picker: ' + name);
  const all = Object.assign({}, core, picker);
  const appSrc = fs.readFileSync(path.join(__dirname, '../extension/src/ui/app.js'), 'utf8');
  const a = appSrc.indexOf('const COL_ICON_GROUPS = [');
  const b = appSrc.indexOf('];', a);
  const groupNames = Array.from(appSrc.slice(a, b).matchAll(/\['([A-Za-z0-9_]+)',\s*'[^']+',\s*'[^']*'\]/g), (m) => m[1]);
  ok(groupNames.length > 100, 'parsed COL_ICON_GROUPS');
  for (const name of groupNames) ok(typeof all[name] === 'string' && all[name].length > 0, 'COL_ICON_GROUPS icon exists: ' + name);
  ok(Array.isArray(emoji.g) && emoji.g.length >= 8, 'emoji-data.json has Unicode groups');
});
