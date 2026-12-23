// A checkout asked for again, against Stripe's sandbox: open, paid, expired.
// Needs one paid sandbox checkout (run.sh makes one).
import crypto from 'node:crypto'; import worker from '../worker.js';
const { privateKey } = crypto.generateKeyPairSync('ed25519'); const m = new Map();
const env = { STRIPE_SECRET_KEY: process.env.STRIPE_API_KEY, STRIPE_WEBHOOK_SECRET: 'x', STRIPE_PRICE_ID: process.env.PRICE, SITE: 'https://starl3xx.fun/sweeter', LICENSE_SIGNING_KEY: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), LICENSES: { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v) } };
const call = (p, i) => worker.fetch(new Request('http://127.0.0.1:8791/sweeter/license' + p, i), env);
const buy = async (c) => (await call('/checkout', { method: 'POST', body: JSON.stringify({ claim: c }) })).json();
const pair = () => { const n = crypto.randomBytes(32).toString('hex'); return [n, crypto.createHash('sha256').update(n).digest('hex')]; };
const [, c] = pair(); const [a, b] = await Promise.all([buy(c), buy(c)]); const d = await buy(c);
console.log('two at once and one later: one checkout', !!a.url && a.url === b.url && b.url.split('#')[0] === d.url.split('#')[0]);
const H = { Authorization: 'Bearer ' + process.env.STRIPE_API_KEY, 'Stripe-Version': '2026-12-16.endive' };
const all = (await (await fetch('https://api.stripe.com/v1/checkout/sessions?limit=20', { headers: H })).json()).data; const paid = all.find((s) => s.payment_status === 'paid');
console.log('paid session:', JSON.stringify({ subtotal: paid.amount_subtotal, tax: paid.total_details.amount_tax, total: paid.amount_total, tax_paid_by: paid.automatic_tax.liability, managed: paid.managed_payments.enabled }));
const [n, k] = pair(); m.set('open:' + k, paid.id); console.log('paid, asked again:', JSON.stringify(await buy(k)));
const t = await (await call('/thanks?session_id=' + paid.id)).text(); m.clear(); const u = await (await call('/thanks?session_id=' + paid.id)).text(); const key = (x) => x.match(/SWEETER-[\w.-]+/)?.[0]; console.log('same key from an empty store:', !!key(t) && key(t) === key(u));
// Expire the test checkouts left open.
let x = 0; for (const s of all.filter((s) => s.status === 'open')) { const r = await fetch('https://api.stripe.com/v1/checkout/sessions/' + s.id + '/expire', { method: 'POST', headers: H }); if (r.ok) x++; } console.log('left open, now closed:', x);
const e = pair()[1]; const o = await buy(e); const id = m.get('open:' + e); await fetch('https://api.stripe.com/v1/checkout/sessions/' + id + '/expire', { method: 'POST', headers: H }); const p = await buy(e); console.log('after an expired one, a new one:', !!p.url && m.get('open:' + e) !== id);
await fetch('https://api.stripe.com/v1/checkout/sessions/' + m.get('open:' + e) + '/expire', { method: 'POST', headers: H });
