// The switch for a paid Sweeter, read from the Mac app's source.
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../safari/Sweeter/Sweeter/Licensing.swift'), 'utf8');

test('charging is never on without the day early users keep version 1 free from', () => {
  const on = /static let enforced = (true|false)/.exec(src);
  const until = /static let freeUntil: Date\? = (.+)/.exec(src);
  ok(on && until, 'both are there');
  ok(on[1] === 'false' || until[1].trim() !== 'nil', 'set freeUntil with enforced');
});
