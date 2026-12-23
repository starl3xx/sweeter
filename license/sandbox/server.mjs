// The Worker on this Mac, with a throwaway signing key and a store in memory.
import http from 'node:http'; import crypto from 'node:crypto'; import fs from 'node:fs'; import worker from '../worker.js';
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'); fs.writeFileSync(process.env.OUT + '/pub', publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64'));
const m = new Map(); const env = { STRIPE_SECRET_KEY: process.env.STRIPE_API_KEY, STRIPE_WEBHOOK_SECRET: fs.readFileSync(process.env.OUT + '/whsec', 'utf8').trim(), STRIPE_PRICE_ID: process.env.PRICE, SITE: 'https://starl3xx.fun/sweeter', LICENSE_SIGNING_KEY: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), LICENSES: { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v) } };
http.createServer(async (q, r) => { const c = []; for await (const x of q) c.push(x); const body = Buffer.concat(c);
  const h = { 'Content-Type': 'application/json' }; if (q.headers['stripe-signature']) h['Stripe-Signature'] = q.headers['stripe-signature'];
  const x = await worker.fetch(new Request('http://127.0.0.1:8791' + q.url, { method: q.method, body: body.length ? body : undefined, headers: h }), env);
  if (!q.url.includes('/claim')) console.log(q.method, q.url.split('?')[0], x.status, q.url.includes('webhook') ? JSON.parse(body).type + ' api=' + JSON.parse(body).api_version : '');
  r.statusCode = x.status; r.setHeader('Content-Type', x.headers.get('content-type')); r.end(Buffer.from(await x.arrayBuffer())); }).listen(8791, '127.0.0.1', () => console.log('up'));
