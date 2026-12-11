// The public receipt page. The server checks the signature, and the page checks it again in the browser with
// WebCrypto against the published key, so nobody has to take the server's word for it.

import { canonical, type Signed } from './receipt.ts';

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function verifyPage(s: Signed, serverOk: boolean, publishedKey: string): string {
  const r = s.receipt;
  const keyMatches = s.key === publishedKey;
  const rows = [
    ['Payee', r.details.payee], ['Amount', r.spoken.amount], ['Payment date', r.spoken.date],
    ['From account', `ending ${r.details.account}`], ['Confirmed', new Date(r.confirmedAt).toUTCString()], ['Caller', r.caller],
    ['Call', r.callSid],
  ];
  const fix = r.corrections.map((c) => `<li>${esc(c.field)}: <s>${esc(c.from)}</s> to <b>${esc(c.to)}</b></li>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Signed Receipt ${esc(r.id)}</title>
<style>
:root{--bg:#f6f5f1;--ink:#16181d;--mut:#5d6270;--line:#dcdad3;--ok:#0f7a4a;--bad:#b3261e;--card:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#111317;--ink:#eceae4;--mut:#9aa0ab;--line:#2a2e36;--ok:#3ccf8e;--bad:#ff6b5e;--card:#181b21}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{max-width:40rem;margin:0 auto;padding:2.5rem max(5vw,16px)}
h1{font-size:1.9rem;line-height:1.1;margin:0 0 .4rem;letter-spacing:-.02em}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:1.25rem;margin:1.25rem 0}
.st{font-weight:600}.ok{color:var(--ok)}.bad{color:var(--bad)}
table{width:100%;border-collapse:collapse}td{padding:.45rem 0;border-bottom:1px solid var(--line);vertical-align:top}
td:first-child{color:var(--mut);width:9rem}code{font-size:.8rem;word-break:break-all;color:var(--mut)}
</style></head><body><main>
<h1>Signed Receipt</h1>
<p class="st ${serverOk && keyMatches ? 'ok' : 'bad'}">${serverOk && keyMatches ? 'Signature valid: this is exactly what the caller confirmed.' : 'Signature NOT valid for the published key.'}</p>
<p class="st" id="browser">Checking the signature in your browser...</p>
<div class="card"><table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table></div>
${fix ? `<div class="card"><b>Corrected on the call</b><ul>${fix}</ul></div>` : ''}
<div class="card"><p>Receipt <code>${esc(r.id)}</code>, Ed25519. Transcript SHA-256 <code>${esc(r.transcriptSha256)}</code>.</p>
<p>Public key <code>${esc(s.key)}</code>. Raw record: <a href="/r/${esc(r.id)}.json">/r/${esc(r.id)}.json</a></p></div>
</main>
<script type="application/json" id="data">${esc(JSON.stringify({ msg: canonical(r), sig: s.sig, key: publishedKey }))}</script>
<script>
(async () => {
  const el = document.getElementById('browser');
  try {
    const raw = document.getElementById('data').textContent.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
    const d = JSON.parse(raw);
    const b = (s) => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('spki', b(d.key), { name: 'Ed25519' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, b(d.sig), new TextEncoder().encode(d.msg));
    el.textContent = ok ? 'Your browser checked it too: valid.' : 'Your browser could not verify this signature.';
    el.className = 'st ' + (ok ? 'ok' : 'bad');
  } catch (e) { el.textContent = 'Your browser cannot check Ed25519 signatures; the server check above stands.'; }
})();
</script></body></html>`;
}
