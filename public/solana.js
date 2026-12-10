// solana.js — read-only Solana Intelligence: wallet connect (Phantom /
// wallet-standard), SOL + SPL balances via Solana JSON-RPC, address lookup,
// transaction history with Explorer links, evidence-gated treasury registry.
// No transaction is ever requested; nothing leaves the browser.

const esc = (s) =>
  String(s ?? '')
    .replaceAll('\u0026', '\u0026amp;')
    .replaceAll('\u003c', '\u0026lt;')
    .replaceAll('\u003e', '\u0026gt;')
    .replaceAll('\u0022', '\u0026quot;')
    .replaceAll('\u0027', '\u0026#39;');

// Public RPC endpoints — no credentials. User-selectable, persisted locally.
const RPCS = [
  { label: 'mainnet-beta (Solana)', url: 'https://api.mainnet-beta.solana.com' },
  { label: 'publicnode', url: 'https://solana-rpc.publicnode.com' },
  { label: 'drpc', url: 'https://solana.drpc.org' },
];
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const LS_RPC = 'td_rpc_endpoint';
const LS_META = 'td_token_meta';

let walletProvider = null;
let solPriceUsd = null;

let rpcIndex = 0;
function initRpcFromStorage() {
  const saved = localStorage.getItem(LS_RPC);
  const i = RPCS.findIndex((r) => r.url === saved);
  if (i >= 0) rpcIndex = i;
}
function rpcUrl() {
  return RPCS[rpcIndex].url;
}

function setRpcUrl(url) {
  localStorage.setItem(LS_RPC, url);
  const i = RPCS.findIndex((r) => r.url === url);
  rpcIndex = i >= 0 ? i : 0;
}

function readMetaCache() {
  try {
    return JSON.parse(localStorage.getItem(LS_META) || '{}');
  } catch {
    return {};
  }
}

function writeMetaCache(cache) {
  try {
    localStorage.setItem(LS_META, JSON.stringify(cache));
  } catch {
    /* quota — ignore */
  }
}

// Solana addresses are base58, 32-44 chars (no 0, O, I, l).
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function isValidSolanaAddress(addr) {
  return typeof addr === 'string' && B58.test(addr.trim());
}

async function rpcCall(url, method, params) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: controller.signal,
    });
    if (res.status === 429) throw new Error('RPC rate limited (429) — try another endpoint below.');
    const json = await res.json();
    if (json.error) throw new Error(`RPC ${method}: ${json.error.message}`);
    return json.result;
  } finally {
    clearTimeout(timer);
  }
}

async function rpc(method, params) {
  // Automatic failover: 2 attempts per endpoint, then rotate through the list.
  const attempts = RPCS.length * 2;
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await rpcCall(RPCS[rpcIndex].url, method, params);
    } catch (e) {
      lastErr = e;
      if (i % 2 === 1) rpcIndex = (rpcIndex + 1) % RPCS.length;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
  }
  throw lastErr;
}

const shortAddr = (a) => (a && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-6)}` : a || '–');
const fmtDate = (unixSec) => (unixSec ? new Date(unixSec * 1000).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '–');

// SPL metadata from Jupiter's public token list (no key). Cached in localStorage.
async function resolveTokenMeta(mints) {
  const cache = readMetaCache();
  const missing = mints.filter((m) => !cache[m]);
  if (missing.length) {
    await Promise.all(
      missing.map(async (mint) => {
        try {
          const res = await fetch(`https://api.jup.ag/tokens/v2/search?query=${encodeURIComponent(mint)}`);
          if (res.status === 429) {
            // Rate limited — leave unresolved; shortened mint is shown instead.
            cache[mint] = { symbol: null, name: null, rateLimited: true };
            return;
          }
          if (res.ok) {
            const arr = await res.json();
            const j = Array.isArray(arr) ? arr[0] : null;
            cache[mint] = { symbol: j?.symbol || null, name: j?.name || null };
          } else {
            cache[mint] = { symbol: null, name: null };
          }
        } catch {
          cache[mint] = { symbol: null, name: null };
        }
      })
    );
    writeMetaCache(cache);
  }
  return cache;
}

async function fetchWalletData(address) {
  let splFailed = false;
  let spl2022Failed = false;
  const [balance, splRes, spl2022Res, sigs] = await Promise.all([
    rpc('getBalance', [address]),
    rpc('getTokenAccountsByOwner', [address, { programId: TOKEN_PROGRAM }, { encoding: 'jsonParsed' }]).catch(() => {
      splFailed = true;
      return { value: [] };
    }),
    rpc('getTokenAccountsByOwner', [address, { programId: TOKEN_2022_PROGRAM }, { encoding: 'jsonParsed' }]).catch(() => {
      spl2022Failed = true;
      return { value: [] };
    }),
    rpc('getSignaturesForAddress', [address, { limit: 5 }]).catch(() => null),
  ]);
  // Merge classic SPL Token and Token-2022 accounts.
  const tokens = { value: [...(splRes.value || []), ...(spl2022Res.value || [])] };
  const mints = tokens.value.map((t) => t.account.data.parsed.info.mint);
  const meta = mints.length ? await resolveTokenMeta(mints) : {};
  return {
    sol: balance.value / 1e9,
    tokens,
    sigs,
    meta,
    // Partial-data flag: failed queries must never look like an empty wallet.
    partial: splFailed || spl2022Failed,
    programStatus: { splFailed, spl2022Failed },
  };
}

/** User-facing warning when a token-program query failed (data is incomplete). */
export function tokenPartialWarning(data) {
  if (!data?.partial) return '';
  const which = [
    data.programStatus?.splFailed ? 'classic SPL Token' : null,
    data.programStatus?.spl2022Failed ? 'Token-2022' : null,
  ]
    .filter(Boolean)
    .join(' and ');
  return (
    '<p class="fn-note" style="color:var(--warn)">⚠ Partial results: the ' +
    (which || 'token') +
    ' query failed after RPC retries and failover. Balances below may be incomplete — refresh or switch the RPC endpoint.</p>'
  );
}

function walletKpis(data) {
  const solUsd = solPriceUsd ? data.sol * solPriceUsd : null;
  document.querySelector('#wallet-kpis').innerHTML = [
    { label: 'SOL balance', value: data.sol.toLocaleString('en-US', { maximumFractionDigits: 4 }), sub: solUsd != null ? '\u2248 $' + solUsd.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' at snapshot price' : 'price unavailable' },
    { label: 'SPL token accounts', value: String(data.tokens.value.length), sub: 'SPL + Token-2022 via getTokenAccountsByOwner' },
    { label: 'Recent transactions', value: data.sigs ? String(data.sigs.length) : '\u2013', sub: 'getSignaturesForAddress (limit 5)' },
    { label: 'RPC endpoint', value: shortAddr(new URL(rpcUrl()).host), sub: 'configurable below' },
  ]
    .map((k) => `<div class="kpi"><div class="label">${esc(k.label)}</div><div class="value">${esc(k.value)}</div><div class="sub">${esc(k.sub)}</div></div>`)
    .join('');
}

function tokenTable(tokens, meta) {
  const rows = (tokens.value || []).map((t) => {
    const info = t.account.data.parsed.info;
    const amt = info.tokenAmount;
    const m = meta[info.mint] || {};
    const symbol = m.symbol || amt.symbol || shortAddr(info.mint);
    const name = m.name || 'unknown token';
    return `<tr><td>${esc(symbol)}</td><td>${esc(name)}</td><td class="num">${Number(amt.uiAmountString).toLocaleString('en-US', { maximumFractionDigits: 4 })}</td><td class="num" title="${esc(info.mint)}">${shortAddr(info.mint)}</td></tr>`;
  });
  if (!rows.length) return '<p class="empty">No SPL token accounts.</p>';
  return `<div class="table-wrap"><table><thead><tr><th>Symbol</th><th>Name</th><th>Balance</th><th>Mint</th></tr></thead><tbody>${rows.join('')}</tbody></table><p class="fn-note">Symbols and names resolved from mint addresses via Jupiter’s public token list; unresolved mints show a shortened address.</p>`;
}

function txList(sigs, address) {
  if (!sigs || !sigs.length) return '<p class="empty">No recent transactions found.</p>';
  const rows = sigs
    .map((s) => {
      const ok = s.err == null;
      return `<tr>
        <td class="num">${esc(fmtDate(s.blockTime))}</td>
        <td><span class="chip ${ok ? 'low' : 'crit'}">${ok ? 'SUCCESS' : 'FAILED'}</span></td>
        <td class="num" title="${esc(s.signature)}">${shortAddr(s.signature)}</td>
        <td><a href="https://solscan.io/tx/${esc(s.signature)}" target="_blank" rel="noopener" style="color:var(--accent2)">Solscan ↗</a> · <a href="https://explorer.solana.com/tx/${esc(s.signature)}" target="_blank" rel="noopener" style="color:var(--accent2)">Explorer ↗</a></td>
      </tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Status</th><th>Signature</th><th>Verify</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function walletDiagnostics() {
  const providers = [];
  if (window.phantom?.solana) providers.push('Phantom');
  if (window.solana) providers.push(window.solana.isPhantom ? 'window.solana (Phantom)' : 'window.solana (other)');
  if (window.solflare) providers.push('Solflare');
  if (Array.isArray(window.navigator?.wallets) && window.navigator.wallets.length) providers.push('wallet-standard:' + window.navigator.wallets.map((w) => w.name).join('|'));
  if (window.backpack) providers.push('Backpack');
  return {
    inIframe: window.self !== window.top,
    protocol: location.protocol,
    host: location.hostname,
    providers: providers.length ? providers.join(', ') : 'none detected',
  };
}

function humanizeWalletError(e) {
  const msg = String(e?.message || e || '');
  const code = e?.code;
  if (msg === 'embedded-frame' || window.self !== window.top) {
    return 'This page is embedded in an iframe (e.g. an editor preview pane) — Solana wallets refuse to connect there. Open the site in a real browser tab.';
  }
  if (code === 4001 || /user rejected/i.test(msg)) return 'Connection request rejected in the wallet. Click connect and approve in the popup.';
  if (/access forbidden/i.test(msg)) {
    return 'Wallet blocked the connection. Fixes, in order: (1) open the site in a real browser tab; (2) unlock the wallet extension; (3) check the site is not on the extension’s blocked list; (4) reload and keep the tab foreground while approving.';
  }
  if (/pending/i.test(msg) || code === -32002) return 'A connection request is already pending — check your wallet popup.';
  if (/rate limited|429/i.test(msg)) return 'RPC rate limit hit. Wait a moment or switch the RPC endpoint below.';
  if (/abort|timeout/i.test(msg)) return 'RPC request timed out. Try switching the RPC endpoint below.';
  return msg || 'Unknown wallet error';
}

/**
 * Wallet Standard discovery (spec-compliant):
 *  - navigator.wallets when the browser exposes it
 *  - the 'wallet-standard:app-ready' event, whose detail exposes register()
 * Resolves with [{ wallet, legacy }] for Solana-supporting wallets.
 */
function detectWalletStandard(timeoutMs = 1200) {
  const found = [];
  const add = (w) => {
    if (w && !found.includes(w) && w.chains?.some?.((c) => typeof c === 'string' && c.startsWith('solana:'))) found.push(w);
  };
  if (Array.isArray(window.navigator?.wallets)) {
    window.navigator.wallets.forEach(add);
    if (found.length) return Promise.resolve(found.map((w) => ({ wallet: w, legacy: null })));
  }
  return new Promise((resolve) => {
    const onReady = (event) => {
      if (typeof event?.detail?.register === 'function') event.detail.register(add);
    };
    window.addEventListener('wallet-standard:app-ready', onReady);
    setTimeout(() => {
      window.removeEventListener('wallet-standard:app-ready', onReady);
      resolve(found.map((w) => ({ wallet: w, legacy: null })));
    }, timeoutMs);
  });
}

/** Legacy injected providers (Phantom et al.) — fallback only. */
function detectLegacyProvider(timeoutMs = 1500) {
  const found = () => {
    const p = window.phantom?.solana || window.solana;
    return p && (p.isPhantom || p.isSolana || typeof p.connect === 'function') ? p : null;
  };
  if (found()) return Promise.resolve({ wallet: null, legacy: found() });
  return new Promise((resolve) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const p = found();
      if (p || Date.now() - t0 > timeoutMs) {
        clearInterval(iv);
        resolve({ wallet: null, legacy: p });
      }
    }, 150);
  });
}

/** standard:connect → first Solana account address. */
const SOLANA_CHAINS = ['solana:mainnet', 'solana:devnet', 'solana:testnet'];

/**
 * standard:connect → the first account that declares a Solana chain.
 * Multichain wallets can return non-Solana accounts first; those must not be
 * used for Solana data. Read-only: no signing is requested or performed.
 */
export async function connectWalletStandard(wallet) {
  const connectFeature = wallet.features['standard:connect'];
  if (!connectFeature) throw new Error('wallet does not support standard:connect');
  const result = await connectFeature.connect();
  const accounts = result?.accounts || [];
  if (!accounts.length) throw new Error('wallet returned no accounts');
  const solAccount = accounts.find((a) => Array.isArray(a.chains) && a.chains.some((c) => typeof c === 'string' && c.startsWith('solana:')));
  if (!solAccount) {
    const chains = accounts.flatMap((a) => a.chains || []).join(', ') || 'none';
    throw new Error(`no Solana-compatible account found (connected accounts support: ${chains})`);
  }
  return solAccount.address;
}

function renderRpcSelector() {
  const sel = document.querySelector('#rpc-select');
  if (!sel) return;
  sel.innerHTML = RPCS.map((r) => `<option value="${r.url}" ${r.url === rpcUrl() ? 'selected' : ''}>${esc(r.label)}</option>`).join('');
  sel.onchange = () => {
    setRpcUrl(sel.value);
    const s = document.querySelector('#wallet-status');
    if (s && s.textContent.startsWith('Connected')) s.textContent = 'RPC switched — reconnect to refresh.';
    walletKpisRefresh();
  };
}

function walletKpisRefresh() {
  const kpis = document.querySelector('#wallet-kpis');
  if (kpis) kpis.innerHTML = '';
}

export async function initSolana(latest) {
  initRpcFromStorage();
  solPriceUsd = latest?.assets?.solana?.priceUsd ?? null;
  renderRpcSelector();

  // Surface environment problems before the user clicks.
  const status = document.querySelector('#wallet-status');
  if (window.self !== window.top) {
    status.innerHTML =
      'Embedded preview detected — wallets cannot connect inside an iframe. <a href="' + esc(location.href) + '" target="_blank" rel="noopener" style="color:var(--accent2)">Open in a new tab ↗</a>';
  } else {
    const p = window.phantom?.solana || window.solana;
    status.textContent = p ? 'Wallet detected — click connect' : 'Not connected (no wallet detected yet — install one and reload)';
  }

  document.querySelector('#wallet-connect').addEventListener('click', async () => {
    status.textContent = 'Detecting wallet…';
    try {
      if (window.self !== window.top) throw new Error('embedded-frame');
      let address;
      let via = 'wallet-standard';
      const standard = await detectWalletStandard();
      if (standard.length) {
        address = await connectWalletStandard(standard[0].wallet);
      } else {
        via = 'legacy-provider';
        const legacy = await detectLegacyProvider();
        if (!legacy.legacy) {
          const d = walletDiagnostics();
          status.innerHTML = `No Solana wallet detected (context: ${d.protocol}//${d.host}, providers: ${d.providers}). Install a wallet, ensure the extension is enabled on this site, then reload.`;
          return;
        }
        walletProvider = legacy.legacy;
        const res = await legacy.legacy.connect();
        address = res.publicKey.toString();
      }
      status.textContent = `Connected: ${address} (read-only, ${via})`;
      const data = await fetchWalletData(address);
      walletKpis(data);
      document.querySelector('#wallet-tokens').innerHTML = tokenPartialWarning(data) + tokenTable(data.tokens, data.meta);
      document.querySelector('#wallet-txs').innerHTML = txList(data.sigs, address);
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
    if (!isValidSolanaAddress(addr)) {
      out.innerHTML = '<p class="empty">Not a valid Solana address (base58, 32–44 characters, no 0/O/I/l). Nothing was queried.</p>';
      return;
    }
    out.innerHTML = '<p class="empty">Querying mainnet via ' + esc(rpcUrl()) + ' …</p>';
    try {
      const data = await fetchWalletData(addr);
      const solUsd = solPriceUsd ? data.sol * solPriceUsd : null;
      out.innerHTML =
        `<div class="kpis"><div class="kpi"><div class="label">SOL balance</div><div class="value">${data.sol.toLocaleString('en-US', { maximumFractionDigits: 4 })}</div><div class="sub">${solUsd != null ? '\u2248 $' + solUsd.toLocaleString('en-US', { maximumFractionDigits: 2 }) : ''}</div></div>` +
        `<div class="kpi"><div class="label">SPL accounts</div><div class="value">${data.tokens.value.length}</div><div class="sub">token accounts</div></div></div>` +
        tokenPartialWarning(data) +
        tokenTable(data.tokens, data.meta) +
        txList(data.sigs, addr) +
        `<p class="fn-note">Verify independently: <a href="https://solscan.io/account/${esc(addr)}" target="_blank" rel="noopener" style="color:var(--accent2)">Solscan ↗</a> · <a href="https://explorer.solana.com/address/${esc(addr)}" target="_blank" rel="noopener" style="color:var(--accent2)">Explorer ↗</a></p>`;
    } catch (e) {
      out.innerHTML = `<p class="empty">Lookup failed: ${esc(humanizeWalletError(e))}</p>`;
    }
  });

  // Verified treasury registry — evidence-gated; empty by design.
  try {
    const res = await fetch('data/solana-treasuries.json');
    const registry = res.ok ? await res.json() : { entries: [] };
    const entries = registry.entries || [];
    const body = document.querySelector('#registry-body');
    body.innerHTML = entries.length
      ? entries
          .map(
            (r) => `<tr><td>${esc(r.name)}</td><td class="num" title="${esc(r.address)}">${shortAddr(r.address)}</td><td>${esc(r.network || 'mainnet-beta')}</td><td>${esc(r.confidence)}</td><td>${esc(r.verificationStatus)}</td><td class="num">${esc(r.lastReviewed || '\u2013')}</td><td><a href="${esc(r.evidenceUrl)}" target="_blank" rel="noopener" style="color:var(--accent2)">evidence ↗</a></td></tr>`
          )
          .join('')
      : '<tr><td colspan="7" class="empty">No addresses registered. An entry appears here only with an independent evidence link and a stated confidence level — wallets are never attributed to companies without proof.</td></tr>';
    const fn = document.querySelector('#fn-registry');
    if (fn)
      fn.textContent = `Registry policy: address, network, evidence URL, confidence and verification status are required fields; last-reviewed dates must be current. Source file: public/data/solana-treasuries.json (${entries.length} entries).`;
  } catch {
    /* registry unavailable — leave empty state */
  }
}
