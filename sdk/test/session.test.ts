import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { InstallError, KNOWN_WASM, orphanTokenRules, planSessionRevoke, PlanError, checkSession, installSession, planSessionInstall, type AccountSnapshot, type SessionPlan } from "../src/session.js";

const v = JSON.parse(readFileSync(new URL("./session-vectors.json", import.meta.url), "utf8"));
const key = Keypair.fromRawEd25519Seed(Buffer.alloc(32, v.session_key_seed_byte));

const plan = (): SessionPlan => ({
  account: v.account,
  pin: v.pin,
  session: { verifier: v.verifier, keyData: key.rawPublicKey() },
  // Deliberately unsorted: target2 first.
  targets: [
    { contract: v.target2, wasmHashes: [v.h1], fns: ["act", "version"] },
    { contract: v.target1, wasmHashes: [v.h1, v.h2], fns: ["swap"] },
  ],
  tokenRules: [{ token: v.token, recipientGuard: v.recipient_guard, spendingLimit: { policy: v.spending_limit, limit: 300n, periodLedgers: 17280 } }],
});

test("installer: token rule args match Rust byte for byte, recipient guard included", () => {
  const calls = planSessionInstall(plan());
  assert.equal(calls.length, 2);
  assert.equal(calls[0].label, `token rule ${v.token}`);
  // recipients are the pinned targets; Rust lists them as [target1, target2] (host map order of targets)
  assert.deepEqual(calls[0].args.map((a) => a.toXDR("base64")), v.token_rule_args_b64);
});

test("installer: session rule args match Rust; pin is the only policy; installed last", () => {
  const calls = planSessionInstall(plan());
  assert.equal(calls[1].label, "session rule (pin)");
  assert.deepEqual(calls[1].args.map((a) => a.toXDR("base64")), v.session_rule_args_b64);
});

test("installer refuses rule names over OZ's 20-byte limit", () => {
  const p = plan();
  p.name = "x".repeat(19); // token rule name gets "-t": 21 bytes
  assert.throws(() => planSessionInstall(p), /exceeds 20 bytes/);
});

test("installSession stops at the first failure; the pin rule is never submitted after a failed token rule", async () => {
  const submitted: string[] = [];
  await assert.rejects(
    installSession(plan(), async (c) => {
      submitted.push(c.label);
      if (c.label.startsWith("token rule")) throw new Error("simulated #3015");
      return { ruleId: 9 };
    }),
    InstallError,
  );
  assert.deepEqual(submitted, [`token rule ${v.token}`]);
});

test("installSession returns token rules then the session rule", async () => {
  let id = 4;
  const r = await installSession(plan(), async () => ({ ruleId: id++ }));
  assert.deepEqual(r.tokenRules, [4]);
  assert.equal(r.sessionRule, 5);
});

test("installer refuses a token rule without recipient_guard", () => {
  const p = plan();
  (p.tokenRules[0] as any).recipientGuard = "";
  assert.throws(() => planSessionInstall(p), PlanError);
});

test("installer refuses a token rule on a pinned target, and a target equal to the account", () => {
  const p = plan();
  p.tokenRules[0].token = v.target1;
  assert.throws(() => planSessionInstall(p), /pinned target/);
  const q = plan();
  q.targets[0].contract = v.account;
  assert.throws(() => planSessionInstall(q), PlanError);
});

// ---------------------------------------------------------------- checker

const K = "ext:V:aa";
const OWNER = "ext:V:00";
function snap(over: Partial<AccountSnapshot> = {}): AccountSnapshot {
  return {
    account: "ACC",
    gaps: [],
    rules: [
      { id: 0, type: { kind: "Default" }, signers: [OWNER], policies: [] },
      { id: 1, type: { kind: "CallContract", contract: "TOKEN" }, signers: [K], policies: ["RG", "SL"] },
      { id: 2, type: { kind: "CallContract", contract: "ACC" }, signers: [K], policies: ["PIN"] },
    ],
    policyWasm: { PIN: KNOWN_WASM.codepinPin, RG: KNOWN_WASM.ozRecipientGuardPolicy, SL: KNOWN_WASM.ozSpendingLimitPolicy, FAKE_RG: "ff".repeat(32), X: "ee".repeat(32) },
    pinConfig: { 2: [{ contract: "ROUTER", wasmHashes: ["11".repeat(32)], fns: ["swap"] }] },
    recipients: { 1: ["ROUTER"] },
    spendingLimits: { 1: { limit: 300n, periodLedgers: 17280 } },
    fnAddressArgs: { ROUTER: { swap: [] } },
    ...over,
  };
}
const codes = (s: AccountSnapshot) => checkSession(s).findings.map((f) => f.code).sort();

test("checker: installer-shaped config passes", () => {
  const r = checkSession(snap());
  assert.equal(r.verdict, "PASS", JSON.stringify([r.findings, r.gaps, r.warnings]));
  assert.equal(r.ok, true);
  assert.deepEqual(r.tokenRules, [{ ruleId: 1, token: "TOKEN", recipients: ["ROUTER"], spendingLimit: { limit: 300n, periodLedgers: 17280 } }]);
  assert.deepEqual(r.sessionRules, [2]);
  assert.deepEqual(r.pinnedTargets, ["ROUTER"]);
});

test("checker: key with a rule for a pinned target fails (D2)", () => {
  const s = snap();
  s.rules.push({ id: 3, type: { kind: "CallContract", contract: "ROUTER" }, signers: [K], policies: [] });
  assert.deepEqual(codes(s), ["KEY_HAS_TARGET_RULE"]);
});

test("checker: key on a Default rule, or on an unpinned self rule, fails", () => {
  const s = snap();
  s.rules[0].signers.push(K);
  s.rules.push({ id: 4, type: { kind: "CallContract", contract: "ACC" }, signers: [K], policies: [] });
  assert.deepEqual(codes(s), ["KEY_HAS_DEFAULT_RULE", "KEY_HAS_UNPINNED_SELF_RULE"]);
});

test("checker: token rule without recipient_guard fails; a look-alike policy by address does not count", () => {
  const s = snap();
  s.rules[1].policies = ["SL"];
  assert.deepEqual(codes(s), ["TOKEN_RULE_WITHOUT_RECIPIENT_GUARD"]);
  const t = snap();
  t.rules[1].policies = ["FAKE_RG", "SL"];
  assert.deepEqual(codes(t), ["TOKEN_RULE_WITHOUT_RECIPIENT_GUARD"]);
});

test("checker: recipient_guard allowing a non-target fails", () => {
  const s = snap({ recipients: { 1: ["ROUTER", "THIEF"] } });
  assert.deepEqual(codes(s), ["RECIPIENT_NOT_PINNED_TARGET"]);
});

test("checker: pin not last on its rule fails", () => {
  const s = snap();
  s.rules[2].policies = ["PIN", "X"];
  assert.deepEqual(codes(s), ["PIN_NOT_LAST"]);
});

test("checker: rules of other keys are not session concerns", () => {
  const s = snap();
  s.rules.push({ id: 5, type: { kind: "CallContract", contract: "ROUTER" }, signers: [OWNER], policies: [] });
  assert.equal(checkSession(s).ok, true);
});

test("revoke removes the session rule first, then the token rules", () => {
  const calls = planSessionRevoke("CACC", 2, [1]);
  assert.deepEqual(calls.map((c) => c.label), ["remove session rule 2", "remove token rule 1"]);
});

test("orphanTokenRules finds a revoked key's leftover token rule", () => {
  const s = snap();
  s.rules = s.rules.filter((r) => r.id !== 2); // session rule removed, token rule 1 left
  assert.deepEqual(orphanTokenRules(s, [K]), [1]);
  assert.deepEqual(orphanTokenRules(snap(), [K]), []);
});

// ---------------------------------------------------------------- verdicts

test("installer: a token rule without a spending limit needs an explicit opt-out", () => {
  const p = plan();
  const { token, recipientGuard } = p.tokenRules[0];
  p.tokenRules = [{ token, recipientGuard } as any];
  assert.throws(() => planSessionInstall(p), /no spending limit: refusing/);
  p.tokenRules = [{ token, recipientGuard, unlimitedSpending: true }];
  assert.equal(planSessionInstall(p).length, 2);
  p.tokenRules = [{ token, recipientGuard, unlimitedSpending: true, spendingLimit: { policy: v.spending_limit, limit: 1n, periodLedgers: 1 } } as any];
  assert.throws(() => planSessionInstall(p), /both/);
  p.tokenRules = [{ token, recipientGuard, spendingLimit: { policy: v.spending_limit, limit: 0n, periodLedgers: 17280 } }];
  assert.throws(() => planSessionInstall(p), /must be positive/);
});

test("verdict WARN: no spending limit, or a policy the checker doesn't know", () => {
  const s = snap({ spendingLimits: {} });
  s.rules[1].policies = ["RG"];
  const r = checkSession(s);
  assert.deepEqual([r.verdict, r.ok, r.warnings.map((w) => w.code), r.tokenRules[0].spendingLimit], ["WARN", true, ["NO_SPENDING_LIMIT"], null]);
  const t = snap();
  t.rules[1].policies = ["RG", "SL", "X"];
  assert.deepEqual([checkSession(t).verdict, checkSession(t).warnings.map((w) => w.code)], ["WARN", ["UNRECOGNISED_POLICY"]]);
});

test("verdict INCOMPLETE: any gap, an unread limit, list or spec, or no recognised pin", () => {
  const verdictAndGaps = (s: AccountSnapshot) => [checkSession(s).verdict, checkSession(s).ok, checkSession(s).gaps.map((g) => g.code)];
  assert.deepEqual(verdictAndGaps(snap({ gaps: [{ code: "RULES_MISSING", message: "m" }] })), ["INCOMPLETE", false, ["RULES_MISSING"]]);
  assert.deepEqual(verdictAndGaps(snap({ spendingLimits: {} })), ["INCOMPLETE", false, ["SPENDING_LIMIT_UNREADABLE"]]);
  assert.deepEqual(verdictAndGaps(snap({ recipients: {} })), ["INCOMPLETE", false, ["RECIPIENTS_UNREADABLE"]]);
  assert.deepEqual(verdictAndGaps(snap({ fnAddressArgs: undefined })), ["INCOMPLETE", false, ["PINNED_FN_SPEC_UNAVAILABLE"]]);
  const none = snap();
  none.policyWasm.PIN = "ab".repeat(32);
  assert.deepEqual(verdictAndGaps(none), ["INCOMPLETE", false, ["NO_PINNED_RULE"]]);
});

test("verdict FAIL wins over gaps and warnings", () => {
  const s = snap({ gaps: [{ code: "RULES_MISSING", message: "m" }], recipients: { 1: ["THIEF"] } });
  assert.equal(checkSession(s).verdict, "FAIL");
});
