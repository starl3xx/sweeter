// Are Sweeter's public pages current? The README, the privacy policy, the
// GitHub page, and https://starl3xx.fun/sweeter are read against the facts in
// the app's own source: the macOS it needs, its themes and their colors, its
// settings, keys, and Shortcuts actions, and the servers it contacts.
//
//   node scripts/public.js              the pages now, against the latest
//                                       release (the README: against this source)
//   node scripts/public.js --release    before a release: the pages against
//                                       this source (scripts/release.sh)
//   node scripts/public.js --reviewed   the words of the README and the website
//                                       are right for this source: record that
//   node scripts/public.js --pictures   the README picture and the website's
//                                       stills are new (scripts/shots.sh does this)
//   node scripts/public.js --settings   the pictures of Settings are new
//                                       (scripts/settings-shots.sh does this)
//
// It exits 1 when something is out of date, and 2 when it could not look.
// design/public.json holds what was last reviewed: the facts the words were
// read against, the version the pictures show, and the Settings drawn in its own. .github/workflows/public.yml
// runs this each day and keeps one issue. tests/public.test.js runs the part
// that needs no network, so a change that makes the README wrong fails there.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { isOlder: older } = require('./triage.js');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const REPO = 'starl3xx/sweeter';
const SITE = 'https://starl3xx.fun/sweeter';
const RECORD = 'design/public.json';
const PICTURE = 'design/sweeter-screenshot.png';
const SWIFT = 'safari/Sweeter/Sweeter/';

// What a picture of the window shows. A few changed lines are not a new look.
const LOOK = ['extension/src/ui/styles.js', 'extension/src/ui/render.js', 'extension/src/ui/icons.js', 'extension/src/ui/symbols.js', SWIFT + 'SidebarView.swift'];
const LOOK_LINES = 40;

// Things Sweeter no longer has or says. `but` is where the words are right.
const GONE = [
  { re: /Safari extension/i, but: /0\.26\.1/, why: 'the Safari extension ended with 0.26.1' },
  { re: /\b[Ii]n Safari\b(?!’)/, why: 'Sweeter no longer runs in Safari' },
  { re: /\b(?:[Ii]n|[Ff]rom) the Mac app\b|\(Mac app\)/, why: 'Sweeter is only a Mac app, so nothing is “in the Mac app” alone' },
  { re: /\bPreferences\b/, why: 'the window is called Settings' },
];
const GONE_TOPICS = ['safari-extension', 'safari', 'browser-extension'];

const disk = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });
const at = (ref) => (file) => git('show', ref + ':' + file);

// ---------- the facts, from the source ----------

const all = (text, re) => Array.from(text.matchAll(re), (m) => m[1]);
const need = (what, v) => {
  if (!v || (Array.isArray(v) && !v.length)) throw new Error('scripts/public.js can no longer read ' + what + ' from the source');
  return v;
};
const run = (code, ...names) => new Function(...names, code);

// Settings pages the Mac app draws itself, with no rows in PREF_ROWS.
const OWN_ROWS = { filters: ['Filters', 'Mutes'], keys: ['Change'] };

function facts(read) {
  const app = read('extension/src/ui/app.js');
  const css = read('extension/src/ui/styles.js');
  const swift = ['AppDelegate', 'SettingsWindow', 'Intents', 'Accounts', 'ViewController', 'LinkCard', 'ComposeWindow'].map((f) => read(SWIFT + f + '.swift'));
  const [delegate, settings, intents] = swift;

  const sandbox = {};
  run(css, 'window', 'globalThis')(sandbox, sandbox);
  const palettes = need('the themes', sandbox.Sweeter && sandbox.Sweeter.PALETTES);
  const tokens = (body) => Object.fromEntries(Array.from(body.matchAll(/--([\w-]+):\s*([^;]+);/g), (m) => [m[1], m[2].trim()]));
  const light = tokens(need('the Classic theme', /const LIGHT = `([^`]*)`/.exec(css))[1]);
  const dark = Object.assign({}, light, tokens(need('the Classic theme', /const DARK = `([^`]*)`/.exec(css))[1]));
  const themes = [{ name: 'Classic', light, dark }].concat(Object.values(palettes));

  const literal = (name, open, close) => need(name, new RegExp('\\n  const ' + name + ' = (\\' + open + '[\\s\\S]*?\\n  \\' + close + ');').exec(app))[1];
  const rows = run('return ' + literal('PREF_ROWS', '{', '}'), 'Sweeter')({ PALETTES: palettes });
  const keys = run('return ' + literal('KEY_LIST', '[', ']'))();
  // What Settings is drawn from (settingsPictures), in whole pieces, so that a
  // new part of one counts too: what the page makes of saved settings, the
  // section up to the snapshot it sends, the keys, and the drawings. This says
  // so early, and needs no Mac; scripts/settings-shots.sh --check is exact.
  const piece = (what, re) => need(what + ' for Settings', re.exec(app))[0];
  const drawn = [
    settings, read('extension/src/ui/art.js'), read('extension/src/lib/filters.js'), read('extension/src/lib/mutes.js'), JSON.stringify(themes),
    literal('DEFAULTS', '{', '}'), literal('ACCENTS', '[', ']'), literal('PREF_ROWS', '{', '}'), literal('KEY_LIST', '[', ']'),
    piece('the names of times', /\n  const DURATION_LABEL = [^\n]+/),
    piece('the saved settings', /\n    const settings = [\s\S]*?(?=\n    \/\/ -+ shell -+)/),
    piece('the snapshot', /\n    \/\/ -+ Settings \(native [\s\S]*?\n    function prefsSnapshot\(\) \{[\s\S]*?\n    \}/),
    piece('the movable keys', /\n    const REBIND = [^\n]+\n    const keyMap = [^\n]+/),
    piece('the list of keys', /\n    function keyListShown\(\) \{[\s\S]*?\n    \}/),
  ];
  const panes = need('the Settings pages', Array.from(settings.matchAll(/^\s+\("(\w+)", "([^"]+)", "[\w.0-9]+"\),$/gm), (m) => ({ id: m[1], title: m[2] })));
  const target = need('the macOS version', all(read('safari/Sweeter/Sweeter.xcodeproj/project.pbxproj'), /MACOSX_DEPLOYMENT_TARGET = ([\d.]+);/g));

  return {
    version: JSON.parse(read('extension/manifest.json')).version,
    macOS: Math.max(...target.map((v) => parseInt(v, 10))),
    themes: themes.map((t) => ({ name: t.name, light: t.light, dark: t.dark })),
    panes: panes.map((p) => ({ id: p.id, title: p.title, rows: (rows[p.id] || []).flatMap((r) => [r.label, r.text]).concat(OWN_ROWS[p.id] || []).filter(Boolean) })),
    settings: sha(drawn.join('\n').replace(/^\s*\/\/.*\n/gm, '')),
    keys,
    intents: need('the Shortcuts actions', all(intents, /struct \w+: AppIntent \{\s*static let title: LocalizedStringResource = "([^"]+)"/g)),
    commands: need('the commands', all(app, /\n\s+add\('[\w:-]+', '([^']+)'/g)),
    menus: need('the menus', all(delegate, /\bmenuItem\("([^"]+)"/g)),
    servers: need('the servers', [app, read('extension/src/lib/chain.js'), read('extension/src/ui/render.js')].concat(swift).flatMap((s) => all(s, /https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/g))).filter((s) => s !== 'example.com'),
  };
}

// The facts as short lines, for the record: a new or gone line is something
// the pages may have to say, or stop saying.
function lines(f) {
  const out = ['macOS ' + f.macOS + ' or later'];
  for (const t of f.themes) out.push('Theme: ' + t.name);
  for (const p of f.panes) for (const r of p.rows) out.push('Settings ▸ ' + p.title + ': ' + r);
  for (const [k, what] of f.keys) out.push('Key: ' + k.replace(/ {2,}/g, ' ') + ': ' + what);
  for (const c of f.commands) out.push('Command: ' + c.replace(/:\s*$/, ''));
  for (const m of f.menus) out.push('Menu: ' + m);
  for (const i of f.intents) out.push('Shortcuts action: ' + i);
  for (const s of f.servers) out.push('Server: ' + s);
  return Array.from(new Set(out)).sort();
}

// ---------- the pages ----------

const tight = (s) => s.replace(/\s+/g, '');
// Every key in the list, and those its descriptions add: 'j', '⌥⌘←', the ⌥3
// in “⌥ 1 … (⌥2 to ⌥9)”, the c 0 in “c 1 … (c 0: the last one)”. A chord
// counts whole and key by key.
function keySet(f) {
  const set = new Set();
  for (const [k, what] of f.keys) {
    for (const piece of [k].concat(k.split(/ {2,}/))) set.add(tight(piece));
    for (const more of all(what, /([⌃⌥⇧⌘]+[^\s⌃⌥⇧⌘,:;)])/g)) set.add(more);
    // 1 to 9, or the first of a row: “Group 1” is on ⌃⌘1, and 9 on ⌃⌘9.
    const from = /^([⌃⌥⇧⌘]*|[a-z])(\d)/.exec(tight(k));
    const to = /^\S* to (\d)$/.exec(k) || /\bto [⌃⌥⇧⌘]+(\d)/.exec(what) || (/\b(?:Filter|Deck|Group|Column) 1\b/.test(what) && ['', 9]);
    if (from && to) for (let n = +from[2]; n <= +to[1]; n++) set.add(from[1] + n);
    const chord = /^([a-z]) {2}\S/.exec(k);
    if (chord) {
      for (const m of what.matchAll(/(?:^|[(,] ?)([a-z]) (\S)(?=[ :,)])/g)) {
        if (m[1] === chord[1]) set.add(m[1] + m[2]).add(m[2]);
      }
    }
  }
  return set;
}

// The words any page may hold: settings that exist, nothing Sweeter dropped.
function wording(name, text, f) {
  const out = [];
  text.split('\n').forEach((line, i) => {
    const where = name + ' line ' + (i + 1);
    // Sentence by sentence: README paragraphs are one long line.
    for (const s of line.split(/(?<=[.;:!?]\)?) /)) {
      for (const g of GONE) {
        const m = g.re.exec(s);
        if (m && !(g.but && g.but.test(line))) out.push(where + ' says “' + m[0] + '”, but ' + g.why + '.');
      }
    }
    for (const m of line.matchAll(/(?<!System )Settings\**\s▸\s([^\n]{1,120})/g)) {
      const rest = m[1].replace(/\*/g, '');
      const pane = f.panes.find((p) => rest.startsWith(p.title));
      if (!pane) {
        if (!/^Privacy & Security/.test(rest)) out.push(where + ' names Settings ▸ ' + rest.slice(0, 30).trim() + '…, which is not a page of Settings (' + f.panes.map((p) => p.title).join(', ') + ').');
        continue;
      }
      const sub = /^\s▸\s(.+)/.exec(rest.slice(pane.title.length));
      if (sub && !pane.rows.some((r) => sub[1].startsWith(r))) out.push(where + ' names Settings ▸ ' + pane.title + ' ▸ ' + sub[1].slice(0, 30).trim() + '…, which is not a setting there.');
    }
  });
  return out;
}

function sameFacts(name, text, f) {
  const out = [];
  const versions = all(text, /macOS[ -](\d+)(?=[^.\n]{0,20}or later)/g);
  if (!versions.length) out.push(name + ' does not say which macOS Sweeter needs.');
  for (const v of versions) if (+v !== f.macOS) out.push(name + ' says macOS ' + v + ' or later; Sweeter needs macOS ' + f.macOS + '.');
  for (const t of f.themes) if (!text.includes(t.name)) out.push(name + ' does not name the ' + t.name + ' theme.');
  for (const i of f.intents) if (!text.includes(i)) out.push(name + ' does not name the “' + i + '” Shortcuts action.');
  return out;
}

function readme(read, f) {
  const text = read('README.md');
  const out = sameFacts('README.md', text, f).concat(wording('README.md', text, f), wording('PRIVACY.md', read('PRIVACY.md'), f), wording('TERMS.md', read('TERMS.md'), f));
  const badge = /badge\/macOS-(\d+)/.exec(text);
  if (!badge || +badge[1] !== f.macOS) out.push('README.md’s macOS badge is not ' + f.macOS + '+.');
  return out;
}

// The colors the website’s theme pictures are drawn with (its build.mjs).
const SWATCH = ['bg', 'side', 'div', 't1', 't3', 'accent'];
function website(md, html, f, latest) {
  const out = sameFacts('The website', md, f).concat(wording('The website’s text (sweeter.md)', md, f));
  const v = /Latest version: ([\d.]+)/.exec(md);
  if (!v) out.push('The website names no version (it could not read GitHub).');
  else if (v[1] !== latest) out.push('The website says ' + v[1] + ' is the latest version; it is ' + latest + '.');
  const keys = keySet(f);
  const list = /\n## [^\n]*keys\n([\s\S]*?)\n## /.exec(md);
  if (!list) out.push('The website’s list of keys is not where scripts/public.js looks for it.');
  for (const line of list ? list[1].split('\n') : []) {
    for (const k of all(line, /`([^`]+)`/g)) if (!keys.has(tight(k))) out.push('The website lists the key ' + k + ', which Sweeter does not have.');
  }
  const colors = html.toUpperCase();
  for (const t of f.themes) {
    const off = ['light', 'dark'].flatMap((side) => SWATCH.filter((k) => /^#/.test(t[side][k] || '') && !colors.includes(t[side][k].toUpperCase())).map((k) => side + ' ' + k));
    if (off.length) out.push('The website’s ' + t.name + ' theme has old colors (' + off.join(', ') + ').');
  }
  return out;
}

function github(repo, release, latest) {
  const out = [];
  for (const t of repo.topics || []) if (GONE_TOPICS.includes(t)) out.push('The GitHub page still has the topic “' + t + '”.');
  for (const g of GONE) if (g.re.test(repo.description || '')) out.push('The GitHub description is out of date: ' + g.why + '.');
  if (repo.homepage !== SITE) out.push('The GitHub page’s link is not ' + SITE + '.');
  const files = (release.assets || []).map((a) => a.name);
  for (const want of ['Sweeter-' + latest + '.zip', 'appcast.xml']) if (!files.includes(want)) out.push('The ' + latest + ' release has no ' + want + '.');
  return out;
}

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
const stills = (html) => Array.from(new Set(all(html, /\/shots\/(sweeter-hero(?:-before)?-\d+\.[0-9a-f]{8}\.webp)/g))).sort();

function pictures(record, html, changed, latest) {
  const out = [];
  const p = record.pictures;
  if (sha(fs.readFileSync(path.join(ROOT, PICTURE))) !== p.readme) out.push(PICTURE + ' is not the picture on record. If it is new, run node scripts/public.js --pictures.');
  if (html && JSON.stringify(stills(html)) !== JSON.stringify(p.site)) out.push('The website’s slider does not show the pictures on record, which were made with the README’s.');
  if (older(p.version, latest) && !changed.known) out.push('The pictures show ' + p.version + ', which was never released, so their age is unknown. New ones: scripts/shots.sh.');
  if (changed.lines >= LOOK_LINES) out.push('The README picture and the website’s slider show Sweeter ' + p.version + '. The look has changed since (' + changed.files.join(', ') + '). New ones: scripts/shots.sh.');
  return out;
}

// The pages of Settings: drawn from this source, or the release's (words() says
// why both), and the same pictures on the website, whose names end in a hash.
const shotOf = (id) => path.join(ROOT, 'design/shots/settings-' + id + '.webp');
function settingsPictures(record, html, f, next, read = (id) => fs.existsSync(shotOf(id)) && fs.readFileSync(shotOf(id))) {
  const out = [];
  const shots = f.panes.map((p) => ({ title: p.title, id: p.id, file: read(p.id) }));
  const none = shots.filter((s) => !s.file);
  const other = shots.filter((s) => s.file && html && !html.includes('/shots/sweeter-set-' + s.id + '.' + sha(s.file).slice(0, 8) + '.webp'));
  const names = (list) => list.map((s) => s.title).join(', ');
  if (none.length) out.push('The README has no picture of Settings ▸ ' + names(none) + '. New ones: scripts/settings-shots.sh.');
  if (record.settings !== f.settings && record.settings !== next.settings) out.push('Settings has changed since its pictures in the README and on the website. New ones: scripts/settings-shots.sh.');
  if (other.length) out.push('The website’s pictures of Settings are not the README’s (' + names(other) + '). scripts/settings-shots.sh <the website’s checkout> puts them there.');
  return out;
}

// Lines changed in the files that draw the window, since the pictures. They
// may show a version that is not out yet: nothing is newer than that.
function lookSince(version, ref) {
  if (!git('tag', '--list', 'v' + version).trim()) return { known: false, lines: 0, files: [] };
  const rows = git('diff', '--numstat', 'v' + version, ref, '--', ...LOOK).trim().split('\n').filter(Boolean).map((l) => l.split('\t'));
  return { known: true, lines: rows.reduce((n, r) => n + (+r[0] || 0) + (+r[1] || 0), 0), files: rows.map((r) => path.basename(r[2])) };
}

// `f` is the release's facts and `next` this source's: words already right
// for a change that has not shipped yet are not out of date.
function words(record, f, next) {
  const [now, then, soon] = [lines(f), record.words.facts, lines(next)];
  const added = now.filter((l) => !then.includes(l) && soon.includes(l));
  const gone = then.filter((l) => !now.includes(l) && !soon.includes(l));
  if (!added.length && !gone.length) return [];
  return ['Sweeter ' + f.version + ' changed what the README and the website may have to say. Read both, fix them, then run node scripts/public.js --reviewed.' +
    added.map((l) => '\n  - new: ' + l).join('') + gone.map((l) => '\n  - gone: ' + l).join('')];
}

// ---------- running it ----------

async function get(url, json) {
  const headers = { 'user-agent': 'sweeter-public-check', 'cache-control': 'no-cache' };
  if (json) headers.accept = 'application/vnd.github+json';
  if (json && process.env.GITHUB_TOKEN) headers.authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  for (let tries = 1; ; tries++) {
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return json ? await r.json() : await r.text();
    } catch (e) {
      if (tries === 3) throw new Error(url + ': ' + e.message);
      await new Promise((done) => setTimeout(done, 3000 * tries));
    }
  }
}

// The website reads its version from GitHub as it answers, and names none when
// GitHub is slow. The next answer has it.
async function websiteText(read = () => get(SITE + '.md'), wait = 5000) {
  for (let tries = 1; ; tries++) {
    const md = await read();
    if (tries === 4 || /Latest version: /.test(md)) return md;
    await new Promise((done) => setTimeout(done, wait));
  }
}

async function main() {
  const flag = process.argv[2] || '';
  if (!['', '--release', '--reviewed', '--pictures', '--settings'].includes(flag)) {
    console.error('usage: node scripts/public.js [--release | --reviewed | --pictures | --settings]');
    process.exit(2);
  }
  const record = JSON.parse(disk(RECORD));
  const save = () => fs.writeFileSync(path.join(ROOT, RECORD), JSON.stringify(record, null, 2) + '\n');
  const here = facts(disk);
  if (flag === '--reviewed') {
    record.words = { version: here.version, facts: lines(here) };
    save();
    console.log('Recorded: the words are right for ' + here.version + '.');
    return;
  }
  if (flag === '--settings') {
    record.settings = here.settings;
    save();
    console.log('Recorded: the pictures of Settings are drawn from this source.');
    return;
  }
  if (flag === '--pictures') {
    // The website's stills are the ones a checkout of its repo just made:
    // SWEETER_SITE names it, or the live page is read.
    const shots = process.env.SWEETER_SITE && path.join(process.env.SWEETER_SITE, 'assets/shots');
    const site = shots ? fs.readdirSync(shots).filter((f) => /^sweeter-hero(-before)?-\d+\.[0-9a-f]{8}\.webp$/.test(f)).sort() : stills(await get(SITE));
    record.pictures = { version: process.env.SWEETER_SHOWN || here.version, readme: sha(fs.readFileSync(path.join(ROOT, PICTURE))), site };
    save();
    console.log('Recorded: the pictures show ' + record.pictures.version + '.');
    return;
  }

  const [release, repo, md, html] = await Promise.all([
    get('https://api.github.com/repos/' + REPO + '/releases/latest', true),
    get('https://api.github.com/repos/' + REPO, true),
    websiteText(),
    get(SITE),
  ]);
  const latest = release.tag_name.replace(/^v/, '');
  const ref = flag === '--release' ? 'HEAD' : release.tag_name;
  const shipped = flag === '--release' ? here : facts(at(ref));
  const found = [
    ['The README and the policies', readme(disk, here)],
    ['The GitHub page', github(repo, release, latest)],
    ['starl3xx.fun/sweeter', website(md, html, shipped, latest)],
    ['The pictures', pictures(record, html, lookSince(record.pictures.version, ref), latest).concat(settingsPictures(record, html, shipped, here))],
    ['New in the app', words(record, shipped, here)],
  ].filter(([, list]) => list.length);
  if (!found.length) {
    console.log('The README, the GitHub page, and the website are current (' + (flag === '--release' ? 'this source' : latest) + ').');
    return;
  }
  console.log(found.map(([name, list]) => '### ' + name + '\n\n' + list.map((l) => '- ' + l).join('\n')).join('\n\n'));
  process.exitCode = 1;
}

if (require.main === module) {
  main().catch((e) => {
    console.error('could not check: ' + e.message);
    process.exit(2);
  });
}
module.exports = { websiteText, facts, lines, keySet, wording, sameFacts, readme, website, github, pictures, settingsPictures, words, stills, disk };
