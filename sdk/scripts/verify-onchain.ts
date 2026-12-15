/**
 * Checks the README "Verify on chain" table against testnet:
 *  - each contract's current executable (RPC getLedgerEntries) equals the listed Wasm hash;
 *  - each transaction exists with the listed outcome (Horizon, which keeps full testnet history).
 * Usage (from sdk/): npx tsx scripts/verify-onchain.ts > ../docs/evidence/verify-onchain.json
 * Exit 1 if anything differs. Note: testnet is reset from time to time; after a reset
 * these entries are gone, and stellar.expert's archive is the remaining record.
 */
import { Networks } from "@stellar/stellar-sdk";
import { Net } from "../src/net.js";
import { executableOf } from "../src/chain.js";

export const H = {
  guard: "08f2526656c61da89a4c48722a8bec272f3f0afb4faf65f6d615634fa1146364",
  pin: "5d5f144d20c0d6963d30501ae765f0030726db1095cdcd371556255f67bb40ef",
};
export const CONTRACTS = [
  { what: "CODEPIN guard (Day 2: R4(B), R5(B))", id: "CAAOC2PBKLFLKWLRHYADJWSGXQFBOTEQJCMUXWBVUEAO4OID7TT6MDXV", wasm: H.guard },
  { what: "CODEPIN guard (playground run, D2.14)", id: "CBPSHTOQQLRXYAPQH3ZCR7TARK3HPKAX7EIXTXUTLQKJIY5QIQAKZSLS", wasm: H.guard },
  { what: "CODEPIN pin (D on testnet, D2.13)", id: "CBR5N6KERHYUKFAYPOCCBAWPOZAJZAPL7L2KAR55NHXOHPQDYQPA6IY6", wasm: H.pin },
  { what: "CODEPIN pin (playground run, D2.14)", id: "CACV3JCV6B6TJTDWSDKUAJBQMAVGJAGNYHS23LPIPOORS6KVNLLQHBKF", wasm: H.pin },
];
export const TXS = [
  { what: "R1 premise: signature made for H, re-simulated after the upgrade to H2, honored", hash: "58919352c69cd91edf9a5078f47e96975a995ff3839930a1e79cb0c66ff5f740", ok: true, ref: "D2.6" },
  { what: "fx-router: router replaced with malicious R2", hash: "80d14533ebb3af3ee27f3c0ec38ed814aeb495f62699f34883aaace584681efb", ok: true, ref: "D2.14" },
  { what: "fx-router stock signature: input lost (IN 1000→900, OUT 0)", hash: "e83e592d2acec22809fadab2ea0f0f9584a994c35e2edf374839ed13143e3ce3", ok: true, ref: "D2.14" },
  { what: "fx-router guarded signature: rejected by the guard (#1)", hash: "9f27c56e5d134ed513a055801cbd4aa7ed55b8449203cc7f97a59262dbc22559", ok: false, ref: "D2.14" },
  { what: "R4(B): guarded tx after the target's upgrade, rejected (#1)", hash: "5648b6e1be9e369ab192eec955b48a697aaec3c2a025febaeaaae82d15d466dc", ok: false, ref: "D2.6" },
  { what: "R5(B): guarded call to a masquerading target, rejected (#1)", hash: "36df5b052d7f4cfd7408b66ae4aad292f204fa231861f724f40ad4cadc841429", ok: false, ref: "D2.6" },
  { what: "D4a: session swap after the router's upgrade, rejected by the pin (#4106)", hash: "88c49745303c11de0f5ad0d08a29b7b3585e8f1a6067e5f362e485cacd22c108", ok: false, ref: "D2.13" },
  { what: "D4b: session call to a masquerading target, rejected by the pin (#4106)", hash: "afb9f1c0e181c61e45d9f8b98288a79c12f4d063530276786085c9f9b38c3735", ok: false, ref: "D2.13" },
  { what: "Session flow: install token rule (spending_limit + recipient_guard)", hash: "1c4a21362b8ef7b4ae1876e7a0107f6b0cd0dcbc7c0a5cf13e39b93b0f467005", ok: true, ref: "D2.13" },
  { what: "Session flow: install session rule (pin)", hash: "6aa5082d30ce3b4589837817f6ea48ba2848fc72988eec9e4d521176308f6c1b", ok: true, ref: "D2.13" },
  { what: "Session flow: session-key swap on the pinned router", hash: "e2c6295271130476aeaca5624f689dd40926ff6276dabb86635917edb5c05426", ok: true, ref: "D2.13" },
  { what: "Revocation: remove session rule (planSessionRevoke)", hash: "4960a2ad6441048b907d148903ccd5648f85a4ff60db9055b525bc5fb0b7a551", ok: true, ref: "D2.17" },
  { what: "Revocation: remove token rule (planSessionRevoke)", hash: "b2136411a974278a42e75eb8db13c43201dd819f3e8508824fc5e22aca49c568", ok: true, ref: "D2.17" },
];

const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
const out: Record<string, unknown> = { at: new Date().toISOString(), contracts: [], txs: [] };
let bad = 0;
for (const c of CONTRACTS) {
  const ex = await executableOf(net, c.id);
  const pass = ex === `wasm:${c.wasm}`;
  if (!pass) bad++;
  (out.contracts as unknown[]).push({ ...c, onchain: ex, pass });
  console.error(`${pass ? "ok  " : "FAIL"} ${c.id} ${ex}`);
}
for (const t of TXS) {
  const r = await fetch(`https://horizon-testnet.stellar.org/transactions/${t.hash}`);
  const j = r.ok ? ((await r.json()) as { successful: boolean; ledger: number; created_at: string }) : undefined;
  const pass = !!j && j.successful === t.ok;
  if (!pass) bad++;
  (out.txs as unknown[]).push({ ...t, horizon_http: r.status, successful: j?.successful, ledger: j?.ledger, created_at: j?.created_at, pass });
  console.error(`${pass ? "ok  " : "FAIL"} ${t.hash.slice(0, 10)} successful=${j?.successful} ledger=${j?.ledger}`);
}
out.result = bad ? `${bad} mismatch(es)` : "all match";
console.log(JSON.stringify(out, null, 2));
process.exit(bad ? 1 : 0);
