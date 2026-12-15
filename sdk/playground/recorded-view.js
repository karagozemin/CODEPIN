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

  /** opts: { blob?: string, fullHash?: boolean } */
  function recordedHTML(d, opts = {}) {
    return d.runs.map((r) => `<section class="run" id="run-${esc(r.id)}"><h3>${esc(r.id)}: ${esc(r.title)}</h3>` +
      `<dl class="ids">${Object.entries(r.contracts).map(([k, v]) => `<dt>${esc(k)}</dt><dd><a href="${EXPERT}/contract/${v}" target="_blank" rel="noopener">${esc(v)}</a></dd>`).join("")}</dl>` +
      `<table class="rec">${r.steps.map((s) => `<tr><td class="o"><span class="dot ${OUT[s.outcome] || "neutral"}"></span></td><td>${esc(s.what)}${s.detail ? `<div class="note">${esc(s.detail)}</div>` : ""}</td>` +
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
