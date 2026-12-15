// Renders recorded testnet runs (recorded.json). Shared by the playground's
// "recorded run" view and the static GitHub Pages page (recorded.html).
// Pure rendering: no keys, no network calls besides the caller's fetch of the JSON.
(function () {
  const EXPERT = "https://stellar.expert/explorer/testnet";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const txLink = (h) => `<a href="${EXPERT}/tx/${h}" target="_blank" rel="noopener">${h.slice(0, 8)}…</a>`;
  const OUT = { ok: "ok", bad: "bad", neutral: "neutral" };

  // opts.blob: e.g. "https://github.com/<owner>/<repo>/blob/main/" to link the raw evidence files.
  function sources(src, blob) {
    if (!blob) return `<code>${esc(src)}</code>`;
    return src.split(/,\s*/).map((f) => {
      const path = f.includes("/") ? f : `docs/evidence/${f}`;
      return `<a href="${blob}${path}" target="_blank" rel="noopener"><code>${esc(f)}</code></a>`;
    }).join(", ");
  }

  window.renderRecorded = function (el, d, opts = {}) {
    el.innerHTML = d.runs.map((r) => `<h3>${esc(r.id)}: ${esc(r.title)}</h3>` +
      `<dl class="ids">${Object.entries(r.contracts).map(([k, v]) => `<dt>${esc(k)}</dt><dd><a href="${EXPERT}/contract/${v}" target="_blank" rel="noopener">${esc(v)}</a></dd>`).join("")}</dl>` +
      `<table class="rec">${r.steps.map((s) => `<tr><td class="o"><span class="dot ${OUT[s.outcome] || "neutral"}"></span></td><td>${esc(s.what)}${s.detail ? `<div class="note">${esc(s.detail)}</div>` : ""}</td>` +
        `<td><span class="st ${s.status === "SUCCESS" ? "ok" : "bad"}">${esc(s.status)}</span>${s.tx ? ` ${txLink(s.tx)}` : ""}</td></tr>`).join("")}</table>` +
      `<div class="note">Raw output: ${sources(r.source, opts.blob)}</div>`).join("");
  };
})();
