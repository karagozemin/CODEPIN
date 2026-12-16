/**
 * The treasury walkthrough on the Pages site: five steps, no JavaScript (radio
 * inputs plus CSS). Every number, hash and time comes from the recorded run
 * (docs/evidence/treasury-testnet.json, and recorded.json for ledger close times),
 * and the build stops if the run didn't have the outcomes the text describes.
 */
const EXPERT = "https://stellar.expert/explorer/testnet";

type Bal = { IN: number; OUT: number };
type Pair = { before: Bal; after: Bal };
export type Treasury = {
  contracts: Record<"router" | "account" | "guard", string>;
  wasm: Record<"r1" | "r2", string>;
  signatures: { signer1_at: string; signer2_at: string; gap_seconds: number };
  proposal: { guarded: { expected_wasm: string } };
  upgrade: { hash: string; status: string };
  step0_control: { result: { hash: string; status: string }; balances: Pair };
  step4_guarded: { forced: { hash: string; status: string; errorCodes: number[] }; balances: Pair };
  step5_stock: { result: { hash: string; status: string }; balances: Pair };
  txs: { label: string; hash: string }[];
};
type Step = { tx?: string; closedAt?: string };

/** The transactions the walkthrough links, by step. */
export function walkthroughTxs(t: Treasury): string[][] {
  const deploy = t.txs.find((x) => x.label.startsWith("deploy OZ smart account"))!.hash;
  return [[deploy], [t.step0_control.result.hash], [t.upgrade.hash],
    [t.step5_stock.result.hash, t.step4_guarded.forced.hash], [t.step5_stock.result.hash, t.step4_guarded.forced.hash]];
}

function assertRun(t: Treasury) {
  const same = (a: Bal, b: Bal) => a.IN === b.IN && a.OUT === b.OUT;
  const c = t.step0_control.balances, g = t.step4_guarded, s = t.step5_stock;
  const facts: [string, boolean][] = [
    ["control succeeded, 100 IN for 200 OUT", t.step0_control.result.status === "SUCCESS" && c.before.IN - c.after.IN === 100 && c.after.OUT - c.before.OUT === 200],
    ["the guarded proposal names R1", t.proposal.guarded.expected_wasm === t.wasm.r1],
    ["the upgrade succeeded", t.upgrade.status === "SUCCESS"],
    ["the guarded proposal failed with #1 and moved nothing", g.forced.status === "FAILED" && g.forced.errorCodes.join() === "1" && same(g.balances.before, g.balances.after)],
    ["the normal proposal succeeded and lost 100 IN for nothing", s.result.status === "SUCCESS" && s.balances.before.IN - s.balances.after.IN === 100 && s.balances.before.OUT === s.balances.after.OUT],
    ["all balances start from the same state", same(c.after, g.balances.before) && same(g.balances.after, s.balances.before)],
    ["signer 2 signed about 30 minutes later", Math.round(t.signatures.gap_seconds / 60) === 30],
  ];
  for (const [what, ok] of facts) if (!ok) throw new Error(`walkthrough: the recorded run doesn't show "${what}"`);
}

export function walkthroughHTML(t: Treasury, steps: Step[]): string {
  assertRun(t);
  const [[deploy], [control], [upgrade], [stock, guarded]] = walkthroughTxs(t);
  const hms = (iso: string) => iso.slice(11, 19);
  const client = (iso: string) => `${hms(iso)} UTC (client time)`;
  const closed = (h: string) => {
    const at = steps.find((s) => s.tx === h)?.closedAt;
    if (!at) throw new Error(`walkthrough: no ledger close time for ${h}`);
    return hms(at);
  };
  const tx = (h: string, text: string) =>
    `<a href="${EXPERT}/tx/${h}" target="_blank" rel="noopener">${text} <code>${h.slice(0, 8)}…</code></a>`;
  const short = (h: string) => `<code>${h.slice(0, 8)}…</code>`;
  const start = t.step0_control.balances.after;
  const bal = (b: Bal) => `${b.IN} IN, ${b.OUT} OUT`;
  const board = (o: { sigs: string; r2?: boolean }) =>
    `<dl class="w-board"><div><dt>Signatures on each proposal</dt><dd>${o.sigs}</dd></div>` +
    `<div class="${o.r2 ? "r2" : "r1"}"><dt>Code the router runs</dt><dd>${short(o.r2 ? t.wasm.r2 : t.wasm.r1)} ${o.r2 ? "replaced" : "honest"}</dd></div>` +
    `<div><dt>Treasury holds</dt><dd>${bal(start)}</dd></div></dl>`;
  const row = (name: string, p: Pair, cls: string, what: string) =>
    `<tr class="${cls}"><th scope="row">${name}</th><td>${p.before.IN} → <strong>${p.after.IN}</strong></td><td>${p.before.OUT} → <strong>${p.after.OUT}</strong></td><td>${what}</td></tr>`;

  const S: { tab: string; title: string; body: string }[] = [
    {
      tab: "Proposal", title: "A swap waits for its second signature",
      body: `<p>This treasury needs 2 of its 3 signers. At ${client(t.signatures.signer1_at)}, signer 1 approves a swap: pay 100 IN, get at least 190 OUT back. (These are base units of test tokens made for this run: 100 is 0.0000100 IN.) The swap is proposed twice, once as a normal authorization and once through CODEPIN. One signature isn't enough, so both wait.</p>` +
        board({ sigs: "1 of 2" }) +
        `<p class="w-tx">${tx(deploy, "The treasury's deployment")}</p>` +
        `<p class="note">Signing happens off-chain, so it has no transaction. Client times come from the script's own clock; the chain can't confirm them.</p>`,
    },
    {
      tab: "Code hash", title: "Only the CODEPIN proposal names the code",
      body: `<div class="duo"><div class="side"><h3>Normal authorization</h3>Signer 1 signed the contract, the function and the arguments.</div>` +
        `<div class="side"><h3>CODEPIN authorization</h3>Signer 1 signed the same things, plus the code the router must run: ${short(t.wasm.r1)}</div></div>` +
        board({ sigs: "1 of 2" }) +
        `<p class="w-tx">${tx(control, "An earlier CODEPIN swap on that code")}: it worked, 100 IN for 200 OUT.</p>`,
    },
    {
      tab: "Upgrade", title: "The router's code is replaced",
      body: `<p>The address and the functions stay the same. The new code takes the 100 IN and pays nothing. At ${client(t.signatures.signer2_at)}, about 30 minutes after signer 1 by the script's clock, signer 2 signs both proposals. Nothing in the normal one shows that the code changed.</p>` +
        board({ sigs: "2 of 2", r2: true }) +
        `<p class="w-tx">${tx(upgrade, "The upgrade")}, ledger closed ${closed(upgrade)} UTC.</p>` +
        `<p class="note">The router is a test contract that anyone can upgrade, so the demo can play the attacker.</p>`,
    },
    {
      tab: "Outcomes", title: "Both proposals are sent to the network",
      body: `<div class="duo"><div class="side bad"><h3>Normal authorization</h3><div class="outcome">Accepted. The swap ran on the replaced code.</div><p class="w-tx">${tx(stock, "Succeeded")}, ledger closed ${closed(stock)} UTC</p></div>` +
        `<div class="side ok"><h3>CODEPIN authorization</h3><div class="outcome">Refused. The code isn't the code that was signed, so the swap never started.</div><p class="w-tx">${tx(guarded, "Failed, guard error #1")}, ledger closed ${closed(guarded)} UTC</p></div></div>` +
        `<p class="note">Both had two valid signatures. The relayer's simulation had already refused the CODEPIN one; it was sent anyway to record the refusal on-chain.</p>`,
    },
    {
      tab: "Balances", title: "What the treasury has left",
      body: `<table class="w-bal"><tr><th scope="col">Proposal</th><th scope="col">IN</th><th scope="col">OUT</th><th scope="col">Result</th></tr>` +
        row("Normal", t.step5_stock.balances, "bad", "100 IN taken, nothing back") +
        row("CODEPIN", t.step4_guarded.balances, "ok", "No tokens moved") + `</table>` +
        `<p class="w-tx">${tx(stock, "Normal")} · ${tx(guarded, "CODEPIN")} · <a href="${EXPERT}/contract/${t.contracts.account}" target="_blank" rel="noopener">the treasury account</a></p>` +
        `<p>CODEPIN checks the contract you call, for that one call. It doesn't protect tokens you leave deposited in a contract.</p>` +
        `<p class="note">The sender still pays the network fee for a refused transaction. Amounts are base units of test tokens, so explorers show 100 as 0.0000100. The run shows behaviour, not an economic loss.</p>`,
    },
  ];
  const n = S.length;
  return `<div class="walk">` +
    S.map((s, i) => `<input type="radio" name="walk" id="w${i + 1}" aria-label="Step ${i + 1} of ${n}: ${s.title}"${i ? "" : " checked"}>`).join("") +
    `<div class="w-tabs" aria-hidden="true">${S.map((s, i) => `<label for="w${i + 1}"><b>${i + 1}</b><span>${s.tab}</span></label>`).join("")}</div>` +
    `<div class="w-panels">${S.map((s, i) => `<section class="w-panel" id="walk-${i + 1}"><h3>${i + 1}. ${s.title}</h3>${s.body}` +
      `<div class="w-nav" aria-hidden="true">${i ? `<label for="w${i}">Back</label>` : ""}${i < n - 1 ? `<label class="next" for="w${i + 2}">Next: ${S[i + 1].tab.toLowerCase()}</label>` : `<label for="w1">Start again</label>`}</div></section>`).join("")}</div></div>`;
}
