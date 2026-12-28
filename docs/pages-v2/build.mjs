// Pages only. No wallet, signing, SDK runtime or remote build inputs.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const here = path => new URL(path, import.meta.url);
function snapshot(file, digest) {
  const data = readFileSync(here(file));
  assert.equal(createHash("sha256").update(data).digest("hex"), digest, file);
  return JSON.parse(data);
}
// receipts.json is the byte-identical sanitized export from the public RC.
// route.json selects public addresses, ledgers and balances from its test log and manifest.
const trial = snapshot("receipts.json", "11ff96eb5a3cabeed59c5b94cd797df152916e67662ff7770ad5e8c13784cb37");
const info = snapshot("route.json", "b44bf82088fa917c909b10b674d3ec98ff65947362f4810188c74255da6dd977");
const { receipts, setup } = trial;
const { route, wasm, accountTrial, session, balances, setupLedgers } = info;
const github = "https://github.com/karagozemin/CODEPIN";
const rc = github + "/blob/" + info.source;
const explorer = "https://stellar.expert/explorer/testnet";
const upgrade = { hash: setup.upgrade, ledger: setupLedgers[setup.upgrade] };
const brief = hash => hash.slice(0, 8) + "…" + hash.slice(-6);
const tx = (r, title) => `<a href="${explorer}/tx/${r.hash}" target="_blank" rel="noopener noreferrer">${title} ↗</a>`;
const signed = n => n > 0 ? "+" + n : String(n).replace("-", "−");
const delta = values => `${signed(values.IN)} IN &nbsp; ${signed(values.OUT)} OUT`;
const tabs = [
  ["exact", "Original approval", "100 IN → 200 OUT", "Both limits met", "The wallet approved the router and pool code, a maximum spend of 100 IN and a minimum return of 200 OUT.", "See the upgrade"],
  ["upgrade", "Pool code changed", "Router unchanged", "Same address, new code", "The pool upgrade raised the quote from 200 to 201 OUT. The router stayed the same. The held approval still named the original pool code.", "Check the old approval"],
  ["before", "Previous approval", "Rejected · No transfers", "Stopped before the swap", "The guard detected a different pool hash before calling the router. No IN or OUT moved. The relayer still paid the network fee.", "View the new approval"],
  ["fresh", "Explicit reapproval", "100 IN → 201 OUT", "New signature, same limits", "A fresh authorization accepted the new pool hash and used a new nonce. The recipient and both limits stayed fixed.", "Replay from start"],
];
function receipt(key) {
  const r = key === "upgrade" ? upgrade : receipts[key];
  const b = balances[key];
  return `<article class="record">
    <div class="line"><b>${key === "upgrade" ? "Pool upgrade" : r.guardError ? "Refused · #" + r.guardError : "Settled"}</b>
    ${tx(r, "Ledger " + r.ledger)}</div>
    <code>${r.hash}</code>
    ${b ? `<table><thead><tr><th>Base units</th><th>IN</th><th>OUT</th></tr></thead><tbody>
    <tr><th>Wallet</th><td>${b.before.input} → ${b.after.input}</td><td>${b.before.output} → ${b.after.output}</td></tr>
    <tr><th>Pool</th><td>${b.before.poolInput} → ${b.after.poolInput}</td><td>${b.before.poolOutput} → ${b.after.poolOutput}</td></tr>
    </tbody></table>` : r.wallet ? `<p>Wallet &nbsp; ${delta(r.wallet)}<br>Pool &nbsp; ${delta(r.pool)}</p>` : ""}
    ${r.feeStroops ? `<small>Network fee · ${r.feeStroops} stroops</small>` : ""}
  </article>`;
}
function address(label, id, hash) {
  return `<div class="contract"><b>${label}</b><a href="${explorer}/contract/${id}"><code>${id}</code></a>${hash ? `<small>Wasm SHA-256</small><code>${hash}</code>` : ""}</div>`;
}
function scene(key, index) {
  const r = key === "upgrade" ? upgrade : receipts[key];
  const [,title,result,heading,description,next] = tabs[index];
  return `<article class="scene" id="${key}">
    <div class="line"><span class="eyebrow">0${index+1} / 04 &nbsp; ${title}</span>${tx(r, "Ledger " + r.ledger)}</div>
    <h2>${heading}</h2><p>${description}</p>
    <div class="outcome"><strong>${result}</strong><button class="btn gold" data-next="${(index+1)%4}">${next} →</button></div>
  </article>`;
}
function group(title, body, label="") {
  return `<details><summary>${title}<span>${label}</span></summary><div class="inside">${body}</div></details>`;
}
function accountDetails(t) {
  return address("Owner and receiver", t.owner, wasm.account) + address("Router", t.router, wasm.router)
    + address("Pool at setup", t.pool, wasm.pool) + address("IN · Stellar Asset Contract", t.input)
    + address("OUT · Stellar Asset Contract", t.output);
}
function evidence() {
  const rules = setup.rules.map((hash,i)=>tx({hash}, ["Guard","Router","IN token"][i] + " · " + setupLedgers[hash])).join(" · ");
  return [
    ...tabs.map(([key,title,result]) => group(title, receipt(key), result)),
    group("Contract addresses & code", address("V2 guard", route.guard, wasm.guard) +
      tx({hash:setup.deploy}, "Deployment · " + setupLedgers[setup.deploy]) + accountDetails(route) +
      address("Pool after upgrade", route.pool, wasm.replacement)),
    group("Code changed during the call", `<p>The pool upgraded during payout. The final code check rolled the swap back.</p>${receipt("post")}`, "#4205"),
    group("Spend above the cap", `<p>The approved cap was 99 IN. The attempted debit was 100 IN. Both token changes rolled back.</p>${receipt("over")}`, "#4206"),
    group("Return below the floor", `<p>The pool offered 199 OUT against a minimum of 200. Both token changes rolled back.</p>${receipt("short")}`, "#4207"),
    group("Multisig & session key", `<h3>Two of three signers</h3>
      <p>A separate OpenZeppelin account required two signatures. The single-signature control failed in simulation only.</p>
      ${tx({hash:setup.account}, "Account setup · " + setupLedgers[setup.account])}${receipt("quorum")}
      <h3>Time-limited session</h3><p>Three call rules ran through ledger ${session.until}. The IN token rule allowed only the pool recipient and limited spending to 100 per 300 ledgers. This swap opted into V2. The session did not require V2 for every call.</p>
      ${rules}${receipt("session")}${accountDetails(accountTrial)}
      ${address("Threshold policy",session.threshold,wasm.threshold)}${address("Recipient policy",session.recipient,wasm.recipient)}${address("Spending policy",session.limit,wasm.limit)}`),
    group("Browser passkey trials", `<p>Two recorded Chrome trials used virtual WebAuthn authenticators with Smart Account Kit. Physical devices were not tested.</p>` +
      ["firstBrowser","browser"].map((k,i)=>`<h3>Trial ${i+1}</h3>${receipt(k+"0")}${receipt(k+"1")}${receipt(k+"2")}`).join("")),
    group("Warm-up & V1 control", `<p>Only this warmed pair supports the 7.05% fee difference. V1 cost 18,896 stroops and V2 cost 20,228. The complete signed envelopes measured 3,048 and 3,960 bytes. Their single authorization entries measured 1,212 and 1,668 bytes.</p>
      <h3>Warm-up</h3>${receipt("warm")}<h3>V1 comparison</h3>${receipt("v1")}`),
  ].join("");
}

export function buildReview(out) {
  assert.equal(Object.keys(receipts).length,16);
  assert.equal(route.guard, trial.guard);
  assert.equal(route.router, trial.router);
  assert.equal(route.pool, trial.pool);
  assert.deepEqual([wasm.router,wasm.pool,wasm.replacement],[trial.routerHash,trial.originalHash,trial.replacementHash]);
  assert.deepEqual([receipts.exact.ledger,upgrade.ledger,receipts.before.ledger,receipts.fresh.ledger],[6490048,6490057,6490058,6490061]);
  for(const [key,b] of Object.entries(balances)) {
    const diff = field => Number(b.after[field])-Number(b.before[field]);
    assert.deepEqual(receipts[key].wallet,{IN:diff("input"),OUT:diff("output")});
    assert.deepEqual(receipts[key].pool,{IN:diff("poolInput"),OUT:diff("poolOutput")});
  }
  const html = readFileSync(here("review.html"),"utf8")
    .replaceAll("{{rc}}",rc)
    .replace("{{steps}}",tabs.map(([key,title,result],i)=>`<a href="#${key}" data-index="${i}"><i>0${i+1}</i><span>${title}<strong>${result}</strong></span><b aria-hidden="true">→</b></a>`).join(""))
    .replace("{{scenes}}",tabs.map(([key],i)=>scene(key,i)).join(""))
    .replace("{{evidence}}",evidence())
    .replaceAll("{{router}}",wasm.router).replaceAll("{{original}}",wasm.pool).replaceAll("{{replacement}}",wasm.replacement)
    .replaceAll("{{routerShort}}",brief(wasm.router)).replaceAll("{{poolShort}}",brief(wasm.pool));
  assert(!html.includes("{{"));
  for(const hash of [...Object.values(receipts).map(r=>r.hash), ...Object.values(setup).flat()]) {
    assert(html.includes(explorer+"/tx/"+hash),hash);
  }
  mkdirSync(out+"/fonts",{recursive:true});
  for (const file of ["review.css","review.js","route.json","receipts.json","fonts/commit-mono-latin-400-normal.woff2",
    "fonts/host-grotesk-latin-wght-normal.woff2","fonts/commit-mono-LICENSE.txt","fonts/host-grotesk-LICENSE.txt"]) {
    copyFileSync(here(file),out+"/"+file);
  }
  copyFileSync(here("../../app/src/ui/style.css"),out+"/identity.css");
  copyFileSync(here("../../app/public/logo-512.png"),out+"/raven.png");
  writeFileSync(out+"/index.html",html);
}
