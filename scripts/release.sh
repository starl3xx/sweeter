#!/usr/bin/env bash
# Builds the downloadable Sweeter.app for a GitHub release:
# build/release/Sweeter-<version>.zip, signed ad hoc (no developer identity
# in it, and debug symbols stripped, so no build paths either), and the feed
# Sparkle reads, build/release/appcast.xml. Does not install or publish
# anything; it prints the command that publishes. Both files belong on the
# release: an installed Sweeter finds updates through the feed.
#
#   scripts/release.sh notes.md
#
# notes.md is the release's text. The update window shows it up to its
# "### Install" heading. The same text is this version's part of
# RELEASE-NOTES.md, which the app shows in About ▸ Release Notes: add it in
# the pull request that raises the version.
#
# The feed carries the zip's signature, made with Sweeter's own key from
# the login keychain
# (account "sweeter", made with Sparkle's generate_keys). Installed copies
# accept only updates signed with it, so keep a copy of the key somewhere
# safe: generate_keys --account sweeter -x <file>. SWEETER_UPDATE_KEY=<file>
# uses a key file instead.
set -euo pipefail
NOTES="${1:-}"
[ -f "$NOTES" ] || { echo "usage: scripts/release.sh notes.md" >&2; exit 1; }
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DD="$ROOT/build/ReleaseData"
OUT="$ROOT/build/release"
VERSION=$(node -e "console.log(require('$ROOT/extension/manifest.json').version)")
PROJ="$ROOT/safari/Sweeter/Sweeter.xcodeproj"
# The version comes from extension/manifest.json, passed to Xcode below
# (building never edits a tracked file). The build number is the count of
# commits (releases build from main), so every build counts up: About shows
# "0.20.0 (27)", and an updater can compare it.
BUILD=$(git -C "$ROOT" rev-list --count HEAD 2>/dev/null || echo 1)

# Usage counts (TelemetryDeck): the App ID lives in scripts/local.env, which
# git ignores, so a build from source sends nothing.
TELEMETRY=$(sed -n 's/^SWEETER_TELEMETRY=//p' "$ROOT/scripts/local.env" 2>/dev/null || true)
TELEMETRY_NS=$(sed -n 's/^SWEETER_TELEMETRY_NAMESPACE=//p' "$ROOT/scripts/local.env" 2>/dev/null || true)
[ -n "$TELEMETRY" ] || echo "warning: no SWEETER_TELEMETRY in scripts/local.env, so this build sends no usage counts" >&2

# The app carries its own notes, so they must be right before it is built.
words() { awk '/^### Install/{exit} NF {print}'; }
if ! diff <(awk -v v="$VERSION" '/^## /{on = ($2 == v); next} on' "$ROOT/RELEASE-NOTES.md" | words) <(words < "$NOTES") >&2; then
  echo "error: $VERSION in RELEASE-NOTES.md (<) and $NOTES (>) differ (above)" >&2
  exit 1
fi

node "$ROOT/tests/run.js"

# The README, the GitHub page, https://starl3xx.fun/sweeter, and the pictures
# on them, against this version (scripts/public.js). Fix what it lists, or
# release first and fix the website right after: SWEETER_PUBLIC_LATER=1. The
# pictures of Settings are drawn again and compared, off screen.
CURRENT=1
"$ROOT/scripts/settings-shots.sh" --check || CURRENT=
node "$ROOT/scripts/public.js" --release || CURRENT=
if [ -z "$CURRENT" ]; then
  [ -n "${SWEETER_PUBLIC_LATER:-}" ] || { echo "error: the public pages are out of date (above). SWEETER_PUBLIC_LATER=1 releases anyway." >&2; exit 1; }
fi

# Library validation is off only because this is signed ad hoc: with no team
# to compare, macOS would not let the app load Sparkle.framework, and it
# would quit as it opened. A build signed with a Developer ID must not set it.
xcodebuild -project "$PROJ" -scheme Sweeter -configuration Release MARKETING_VERSION="$VERSION" CURRENT_PROJECT_VERSION="$BUILD" \
  -destination 'generic/platform=macOS' -derivedDataPath "$DD" \
  ARCHS="arm64 x86_64" ONLY_ACTIVE_ARCH=NO \
  DEPLOYMENT_POSTPROCESSING=YES STRIP_INSTALLED_PRODUCT=YES STRIP_STYLE=non-global COPY_PHASE_STRIP=YES DEBUG_INFORMATION_FORMAT=dwarf-with-dsym \
  CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="-" DEVELOPMENT_TEAM="" PROVISIONING_PROFILE_SPECIFIER="" \
  RUNTIME_EXCEPTION_DISABLE_LIBRARY_VALIDATION=YES \
  SWEETER_TELEMETRY_APP_ID="$TELEMETRY" SWEETER_TELEMETRY_NAMESPACE="$TELEMETRY_NS" SWEETER_TELEMETRY_TEST_MODE=NO \
  clean build -quiet

APP="$DD/Build/Products/Release/Sweeter.app"
# Never registered with Launch Services from here: a second copy on this Mac
# could open in place of the installed one.
LSREG=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
"$LSREG" -u "$APP" >/dev/null 2>&1 || true
# Sparkle refuses an update whose signature is broken; find out here.
codesign --verify --deep --strict "$APP"
mkdir -p "$OUT"
ZIP="$OUT/Sweeter-$VERSION.zip"
rm -f "$ZIP" "$OUT/appcast.xml"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$ZIP"

# The feed holds this release only: Sparkle needs just the newest.
FEED="$DD/feed"
mkdir -p "$FEED"
cp "$ZIP" "$FEED/"
awk '/^### Install/{exit} {print}' "$NOTES" > "$FEED/Sweeter-$VERSION.md"
KEY=(--account sweeter)
[ -z "${SWEETER_UPDATE_KEY:-}" ] || KEY=(--ed-key-file "$SWEETER_UPDATE_KEY")
"$DD/SourcePackages/artifacts/sparkle/Sparkle/bin/generate_appcast" "${KEY[@]}" --embed-release-notes --maximum-deltas 0 \
  --download-url-prefix "https://github.com/starl3xx/sweeter/releases/download/v$VERSION/" \
  --link "https://github.com/starl3xx/sweeter" -o "$OUT/appcast.xml" "$FEED"
grep -q 'sparkle:edSignature=' "$OUT/appcast.xml" || { echo "error: the feed has no signature for the zip" >&2; exit 1; }
rm -rf "$DD"
echo "$ZIP"
shasum -a 256 "$ZIP"
echo "To publish: gh release create v$VERSION '$ZIP' '$OUT/appcast.xml' --title 'Sweeter $VERSION' --notes-file '$NOTES'"
