// The second account (Mac app). What is the whole app's own (usage data, the
// menu bar, updates, the browsers) is kept with the first account only, and
// what acts for one account never asks which window is in front.
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const MAC = 'safari/Sweeter/Sweeter/';

test('accounts: the page and the app agree on the whole app’s settings', () => {
  const page = read('extension/src/ui/app.js').split('\n').filter((l) => /whole: true \},$/.test(l)).map((l) => l.match(/key: '(\w+)'/)[1]).sort();
  const app = read(MAC + 'ViewController.swift').match(/static let wholeApp = \[([^\]]+)\]/)[1].match(/\w+/g).sort();
  eq(page, app);
  ok(page.includes('telemetry'));
});

test('accounts: the composer, Settings and live video keep their own account', () => {
  for (const f of ['ComposeWindow.swift', 'SettingsWindow.swift', 'ComposeGifs.swift', 'ComposeMedia.swift']) {
    ok(!/ViewController\.shared|Accounts\.front/.test(read(MAC + f)), f + ' uses the account in front');
  }
  ok(!/websiteDataStore = \.default\(\)/.test(read(MAC + 'ViewController.swift')), 'a window has the first account’s sign-in');
});
