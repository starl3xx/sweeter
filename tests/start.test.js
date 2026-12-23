// app.js needs a DOM to run, so this reads its source: a first launch saves
// its settings (persist) near the top of mount, before most of it has run. A
// variable that persist uses and that is declared further down stopped
// Sweeter from ever opening on a new Mac (#196).
const fs = require('fs');
const path = require('path');

test('start: what persist() uses is declared before the first launch saves', () => {
  const src = fs.readFileSync(path.join(__dirname, '../extension/src/ui/app.js'), 'utf8');
  const mount = src.slice(src.indexOf('function mount(opts) {'));
  const first = mount.indexOf('persist();');
  ok(first > 0 && first < mount.indexOf("document.createElement('div')"), 'the first launch saves early');
  const bodyOf = (name) => new RegExp('\\n    function ' + name + '\\([^)]*\\) \\{([\\s\\S]*?)\\n    \\}').exec(mount)[1];
  const used = new Set((bodyOf('persist') + bodyOf('pushPrefs').split('\n').slice(0, 3).join('\n')).match(/\b[a-zA-Z]\w*\b/g));
  let checked = 0;
  for (const m of mount.matchAll(/\n    (?:let|const) (\w+)/g)) {
    if (!used.has(m[1])) continue;
    checked++;
    ok(m.index < first, m[1] + ' is declared after the first save');
  }
  ok(checked >= 4, checked + ' variables');
});
