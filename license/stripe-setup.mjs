// Sweeter's product and its $12 price in Stripe, made once (running it again
// changes nothing). Prints the price's id, for the Worker's STRIPE_PRICE_ID.
//
//   STRIPE_SECRET_KEY=… node license/stripe-setup.mjs          the sandbox
//   STRIPE_SECRET_KEY=… node license/stripe-setup.mjs --live   for real
const key = (process.env.STRIPE_SECRET_KEY || '').trim();
const live = process.argv.includes('--live');
if (!(live ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/).test(key)) {
  console.error(live ? 'STRIPE_SECRET_KEY must be a live key with --live.' : 'STRIPE_SECRET_KEY must be a sandbox key (or add --live).');
  process.exit(1);
}
const LOOKUP = 'sweeter_v1';

async function stripe(method, path, form) {
  const r = await fetch('https://api.stripe.com/v1/' + path, {
    method,
    headers: { Authorization: 'Bearer ' + key, 'Stripe-Version': '2026-12-16.endive', ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': 'sweeter-setup-' + path + '-1' } : {}) },
    body: form ? new URLSearchParams(form) : undefined,
  });
  const o = await r.json();
  if (!r.ok) throw new Error(o.error ? o.error.message : 'Stripe answered ' + r.status);
  return o;
}

let price = (await stripe('GET', 'prices?active=true&lookup_keys[]=' + LOOKUP)).data[0];
const had = !!price;
if (!price) {
  const product = await stripe('POST', 'products', {
    name: 'Sweeter',
    description: 'Sweeter for Mac, version 1. One payment, no subscription.',
    // Downloadable software, personal use: Managed Payments takes it.
    tax_code: 'txcd_10202000',
    'metadata[product]': 'sweeter',
  });
  price = await stripe('POST', 'prices', { product: product.id, unit_amount: '1200', currency: 'usd', tax_behavior: 'exclusive', lookup_key: LOOKUP });
}
if (price.unit_amount !== 1200 || price.currency !== 'usd' || price.tax_behavior !== 'exclusive') throw new Error('The price under ' + LOOKUP + ' is not $12 with tax on top.');
console.log((had ? 'already there: ' : 'made: ') + price.id + (price.livemode ? ' (live)' : ' (sandbox)'));
