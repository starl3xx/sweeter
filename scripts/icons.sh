#!/usr/bin/env bash
# Exports the app icon from its painting (design/sweeter-icon-art.png):
#   the flat icon, the painting in the macOS squircle (design/sweeter-icon.swift):
#     design/icon-1024.png, the README's and the site's; the page's mark
#     (extension/src/ui/mark.js); and Assets.xcassets' AppIcon, which only an
#     Xcode older than 26 uses
#   the icon in layers (design/loader/layers.py): AppIcon.icon, from which
#     Xcode 26 and later draws the app's icon at every size, for every system
# Needs Swift (Xcode's command line tools) and Python 3 (scripts/bird.sh makes
# its venv on the first run).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
swift "$ROOT/design/sweeter-icon.swift" "$ROOT"
"$ROOT/scripts/bird.sh" layers
