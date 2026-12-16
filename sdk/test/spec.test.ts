// Argument warnings: the pin constrains target, function and executable, not
// arguments. The checker reads each pinned function's spec and lists its
// address-typed arguments. Uses the Wasm built by scripts/build-fixtures.sh.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addressArgs } from "../src/spec.js";
import { KNOWN_WASM, checkSession, type AccountSnapshot } from "../src/session.js";

const wasm = (n: string) => readFileSync(new URL(`../../target/wasm32v1-none/release/${n}.wasm`, import.meta.url));

test("spec: router with a `to` argument lists user, tokens and to", () => {
  assert.deepEqual(addressArgs(wasm("fx_router_to"), "swap"), [
    { name: "user", type: "Address" },
    { name: "token_in", type: "Address" },
    { name: "token_out", type: "Address" },
    { name: "to", type: "Address" },
  ]);
});

test("spec: functions without address arguments, and unknown functions", () => {
  assert.deepEqual(addressArgs(wasm("fx_router_v1"), "version"), []);
  assert.equal(addressArgs(wasm("fx_router_v1"), "no_such_fn"), null);
});

test("spec: address inside a struct or map is found (pin's own install params)", () => {
  // codepin-pin `config(smart_account: Address, rule_id: u32)`
  assert.deepEqual(addressArgs(wasm("codepin_pin"), "config"), [{ name: "smart_account", type: "Address" }]);
  // `install(install_params: Map<Address, PinTarget>, context_rule: ContextRule, smart_account: Address)`
  const names = addressArgs(wasm("codepin_pin"), "install")!.map((a) => a.name);
  assert.ok(names.includes("install_params") && names.includes("smart_account"), names.join(","));
});

function snap(fnAddressArgs: AccountSnapshot["fnAddressArgs"] = { ROUTER: { swap: [] } }): AccountSnapshot {
  return {
    account: "ACC",
    gaps: [],
    rules: [
      { id: 0, type: { kind: "Default" }, signers: ["owner"], policies: [] },
      { id: 1, type: { kind: "CallContract", contract: "TOKEN" }, signers: ["k"], policies: ["RG", "SL"] },
      { id: 2, type: { kind: "CallContract", contract: "ACC" }, signers: ["k"], policies: ["PIN"] },
    ],
    policyWasm: { PIN: KNOWN_WASM.codepinPin, RG: KNOWN_WASM.ozRecipientGuardPolicy, SL: KNOWN_WASM.ozSpendingLimitPolicy },
    pinConfig: { 2: [{ contract: "ROUTER", wasmHashes: ["11".repeat(32)], fns: ["swap"] }] },
    recipients: { 1: ["ROUTER"] },
    spendingLimits: { 1: { limit: 300n, periodLedgers: 17280 } },
    fnAddressArgs,
  };
}

test("checker: a pinned function with address arguments gives WARN, and ok stays true", () => {
  const r = checkSession(snap({ ROUTER: { swap: [{ name: "to", type: "Address" }] } }));
  assert.deepEqual([r.verdict, r.ok], ["WARN", true]);
  assert.equal(r.findings.length, 0);
  assert.deepEqual(r.warnings.map((w) => [w.code, w.ruleId, w.target, w.fn]), [["PINNED_FN_TAKES_ADDRESS", 2, "ROUTER", "swap"]]);
  assert.match(r.warnings[0].message, /to: Address/);
  assert.match(r.warnings[0].message, /spending limits cap/);
});

test("checker: no address arguments, no warning; unreadable spec is a gap", () => {
  assert.deepEqual(checkSession(snap({ ROUTER: { swap: [] } })).warnings, []);
  assert.deepEqual(checkSession(snap({ ROUTER: { swap: null } })).gaps.map((w) => w.code), ["PINNED_FN_SPEC_UNAVAILABLE"]);
  assert.deepEqual(checkSession(snap()).warnings, []);
});

test("checker: the CI-built recipient_guard is recognised by default", async () => {
  const { KNOWN_RG_WASM } = await import("../src/session.js");
  const s = snap();
  s.policyWasm.RG = "c1f4e846fd2ec2528eb8c2bd8b0e16da1dcf2d64bf383f8da8dc2680f0b7de83";
  assert.equal(checkSession(s).ok, true, JSON.stringify(checkSession(s).findings));
  assert.ok(KNOWN_RG_WASM.includes(KNOWN_WASM.ozRecipientGuardPolicy));
});
