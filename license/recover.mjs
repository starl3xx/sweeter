// A lost license key, made again. A key is made from its checkout alone, so
// this finds the paid checkout in Stripe and signs the same key; it stores
// and sends nothing. For the maintainer, on their own Mac:
//
//   STRIPE_KEY_FILE=… SIGNING_KEY_FILE=… node license/recover.mjs --live buyer@example.com
//
// Instead of the email used at checkout, it takes a payment (pi_…) or
// checkout (cs_…) id, for someone who no longer knows it: find their payment
// in Stripe's dashboard by its day and the card's last four digits. Without
// --live, it looks in Stripe's sandbox. A refunded or disputed purchase gets
// no key; --anyway makes it all the same.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isPaid, licenseKey } from './worker.js';

const VERSION = '2026-12-16.endive';

// The key the app checks signatures with (raw Ed25519, base64).
export function appPublicKey() {
  const swift = fs.readFileSync(new URL('../safari/Sweeter/Sweeter/Licensing.swift', import.meta.url), 'utf8');
  return /static let publicKey = "([^"]+)"/.exec(swift)[1];
}

function publicOf(signingKey) {
  const k = crypto.createPrivateKey({ key: Buffer.from(signingKey, 'base64'), format: 'der', type: 'pkcs8' });
  return crypto.createPublicKey(k).export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64');
}

const chargeOf = (s) => (s.payment_intent && s.payment_intent.latest_charge) || {};
// Why a paid purchase gets no key, or ''.
const problemOf = (s) => (chargeOf(s).disputed ? 'disputed' : chargeOf(s).refunded ? 'refunded' : '');

async function sessions(who, stripeKey) {
  const get = async (path, params) => {
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions' + path + '?' + new URLSearchParams(params), { method: 'GET', headers: { Authorization: 'Bearer ' + stripeKey, 'Stripe-Version': VERSION } });
    const o = await r.json().catch(() => ({}));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('Stripe: ' + ((o.error && o.error.message) || r.status));
    return o;
  };
  if (/^cs_(test|live)_[A-Za-z0-9]+$/.test(who)) {
    const s = await get('/' + who, { 'expand[]': 'payment_intent.latest_charge' });
    return s ? [s] : [];
  }
  const pay = /^pi_[A-Za-z0-9]+$/.test(who);
  if (!pay && !/^[^\s@]+@[^\s@]+$/.test(who)) throw new Error('Give an email address, or a pi_… or cs_… id.');
  const found = new Map();
  const search = async (filter, keep) => {
    for (let after = ''; ; ) {
      const page = await get('', { limit: '100', 'expand[]': 'data.payment_intent.latest_charge', ...filter, ...(after ? { starting_after: after } : {}) });
      const list = (page && page.data) || [];
      for (const s of list) if (keep(s)) found.set(s.id, s);
      if (!page || !page.has_more || !list.length) break;
      after = list[list.length - 1].id;
    }
  };
  await search({ [pay ? 'payment_intent' : 'customer_details[email]']: who }, () => true);
  // Stripe matches capitals in the email as the buyer typed them, and nobody
  // remembers those: without a good purchase so far, look through them all.
  if (!pay && ![...found.values()].some((s) => isPaid(s) && !problemOf(s))) {
    const same = who.toLowerCase();
    await search({ status: 'complete' }, (s) => ((s.customer_details && s.customer_details.email) || '').toLowerCase() === same);
  }
  return [...found.values()];
}

// Every Sweeter purchase of theirs: { id, day, email, problem, key }.
export async function recover({ who, stripeKey, signingKey, live, anyway, appKey }) {
  if (!(live ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/).test(stripeKey || '')) throw new Error(live ? 'With --live, the Stripe key must be a live one.' : 'The Stripe key isn’t a sandbox key. Add --live for real purchases.');
  let pub;
  try {
    pub = publicOf(signingKey || '');
  } catch (e) {
    throw new Error('The signing key can’t be read: it is the Ed25519 private key, PKCS#8 DER, in base64.');
  }
  // Sandbox purchases are free: with the real signing key, their keys would
  // unlock Sweeter. With any other, a buyer's key wouldn't.
  if (live && pub !== appKey) throw new Error('This signing key isn’t the one Sweeter checks (Licensing.publicKey): its keys wouldn’t work.');
  if (!live && pub === appKey) throw new Error('That is the real signing key. The sandbox needs another one.');
  const out = [];
  for (const s of await sessions(who.trim(), stripeKey)) {
    if (!isPaid(s) || !!s.livemode !== !!live) continue;
    const problem = problemOf(s);
    out.push({
      id: s.id,
      day: new Date(s.created * 1000).toLocaleDateString('en-CA'), // 2026-12-22, this Mac's day
      email: (s.customer_details && s.customer_details.email) || '',
      problem,
      partly: !problem && chargeOf(s).amount_refunded > 0,
      key: problem && !anyway ? '' : await licenseKey(s, signingKey),
    });
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : -1));
}

export function report(who, list) {
  if (!list.length) return 'No paid Sweeter purchase found for ' + who + '.\nAsk which email the Stripe (Link) receipt went to, or find the payment in Stripe and give its pi_… id.';
  const out = [];
  for (const p of list) {
    out.push('Bought ' + p.day + ' by ' + (p.email || 'someone without an email') + ' (' + p.id.slice(0, 16) + '…)' + (p.problem ? ', ' + p.problem : p.partly ? ', partly refunded' : ''));
    if (!p.key) out.push('  No key: the purchase was ' + p.problem + '. Add --anyway to make it all the same.');
  }
  const good = list.find((p) => p.key);
  if (good) {
    out.push('', 'Send it only to ' + (good.email || 'the buyer') + ', the address in Stripe, whoever asked:', '', 'Here is your Sweeter license key again. In Sweeter, choose Sweeter ▸ Enter License Key… and paste it:', '', good.key);
  }
  return out.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const who = args.find((a) => !a.startsWith('--'));
  const secret = (name, file) => (process.env[file] ? fs.readFileSync(process.env[file], 'utf8') : process.env[name] || '').trim();
  try {
    const odd = args.find((a) => a.startsWith('--') && !['--live', '--anyway'].includes(a));
    if (!who || odd) throw new Error('STRIPE_KEY_FILE=… SIGNING_KEY_FILE=… node license/recover.mjs [--live] [--anyway] <email, pi_… or cs_…>');
    console.log(report(who, await recover({ who, stripeKey: secret('STRIPE_SECRET_KEY', 'STRIPE_KEY_FILE'), signingKey: secret('LICENSE_SIGNING_KEY', 'SIGNING_KEY_FILE'), live: args.includes('--live'), anyway: args.includes('--anyway'), appKey: appPublicKey() })));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
