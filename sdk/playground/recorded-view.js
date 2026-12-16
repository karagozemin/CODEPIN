// Renders recorded testnet runs (recorded.json) and the published deployments
// (deployments/testnet.json) as HTML strings. Shared by:
//  - the playground's "recorded run" view (browser, at runtime), and
//  - the static GitHub Pages site, pre-rendered at build time by build-site.ts (Node),
//    so the published HTML contains every run, tx hash and link without JavaScript.
// Pure: no keys, no network calls.
(function (root) {
  const EXPERT = "https://stellar.expert/explorer/testnet";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const OUT = { ok: "ok", bad: "bad", neutral: "neutral" };
  const txLink = (h, full) => `<a class="tx" href="${EXPERT}/tx/${h}" target="_blank" rel="noopener">${full ? h : `${h.slice(0, 8)}…`}</a>`;

  // opts.blob: e.g. "https://github.com/<owner>/<repo>/blob/main/" to link the raw evidence files.
  function sources(src, blob) {
    if (!blob) return `<code>${esc(src)}</code>`;
    return src.split(/,\s*/).map((f) => {
      const path = f.includes("/") ? f : `docs/evidence/${f}`;
      return `<a href="${blob}${path}" target="_blank" rel="noopener"><code>${esc(f)}</code></a>`;
    }).join(", ");
  }

  // On-chain steps show the ledger close time; off-chain steps show the client's own clock, labelled as such.
  const utc = (t) => `${t.slice(0, 10)} ${t.slice(11, 19)} UTC`;
  const timeNote = (s) =>
    s.closedAt ? `<div class="note">Ledger ${s.ledger} closed ${utc(s.closedAt)}</div>`
      : s.clientTime ? `<div class="note">${utc(s.clientTime)} by the signing client's clock (not verifiable on chain)</div>` : "";
  // A run can hold several scenarios on different accounts: name the account at each change.
  function scenarioRow(r, s, i) {
    if (!r.scenarios || (i > 0 && r.steps[i - 1].scenario === s.scenario)) return "";
    const c = r.scenarios[s.scenario];
    return `<tr><td colspan="3" class="sc"><strong>${esc(c.name)}</strong>${c.account ? `<br>account <a class="tx" href="${EXPERT}/contract/${c.account}" target="_blank" rel="noopener">${esc(c.account)}</a>` : ""}</td></tr>`;
  }

  /** opts: { blob?: string, fullHash?: boolean } */
  function recordedHTML(d, opts = {}) {
    return d.runs.map((r) => `<section class="run" id="run-${esc(r.id)}"><h3>${esc(r.id)}: ${esc(r.title)}</h3>` +
      `<dl class="ids">${Object.entries(r.contracts).map(([k, v]) => `<dt>${esc(k)}</dt><dd><a href="${EXPERT}/contract/${v}" target="_blank" rel="noopener">${esc(v)}</a></dd>`).join("")}</dl>` +
      `<table class="rec">${r.steps.map((s, i) => `${scenarioRow(r, s, i)}<tr><td class="o"><span class="dot ${OUT[s.outcome] || "neutral"}"></span></td><td>${esc(s.what)}${s.detail ? `<div class="note">${esc(s.detail)}</div>` : ""}${timeNote(s)}</td>` +
        `<td class="r"><span class="st ${s.status === "SUCCESS" ? "ok" : /^SIGNED/.test(s.status) ? "na" : "bad"}">${esc(s.status)}</span>${s.tx ? ` ${txLink(s.tx, opts.fullHash)}` : ""}</td></tr>`).join("")}</table>` +
      `<div class="note">Raw output: ${sources(r.source, opts.blob)}</div></section>`).join("");
  }

  /** deployments/testnet.json → definition list with attestation, CI-run and deploy-tx links. */
  function deployedHTML(d, repo) {
    return `<dl class="ids">` + ["guard", "pin"].map((k) => {
      const x = d[k];
      return `<dt>${k}</dt><dd><a href="${EXPERT}/contract/${x.id}" target="_blank" rel="noopener">${esc(x.id)}</a><br>` +
        `Wasm hash <code>${esc(x.wasm)}</code><br>` +
        `<a href="https://api.github.com/repos/${repo}/attestations/sha256:${x.wasm}" target="_blank" rel="noopener">attestation</a> · ` +
        `<a href="${esc(x.ciRun)}" target="_blank" rel="noopener">CI run</a> · commit <code>${esc(x.commit.slice(0, 7))}</code> · ` +
        `deploy tx <a class="tx" href="${EXPERT}/tx/${x.deployTx}" target="_blank" rel="noopener">${esc(x.deployTx)}</a></dd>`;
    }).join("") + `</dl>`;
  }

  root.recordedHTML = recordedHTML;
  root.deployedHTML = deployedHTML;
  // Browser helper kept for the playground.
  root.renderRecorded = (el, d, opts) => { el.innerHTML = recordedHTML(d, opts); };
})(typeof window !== "undefined" ? window : globalThis);
