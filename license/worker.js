// Sweeter's license server: a Cloudflare Worker. Not deployed yet; Sweeter
// is free while Licensing.enforced is false in the app.
//
// It sells Sweeter through Stripe Checkout, with Stripe as the seller
// (Managed Payments: Stripe collects and files the sales tax), and hands the buyer's Mac a
// signed license key. No accounts, and nothing personal kept here: Stripe
// holds the buyer's email for the receipt; this keeps one license key per
// paid checkout, its id made from the checkout's.
//
// The Mac makes a secret (the nonce) and sends only its SHA-256 (the
// claim), which rides through Checkout as client_reference_id. When Stripe
// reports the payment, the key is filed under the claim, and only the Mac
// holding the nonce can fetch it.
//
// Routes, under BASE:
//   POST /checkout   {claim}       -> {url}  that Mac's Checkout Session: the
//                                    open one if there is one, or a new one;
//                                    {paid} or {processing} if it was used
//   POST /webhook    (from Stripe) -> signs a key once a checkout is paid
//   GET  /claim?nonce=…            -> {key}  for the Mac that holds the nonce
//   GET  /thanks?session_id=…      -> the page Checkout returns to, with the key
//
// Stripe may send an event twice, late or out of order, so nothing here
// trusts an event's contents: the session is fetched from Stripe again, and
// a session's key is always the same key, however often it is signed.
//
// Env: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_ID,
// LICENSE_SIGNING_KEY (Ed25519 private key, PKCS#8 DER, base64),
// LICENSES (a KV namespace), SITE (where Checkout's Cancel goes).
//
// A key: "SWEETER-" + base64url(payload) + "." + base64url(signature), the
// Ed25519 signature over the payload's bytes, and the payload
// {"v":1,"id":"<uuid>","p":"sweeter","e":<edition>,"t":<unix seconds>}.
// The app verifies it offline (Licensing.verify).

const BASE = '/sweeter/license';
const EDITION = 1;
const HEX64 = /^[0-9a-f]{64}$/;
const SESSION = /^cs_(test|live)_[A-Za-z0-9]{8,200}$/;
const CLAIM_TTL = 7 * 86400;
// Which session a claim opened: well past the day a session stays open.
const OPEN_TTL = 30 * 86400;
const STRIPE_VERSION = '2026-12-16.endive';
const STRIPE_TIMEOUT_MS = 10000;
const MAX_CHECKOUT_BYTES = 4096;
const MAX_WEBHOOK_BYTES = 262144;
const ENC = new TextEncoder();
const signingKeyCache = new Map();
const hmacKeyCache = new Map();

async function readBoundedText(request, maxBytes) {
  const cl = Number(request.headers.get('content-length'));
  if (Number.isFinite(cl) && cl > maxBytes) return null;
  if (!request.body || typeof request.body.getReader !== 'function') {
    const raw = await request.text();
    return ENC.encode(raw).byteLength <= maxBytes ? raw : null;
  }
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return new TextDecoder().decode(out);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(BASE + '/')) return text('Not found', 404);
    const route = url.pathname.slice(BASE.length);
    try {
      if (route === '/checkout' && request.method === 'POST') return await checkout(request, env, url);
      if (route === '/webhook' && request.method === 'POST') return await webhook(request, env);
      if (route === '/claim' && request.method === 'GET') return await claim(url, env);
      if (route === '/thanks' && request.method === 'GET') return await thanks(url, env);
    } catch (e) {
      return json({ error: 'server' }, 500);
    }
    return text('Not found', 404);
  },
};

// A Checkout Session for the Mac that sent this claim.
async function checkout(request, env, url) {
  const raw = await readBoundedText(request, MAX_CHECKOUT_BYTES);
  if (raw === null) return json({ error: 'too_large' }, 413);
  let body = null;
  try {
    body = JSON.parse(raw);
  } catch (e) {}
  const c = body && typeof body.claim === 'string' ? body.claim : '';
  if (!HEX64.test(c)) return json({ error: 'claim' }, 400);
  // The Mac asked before (it quit, or gave up waiting): the same session
  // again, never a second one that could be paid as well.
  const before = await env.LICENSES.get('open:' + c);
  if (before) {
    const s = await retrieve(before, env);
    if (s && s.status === 'open' && s.url) return json({ url: s.url });
    if (s && isPaid(s)) {
      await issue(s, env);
      return json({ paid: true });
    }
    if (s && s.status === 'complete' && s.payment_intent && s.payment_intent.status === 'processing') return json({ processing: true });
    // Expired, or its payment failed: a new one.
  }
  const form = new URLSearchParams({
    mode: 'payment',
    ui_mode: 'hosted_page',
    integration_identifier: 'hosted_web_0001',
    'managed_payments[enabled]': 'true',
    'line_items[0][price]': env.STRIPE_PRICE_ID,
    'line_items[0][quantity]': '1',
    client_reference_id: c,
    success_url: url.origin + BASE + '/thanks?session_id={CHECKOUT_SESSION_ID}',
    cancel_url: env.SITE,
    'metadata[product]': 'sweeter',
    'metadata[edition]': String(EDITION),
  });
  // Two requests at once, or one sent again, make one session.
  const s = await stripe('/v1/checkout/sessions', env, { body: form, idempotency: 'sweeter-' + c + '-' + (before || 'first') });
  if (!s || !s.url) return json({ error: 'stripe' }, 502);
  await env.LICENSES.put('open:' + c, s.id, { expirationTtl: OPEN_TTL });
  return json({ url: s.url });
}

// Stripe's word that a checkout is paid: sign its key.
async function webhook(request, env) {
  const raw = await readBoundedText(request, MAX_WEBHOOK_BYTES);
  if (raw === null) return json({ error: 'too_large' }, 413);
  if (!(await stripeSigned(raw, request.headers.get('Stripe-Signature') || '', env.STRIPE_WEBHOOK_SECRET))) {
    return json({ error: 'signature' }, 400);
  }
  const event = JSON.parse(raw);
  const o = event.data && event.data.object;
  const done = event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded';
  if (done && o && o.metadata && o.metadata.product === 'sweeter' && SESSION.test(o.id || '')) {
    // As it is now, not as the event had it. An error here answers 500, and
    // Stripe sends the event again.
    const s = await retrieve(o.id, env);
    if (s && isPaid(s)) await issue(s, env);
  }
  return json({ received: true });
}

export function isPaid(s) {
  return s.status === 'complete' && s.payment_status === 'paid' && !!s.metadata && s.metadata.product === 'sweeter';
}

// The session's key, made from the session alone: signing it again (a
// repeated event, or the thanks page at the same moment) gives the same key.
// license/recover.mjs makes a lost one again the same way.
export async function licenseKey(session, signingKey) {
  const h = await sha256hex('sweeter-license:' + session.id);
  const id = [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join('-');
  const edition = Number(session.metadata.edition) || EDITION;
  return signLicense({ v: 1, id, p: 'sweeter', e: edition, t: session.created }, signingKey);
}

// Signs a paid session's key and files it.
async function issue(session, env) {
  const key = await licenseKey(session, env.LICENSE_SIGNING_KEY);
  const puts = [env.LICENSES.put('session:' + session.id, key)];
  if (HEX64.test(session.client_reference_id || '')) {
    puts.push(env.LICENSES.put('claim:' + session.client_reference_id, key, { expirationTtl: CLAIM_TTL }));
  }
  await Promise.all(puts);
  return key;
}

// A session as Stripe has it now; null when Stripe has none by that id.
function retrieve(id, env) {
  return stripe('/v1/checkout/sessions/' + id + '?expand[]=payment_intent', env);
}

// Stripe refuses a name used before with other details (the price has been
// changed since).
async function changed(r) {
  if (r.status !== 400) return false;
  const o = await r.clone().json().catch(() => null);
  return !!o && !!o.error && o.error.type === 'idempotency_error';
}

// Throws unless Stripe answers, so "Stripe is down" is never taken for "no
// such session".
async function stripe(path, env, post) {
  const headers = { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, 'Stripe-Version': STRIPE_VERSION };
  if (post) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    headers['Idempotency-Key'] = post.idempotency;
  }
  let r;
  let waits = 0;
  let failures = 0;
  for (;;) {
    const init = { method: post ? 'POST' : 'GET', headers, body: post ? post.body : undefined };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') init.signal = AbortSignal.timeout(STRIPE_TIMEOUT_MS);
    r = await fetch('https://api.stripe.com' + path, init);
    // The same request is under way: its answer comes to this one as well.
    if (r.status === 409 && waits++ < 4) {
      await new Promise((go) => setTimeout(go, 500));
      continue;
    }
    // Stripe keeps a failed answer for a day and gives it again. That is an
    // earlier try's, whose session (if any) nobody was sent to: ask anew.
    // Every try walks the same names, so two at once still make one.
    if (post && !r.ok && failures < 20 && (r.headers.get('Idempotent-Replayed') === 'true' || (await changed(r)))) {
      headers['Idempotency-Key'] = post.idempotency + '-' + ++failures;
      continue;
    }
    break;
  }
  if (r.status === 404 && !post) return null;
  if (!r.ok) throw new Error('stripe ' + r.status);
  return r.json();
}

// The key, for the Mac holding the nonce whose hash was the claim.
async function claim(url, env) {
  const nonce = url.searchParams.get('nonce') || '';
  if (!HEX64.test(nonce)) return json({ error: 'nonce' }, 400);
  const key = await env.LICENSES.get('claim:' + (await sha256hex(nonce)));
  return key ? json({ key }) : json({ pending: true }, 404);
}

// Where Checkout returns: the key, for the buyer to keep. The session id is
// Stripe's own and unguessable. It doesn't wait for the webhook: if Stripe
// says the session is paid, the key is signed here.
async function thanks(url, env) {
  const sid = url.searchParams.get('session_id') || '';
  if (!SESSION.test(sid)) return text('Not found', 404);
  let key = await env.LICENSES.get('session:' + sid);
  if (!key) {
    const s = await retrieve(sid, env);
    if (!s || !s.metadata || s.metadata.product !== 'sweeter' || s.status !== 'complete') return text('Not found', 404);
    if (isPaid(s)) key = await issue(s, env);
    else if (!s.payment_intent || s.payment_intent.status !== 'processing') return page('<h1>The payment didn’t go through</h1><p>You weren’t charged. Choose Unlock Sweeter… in Sweeter to try again.</p>');
  }
  if (!key) return page('<h1>Thank you!</h1><p>Your bank is still confirming the payment. Sweeter unlocks once it does; you can close this page.</p>');
  return page('<h1>Thank you!</h1><p>Sweeter unlocks on its own, within a minute or so, on the Mac you bought it from.</p>' +
    '<p>Your license key. Keep it to unlock Sweeter on your other Macs (Sweeter ▸ Enter License Key…):</p>' +
    '<p><code>' + escapeHtml(key) + '</code></p>');
}

function page(body) {
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<title>Sweeter</title><style>body{font:16px/1.5 -apple-system,system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 16px;color:#1d1d1f}' +
    'code{display:block;word-break:break-all;background:#f2f2f4;padding:12px;border-radius:8px;font-size:13px;user-select:all}</style></head><body>' +
    body + '</body></html>';
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// ---------- signing and checking ----------

async function getSigningKey(pkcs8Base64) {
  let k = signingKeyCache.get(pkcs8Base64);
  if (!k) {
    k = await crypto.subtle.importKey('pkcs8', fromBase64(pkcs8Base64), { name: 'Ed25519' }, false, ['sign']);
    if (signingKeyCache.size > 4) signingKeyCache.clear();
    signingKeyCache.set(pkcs8Base64, k);
  }
  return k;
}

async function getHmacKey(secret) {
  let k = hmacKeyCache.get(secret);
  if (!k) {
    k = await crypto.subtle.importKey('raw', ENC.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    if (hmacKeyCache.size > 4) hmacKeyCache.clear();
    hmacKeyCache.set(secret, k);
  }
  return k;
}

export async function signLicense(payload, pkcs8Base64) {
  const bytes = ENC.encode(JSON.stringify(payload));
  const key = await getSigningKey(pkcs8Base64);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key, bytes));
  return 'SWEETER-' + base64url(bytes) + '.' + base64url(sig);
}

// Stripe-Signature: "t=<unix>,v1=<hex hmac>[,v1=…]", the HMAC-SHA256 of
// "<t>.<body>" with the endpoint's secret, within five minutes.
export async function stripeSigned(raw, header, secret, now = Date.now()) {
  const parts = header.split(',').map((p) => p.split('='));
  const t = (parts.find(([k]) => k === 't') || [])[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length || !secret || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const key = await getHmacKey(secret);
  const mac = hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, ENC.encode(t + '.' + raw))));
  return sigs.some((s) => same(s, mac));
}

// ---------- helpers ----------

function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function sha256hex(s) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', ENC.encode(s))));
}

function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function base64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64(s) {
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function json(o, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

function text(s, status = 200) {
  return new Response(s, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
