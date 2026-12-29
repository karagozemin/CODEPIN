import { mkdirSync, writeFileSync } from "node:fs";
import record from "../../docs/review/fleet.json" with { type: "json" };
import { fleetView, movement } from "../review/fleet-view.js";
import { verifyFleet } from "../validation/fleet.js";

export function buildFleet(dir: string) {
  verifyFleet(record);
  const view = fleetView(record);
  if (!view) throw Error("Inconsistent fleet receipts");
  const { terms, reference, before, after, wasm, baseline, update, stale, fresh, unchanged } = record;
  const site = "https://codepin-app.vercel.app/#/";
  const repo = "https://github.com/karagozemin/CODEPIN/blob/main/";
  const receipt = (r: { hash: string; ledger: number }) =>
    `<a href="https://stellar.expert/explorer/testnet/tx/${r.hash}">Ledger ${r.ledger} ↗</a>`;
  const row = (name: string, r: typeof baseline | typeof stale, note = "") =>
    `<article><h3>${name}</h3>${note}<p>Wallet · ${movement(r)}</p>
    <p>Pool · ${r.before.poolInput} → ${r.after.poolInput} IN · ${r.before.poolOutput} → ${r.after.poolOutput} OUT</p>
    <p>${receipt(r.receipt)} · Fee ${r.receipt.feeStroops} stroops</p></article>`;
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Five pools · CODEPIN Testnet replay</title><style>
body{margin:32px auto;padding:0 5%;max-width:890px;color:#151a1e;background:#f3f5f6;font:17px/1.5 system-ui;overflow-wrap:anywhere}
a{color:#114e94}h1{font-size:clamp(34px,5vw,60px);line-height:1.06;letter-spacing:-.04em}h3{margin:0}p{margin:10px 0}
section,article{padding:20px;background:white;border-radius:16px;margin:10px 0}article:first-child{border-left:6px solid #edb012}article:last-child{grid-column:1/-1}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(310px,100%),1fr));gap:8px}
.pool{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:7px 0;border-top:1px solid #ddd}
mark{background:#ffd65b}small{font-size:14px}code{font-size:14px}summary{cursor:pointer}</style>
<main><b>CODEPIN</b> · Recorded Testnet · Unaudited · <a href="${site}fleet">Interactive replay</a>
<h1>One update. Five unchanged addresses.</h1>
<p>Which approval still works? Only pool 1 was selected from the five shared pools. The script capped spending at ${terms.maxDebit} IN and required ${terms.minCredit} OUT, in base units.</p>
<section><h2>One publisher → tag “fleet” → five pools</h2><code>${reference}</code>
<p>H1 · <code>${wasm.pool}</code><br>H2 · <code>${wasm.replacement}</code></p>
${before.pools
  .map(
    (
      p,
      i,
    ) => `<div class="pool"><strong>${i === 5 ? "Direct control" : i === 0 ? "<mark>Pool 1 · selected</mark>" : "Pool " + (i + 1)}</strong>
<span>H1 → ${i === 5 ? "H1" : "H2"} · ${p.quote} → ${after.pools[i].quote} OUT</span>
<a href="${site}contracts/${p.id}"><code>${p.id}</code></a></div>`,
  )
  .join("")}
<small>Client reads · ledgers ${before.ledger}–${before.through} and ${after.ledger}–${after.through}. Known demo members only.</small></section>
<div class="grid">${row("1 · Original swap settled", baseline)}
<article><h3>2 · One publication</h3><p>${receipt(update)} · The publisher changed the tag from H1 to H2. The router and all pool addresses stayed fixed.</p>
<p>The quote improved. The held signature still required H1.</p></article>
${row(`3 · Held swap refused · #${stale.receipt.firstContractError.code}`, stale,
    `<p>${view.comparison}<br>Pool 1 · Signed H1 → Observed H2</p><p>${view.reason} No swap tokens moved. The network fee was paid.</p>`)}
${row("Between approvals · Direct H1 pool", unchanged, "<p>A separate control swap changed the same wallet’s balances before the fresh swap.</p>")}
${row(`4 · Fresh approval · ${view.settlement}`, fresh, `<p>${view.renewal}</p><p>${view.limits}</p>`)}</div>
<p>The script used a disposable OZ account. Signing again does not revoke an earlier approval.</p>
<section><h2>Verify the route</h2>
${Object.entries({
  Guard: terms.guard,
  Router: terms.router,
  "Owner and receiver": terms.owner,
  IN: terms.input,
  OUT: terms.output,
})
  .map(([k, v]) => `<p>${k}<br><code>${v}</code></p>`)
  .join("")}
<p>Four pins cover the router, pool 1 and the two asset contracts. Pools 2–5 were observed only.</p>
<a href="fleet.json">XDR and observations</a> · <a href="${repo}docs/fleet.md">Verification guide</a> · <a href="../v2/">Earlier V2 replay</a> · <a href="../">V1</a></section></main></html>`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + "/index.html", html);
  writeFileSync(dir + "/fleet.json", JSON.stringify(record, null, 2) + "\n");
}
