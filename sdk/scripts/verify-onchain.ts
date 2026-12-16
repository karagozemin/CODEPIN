/**
 * Checks the README "Verify on chain" tables against testnet and GitHub:
 *  - each contract's current executable (RPC getLedgerEntries) equals the listed Wasm hash;
 *  - for the current (CI-built) contracts, GitHub has a build attestation for that hash
 *    from this repo's CI workflow (api.github.com/repos/<repo>/attestations/sha256:<hash>);
 *  - each transaction exists with the listed outcome (Horizon keeps full testnet history).
 * Usage (from sdk/): npx tsx scripts/verify-onchain.ts > ../docs/evidence/verify-onchain.json
 * Exit 1 if anything differs. Testnet is reset from time to time; after a reset these
 * entries are gone, and stellar.expert's archive plus docs/evidence/ are the record.
 */
import { Networks } from "@stellar/stellar-sdk";
import { Net } from "../src/net.js";
import { executableOf } from "../src/chain.js";
import { attestationFor, attestationUrl } from "../src/deployments.js";

const REPO = "karagozemin/CODEPIN";
export const H = {
  guard: "634d6cff545cdd6411365994b17bc586f6272f109ce0a385b256020100d44363",
  pin: "6e1f4a48485f84b46369d85f875dd5ef660f69cdb0c0e2ccf49cbf338144e62a",
  guardCli27: "08f2526656c61da89a4c48722a8bec272f3f0afb4faf65f6d615634fa1146364",
  pinCli27: "5d5f144d20c0d6963d30501ae765f0030726db1095cdcd371556255f67bb40ef",
};
type C = { what: string; id: string; wasm: string; attested: boolean };
type T = { what: string; hash: string; ok: boolean; ref: string };

/** Current: built by CI (stellar-cli 30.0.1, attested), deployed from that Wasm (D2.20). */
export const CONTRACTS: C[] = [
  { what: "CODEPIN guard (CI-built)", id: "CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS", wasm: H.guard, attested: true },
  { what: "CODEPIN pin (CI-built)", id: "CAGQ2SONO3NWPKMQ2XJRWRZNHI224FMDNRKLHMCV7LFLCUGYLI2VUV3S", wasm: H.pin, attested: true },
];
export const TXS: T[] = [
  { what: "Deploy CODEPIN guard from the CI-built Wasm", hash: "df47900a0d15fa316fd83434a406f4fa2fd05c43d2f67adbe26225cf8de4177d", ok: true, ref: "D2.20" },
  { what: "Deploy CODEPIN pin from the CI-built Wasm", hash: "82d7a919144ee502750b4ae82330171160f84ad582b9ceffe13dafb30d544f9a", ok: true, ref: "D2.20" },
  { what: "2-of-3 treasury: router replaced with malicious R2 after signer 1 signed", hash: "2da7edff60f17d0ca9ce3b4c545a5a6da8064937f1840d4d1dbfe44521e640d1", ok: true, ref: "D2.31" },
  { what: "2-of-3 treasury, guarded proposal (signer 2 signed 30 min later): rejected by the guard (#1)", hash: "84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b", ok: false, ref: "D2.31" },
  { what: "2-of-3 treasury, stock proposal (same signers, equivalent swap, separately signed): input lost (IN 900→800, OUT +0)", hash: "921d740b9e1f947cf3567790afd1d2800d9222c9a38ca03394c1c76436038670", ok: true, ref: "D2.31" },
  { what: "fx-router: router replaced with malicious R2", hash: "af474df4ddaac11519fb647d311fa39a269907e393e0dcce4c81a4d60227b4ab", ok: true, ref: "D2.20" },
  { what: "fx-router stock signature: input lost (IN 1000→900, OUT 0)", hash: "e1e13fe233328617fe5b14debb355a3ea39a30feee9351dc98528d2a165bccb4", ok: true, ref: "D2.20" },
  { what: "fx-router guarded signature: rejected by the guard (#1)", hash: "8954f0670618a019163601ee349fd415f06fd8505a6259af9d83ba3d0138a28f", ok: false, ref: "D2.20" },
  { what: "R4(B): guarded tx after the target's upgrade, rejected (#1)", hash: "c9df80e21a9e7d42492f5d2b383affe7347d4c62161611224e88ee41a23b940d", ok: false, ref: "D2.20" },
  { what: "R5(B): guarded call to a masquerading target, rejected (#1)", hash: "7e9d3dd78ae12b44e5901e636c897f9323677127f039ca64ca96ed135888d5d3", ok: false, ref: "D2.20" },
  { what: "D4a: session swap after the router's upgrade, rejected by the pin (#4106)", hash: "5d9d353ffea909b5b5538e2420a24dc7a85a879143a31b75f3ee26fbb1b9dd0d", ok: false, ref: "D2.20" },
  { what: "D4b: session call to a masquerading target, rejected by the pin (#4106)", hash: "c91a668fcb9696723717ce67786ebbda80456d91f8afbb60f04d6af1972f4233", ok: false, ref: "D2.20" },
  { what: "Session flow: install token rule (spending_limit + recipient_guard)", hash: "327864462c7edff9e25eaf2482c21074e351e3cbae0e07ae44e642f1620975ee", ok: true, ref: "D2.20" },
  { what: "Session flow: install session rule (pin)", hash: "ead3ae59d08fa989a4d604828a873ce7782fd92b912494c14ff6692f3bad2d08", ok: true, ref: "D2.20" },
  { what: "Session flow: session-key swap on the pinned router", hash: "b37cdb6f78439229ed482ff9b6d461b5c4560a18f9fbc4ce6f48c5c1969c9be2", ok: true, ref: "D2.20" },
  { what: "Revocation: remove session rule (planSessionRevoke)", hash: "2467d042b6c35af7e2aa89d4c54692f1e6e8f5a5fd05873e0c1c40a35c83a278", ok: true, ref: "D2.20" },
  { what: "Revocation: remove token rule (planSessionRevoke)", hash: "b9392e975f840ce4537fd799c6a0b922350a56fb075c6b7b53e20afa356e993e", ok: true, ref: "D2.20" },
];

/** Historical: Day 1–2 runs, built locally with stellar-cli 27.0.0 (not attested). */
export const CONTRACTS_CLI27: C[] = [
  { what: "CODEPIN guard (CLI 27.0.0, Day 2)", id: "CAAOC2PBKLFLKWLRHYADJWSGXQFBOTEQJCMUXWBVUEAO4OID7TT6MDXV", wasm: H.guardCli27, attested: false },
  { what: "CODEPIN guard (CLI 27.0.0, D2.14)", id: "CBPSHTOQQLRXYAPQH3ZCR7TARK3HPKAX7EIXTXUTLQKJIY5QIQAKZSLS", wasm: H.guardCli27, attested: false },
  { what: "CODEPIN pin (CLI 27.0.0, D2.13)", id: "CBR5N6KERHYUKFAYPOCCBAWPOZAJZAPL7L2KAR55NHXOHPQDYQPA6IY6", wasm: H.pinCli27, attested: false },
  { what: "CODEPIN pin (CLI 27.0.0, D2.14)", id: "CACV3JCV6B6TJTDWSDKUAJBQMAVGJAGNYHS23LPIPOORS6KVNLLQHBKF", wasm: H.pinCli27, attested: false },
];
export const TXS_CLI27: T[] = [
  { what: "R1 premise: signature made for H, re-simulated after the upgrade to H2, honored", hash: "58919352c69cd91edf9a5078f47e96975a995ff3839930a1e79cb0c66ff5f740", ok: true, ref: "D2.6" },
  { what: "fx-router stock signature: input lost", hash: "e83e592d2acec22809fadab2ea0f0f9584a994c35e2edf374839ed13143e3ce3", ok: true, ref: "D2.14" },
  { what: "fx-router guarded signature: rejected (#1)", hash: "9f27c56e5d134ed513a055801cbd4aa7ed55b8449203cc7f97a59262dbc22559", ok: false, ref: "D2.14" },
  { what: "R4(B): rejected (#1)", hash: "5648b6e1be9e369ab192eec955b48a697aaec3c2a025febaeaaae82d15d466dc", ok: false, ref: "D2.6" },
  { what: "R5(B): rejected (#1)", hash: "36df5b052d7f4cfd7408b66ae4aad292f204fa231861f724f40ad4cadc841429", ok: false, ref: "D2.6" },
  { what: "D4a: rejected by the pin (#4106)", hash: "88c49745303c11de0f5ad0d08a29b7b3585e8f1a6067e5f362e485cacd22c108", ok: false, ref: "D2.13" },
  { what: "D4b: rejected by the pin (#4106)", hash: "afb9f1c0e181c61e45d9f8b98288a79c12f4d063530276786085c9f9b38c3735", ok: false, ref: "D2.13" },
  { what: "Revocation: remove session rule", hash: "4960a2ad6441048b907d148903ccd5648f85a4ff60db9055b525bc5fb0b7a551", ok: true, ref: "D2.17" },
  { what: "Revocation: remove token rule", hash: "b2136411a974278a42e75eb8db13c43201dd819f3e8508824fc5e22aca49c568", ok: true, ref: "D2.17" },
];

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
  let bad = 0;
  const checkContracts = async (list: C[]) => {
    const rows = [];
    for (const c of list) {
      const ex = await executableOf(net, c.id);
      const att = c.attested ? await attestationFor(REPO, c.wasm) : undefined;
      const pass = ex === `wasm:${c.wasm}` && (!c.attested || !!att?.ok);
      if (!pass) bad++;
      rows.push({ ...c, onchain: ex, attestation: att ? { ...att, url: attestationUrl(REPO, c.wasm) } : undefined, pass });
      console.error(`${pass ? "ok  " : "FAIL"} ${c.id} ${ex}${att ? ` attested=${att.ok} ${att.ok ? att.workflow + " " + att.commit?.slice(0, 7) : ""}` : ""}`);
    }
    return rows;
  };
  const checkTxs = async (list: T[]) => {
    const rows = [];
    for (const t of list) {
      const r = await fetch(`https://horizon-testnet.stellar.org/transactions/${t.hash}`);
      const j = r.ok ? ((await r.json()) as { successful: boolean; ledger: number; created_at: string }) : undefined;
      const pass = !!j && j.successful === t.ok;
      if (!pass) bad++;
      rows.push({ ...t, horizon_http: r.status, successful: j?.successful, ledger: j?.ledger, created_at: j?.created_at, pass });
      console.error(`${pass ? "ok  " : "FAIL"} ${t.hash.slice(0, 10)} successful=${j?.successful} ledger=${j?.ledger}`);
    }
    return rows;
  };
  const out = {
    at: new Date().toISOString(),
    current: { contracts: await checkContracts(CONTRACTS), txs: await checkTxs(TXS) },
    historical_cli27: { contracts: await checkContracts(CONTRACTS_CLI27), txs: await checkTxs(TXS_CLI27) },
    result: "",
  };
  out.result = bad ? `${bad} mismatch(es)` : "all match";
  console.log(JSON.stringify(out, null, 2));
  process.exit(bad ? 1 : 0);
}
