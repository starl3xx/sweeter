// Sweeter's background script (Safari): fetches what X's page policy
// (connect-src, img-src) does not allow from the page. Tokens' pairs from
// DexScreener's public API, for a contract address the reader clicked or
// ticker cards on screen (up to 30 addresses, comma-separated); token logos
// from DexScreener, or GeckoTerminal and CoinGecko when DexScreener has
// none; whether an address is a wallet, a token, or an NFT, from
// PublicNode's public RPC; the latest Sweeter release on GitHub. Only valid
// input, only those hosts, no credentials.
(function () {
  'use strict';
  const api = globalThis.browser || globalThis.chrome;
  const ADDRESSES = /^(?:0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})(?:,(?:0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})){0,29}$/;
  const timeout = (ms) => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms || 8000) : undefined);

  // An image as a data: URL (X's page allows no other image host): images
  // only, 200 KB at most.
  function imageData(url) {
    return fetch(url, { credentials: 'omit', signal: timeout(8000) })
      .then((r) => {
        const len = Number(r.headers.get('content-length') || 0);
        if (len > 200000) return Promise.reject(new Error('too big'));
        return r.ok && /^image\//.test(r.headers.get('content-type') || '') ? r.arrayBuffer().then((b) => ({ b, type: r.headers.get('content-type').split(';')[0] })) : Promise.reject(new Error('HTTP ' + r.status));
      })
      .then(({ b, type }) => {
        if (b.byteLength > 200000) throw new Error('too big');
        let s = '';
        const bytes = new Uint8Array(b);
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return 'data:' + type + ';base64,' + btoa(s);
      });
  }
  // A token logo from DexScreener's image server. Only https on
  // dexscreener.com.
  function logo(url, sendResponse) {
    let u;
    try {
      u = new URL(String(url || ''));
    } catch (e) {
      return false;
    }
    if (u.protocol !== 'https:' || !/^(cdn|dd)\.dexscreener\.com$/.test(u.hostname)) return false;
    imageData(u.toString()).then((body) => sendResponse({ ok: true, body }), () => sendResponse({ ok: false }));
    return true;
  }
  // A token logo when DexScreener has none: GeckoTerminal's public API for
  // that network and address, then CoinGecko's small image. Only those
  // hosts, only valid networks and addresses.
  const GECKO_NETS = new Set(['eth', 'base', 'solana', 'arbitrum', 'optimism', 'polygon_pos', 'bsc', 'avax', 'blast', 'linea', 'zksync', 'hyperevm', 'unichain', 'abstract', 'sonic', 'robinhood', 'ink', 'berachain', 'mantle', 'scroll', 'tron', 'pulsechain', 'world-chain', 'apechain', 'monad', 'megaeth', 'plasma']);
  const ONE = /^(?:0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/;
  function geckoLogo(network, address, sendResponse) {
    if (!GECKO_NETS.has(network) || !ONE.test(String(address || ''))) return false;
    fetch('https://api.geckoterminal.com/api/v2/networks/' + network + '/tokens/' + address, { credentials: 'omit', headers: { accept: 'application/json' }, signal: timeout(8000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((j) => {
        const u = new URL(String((j && j.data && j.data.attributes && j.data.attributes.image_url) || ''));
        if (u.protocol !== 'https:' || !/^(coin-images|assets)\.coingecko\.com$/.test(u.hostname)) throw new Error('no image');
        u.pathname = u.pathname.replace('/large/', '/small/');
        return imageData(u.toString());
      })
      .then((body) => sendResponse({ ok: true, body }), () => sendResponse({ ok: false }));
    return true;
  }
  // The latest Sweeter release on GitHub, for Check for Updates: its tag,
  // the start of its notes, its page and its zip. Nothing is downloaded.
  function latestRelease(sendResponse) {
    fetch('https://api.github.com/repos/starl3xx/sweeter/releases/latest', { credentials: 'omit', headers: { accept: 'application/vnd.github+json' }, signal: timeout(10000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((j) => {
        const zip = (j.assets || []).find((a) => /\.zip$/i.test(a.name || ''));
        sendResponse({ ok: true, body: { tag: String(j.tag_name || ''), notes: String(j.body || '').slice(0, 2000), page: String(j.html_url || ''), zip: zip ? String(zip.browser_download_url || '') : '' } });
      })
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  // What an address is (lib/chain.js), asked of the chain itself through
  // PublicNode's public RPC. The only requests: eth_getCode ('code');
  // eth_getCode and seven fixed eth_calls ('evm', in lib/chain.js's order,
  // ids 8 per address); eth_getTransactionCount and eth_getBalance
  // ('account', ids 2 per address); Solana's getAccountInfo ('solana').
  // Ten valid addresses at most. The Mac app's ChainProbe sends the same.
  const RPC = {
    base: 'https://base-rpc.publicnode.com',
    ethereum: 'https://ethereum-rpc.publicnode.com',
    arbitrum: 'https://arbitrum-one-rpc.publicnode.com',
    optimism: 'https://optimism-rpc.publicnode.com',
    polygon: 'https://polygon-bor-rpc.publicnode.com',
    bsc: 'https://bsc-rpc.publicnode.com',
    robinhood: 'https://robinhood-rpc.publicnode.com',
    solana: 'https://solana-rpc.publicnode.com',
  };
  // supportsInterface(ERC-721), supportsInterface(ERC-1155), entryPoint(),
  // getThreshold(), decimals(), symbol(), name().
  const CALLS = ['0x01ffc9a780ac58cd00000000000000000000000000000000000000000000000000000000', '0x01ffc9a7d9b67a2600000000000000000000000000000000000000000000000000000000', '0xb0d691fe', '0xe75235b8', '0x313ce567', '0x95d89b41', '0x06fdde03'];
  function chainProbe(chain, op, addresses, sendResponse) {
    const list = String(addresses || '').split(',');
    if (!Object.prototype.hasOwnProperty.call(RPC, chain) || list.length > 10) return false;
    const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
    let batch;
    if (op === 'solana' && chain === 'solana' && list.every((a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a))) {
      batch = list.map((a, i) => rpc(i, 'getAccountInfo', [a, { encoding: 'jsonParsed' }]));
    } else if ((op === 'code' || op === 'evm' || op === 'account') && chain !== 'solana' && list.every((a) => /^0x[0-9a-fA-F]{40}$/.test(a))) {
      batch = op === 'code'
        ? list.map((a, i) => rpc(i, 'eth_getCode', [a, 'latest']))
        : op === 'account'
          ? list.flatMap((a, i) => [rpc(i * 2, 'eth_getTransactionCount', [a, 'latest']), rpc(i * 2 + 1, 'eth_getBalance', [a, 'latest'])])
          : list.flatMap((a, i) => [rpc(i * 8, 'eth_getCode', [a, 'latest'])].concat(CALLS.map((data, j) => rpc(i * 8 + j + 1, 'eth_call', [{ to: a, data }, 'latest']))));
    } else {
      return false;
    }
    fetch(RPC[chain], { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' }, body: JSON.stringify(batch), signal: timeout(8000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((body) => sendResponse({ ok: true, body }), () => sendResponse({ ok: false }));
    return true;
  }
  const ASSETS = new Set(['emoji-data.json', 'symbols-picker.json']);
  function loadAsset(name, sendResponse) {
    if (!ASSETS.has(name) || !api.runtime || !api.runtime.getURL) return false;
    fetch(api.runtime.getURL('src/ui/' + name))
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((body) => sendResponse({ ok: true, body }), () => sendResponse({ ok: false }));
    return true;
  }
  api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'asset') return loadAsset(String(msg.name || ''), sendResponse);
    if (msg && msg.type === 'chain') return chainProbe(String(msg.chain || ''), String(msg.op || ''), msg.addresses, sendResponse);
    if (msg && msg.type === 'latestRelease') return latestRelease(sendResponse);
    if (msg && msg.type === 'dexLogo') return logo(msg.url, sendResponse);
    if (msg && msg.type === 'geckoLogo') return geckoLogo(String(msg.network || ''), String(msg.address || ''), sendResponse);
    if (!msg || msg.type !== 'dex' || !ADDRESSES.test(String(msg.address || ''))) return false;
    fetch('https://api.dexscreener.com/latest/dex/tokens/' + msg.address, { credentials: 'omit', signal: timeout(8000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((body) => sendResponse({ ok: true, body }), () => sendResponse({ ok: false }));
    return true;
  });
})();
