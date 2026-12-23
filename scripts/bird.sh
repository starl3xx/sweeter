#!/usr/bin/env bash
# starl3xx's flapping bird, built from the icon art by design/loader/bird.py.
#   scripts/bird.sh           the loading screen's flap, frame by frame
#                             (design/loader/sweeter-loader-sprite.png), then
#                             scripts/loader.sh to export it for the app
#   scripts/bird.sh exports   every size and format, in build/bird/exports
#   scripts/bird.sh hero      the bird settling into the icon (design/loader/
#                             hero.py), for the site and the About window, in
#                             build/bird/hero; the About window's 224 px HEVC
#                             goes to the app as Resources/sweeter-hero.mov
#   scripts/bird.sh layers    the app icon in layers (design/loader/layers.py):
#                             safari/Sweeter/Sweeter/AppIcon.icon; scripts/
#                             icons.sh runs it
# The first run makes a Python venv in build/bird/venv. Exports and the hero
# also need ffmpeg and img2webp (brew install ffmpeg webp).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VENV="$ROOT/build/bird/venv"
if [ ! -x "$VENV/bin/python" ]; then
  python3 -m venv "$VENV"
  "$VENV/bin/pip" install -q numpy==2.5.3 scipy==1.18.1 pillow==12.3.0 opencv-python-headless==5.0.0.93
fi
if [ "${1:-sprite}" = hero ]; then
  "$VENV/bin/python" "$ROOT/design/loader/hero.py"
  cp "$ROOT/build/bird/hero/sweeter-hero-224-hevc.mov" "$ROOT/safari/Sweeter/Sweeter/Resources/sweeter-hero.mov"
  exit 0
fi
if [ "${1:-sprite}" = layers ]; then
  "$VENV/bin/python" "$ROOT/design/loader/layers.py"
  exit 0
fi
"$VENV/bin/python" "$ROOT/design/loader/bird.py" "${1:-sprite}"
if [ "${1:-sprite}" = sprite ]; then
  "$ROOT/scripts/loader.sh"
fi
