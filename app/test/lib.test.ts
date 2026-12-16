import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { rpc } from "@stellar/stellar-sdk";
import { FriendbotError } from "@codepin/net";
import { formatUnits, parseUnits, shortHash } from "../src/lib/format";
import { parseArg } from "../src/lib/args";
import { explain } from "../src/lib/errors";
import { readCodeChange, repoOf } from "../src/lib/contracts";
import { readMeta } from "../src/lib/wasm";
import { balanceChanges, isOpen, ranOtherCode, statusOf } from "../src/lib/proposals";
import { leftoverRules, rulesOf, type SessionView } from "../src/lib/sessions";
import { nextStep, progressOf, stepPath } from "../src/lib/walkthrough";
import { receiptsOf } from "../src/lib/receipts";
import type { AppState, Outcome, Proposal } from "../src/lib/store";
import { GUARD, KIT, PIN, RECIPIENT_GUARD, ROUTER, SPENDING_LIMIT } from "../src/lib/config";
import { KNOWN_RG_WASM, KNOWN_SL_WASM } from "@codepin/session";

const A = "a".repeat(64), B = "b".repeat(64);
const proposal = (x: Partial<Proposal> = {}): Proposal => ({
  id: "p", mode: "guarded", account: "C", target: "R", fn: "swap", args: [], argsXdr: [], transfers: [], approvedWasm: A,
  invocationXdr: "", contexts: 1, createdAt: "2026-12-16T00:00:00Z", ...x,
});
const signed = { entryXdr: "", at: "", expirationLedger: 100, sorobanData: "", fee: "1" };
const outcome = (x: Partial<Outcome> = {}): Outcome => ({ status: "executed", stage: "ledger", codes: [], ranWasm: A, ...x });

test("amounts: format and parse are exact, and bad input is refused", () => {
  assert.equal(formatUnits(1_000_000_000n, 7), "100.00");
  assert.equal(formatUnits("12345678901234", 7), "1,234,567.8901234");
  assert.equal(formatUnits(1n, 7), "0.0000001");
  assert.equal(formatUnits(-50_000_000n, 7), "−5.00");
  assert.equal(formatUnits(42n, 0), "42");
  assert.equal(parseUnits("1,234.5", 7), 12_345_000_000n);
  for (const bad of ["", "0", "-1", "1e3", "1.12345678", "abc", ".5"]) assert.equal(parseUnits(bad, 7), null, bad);
  assert.equal(shortHash(A), "aaaaaaaa…aaaa");
});

test("arguments: range and type errors are caught before anything is sent", () => {
  assert.ok("val" in parseArg("i128", "-5"));
  assert.ok("val" in parseArg("address", GUARD.id));
  for (const [t, v] of [["u32", "-1"], ["u32", "4294967296"], ["i128", "1.5"], ["address", "CABC"], ["bool", "yes"], ["symbol", "a b"], ["bytes", "abc"]] as const) assert.ok("error" in parseArg(t, v), `${t} ${v}`);
});

test("status: a code change wins over ready and expired; a sent transaction is never shown as ready", () => {
  assert.equal(statusOf(proposal(), A), "awaiting");
  assert.equal(statusOf(proposal({ signed }), A, 50), "ready");
  assert.equal(statusOf(proposal({ signed }), B, 50), "changed");
  assert.equal(statusOf(proposal({ signed }), null, 50), "changed"); // contract gone
  assert.equal(statusOf(proposal({ signed }), undefined, 50), "ready"); // not read yet; the UI keeps the button disabled
  assert.equal(statusOf(proposal({ signed }), A, 101), "expired");
  const sent = { hash: "h", at: "", before: {}, ranWasm: A };
  assert.equal(statusOf(proposal({ signed, sent }), B, 101), "sent");
  assert.ok(isOpen("sent"));
  assert.equal(statusOf(proposal({ outcome: outcome({ status: "refused" }) }), B), "refused");
});

test("outcome: 'changed code' depends on the code that ran, not on balances", () => {
  const pay = outcome({ before: { T: "10" }, after: { T: "4" } });
  assert.equal(statusOf(proposal({ mode: "normal", outcome: pay }), A), "executed"); // an ordinary payment
  const p = proposal({ mode: "normal", outcome: { ...pay, ranWasm: B } });
  assert.ok(ranOtherCode(p));
  assert.equal(statusOf(p, B), "executed-changed");
  assert.equal(statusOf({ ...p, mode: "guarded" }, B), "executed"); // the guard checked the code itself
  assert.deepEqual(balanceChanges({ ...pay, before: { T: "10", U: "1" }, after: { T: "4", U: "1" } }), [{ token: "T", change: -6n }]);
});

test("errors: each cause gets its own message", () => {
  assert.match(explain(new FriendbotError(429, 3)).title, /rate-limited/);
  assert.equal(explain(new FriendbotError("network", 3)).kind, "funding");
  assert.equal(explain(Object.assign(new Error("x"), { name: "NotAllowedError" })).kind, "passkey");
  assert.equal(explain(new Error("install stopped", { cause: Object.assign(new Error("x"), { name: "NotAllowedError" }) })).kind, "passkey");
  assert.equal(explain(new TypeError("Failed to fetch")).kind, "network");
  assert.doesNotMatch(explain(new TypeError("Failed to fetch")).detail, /nothing/i); // we can't know that
});

test("errors: an RPC answer cut off halfway is shown as a network problem", async () => {
  const s = createServer((_, r) => { r.writeHead(200, { "content-type": "application/json", "content-length": "100" }); r.write('{"jsonrpc"'); setTimeout(() => r.destroy(), 20); });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  try {
    const server = new rpc.Server(`http://127.0.0.1:${(s.address() as AddressInfo).port}`, { allowHttp: true });
    const e = await server.getLatestLedger().then(() => undefined, (x: unknown) => x);
    assert.equal(explain(e).kind, "network");
    assert.equal(explain(new Error("wrapped", { cause: e })).kind, "network");
  } finally {
    s.closeAllConnections();
    s.close();
  }
});

test("code changes: reads the recorded upgrade event of the treasury's router (D2.31)", () => {
  const e = {
    ledger: 6266781, ledgerClosedAt: "2026-12-15T17:59:18Z", txHash: "2da7edff60f17d0ca9ce3b4c545a5a6da8064937f1840d4d1dbfe44521e640d1",
    topic: ["AAAADwAAABFleGVjdXRhYmxlX3VwZGF0ZQAAAA==", "AAAAEAAAAAEAAAACAAAADwAAAARXYXNtAAAADQAAACAXlGzqSqkD/thZKAYTJV517X3+VI9FLm3GMD73AfP/9g==", "AAAAEAAAAAEAAAACAAAADwAAAARXYXNtAAAADQAAACBzUCaK5OnaQpmSoMsuIN2Hvwcs2vju1BVNmD9tVQoYeQ=="],
  };
  assert.deepEqual(readCodeChange(e), { from: ROUTER.honest, to: ROUTER.malicious, ledger: 6266781, at: e.ledgerClosedAt, tx: e.txHash });
  assert.equal(readCodeChange({ ...e, topic: [e.topic[0]] }), null);
});

test("source repository: only a well-formed github:owner/name is used", () => {
  assert.equal(repoOf({ source_repo: "github:karagozemin/CODEPIN" }), "karagozemin/CODEPIN");
  for (const bad of ["https://github.com/a/b", "github:a/b/../../c", "github:a", "github:a/b?x=1"]) assert.equal(repoOf({ source_repo: bad }), undefined, bad);
});

const guardWasm = new URL("../../target/wasm32v1-none/release/codepin_guard.wasm", import.meta.url);
test("contract metadata is read from Wasm", { skip: !existsSync(guardWasm) }, () => {
  assert.ok(readMeta(readFileSync(guardWasm)).rsver);
});

test("session rules: each key's rules are told apart, and leftovers are found on chain", () => {
  const k1 = "ext:V:01", k2 = "ext:V:02";
  const rule = (id: number, contract: string, signers: string[]) => ({ id, type: { kind: "CallContract" as const, contract }, signers, policies: [] });
  const view = {
    snapshot: { account: "ACC", rules: [{ id: 0, type: { kind: "Default" as const }, signers: ["owner"], policies: [] }, rule(1, "TOK", [k1]), rule(2, "ACC", [k1]), rule(3, "TOK", [k2])] },
    check: { sessionRules: [2], sessionKeys: [k1], tokenRules: [{ ruleId: 1 }] },
  } as unknown as SessionView;
  assert.deepEqual(rulesOf(k1, view), { pinned: [2], tokens: [{ ruleId: 1 }] });
  assert.deepEqual(leftoverRules(view), [3]);
});

test("walkthrough: steps advance only on recorded facts", () => {
  const steps = ["router", "pay", "receive", "fundAccount", "fundRouter"].map((id) => ({ id, value: id === "router" ? "R" : id }));
  const s: AppState = { demo: { steps: [] }, tokens: {}, versions: [], proposals: [], upgrades: [] };
  const at = (x: Partial<AppState>) => nextStep(progressOf({ ...s, ...x }));
  assert.equal(at({}), 0);
  const base = { demo: { steps }, account: { id: "C", credentialId: "c" } };
  assert.equal(at(base), 1);
  assert.equal(stepPath(1, "R"), "/contracts/R");
  const versions = [{ contract: "R", wasm: ROUTER.honest, approvedAt: "" }];
  assert.equal(at({ ...base, versions }), 2);
  const pair = (x: Partial<Proposal>) => [proposal(x), proposal({ mode: "normal", ...x })];
  assert.equal(at({ ...base, versions, proposals: pair({}) }), 3);
  assert.equal(at({ ...base, versions, proposals: pair({ signed }) }), 4);
  const upgrades = [{ router: "R", to: ROUTER.malicious, at: "2026-12-16T01:00:00Z" }];
  assert.equal(at({ ...base, versions, upgrades, proposals: pair({ signed }) }), 5);
  assert.equal(at({ ...base, versions, upgrades, proposals: pair({ signed, outcome: outcome() }) }), 6);
  assert.equal(at({ ...base, versions, upgrades, proposals: [proposal({ id: "later" }), ...pair({ signed, outcome: outcome() })] }), 6);
});

test("receipts: every walkthrough transaction once, with what it did to the wallet", () => {
  const steps = ["router", "pay", "receive", "fundAccount", "fundRouter"].map((id) => ({ id, value: id === "router" ? "R" : id, hash: `h-${id}` }));
  const base: AppState = { demo: { steps }, account: { id: "C", credentialId: "c", hash: "h-account" }, tokens: {}, versions: [], proposals: [], upgrades: [] };
  assert.deepEqual(receiptsOf(base).map((r) => r.hash), ["h-account", "h-router", "h-pay", "h-receive", "h-fundAccount", "h-fundRouter"]);
  const same = { pay: "10000000000", receive: "0" };
  const s: AppState = { ...base,
    upgrades: [{ router: "R", to: ROUTER.malicious, hash: "h-attack", at: "2026-12-16T01:00:00Z" }, { router: "R", to: ROUTER.honest, hash: "later", at: "2026-12-16T02:00:00Z" }],
    proposals: [proposal({ signed, outcome: outcome({ status: "refused", hash: "h-pinned", codes: [1], before: same, after: same }) }), proposal({ mode: "normal", signed, outcome: outcome({ hash: "h-normal", ranWasm: B, before: same, after: { ...same, pay: "9000000000" } }) })] };
  const r = receiptsOf(s).slice(6);
  assert.deepEqual(r.map((x) => [x.hash, x.effect, x.tone]), [["h-attack", "Same address, different code", "red"], ["h-normal", "−100 TUSD, nothing back", "red"], ["h-pinned", "Nothing lost", "gold"]]);
  const swapped = receiptsOf({ ...s, proposals: [s.proposals[0], proposal({ mode: "normal", signed, outcome: outcome({ hash: "h-normal", before: same, after: { pay: "9000000000", receive: "2000000000" } }) })] })[7];
  assert.deepEqual([swapped.effect, swapped.tone], ["−100 TUSD, +200 TBND", "ink"]);
  const notRecorded = proposal({ signed, outcome: outcome({ status: "refused", stage: "simulation" }) });
  assert.equal(receiptsOf({ ...s, proposals: [notRecorded, s.proposals[1]] }).length, 8);
});

test("configuration: the policies are builds codepin check recognises", () => {
  assert.equal(RECIPIENT_GUARD.wasm, KNOWN_RG_WASM[0]);
  assert.equal(SPENDING_LIMIT.wasm, KNOWN_SL_WASM[0]);
  for (const c of [GUARD.id, PIN.id, KIT.webauthnVerifier, KIT.ed25519Verifier]) assert.match(c, /^C[A-Z2-7]{55}$/);
});
