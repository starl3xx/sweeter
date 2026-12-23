// The license server end to end, without Stripe or Cloudflare: a test key,
// an in-memory KV, and a stand-in for Stripe's API. node license/test.mjs
//
// With an argument, it also writes a key and its public key there, for the
// app's verifier to check (license/README.md).
import crypto from 'node:crypto';
import fs from 'node:fs';
import worker, { stripeSigned } from './worker.js';
import { appPublicKey, recover, report } from './recover.mjs';

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
  } catch (e) {
    failed++;
    console.log('FAIL ' + name + '\n    ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n    ') : e));
  }
}
const ok = (v, msg) => {
  if (!v) throw new Error(msg || 'expected truthy');
};
const eq = (a, b, msg) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
};

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const rawPublic = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64');
const store = new Map();
const env = {
  STRIPE_SECRET_KEY: 'sk_test_x',
  STRIPE_WEBHOOK_SECRET: 'whsec_test',
  STRIPE_PRICE_ID: 'price_test',
  SITE: 'https://starl3xx.fun/sweeter',
  LICENSE_SIGNING_KEY: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  LICENSES: {
    get: async (k) => (store.has(k) ? store.get(k).v : null),
    put: async (k, v, o) => void store.set(k, { v, o }),
  },
};
// A stand-in for Stripe: sessions by id, one per idempotency key.
const sent = [];
const sessions = new Map();
const byKey = new Map();
let down = false;
let failing = false; // Stripe answers, with an error it then keeps
const busy = new Set();
const failed500 = new Set();
const mismatch = new Set();
let made = 0;
globalThis.fetch = async (u, init) => {
  const url = new URL(u);
  sent.push({ u: String(u), init });
  if (down) return new Response('{}', { status: 503 });
  const answer = (o, status = 200) => new Response(JSON.stringify(o), { status });
  if (init.method === 'GET' && url.pathname.endsWith('/sessions')) {
    // A list, a page of two at a time; the email exactly as typed.
    const q = url.searchParams;
    const is = (name, v) => !q.has(name) || q.get(name) === v;
    const all = [...sessions.values()].filter((s) => is('status', s.status) && is('payment_intent', s.payment_intent && s.payment_intent.id) && is('customer_details[email]', s.customer_details && s.customer_details.email));
    const from = q.has('starting_after') ? all.findIndex((s) => s.id === q.get('starting_after')) + 1 : 0;
    return answer({ data: all.slice(from, from + 2), has_more: all.length > from + 2 });
  }
  if (init.method === 'GET') {
    const s = sessions.get(url.pathname.split('/').pop());
    return s ? answer(s) : answer({ error: { code: 'resource_missing' } }, 404);
  }
  const idem = init.headers['Idempotency-Key'];
  // As Stripe does: the same request while the first is under way is a 409.
  if (busy.has(idem)) return answer({ error: { code: 'idempotency_key_in_use' } }, 409);
  if (mismatch.has(idem)) return answer({ error: { type: 'idempotency_error' } }, 400);
  if (failed500.has(idem)) return new Response('{}', { status: 500, headers: { 'Idempotent-Replayed': 'true' } });
  if (failing) {
    failed500.add(idem);
    return answer({}, 500);
  }
  if (!byKey.has(idem)) {
    busy.add(idem);
    await new Promise((go) => setTimeout(go, 50));
    busy.delete(idem);
    const f = new URLSearchParams(init.body);
    const id = 'cs_test_made' + String(++made).padStart(6, '0');
    const s = { id, url: 'https://checkout.stripe.com/c/pay/' + id, status: 'open', payment_status: 'unpaid', created: Math.floor(Date.now() / 1000), client_reference_id: f.get('client_reference_id'), metadata: { product: f.get('metadata[product]'), edition: f.get('metadata[edition]') } };
    sessions.set(id, s);
    byKey.set(idem, s);
  }
  return answer(byKey.get(idem));
};
const pay = (id) => Object.assign(sessions.get(id), { status: 'complete', payment_status: 'paid', url: null });

const BASE = 'https://starl3xx.fun/sweeter/license';
const call = (path, init) => worker.fetch(new Request(BASE + path, init), env);
const nonce = crypto.randomBytes(32).toString('hex');
const claim = crypto.createHash('sha256').update(nonce).digest('hex');
const signedEvent = (event, secret = env.STRIPE_WEBHOOK_SECRET, t = Math.floor(Date.now() / 1000)) => {
  const raw = JSON.stringify(event);
  const mac = crypto.createHmac('sha256', secret).update(t + '.' + raw).digest('hex');
  return { method: 'POST', body: raw, headers: { 'Stripe-Signature': 't=' + t + ',v1=' + mac } };
};
const event = (id, type = 'checkout.session.completed') => ({ type, data: { object: { id, payment_status: 'paid', metadata: { product: 'sweeter' } } } });
const checkout = async (c) => (await call('/checkout', { method: 'POST', body: JSON.stringify({ claim: c }) })).json();
const newClaim = () => {
  const n = crypto.randomBytes(32).toString('hex');
  return { nonce: n, claim: crypto.createHash('sha256').update(n).digest('hex') };
};
const first = 'cs_test_made000001';
const parse = (key) => {
  const [p, s] = key.slice('SWEETER-'.length).split('.');
  const b = (x) => Buffer.from(x.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  return { payload: b(p), sig: b(s) };
};

await test('checkout makes a Stripe session for the claim', async () => {
  const r = await call('/checkout', { method: 'POST', body: JSON.stringify({ claim }), headers: { 'Content-Type': 'application/json' } });
  eq(r.status, 200);
  const o = await r.json();
  ok(o.url.startsWith('https://checkout.stripe.com/'));
  const form = new URLSearchParams(sent[0].init.body);
  eq(form.get('client_reference_id'), claim);
  eq(form.get('mode'), 'payment');
  eq(form.get('line_items[0][price]'), 'price_test');
  eq(form.get('metadata[product]'), 'sweeter');
  // Stripe sells it and files the tax; it refuses these with that on.
  eq(form.get('managed_payments[enabled]'), 'true');
  eq(sent[0].init.headers['Stripe-Version'], '2026-12-16.endive');
  for (const k of form.keys()) ok(!/^(automatic_tax|tax_id_collection|payment_method_types|adaptive_pricing|invoice_creation|payment_intent_data)/.test(k), k);
  ok(form.get('success_url').startsWith(BASE + '/thanks?session_id='));
});

await test('checkout refuses anything but a 64-hex claim', async () => {
  for (const c of ['', 'abc', claim.toUpperCase(), claim + '0', null]) {
    const r = await call('/checkout', { method: 'POST', body: JSON.stringify({ claim: c }) });
    eq(r.status, 400, String(c));
  }
});

await test('nothing to claim before the payment', async () => {
  eq((await call('/claim?nonce=' + nonce)).status, 404);
});

await test('a webhook with a wrong or old signature is refused', async () => {
  eq((await call('/webhook', signedEvent(event(first), 'whsec_other'))).status, 400);
  eq((await call('/webhook', signedEvent(event(first), undefined, Math.floor(Date.now() / 1000) - 600))).status, 400);
  eq((await call('/webhook', { method: 'POST', body: JSON.stringify(event(first)) })).status, 400);
  eq((await call('/claim?nonce=' + nonce)).status, 404);
});

await test('asking again gives the same open checkout, never a second one', async () => {
  const a = await checkout(claim);
  const [b, c] = await Promise.all([checkout(claim), checkout(claim)]);
  eq([a.url, b.url, c.url], Array(3).fill(sessions.get(first).url));
  const o = newClaim();
  const [d, e] = await Promise.all([checkout(o.claim), checkout(o.claim)]);
  ok(d.url && d.url === e.url, 'two first requests at once');
  eq(made, 2);
});

await test('the event is not believed: an unpaid, foreign or unknown session signs nothing', async () => {
  // The event says paid; Stripe says it isn't.
  eq((await call('/webhook', signedEvent(event(first)))).status, 200);
  sessions.set('cs_test_other00001', { id: 'cs_test_other00001', status: 'complete', payment_status: 'paid', created: 1, metadata: { product: 'griddle' } });
  eq((await call('/webhook', signedEvent(event('cs_test_other00001')))).status, 200);
  eq((await call('/webhook', signedEvent(event('cs_test_nobody0001')))).status, 200);
  ok(![...store.keys()].some((k) => k.startsWith('session:') || k.startsWith('claim:')));
});

await test('Stripe out of reach: an error, so it is tried again', async () => {
  down = true;
  eq((await call('/webhook', signedEvent(event(first)))).status, 500);
  eq((await call('/checkout', { method: 'POST', body: JSON.stringify({ claim }) })).status, 500);
  down = false;
  eq(made, 2, 'no new session');
});

let key = '';
await test('a paid checkout: the Mac with the nonce claims a valid key', async () => {
  pay(first);
  eq((await call('/webhook', signedEvent(event(first)))).status, 200);
  const r = await call('/claim?nonce=' + nonce);
  eq(r.status, 200);
  key = (await r.json()).key;
  ok(/^SWEETER-[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key), key);
  const { payload, sig } = parse(key);
  ok(crypto.verify(null, payload, publicKey, sig), 'signature');
  const o = JSON.parse(payload);
  eq([o.v, o.p, o.e], [1, 'sweeter', 1]);
  ok(/^[0-9a-f-]{36}$/.test(o.id) && Math.abs(o.t - Date.now() / 1000) < 60);
  eq(Object.keys(o).sort(), ['e', 'id', 'p', 't', 'v'], 'nothing personal in the key');
  eq(store.get('claim:' + claim).o, { expirationTtl: 604800 });
});

await test('a repeated webhook keeps the same key, even with nothing stored', async () => {
  await call('/webhook', signedEvent(event(first)));
  eq((await (await call('/claim?nonce=' + nonce)).json()).key, key);
  store.delete('session:' + first);
  store.delete('claim:' + claim);
  await Promise.all([call('/webhook', signedEvent(event(first))), call('/webhook', signedEvent(event(first, 'checkout.session.async_payment_succeeded')))]);
  eq((await (await call('/claim?nonce=' + nonce)).json()).key, key);
});

await test('a paid checkout asked for again gives its key, not another charge', async () => {
  store.delete('claim:' + claim);
  eq(await checkout(claim), { paid: true });
  eq((await (await call('/claim?nonce=' + nonce)).json()).key, key);
  eq(made, 2);
});

await test('a slow payment waits; a failed or expired one can be tried again', async () => {
  const o = newClaim();
  const u = (await checkout(o.claim)).url;
  const id = u.split('/').pop();
  Object.assign(sessions.get(id), { status: 'complete', url: null, payment_intent: { status: 'processing' } });
  eq(await checkout(o.claim), { processing: true });
  ok((await (await call('/thanks?session_id=' + id)).text()).includes('still confirming'));
  sessions.get(id).payment_intent.status = 'requires_payment_method';
  ok((await (await call('/thanks?session_id=' + id)).text()).includes('didn’t go through'));
  const second = (await checkout(o.claim)).url;
  ok(second && second !== u);
  sessions.get(second.split('/').pop()).status = 'expired';
  const third = (await checkout(o.claim)).url;
  ok(third && third !== second && third !== u);
});

await test('another nonce claims nothing', async () => {
  eq((await call('/claim?nonce=' + crypto.randomBytes(32).toString('hex'))).status, 404);
  eq((await call('/claim?nonce=' + claim)).status, 404, 'the claim itself is not the nonce');
  eq((await call('/claim?nonce=xyz')).status, 400);
});

await test('the thanks page shows the key, before the webhook too', async () => {
  ok((await (await call('/thanks?session_id=' + first)).text()).includes(key));
  store.delete('session:' + first);
  ok((await (await call('/thanks?session_id=' + first)).text()).includes(key));
  for (const id of ['cs_test_zzzzzzzzzz', 'cs_test_other00001', 'cs_test_made000002', '<script>']) eq((await call('/thanks?session_id=' + id)).status, 404, id);
});

await test('an error Stripe keeps does not block the next try', async () => {
  const o = newClaim();
  const go = () => call('/checkout', { method: 'POST', body: JSON.stringify({ claim: o.claim }) });
  failing = true;
  eq([(await go()).status, (await go()).status], [500, 500]);
  failing = false;
  const before = made;
  const [a, b] = await Promise.all([checkout(o.claim), checkout(o.claim)]);
  ok(a.url && a.url === b.url, 'one checkout, for two tries at once');
  eq(made, before + 1);
  // The price changed after a failure: Stripe refuses the old name.
  const n = newClaim();
  mismatch.add('sweeter-' + n.claim + '-first');
  ok((await checkout(n.claim)).url);
});

await test('a tampered key fails the signature', async () => {
  const { payload, sig } = parse(key);
  const o = JSON.parse(payload);
  o.e = 9;
  ok(!crypto.verify(null, Buffer.from(JSON.stringify(o)), publicKey, sig));
});

await test('stripeSigned takes any of several v1 signatures', async () => {
  const t = Math.floor(Date.now() / 1000);
  const mac = crypto.createHmac('sha256', 's').update(t + '.x').digest('hex');
  ok(await stripeSigned('x', 't=' + t + ',v1=' + 'a'.repeat(64) + ',v1=' + mac, 's'));
  ok(!(await stripeSigned('x', 't=' + t + ',v1=' + 'a'.repeat(64), 's')));
});

await test('a lost key is made again from the purchase, by email or payment', async () => {
  const buyer = { customer_details: { email: 'buyer@example.com' } };
  Object.assign(sessions.get(first), buyer, { payment_intent: { id: 'pi_1', status: 'succeeded', latest_charge: { refunded: false, disputed: false, amount_refunded: 0 } } });
  const more = (id, o) => sessions.set(id, Object.assign({ id, status: 'complete', payment_status: 'paid', created: 1000, metadata: { product: 'sweeter', edition: '1' } }, buyer, o));
  more('cs_test_unpaid001', { status: 'expired', payment_status: 'unpaid' });
  more('cs_test_foreign01', { metadata: { product: 'griddle' } });
  more('cs_test_refund001', { created: 2000, payment_intent: { id: 'pi_2', latest_charge: { refunded: true, amount_refunded: 1200 } } });
  const o = { stripeKey: 'sk_test_x', signingKey: env.LICENSE_SIGNING_KEY, live: false, appKey: appPublicKey() };
  for (const who of ['buyer@example.com', ' Buyer@Example.com ', 'pi_1', first]) {
    const good = (await recover({ who, ...o })).filter((p) => p.key);
    eq(good.map((p) => p.key), [key], who);
  }
  const all = await recover({ who: 'buyer@example.com', ...o });
  eq(all.map((p) => [p.id, p.problem, !!p.key]), [[first, '', true], ['cs_test_refund001', 'refunded', false]]);
  ok(report('x', all).includes(key) && report('x', all).includes('only to buyer@example.com'));
  // Whatever capitals the buyer typed, and past the first page of purchases;
  // one refunded under the address as given doesn't end the search.
  sessions.get(first).customer_details = { email: 'Buyer@Example.com' };
  for (const who of ['buyer@example.com', 'BUYER@example.com', 'Buyer@Example.com']) eq((await recover({ who, ...o })).filter((p) => p.key).map((p) => p.key), [key], who);
  const second = sessions.get('cs_test_refund001').payment_intent.latest_charge;
  Object.assign(second, { refunded: false, disputed: true });
  eq((await recover({ who: 'buyer@example.com', ...o })).map((p) => [p.problem, !!p.key]).sort(), [['', true], ['disputed', false]], 'disputed');
  Object.assign(second, { refunded: true, disputed: false });
  eq(await recover({ who: 'uyer@example.com', ...o }), []);
  const refunded = (await recover({ who: 'pi_2', ...o, anyway: true }))[0];
  ok(refunded.key && refunded.key !== key);
  ok(report('x@example.com', await recover({ who: 'x@example.com', ...o })).startsWith('No paid Sweeter purchase'));
  eq(await recover({ who: 'cs_test_nobody0001', ...o }), []);
  // A stranger's id, a live key without --live, the wrong signing key, or
  // the real one in the sandbox: no key.
  const refuses = async (why, x) => {
    let said = '';
    await recover({ who: first, ...o, ...x }).catch((e) => (said = e.message));
    ok(why.test(said), why + ' / ' + said);
  };
  await refuses(/email address/, { who: 'Nadia' });
  await refuses(/isn’t a sandbox key/, { stripeKey: 'sk_live_x' });
  await refuses(/must be a live/, { live: true });
  await refuses(/isn’t the one Sweeter checks/, { live: true, stripeKey: 'rk_live_x' });
  await refuses(/real signing key/, { appKey: rawPublic });
  await refuses(/can’t be read/, { signingKey: 'bm8=' });
  // A sandbox checkout is never answered as a live one.
  eq(await recover({ who: first, ...o, live: true, stripeKey: 'sk_live_x', appKey: rawPublic }), []);
  ok(!sent.slice(-1)[0].init.body, 'nothing is changed at Stripe');
});

await test('oversized checkout and webhook bodies are rejected with 413', async () => {
  eq((await call('/checkout', { method: 'POST', body: 'x'.repeat(5000) })).status, 413);
  eq((await call('/webhook', { method: 'POST', body: 'x'.repeat(300000) })).status, 413);
});

if (process.argv[2]) {
  fs.writeFileSync(process.argv[2], JSON.stringify({ key, publicKey: rawPublic }));
}
console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
