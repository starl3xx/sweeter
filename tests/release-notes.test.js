// RELEASE-NOTES.md, which the app carries as a resource and shows in
// About ▸ Release Notes (ReleaseNotes.swift reads this much Markdown).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const text = read('RELEASE-NOTES.md');
const heads = text.split('\n').filter((l) => l.startsWith('## '));

test('release notes: this version is first, and the app carries the file', () => {
  const version = JSON.parse(read('extension/manifest.json')).version;
  ok(heads[0].startsWith('## ' + version + ' ('), version + ' is not the first version in RELEASE-NOTES.md');
  ok(read('safari/Sweeter/Sweeter.xcodeproj/project.pbxproj').includes('RELEASE-NOTES.md in Resources */,'), 'the file is not a resource of the app');
});

test('release notes: every version has a number, a date, and words, newest first', () => {
  const parts = text.split(/^## /m).slice(1);
  let last = null;
  for (const part of parts) {
    const m = /^(\d+)\.(\d+)\.(\d+) \((\d{4}-\d{2}-\d{2})\)\n\n\S/.exec(part);
    ok(m, 'cannot read: ' + part.split('\n')[0]);
    const n = m[1] * 1e6 + m[2] * 1e3 + +m[3];
    ok(last === null || (n < last.n && m[4] <= last.day), 'out of order: ' + part.split('\n')[0]);
    last = { n, day: m[4] };
  }
});

test('release notes: only the Markdown the window draws', () => {
  for (const line of text.split('\n')) ok(!/^(\s+\S|#{4,} |\d+\. |[*+>|] |```|!\[|<)|^### Install/.test(line), 'the window cannot draw: ' + line);
});
