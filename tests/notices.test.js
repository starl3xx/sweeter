// Every package the Mac app links is named in THIRD-PARTY-NOTICES.txt, which
// the app shows in About ▸ Acknowledgments and carries as a resource.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const PROJ = 'safari/Sweeter/Sweeter.xcodeproj/';

test('notices: every Swift package is listed, and the app carries the file', () => {
  const text = read('THIRD-PARTY-NOTICES.txt');
  const pins = JSON.parse(read(PROJ + 'project.xcworkspace/xcshareddata/swiftpm/Package.resolved')).pins;
  ok(pins.length > 0);
  for (const p of pins) ok(text.includes(p.location.replace(/\.git$/, '')), p.identity + ' is missing from THIRD-PARTY-NOTICES.txt');
  ok(read(PROJ + 'project.pbxproj').includes('THIRD-PARTY-NOTICES.txt in Resources */,'), 'the file is not a resource of the app');
});

test('notices: borrowed code and data in the extension is listed', () => {
  const text = read('THIRD-PARTY-NOTICES.txt');
  ok(text.includes('github.com/gtmcknight/post-preview-for-x'));
  ok(text.includes('UNICODE LICENSE V3'));
});
