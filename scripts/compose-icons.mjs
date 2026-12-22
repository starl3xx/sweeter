// Writes the Mac compose window's tool icons (Assets.xcassets/Compose) from
// the drawings in extension/src/ui/icons.js, so both compose windows show the
// same ones. Run after changing a drawing: node scripts/compose-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
createRequire(import.meta.url)(path.join(root, 'extension/src/ui/icons.js'));
const OUT = path.join(root, 'safari/Sweeter/Sweeter/Assets.xcassets/Compose');
const info = { author: 'xcode', version: 1 };
const json = (o) => JSON.stringify(o, null, 2) + '\n';

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'Contents.json'), json({ info }));
for (const [name, body] of Object.entries(globalThis.Sweeter.COMPOSE_ICONS)) {
  const file = 'compose-' + name + '.svg';
  const dir = path.join(OUT, 'compose-' + name + '.imageset');
  fs.mkdirSync(dir, { recursive: true });
  // Black: ComposeSymbol gives it the tool's color.
  fs.writeFileSync(path.join(dir, file), '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">' + body.replaceAll('currentColor', '#000') + '</svg>\n');
  fs.writeFileSync(path.join(dir, 'Contents.json'), json({ images: [{ filename: file, idiom: 'universal' }], info, properties: { 'preserves-vector-representation': true } }));
}
