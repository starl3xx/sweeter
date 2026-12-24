#!/usr/bin/env bash
# New pictures of the pages of Settings, for the README (design/shots) and the
# website (its assets/shots). They are drawn from this source, not taken from
# the Sweeter open on this Mac, so nothing shows on a screen and nothing in
# them is anyone's own (scripts/settings-shots.swift).
#
#   scripts/settings-shots.sh            draw them, for the README
#   scripts/settings-shots.sh <folder>   and put the same ones in <folder>, a
#                                        checkout of starl3xx/starl3xx-fun
#   scripts/settings-shots.sh --check    change nothing: are the README's still
#                                        what this source draws?
#
# The same Settings give the same files, so --check is exact; scripts/release.sh
# runs it. scripts/public.js, which runs each day where nothing can be drawn,
# says when the code behind them changed, or when the README and the website
# show different ones. New pictures want a commit and a pull request in both
# folders. Needs Xcode's command line tools and cwebp.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/build/settings-shots"
SITE="${1:-}"
CHECK=
[ "$SITE" != --check ] || { CHECK=1; SITE=; }
case "$SITE" in -*) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2 ;; esac
[ -z "$SITE" ] || [ -f "$SITE/sweeter/data.json" ] || { echo "error: $SITE is not a checkout of starl3xx/starl3xx-fun" >&2; exit 2; }

rm -rf "$OUT"
mkdir -p "$OUT"
node -e '
  const fs = require("fs"), ext = process.argv[1] + "/extension/";
  const files = JSON.parse(fs.readFileSync(ext + "manifest.json")).content_scripts[1].js.filter((f) => !f.endsWith("content/main.js"));
  fs.writeFileSync(process.argv[2], files.map((f) => fs.readFileSync(ext + f, "utf8")).join("\n;\n"));
' "$ROOT" "$OUT/scripts.js"
# As the app is built: Swift 5, and everything on the main actor.
swiftc -swift-version 5 -default-isolation MainActor -parse-as-library -suppress-warnings \
  -o "$OUT/draw" "$ROOT/scripts/settings-shots.swift" "$ROOT/safari/Sweeter/Sweeter/SettingsWindow.swift"
"$OUT/draw" "$OUT/scripts.js" "$OUT"

OLD=
for png in "$OUT"/*.png; do
  pane="$(basename "$png" .png)"
  webp="$ROOT/design/shots/settings-$pane.webp"
  cwebp -quiet -q 90 -m 6 -sharp_yuv -metadata none "$png" -o "$OUT/$pane.webp"
  if cmp -s "$OUT/$pane.webp" "$webp"; then
    echo "  $pane: the same"
  elif [ -n "$CHECK" ]; then
    echo "  $pane: not what design/shots/settings-$pane.webp shows"
    OLD=1
  else
    cp "$OUT/$pane.webp" "$webp"
    echo "  $pane: new, $(sips -g pixelWidth -g pixelHeight "$png" | awk '/pixel/ {print $2}' | paste -sd x -)"
  fi
  if [ -n "$SITE" ]; then
    rm -f "$SITE/assets/shots/sweeter-set-$pane".*.webp
    cp "$webp" "$SITE/assets/shots/sweeter-set-$pane.$(shasum -a 256 "$webp" | cut -c1-8).webp"
  fi
done
if [ -n "$CHECK" ]; then
  [ -z "$OLD" ] || { echo "The README's pictures of Settings are old. New ones: scripts/settings-shots.sh" >&2; exit 1; }
  exit 0
fi
node "$ROOT/scripts/public.js" --settings
[ -z "$SITE" ] || echo "Then, in $SITE: the sizes in sweeter/data.json (settingsShowcase) if they changed, and node sweeter/build.mjs."
