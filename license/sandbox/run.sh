#!/bin/bash
# A whole purchase in Stripe's sandbox: the app's purchase code, the Worker
# (on this Mac), Stripe's page and its webhook. No real money, no windows.
#
#   STRIPE_KEY_FILE=<file with an sk_test_ key> PLAYWRIGHT=<node_modules with playwright> license/sandbox/run.sh
#
# Needs the Stripe CLI, and port 8791 free.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; APP="$HERE/../../safari/Sweeter/Sweeter"
export STRIPE_API_KEY="$(cat "$STRIPE_KEY_FILE")" PLAYWRIGHT
case "$STRIPE_API_KEY" in sk_test_*|rk_test_*) ;; *) echo "Not a sandbox key."; exit 1;; esac
export OUT="$(mktemp -d)"; L=; N=
trap 'kill $L $N 2>/dev/null; rm -rf "$OUT"; security delete-generic-password -s sweeter-paytest >/dev/null 2>&1' EXIT
export PRICE="$(STRIPE_SECRET_KEY="$STRIPE_API_KEY" node "$HERE/../stripe-setup.mjs" | grep -oE 'price_[A-Za-z0-9]+')"
# A config of its own: the CLI's saved logins may be another project's.
: > "$OUT/cfg.toml"
stripe listen --config "$OUT/cfg.toml" --print-secret > "$OUT/whsec" 2>/dev/null
stripe listen --config "$OUT/cfg.toml" --events checkout.session.completed,checkout.session.async_payment_succeeded --forward-to http://127.0.0.1:8791/sweeter/license/webhook > "$OUT/listen.log" 2>&1 & L=$!
node "$HERE/server.mjs" > "$OUT/server.log" 2>&1 & N=$!
for i in $(seq 20); do [ -s "$OUT/pub" ] && grep -q up "$OUT/server.log" && grep -qi ready "$OUT/listen.log" && break; sleep 1; done
sed -e 's/static let enforced = false/static let enforced = true/' -e 's#https://starl3xx.fun/sweeter/license#http://127.0.0.1:8791/sweeter/license#' -e "s#static let publicKey = \".*\"#static let publicKey = \"$(cat "$OUT/pub")\"#" -e 's/service = "fun.starl3xx.Sweeter"/service = "sweeter-paytest"/' "$APP/Licensing.swift" > "$OUT/Licensing.swift"
sed -e 's/NSWorkspace.shared.open(url)/print("BROWSER", url.absoluteString)/' -e 's/NSApp.activate(ignoringOtherApps: true)/print("FORWARD")/' -e 's/guard a.runModal() == .alertFirstButtonReturn else/guard Test.shown(a) else/' -e 's/if a.runModal() == .alertFirstButtonReturn/if Test.shown(a)/' -e 's/^        a.runModal()/        _ = Test.shown(a)/' "$APP/Purchase.swift" > "$OUT/Purchase.swift"
cp "$HERE/main.swift" "$OUT/main.swift"
swiftc -D DEBUG -o "$OUT/t" "$OUT/Licensing.swift" "$OUT/Purchase.swift" "$OUT/main.swift" 2>&1 | grep error:
"$OUT/t" > "$OUT/app.log" & A=$!
for i in $(seq 40); do grep -q BROWSER "$OUT/app.log" && break; sleep 0.5; done
node "$HERE/pay.mjs" "$(grep -m1 BROWSER "$OUT/app.log" | cut -d' ' -f2)"
wait $A
echo "--- app"; sed -E 's#(cs_test_[A-Za-z0-9]{6})[^ ]*#\1…#' "$OUT/app.log"
echo "--- server"; cat "$OUT/server.log"
echo "--- asked again"; node "$HERE/repeat.mjs"
