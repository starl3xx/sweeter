#!/usr/bin/env bash
# New pictures for the public pages, from the Sweeter open on this Mac: the
# README's (design/sweeter-screenshot.png) and the two under the slider on
# https://starl3xx.fun/sweeter. They show your real columns to everyone, so
# choose the deck and the appearance first, and look at them before you push.
#
#   scripts/shots.sh take [account]   take the pair, into build/shots
#   scripts/shots.sh use <folder>     put it in the README, and in <folder>, a
#                                     checkout of starl3xx/starl3xx-fun
#
# `take` waits until the Mac is idle, brings nothing to the front, and shows X
# Pro in that window for about ten seconds (scripts/shots.swift). `use` also
# records which version the pictures show, for scripts/public.js. Both folders
# then want a commit and a pull request. Needs ImageMagick, and `frames` for
# the website's MacBook.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/build/shots"
case "${1:-}" in
take)
  mkdir -p "$OUT"
  rm -f "$OUT"/before.png "$OUT"/after.png "$OUT"/version
  swift "$ROOT/scripts/shots.swift" "$ROOT/design/shots/desktop.png" "$OUT" "${2:-}"
  defaults read /Applications/Sweeter.app/Contents/Info CFBundleShortVersionString > "$OUT/version"
  echo "Sweeter $(cat "$OUT/version"). Look at both, then: scripts/shots.sh use <the website's checkout>"
  ;;
use)
  SITE="${2:-}"
  [ -f "$SITE/sweeter/hero.sh" ] || { echo "usage: scripts/shots.sh use <a checkout of starl3xx/starl3xx-fun>" >&2; exit 2; }
  [ -f "$OUT/version" ] || { echo "error: no pictures yet: scripts/shots.sh take" >&2; exit 1; }
  # The README's: the menu bar and the window, without the Dock.
  magick "$OUT/after.png" -crop 3024x1854+0+0 +repage -filter Lanczos -resize 2000x -strip -define png:compression-level=9 "$ROOT/design/sweeter-screenshot.png"
  "$SITE/sweeter/hero.sh" "$OUT/before.png" "$OUT/after.png"
  node "$SITE/sweeter/build.mjs"
  SWEETER_SITE="$SITE" SWEETER_SHOWN="$(cat "$OUT/version")" node "$ROOT/scripts/public.js" --pictures
  echo "If the columns changed, so do three descriptions: the README's, and hero.shot.alt and hero.before.alt in $SITE/sweeter/data.json (then build again)."
  ;;
*)
  sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
  ;;
esac
