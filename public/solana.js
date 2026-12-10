// solana.js — read-only Solana Intelligence: wallet connect (Phantom /
// wallet-standard), SOL + SPL balances via public RPC, address lookup.
// No transaction is ever requested; nothing leaves the browser.

const esc = (s) => String(s ?? '').replaceAll(/&/g, '&').replaceAll(/</g, '<').replaceAll(/>/g, '>').replaceAll(/"/g, '"');
const RPC = 'https://api.mainnet-beta.solana.com';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

let walletProvider = null;
let solPriceUsd = null;

/** Wallet extensions inject asynchronously — poll briefly for a provider. */
function detectProvider(timeoutMs = 1500) {
  const found = () => {
    const p = window.phantom?.solana || window.solana;
    return p && (p.isPhantom || p.isSolana || typeof p.connect === 'function') ? p : null;
  };
  if (found()) return Promise.resolve(found());
  return new Promise((resolve) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const p = found();
      if (p || Date.now() - t0 > timeoutMs) {
        clearInterval(iv);
        resolve(p);
      }
    }, 150);
  });
}

function humanizeWalletError(e) {
  const msg = String(e?.message || e || '');
  const code = e?.code;
  if (msg === 'embedded-frame' || window.self !== window.top) {
    return 'This page is embedded in an iframe (e.g. an editor preview pane) — Solana wallets refuse to connect there. Open the site in a real browser tab.';
  }
  if (code === 4001 || /user rejected/i.test(msg)) return 'Connection request rejected in the wallet. Click connect and approve in the popup.';
  if (/access forbidden/i.test(msg)) {
    return 'Wallet blocked the connection. Fixes, in order: (1) open https://deskfortreasury.vercel.app/ in a real browser tab (not an embedded preview); (2) unlock the Phantom extension; (3) in Phantom settings check the site is not on the blocked list; (4) reload this page and keep it in the foreground while approving.';
  }
  if (/pending/i.test(msg) || code === -32002) return 'A connection request is already pending — check your wallet popup.';
  return msg || 'Unknown wallet error';
}

async function rpc(method, params) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json.result;
}

const shortAddr = (a) => (a && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-6)}` : a || '–');

async function fetchWalletData(address) {
  const [balance, tokens, sigs] = await Promise.all([
    rpc('getBalance', [address]),
    rpc('getTokenAccountsByOwner', [address, { programId: TOKEN_PROGRAM }, { encoding: 'jsonParsed' }]),
    rpc('getSignaturesForAddress', [address, { limit: 5 }]).catch(() => null),
  ]);
  return { sol: balance.value / 1e9, tokens, sigs };
}

function walletKpis(data) {
  const solUsd = solPriceUsd ? data.sol * solPriceUsd : null;
  document.querySelector('#wallet-kpis').innerHTML = [
    { label: 'SOL balance', value: data.sol.toLocaleString('en-US', { maximumFractionDigits: 4 }), sub: solUsd != null ? `\u2248 $${solUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })} at snapshot price` : 'price unavailable' },
    { label: 'SPL token accounts', value: String(data.tokens.value.length), sub: 'parsed via getTokenAccountsByOwner' },
    { label: 'Recent transactions', value: data.sigs ? String(data.sigs.length) : '\u2013', sub: 'getSignaturesForAddress (limit 5)' },
  ]
    .map((k) => `<div class="kpi"><div class="label">${esc(k.label)}</div><div class="value">${esc(k.value)}</div><div class="sub">${esc(k.sub)}</div></div>`)
    .join('');
}

function tokenList(tokens) {
  const rows = (tokens.value || []).map((t) => {
    const info = t.account.data.parsed.info;
    const amt = info.tokenAmount;
    return `<tr><td>${shortAddr(info.mint)}</td><td class="num">${Number(amt.uiAmountString).toLocaleString('en-US', { maximumFractionDigits: 4 })}</td><td class="num">${esc(amt.symbol || '')}</td></tr>`;
  });
  if (!rows.length) return '<p class="empty">No SPL token accounts.</p>';
  return `<div class="table-wrap"><table><thead><tr><th>Token mint</th><th>Balance</th><th>Symbol</th></tr></thead><tbody>${rows.join('')}</tbody></div>`;
}

export async function initSolana(latest) {
  solPriceUsd = latest?.assets?.solana?.priceUsd ?? null;

  // Surface environment problems before the user clicks.
  const status = document.querySelector('#wallet-status');
  if (window.self !== window.top) {
    status.innerHTML =
      'Embedded preview detected — wallets cannot connect inside an iframe. <a href="' + window.location.href + '" target="_blank" rel="noopener" style="color:var(--accent2)">Open in a new tab ↗</a>';
  } else {
    const p = window.phantom?.solana || window.solana;
    status.textContent = p ? 'Wallet detected — click connect' : 'Not connected (no wallet detected yet — install one and reload)';
  }

  function walletDiagnostics() {
  const inIframe = window.self !== window.top;
  const providers = [];
  if (window.phantom?.solana) providers.push('Phantom');
  if (window.solana) providers.push(window.solana.isPhantom ? 'window.solana (Phantom)' : 'window.solana (other wallet)');
  if (window.solflare) providers.push('Solflare');
  if (window.backpack) providers.push('Backpack');
  return {
    inIframe,
    protocol: location.protocol,
    host: location.hostname,
    providers: providers.length ? providers.join(', ') : 'none detected',
  };
}

document.querySelector('#wallet-connect').addEventListener('click', async () => {
    const status = document.querySelector('#wallet-status');
    status.textContent = 'Detecting wallet…';
    try {
      if (window.self !== window.top) throw new Error('embedded-frame');
      const provider = await detectProvider();
      if (!provider) {
        const d = walletDiagnostics();
        status.innerHTML = `No Solana wallet detected (page context: ${d.protocol}//${d.host}, providers: ${d.providers}). Install a wallet, make sure the extension is enabled on this site, then reload.`;
        return;
      }
      walletProvider = provider;
      const res = await provider.connect();
      const address = res.publicKey.toString();
      status.textContent = `Connected: ${address} (read-only)`;
      const data = await fetchWalletData(address);
      walletKpis(data);
      const wrap = document.querySelector('#wallet-tokens');
      if (wrap) wrap.innerHTML = tokenList(data.tokens);
    } catch (e) {
      const d = walletDiagnostics();
      status.innerHTML = `Connection failed: ${esc(humanizeWalletError(e))} <span style="opacity:.75">(${d.inIframe ? 'embedded frame' : 'top-level tab'}, providers: ${d.providers})</span> <a href="https://phantom.com/download" target="_blank" rel="noopener" style="color:var(--accent2)">Get Phantom ↗</a>`;
    }
  });

  document.querySelector('#addr-lookup').addEventListener('click', async () => {
    const out = document.querySelector('#addr-result');
    const addr = document.querySelector('#addr-input').value.trim();
    if (!addr) {
      out.innerHTML = '<p class="empty">Enter an address first.</p>';
      return;
    }
    out.innerHTML = '<p class="empty">Querying mainnet-beta…</p>';
    try {
      const data = await fetchWalletData(addr);
      const solUsd = solPriceUsd ? data.sol * solPriceUsd : null;
      out.innerHTML =
        `<div class="kpis"><div class="kpi"><div class="label">SOL balance</div><div class="value">${data.sol.toLocaleString('en-US', { maximumFractionDigits: 4 })}</div><div class="sub">${solUsd != null ? '\u2248 $' + solUsd.toLocaleString('en-US', { maximumFractionDigits: 2 }) : ''}</div></div>` +
        `<div class="kpi"><div class="label">SPL accounts</div><div class="value">${data.tokens.value.length}</div><div class="sub">token accounts</div></div></div>` +
        tokenList(data.tokens) +
        `<p class="fn-note">Verify independently: <a href="https://solscan.io/account/${addr}" target="_blank" rel="noopener" style="color:var(--accent2)">solscan.io ↗</a> · <a href="https://explorer.solana.com/address/${addr}" target="_blank" rel="noopener" style="color:var(--accent2)">explorer.solana.com ↗</a></p>`;
    } catch (e) {
      out.innerHTML = `<p class="empty">Lookup failed: ${esc(e.message || e)}. Check the address and try again.</p>`;
    }
  });

  // Verified registry — only independently-evidenced entries may be seeded.
  const registry = [];
  const body = document.querySelector('#registry-body');
  body.innerHTML = registry.length
    ? registry
        .map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${shortAddr(r.address)}</td><td>${esc(r.confidence)}</td><td><a href="${esc(r.evidence)}" target="_blank" rel="noopener" style="color:var(--accent2)">evidence ↗</a></td></tr>`)
        .join('')
    : '<tr><td colspan="4" class="empty">No addresses registered yet. Entries require an independent evidence link and a confidence label — a wallet is never attributed to a company without proof.</td></tr>';
  document.querySelector('#fn-registry').textContent =
    'Registry rule: an address may be listed only with a public, independent evidence link (company filing, official announcement, or on-chain multisig documentation) and a stated confidence level. Unverified addresses can still be inspected above via Solscan/Explorer links.';
}