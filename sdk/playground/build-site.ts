/**
 * Builds the static recorded-run site (GitHub Pages) with all evidence pre-rendered
 * into the HTML: every run, every tx hash with its stellar.expert link, the contract
 * IDs and the attestation links. No JavaScript is needed to read it.
 *
 * Usage (from sdk/):
 *   npx tsx playground/build-site.ts <out-dir>          build
 *   npx tsx playground/build-site.ts <out-dir> --check  build, then fail if the HTML says
 *                                                       "Loading" or lacks any hash/link
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { archive } from "../validation/archive.js";
import { resolve } from "node:path";
import { walkthroughHTML, walkthroughTxs, type Treasury } from "./walkthrough.js";
import "./recorded-view.js"; // defines globalThis.recordedHTML / deployedHTML

const REPO = "karagozemin/CODEPIN";
const here = (f: string) => new URL(f, import.meta.url);
const g = globalThis as unknown as {
  recordedHTML: (d: unknown, o: { blob?: string; fullHash?: boolean }) => string;
  deployedHTML: (d: unknown, repo: string) => string;
};

type Recorded = { runs: { id: string; contracts: Record<string, string>; steps: { tx?: string; closedAt?: string }[] }[] };
type Deployments = Record<"guard" | "pin", { id: string; wasm: string; deployTx: string }>;

function experimentLinks() {
  const { rows } = archive("swaps");
  const { receipts } = archive("browser");
  const link = (label: string, hash: string) => {
    if (!/^[0-9a-f]{64}$/.test(hash)) throw Error("Invalid transaction ID");
    return `<a href="https://stellar.expert/explorer/testnet/tx/${hash}">${label} · ${hash.slice(0, 8)}</a>`;
  };
  return [
    link("Old approval refused", rows.before.receipt.hash),
    link("Mid-call change", rows.post.receipt.hash),
    link("Debit cap", rows.over.receipt.hash),
    link("Credit floor", rows.short.receipt.hash),
    link("Exact terms", rows.exact.receipt.hash),
    link("Fresh approval", rows.fresh.receipt.hash),
    link("Held passkey swap", receipts[1].hash),
    link("Replacement passkey swap", receipts[2].hash),
  ];
}

export function renderSite() {
  const recorded = JSON.parse(readFileSync(here("./recorded.json"), "utf8")) as Recorded;
  const deployments = JSON.parse(readFileSync(here("../../deployments/testnet.json"), "utf8")) as Deployments;
  const treasury = JSON.parse(readFileSync(here("../../docs/evidence/treasury-testnet.json"), "utf8")) as Treasury;
  const template = readFileSync(here("./recorded.html"), "utf8");
  for (const m of ["<!--WALKTHROUGH-->", "<!--DEPLOYED-->", "<!--RECORDED-->"]) if (!template.includes(m)) throw new Error(`template lacks ${m}`);
  const html = template
    .replace("<!--V2-->", experimentLinks().join(" · "))
    .replace("<!--WALKTHROUGH-->", walkthroughHTML(treasury, recorded.runs.find((r) => r.id === "D2.31")!.steps))
    .replace("<!--DEPLOYED-->", g.deployedHTML(deployments, REPO))
    .replace("<!--RECORDED-->", g.recordedHTML(recorded, { blob: `https://github.com/${REPO}/blob/main/`, fullHash: true }));
  return { html, recorded, deployments, treasury };
}

/** Everything a reader without JavaScript must find in the HTML. Returns the problems. */
export function checkSite(html: string, recorded: Recorded, deployments: Deployments, treasury: Treasury): string[] {
  const problems: string[] = [];
  if (/Loading/i.test(html)) problems.push('contains "Loading"');
  if (/<!--(WALKTHROUGH|DEPLOYED|RECORDED)-->/.test(html)) problems.push("unfilled template marker");
  const need = (s: string, what: string) => { if (!html.includes(s)) problems.push(`missing ${what}: ${s}`); };
  for (const link of experimentLinks()) need(link, "V2 experiment link");
  for (const r of recorded.runs) {
    need(`${r.id}:`, "run heading");
    for (const id of Object.values(r.contracts)) need(`https://stellar.expert/explorer/testnet/contract/${id}`, "contract link");
    for (const s of r.steps) if (s.tx) {
      need(`>${s.tx}</a>`, "visible tx hash");
      need(`https://stellar.expert/explorer/testnet/tx/${s.tx}`, "tx link");
    }
  }
  for (const k of ["guard", "pin"] as const) {
    const d = deployments[k];
    need(d.id, `${k} contract ID`);
    need(d.wasm, `${k} Wasm hash`);
    need(`https://api.github.com/repos/${REPO}/attestations/sha256:${d.wasm}`, `${k} attestation link`);
    need(`https://stellar.expert/explorer/testnet/tx/${d.deployTx}`, `${k} deploy tx link`);
  }
  walkthroughTxs(treasury).forEach((txs, i) => {
    const panel = html.split(`id="walk-${i + 1}"`)[1]?.split("</section>")[0] ?? "";
    for (const tx of txs) if (!panel.includes(`https://stellar.expert/explorer/testnet/tx/${tx}`)) problems.push(`walkthrough step ${i + 1} lacks its tx link: ${tx}`);
  });
  if (/<script/i.test(html)) problems.push("contains a <script>; the static site must not need JavaScript");
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = resolve(process.argv[2] ?? "_site");
  const { html, recorded, deployments, treasury } = renderSite();
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}/index.html`, html);
  copyFileSync(here("./style.css"), `${out}/style.css`);
  copyFileSync(here("./logo.png"), `${out}/logo.png`);
  copyFileSync(here("./recorded.json"), `${out}/recorded.json`);
  copyFileSync(here("../../deployments/testnet.json"), `${out}/deployments.json`);
  const { buildReview } = await import("../../docs/pages-v2/build.mjs");
  buildReview(resolve(out, "v2"));
  (await import("./fleet-page.js")).buildFleet(resolve(out, "fleet"));
  const txs = recorded.runs.flatMap((r) => r.steps.filter((s) => s.tx)).length;
  console.error(`[site] wrote ${out}/index.html (${html.length} bytes): ${recorded.runs.length} runs, ${txs} txs`);
  if (process.argv.includes("--check")) {
    const problems = checkSite(html, recorded, deployments, treasury);
    for (const p of problems) console.error(`[site] FAIL ${p}`);
    if (problems.length) process.exit(1);
    console.error(`[site] check OK: no "Loading", no script, all ${txs} tx hashes visible and linked, contract IDs and attestation links present, every walkthrough step links its tx`);
  }
}
