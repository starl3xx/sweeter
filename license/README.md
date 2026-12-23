# Sweeter’s license server

The plumbing for a paid Sweeter ($12 plus tax, once, for v1). **Sweeter is free today:** the app’s switch, `Licensing.enforced` in `safari/Sweeter/Sweeter/Licensing.swift`, is `false`, so the app never reads or writes a license, starts no trial, and never calls this server. Nothing here is deployed.

## How it works

- **A 14-day trial.** It starts at the first launch of a paid build on a Mac (for that user). The start date lives in the Keychain, so it outlasts reinstalling the app or deleting its settings. The clock also keeps the latest time it has seen, so setting the date back gains no days.
- **Early users keep version 1 free.** At the first launch of a paid build, before the trial starts, the app looks at the settings the free builds saved. If Sweeter was first opened before `Licensing.freeUntil`, version 1 is unlocked for good, and the Keychain remembers it. A new Mac can’t be recognized, because there are no accounts: give such a person a key by hand.
- **After the trial, X Pro only.** The app checks at launch. Without a license, it doesn’t even install Sweeter’s scripts: X Pro shows as it is, below the window’s buttons, with **Unlock Sweeter…** and **Enter Key…** in the title bar. Nothing in the page can turn Sweeter’s view back on.
- **Buying, in the browser.** **Unlock Sweeter…** opens Stripe Checkout in the browser, where Apple Pay works (it doesn’t in an app’s own web view). When Stripe reports the payment, the app fetches its key, keeps it in the Keychain, and Sweeter’s view comes back at once.
- **Stripe is the seller.** Checkout uses Stripe’s [Managed Payments](https://docs.stripe.com/payments/managed-payments): Stripe collects and files sales tax and VAT, and answers disputes and payment questions. The buyer sees “Sold through Link”. Its fee is 3.5% on top of the card fee. Stripe can refund a purchase within 60 days without asking; a key is checked offline, so a refunded one keeps working.
- **No accounts.** The Mac makes a secret (the *nonce*) and sends only its SHA-256 (the *claim*), which rides through Checkout as `client_reference_id`. The server files the key under the claim, and only the Mac holding the nonce can fetch it. If Sweeter quits during a checkout, it asks again at the next launch, and **Unlock** returns to the same checkout while it is open, so nobody pays twice.
- **Stripe’s word, checked.** Events can come twice, late or out of order, so the server uses an event only as a hint: it fetches the session from Stripe and signs a key only if that says paid. A session’s key is made from the session alone, so signing it again gives the same key.
- **Keys are checked offline.** A key is signed with Ed25519, and the app checks it with the public key it carries. A key never leaves the Mac after the purchase. It names no person: an id, the edition, and the day of the checkout. The id is made from the Checkout Session’s, so the seller can link a key to its purchase in Stripe; nobody else can.
- **Nothing personal kept here.** Stripe keeps the buyer’s email for the receipt. This server keeps one key per paid checkout session, and for 7 days, the key under its claim.

### The key

`SWEETER-` + base64url(payload) + `.` + base64url(Ed25519 signature over the payload’s bytes), the payload being

```json
{"v":1,"id":"<uuid>","p":"sweeter","e":1,"t":1791406511}
```

`e` is the edition: a v1 key unlocks every 1.x (and the 0.x builds before them).

### Routes (under `/sweeter/license`)

| Route | Does |
|---|---|
| `POST /checkout` `{claim}` | `{url}`: the claim’s open Checkout Session, or a new one. `{paid}` or `{processing}` if it was already used |
| `POST /webhook` | Stripe’s `checkout.session.completed` (or `async_payment_succeeded`): signs the key if Stripe says the session is paid |
| `GET /claim?nonce=…` | `{key}` for the Mac holding the nonce, or 404 while it waits |
| `GET /thanks?session_id=…` | The page Checkout returns to, with the key to keep (it doesn’t wait for the webhook) |

### Environment

| Name | What |
|---|---|
| `STRIPE_SECRET_KEY` | The Stripe secret key (restricted: Checkout Sessions, write; PaymentIntents, read) |
| `STRIPE_WEBHOOK_SECRET` | The webhook endpoint’s signing secret |
| `STRIPE_PRICE_ID` | The $12 price, from `license/stripe-setup.mjs` |
| `LICENSE_SIGNING_KEY` | The Ed25519 private key, PKCS#8 DER, base64. Kept by the maintainer, never in this repository; the app carries the public half (`Licensing.publicKey`) |
| `LICENSES` | A KV namespace |
| `SITE` | Where Checkout’s Cancel goes (the Sweeter page) |

## Test

```sh
node license/test.mjs
```

The whole flow without Stripe or Cloudflare: a test key, an in-memory KV, and a stand-in for Stripe’s API. With a file path as its argument, it also writes a key and its public key there; the app’s verifier checks it like this:

```sh
node license/test.mjs /tmp/vector.json
cat > /tmp/main.swift <<'EOF'
import Foundation
let v = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))) as! [String: String]
print(Licensing.verify(v["key"]!, publicKey: v["publicKey"]!) != nil ? "valid" : "rejected")
EOF
swiftc -o /tmp/check safari/Sweeter/Sweeter/Licensing.swift /tmp/main.swift && /tmp/check /tmp/vector.json
```

## In Stripe’s sandbox

`license/stripe-setup.mjs` makes the product and its price (running it again changes nothing); `stripe listen --forward-to …/sweeter/license/webhook` brings Stripe’s events to a local copy of the Worker. Card `4242 4242 4242 4242` pays. `license/sandbox/run.sh` does all of it, and checks the early-user rule. A whole purchase was run this way on 2026-12-22, with Stripe as the seller, from the app’s own purchase code to an unlocked license. Not run there: the Worker on Cloudflare, a restricted key, and slow payment methods.

KV can take up to a minute to show a new key to a Mac that has been asking for it, so the app may unlock that much after the payment; the thanks page shows the key at once.

## A lost key

The buyer writes, and the maintainer makes the same key again from the purchase in Stripe, on their own Mac:

```sh
STRIPE_KEY_FILE=… SIGNING_KEY_FILE=… node license/recover.mjs --live buyer@example.com
```

It prints the purchase and a reply to send. Send it only to the address in Stripe, not to whoever asked: anyone can claim to have bought it. If they don’t know which email they used, find the payment in Stripe (its day, the card’s last four digits) and give its `pi_…` id instead. A refunded or disputed purchase gets no key unless `--anyway` is added. The Stripe key can be a restricted one that only reads (Checkout Sessions, PaymentIntents, Charges). Nothing is stored, sent or changed.

Without `--live` it looks in the sandbox, and then refuses the real signing key: sandbox purchases are free, so their keys must not unlock Sweeter.

## Before turning it on

Countermeasures, honestly: with the source public, nobody can be stopped from building their own copy without the check. What the plumbing does is make the official build need a key that can’t be forged, keep the check out of anything the page can change, and make getting around it a breach of the license.

1. **The license.** Move v1 to a license that forbids removing or getting around the license check (the Elastic License 2.0’s “license key” clause is the model). Earlier versions stay under PolyForm Noncommercial. Get it reviewed.
2. **Developer ID signing and notarization.** A release build unlocks only when it is signed by Sweeter’s team (`Licensing.officialBuild`), so a fork or a patched copy gets neither the trial nor a key. That needs Developer ID signing; today’s releases are signed ad hoc. Stable signing also keeps macOS from asking for Keychain access after each update.
3. **Web Inspector.** Release builds turn it off once the switch is on (`Licensing.inspectable`), so nobody can paste Sweeter’s scripts into a locked window.
4. **The Safari extension.** It needs the same gate: the extension asks its native handler (`SafariWebExtensionHandler`) whether Sweeter may show, and the handler reads the license from a Keychain access group the app and the extension share. It must let early users in as well. Not built yet.
5. **Stripe.** In an account of Sweeter’s own, under Starl3xx Labs LLC: Managed Payments is on and the public name is Sweeter (2026-12-22). Still to do: run `STRIPE_SECRET_KEY=… node license/stripe-setup.mjs --live` for the product and its $12 price, make a restricted key (try one in the sandbox first: without PaymentIntents, read, webhooks would fail), and a webhook endpoint for `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
6. **Deploy this Worker** with the environment above, at `starl3xx.fun/sweeter/license` (`Licensing.server`).
7. **Lost keys.** `license/recover.mjs` makes one again (below). Still to do: say in the app, on the thanks page and in the README where to write.
8. **The words.** PRIVACY.md (Stripe and this server, what each keeps), TERMS.md (the purchase, refunds), the README, the website, and a trial count in Sweeter’s own view.
9. **Turn it on:** `Licensing.enforced = true`, and `Licensing.freeUntil` set to that release’s day, in a release that does 1–8. Check on a Mac with a free build that the signed build still finds its settings.
