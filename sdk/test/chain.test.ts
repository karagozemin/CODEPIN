// fetchAccountSnapshot against a fake ledger: what can't be read becomes a gap,
// never a silently missing rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { fetchAccountSnapshot } from "../src/chain.js";
import { SimulationError, type Net } from "../src/net.js";
import { checkSession } from "../src/session.js";

const ACC = "CBKPGPGGL4C4HYUSIARTIGH4AZV32BXD2H3YJ3V7WE3GRR2PNNEQGDC3";
const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const rule = xdr.ScVal.scvMap(
  ([["context_type", xdr.ScVal.scvVec([sym("Default")])], ["policies", xdr.ScVal.scvVec([])], ["signers", xdr.ScVal.scvVec([])]] as [string, xdr.ScVal][]).map(
    ([k, val]) => new xdr.ScMapEntry({ key: sym(k), val }),
  ),
);

/** nextId undefined: no such instance key. `rules[id]`: readable, an error message, or (absent) removed. */
function fakeNet(nextId: number | undefined, count: number | undefined, rules: Record<number, "ok" | string>): Net {
  const storage = nextId === undefined ? [] : [{ key: xdr.ScVal.scvVec([sym("NextId")]), val: xdr.ScVal.scvU32(nextId) }];
  return {
    latestLedger: async () => 1,
    server: { getLedgerEntries: async (...keys: unknown[]) => ({ entries: keys.map((key) => ({ key, val: { contractData: { val: { instance: { storage } } } } })) }) },
    read: async (_s: unknown, _c: string, fn: string, args: xdr.ScVal[] = []) => {
      if (fn === "get_context_rules_count") {
        if (count === undefined) throw new SimulationError("no such function", {} as any);
        return nativeToScVal(count, { type: "u32" });
      }
      const r = rules[(args[0] as any).u32];
      if (r === "ok") return rule;
      throw new SimulationError(r ?? "HostError: Error(Contract, #3000)", {} as any);
    },
  } as unknown as Net;
}
const gaps = async (n: Net) => (await fetchAccountSnapshot(n, { publicKey: () => "G" }, ACC, [], [])).gaps.map((g) => g.code);

test("snapshot: removed rules (#3000) are skipped; the count matches; no gap", async () => {
  assert.deepEqual(await gaps(fakeNet(3, 2, { 0: "ok", 2: "ok" })), []);
});

test("snapshot: a rule that fails for another reason is a gap, not a removed rule", async () => {
  assert.deepEqual(await gaps(fakeNet(2, 2, { 0: "ok", 1: "HostError: Error(Storage, MissingValue)" })), ["RULE_UNREADABLE", "RULES_MISSING"]);
});

test("snapshot: fewer rules than the account reports is a gap", async () => {
  assert.deepEqual(await gaps(fakeNet(2, 2, { 0: "ok" })), ["RULES_MISSING"]);
});

test("snapshot: a contract that isn't an OZ account is INCOMPLETE, not a pass", async () => {
  const s = await fetchAccountSnapshot(fakeNet(undefined, undefined, {}), { publicKey: () => "G" }, ACC, [], []);
  assert.deepEqual(s.gaps.map((g) => g.code), ["RULE_COUNT_UNREADABLE"]);
  assert.equal(checkSession(s).verdict, "INCOMPLETE");
});
