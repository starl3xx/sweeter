// Pays a sandbox checkout with Stripe's test card, in a browser with no
// window. PLAYWRIGHT is a node_modules folder that has playwright.
import { createRequire } from 'node:module'; const { chromium } = createRequire(process.env.PLAYWRIGHT + '/')('playwright');
const url = process.argv[2], dry = process.argv[3] === 'dry'; const b = await chromium.launch(); const p = await (await b.newContext({ locale: 'en-US', viewport: { width: 1200, height: 1300 } })).newPage();
let f;
const list = async () => console.log((await f.locator('input:visible,select:visible,button:visible').evaluateAll((e) => e.map((x) => [x.tagName, x.id, x.name, x.placeholder || x.getAttribute('aria-label') || x.textContent.slice(0, 30)].join('|')))).join('  ;  '));
try {
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 40 && !f; i++) { f = p.frames().find((x) => x.url().includes('elements-inner-habanero')); if (!f) await p.waitForTimeout(500); }
  const email = f.getByPlaceholder('you@example.com'); await email.waitFor({ timeout: 15000 }); await email.fill('buyer@example.com');
  await f.getByText('Card', { exact: true }).first().click(); await p.waitForTimeout(1500);
  const set = async (name, re, v) => { const l = f.locator(re).first(); if (await l.count() && await l.isVisible()) { if ((await l.evaluate((x) => x.tagName)) === 'SELECT') await l.selectOption(v); else await l.fill(v); } else console.log('no field', name); };
  await set('number', 'input[name="number"],input[autocomplete="cc-number"]', '4242424242424242');
  await set('expiry', 'input[name="expiry"],input[autocomplete="cc-exp"]', '1234');
  await set('cvc', 'input[name="cvc"],input[autocomplete="cc-csc"]', '123');
  await set('name', 'input[name="name"],input[autocomplete$="name"]', 'Test Buyer');
  await set('line1', 'input[name="addressLine1"],input[autocomplete$="address-line1"]', '1 Test Street'); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await set('city', 'input[name="locality"],input[autocomplete$="address-level2"]', 'Chicago');
  await set('state', 'select[name="administrativeArea"],select[autocomplete$="address-level1"]', 'IL');
  await set('zip', 'input[name="postalCode"],input[autocomplete$="postal-code"]', '60614');
  const opt = f.locator('input[name="linkOptIn"]'); if (await opt.count() && await opt.isChecked()) await opt.uncheck({ force: true });
  await p.waitForTimeout(2500); if (dry) await list(); await p.screenshot({ path: process.env.OUT + '/pay2.png' });
  if (!dry) { await f.locator('button[type="submit"]:visible').last().click({ timeout: 8000 });
    await p.waitForURL(/127\.0\.0\.1:8791/, { timeout: 25000 }); await p.waitForTimeout(500);
    console.log('PAID; thanks page:', (await p.locator('body').innerText()).replace(/SWEETER-\S+/, 'SWEETER-…').replace(/\s+/g, ' ')); }
} catch (e) { console.log('PAY FAILED', e.message.split('\n')[0]); }
await p.screenshot({ path: process.env.OUT + '/pay3.png' }); await b.close();
