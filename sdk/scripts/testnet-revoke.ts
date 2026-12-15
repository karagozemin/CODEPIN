/**
 * Session-key revocation on testnet (P30), end to end with planSessionRevoke.
 *
 * World: a fresh playground world (friendbot keys, OZ account, router on R1,
 * tokens), installed with the SDK installer.
 *
 * Part 1, full revocation: install -> swap (control) -> direct IN transfer to the
 * router through the token rule (control: the token rule is live authority) ->
 * planSessionRevoke (session rule, then token rule) -> ledger snapshot: no session
 * rule, no orphan token rule, no rule naming the key -> every way the key could
 * still act is tried and must be rejected.
 *
 * Part 2, control for why the token rule must go: install again, remove only the
 * session rule -> orphanTokenRules finds the token rule -> the key can still move
 * IN to the router through it -> remove the orphan -> the same transfer fails.
 *
 * Usage (from sdk/): npx tsx scripts/testnet-revoke.ts > ../docs/evidence/revoke-testnet.json
 * No admin secret needed: every key is a fresh friendbot key.
 */
import { Address, xdr } from "@stellar/stellar-sdk";
import { Playground } from "../playground/engine.js";
import { i128, sessionExecute } from "../src/calls.js";
import type { Attempt } from "../src/ops.js";

const say = (...a: unknown[]) => console.error("[revoke]", ...a);
const pg = new Playground();
const out: Record<string, unknown> = { started: new Date().toISOString(), network: pg.net.passphrase };
const addr = (s: string) => Address.fromString(s).toScVal();
const brief = (a: Attempt) => ({ ok: a.ok, stage: a.stage, status: a.status, hash: a.hash, errorCodes: a.errorCodes, message: a.ok ? undefined : a.message?.slice(0, 160) });
const checks: { name: string; expected: string; observed: unknown; pass: boolean }[] = [];
function expect(name: string, expected: string, observed: unknown, pass: boolean) {
  checks.push({ name, expected, observed, pass });
  say(pass ? "PASS" : "FAIL", name, JSON.stringify(observed));
}

const transferArgs = (to: string, n: number) => [addr(pg.c.account), addr(to), i128(n)];
const swapCall = (n: number) =>
  sessionExecute({ account: pg.c.account, target: pg.c.router, fn: "swap", args: [addr(pg.c.account), addr(pg.c.tIn), addr(pg.c.tOut), i128(n), i128(2 * n - 10)], transfers: [{ token: pg.c.tIn, to: pg.c.router, amount: n }] });
const rejected = (a: Attempt) => !a.ok;

try {
  await pg.setup();
  if (!pg.c.account) throw new Error(`setup did not complete: ${pg.events.at(-1)?.summary}`);
  out.contracts = pg.c;
  out.wasm = pg.h;

  // ---------------- Part 1: full revocation with planSessionRevoke
  await pg.installSession();
  const rules1 = { ...pg.rules };
  const v0 = await pg.sessionView();
  const key = v0.check.sessionKeys[0];
  out.part1_installed = { rules: rules1, sessionKeys: v0.check.sessionKeys, check_ok: v0.check.ok };
  expect("P1.0 installed: one session rule, checker OK", "1 session rule; ok", { sessionRules: v0.check.sessionRules, ok: v0.check.ok }, v0.check.sessionRules.length === 1 && v0.check.ok);

  const swap = await pg.sessionSwap(100);
  expect("P1.1 control: session swap before revoke", "SUCCESS", { ok: swap.ok, hash: swap.hash }, swap.ok);

  const live = await pg.sessionTry("IN.transfer(account → router, 10) via token rule", pg.c.tIn, "transfer", transferArgs(pg.c.router, 10), [rules1.token!]);
  expect("P1.2 control: direct IN transfer to router through the token rule before revoke", "SUCCESS (token rule is live authority)", brief(live), live.ok);

  const balBefore = await pg.balances();
  await pg.revokeSession();
  const v1 = await pg.sessionView([key]);
  const keyRules = v1.snapshot.rules.filter((r) => r.signers.includes(key)).map((r) => r.id);
  out.part1_after_revoke_snapshot = { rules: v1.snapshot.rules.map((r) => ({ id: r.id, type: r.type, signers: r.signers.length, policies: r.policies.length })), sessionRules: v1.check.sessionRules, orphans: v1.orphans, rulesNamingKey: keyRules, check_ok: v1.check.ok, findings: v1.check.findings };
  expect("P1.3 after revoke: no session rule", "[]", v1.check.sessionRules, v1.check.sessionRules.length === 0);
  expect("P1.4 after revoke: orphanTokenRules", "[]", v1.orphans, v1.orphans.length === 0);
  expect("P1.5 after revoke: no rule names the key at all", "[]", keyRules, keyRules.length === 0);
  expect("P1.6 after revoke: only the Default rule remains", "[0]", v1.snapshot.rules.map((r) => r.id), v1.snapshot.rules.length === 1 && v1.snapshot.rules[0].id === 0);

  const s = swapCall(50);
  const tries: [string, () => Promise<Attempt>][] = [
    ["P1.7 swap via execute naming the old rules", () => pg.sessionTry("execute(router, swap) [old session, old token rules]", s.contract, s.fn, s.args, [rules1.session!, rules1.token!], s.invocation)],
    ["P1.8 swap via execute naming the Default rule", () => pg.sessionTry("execute(router, swap) [Default, Default]", s.contract, s.fn, s.args, [0, 0], s.invocation)],
    ["P1.9 IN.transfer to router naming the old token rule", () => pg.sessionTry("IN.transfer → router [old token rule]", pg.c.tIn, "transfer", transferArgs(pg.c.router, 10), [rules1.token!])],
    ["P1.10 IN.transfer to router naming the Default rule", () => pg.sessionTry("IN.transfer → router [Default]", pg.c.tIn, "transfer", transferArgs(pg.c.router, 10), [0])],
    ["P1.11 IN.transfer to another address naming the Default rule", () => pg.sessionTry("IN.transfer → payer [Default]", pg.c.tIn, "transfer", transferArgs(pg.payer.publicKey(), 10), [0])],
    ["P1.12 admin: remove_context_rule(0) naming the Default rule", () => pg.sessionTry("account.remove_context_rule(0) [Default]", pg.c.account, "remove_context_rule", [xdr.ScVal.scvU32(0)], [0])],
  ];
  out.part1_attempts_after_revoke = {};
  for (const [name, f] of tries) {
    const a = await f();
    (out.part1_attempts_after_revoke as Record<string, unknown>)[name] = brief(a);
    expect(name, "rejected", { ok: a.ok, stage: a.stage, errorCodes: a.errorCodes }, rejected(a));
  }
  const balAfter = await pg.balances();
  expect("P1.13 balances unchanged by the post-revoke attempts", JSON.stringify(balBefore), balAfter, balAfter.tIn === balBefore.tIn && balAfter.tOut === balBefore.tOut);

  // ---------------- Part 2: control, partial revocation leaves an orphan
  await pg.installSession();
  const rules2 = { ...pg.rules };
  const r = await pg.ownerRemoveRule(rules2.session!, `remove session rule ${rules2.session} only (control)`);
  expect("P2.1 control: remove only the session rule", "SUCCESS", brief(r), r.ok);
  pg.rules = {};
  const v2 = await pg.sessionView([key]);
  out.part2_after_partial = { rules: rules2, sessionRules: v2.check.sessionRules, orphans: v2.orphans };
  expect("P2.2 orphanTokenRules finds the leftover token rule", `[${rules2.token}]`, v2.orphans, v2.orphans.length === 1 && v2.orphans[0] === rules2.token);
  const orphanUse = await pg.sessionTry("IN.transfer → router [orphan token rule]", pg.c.tIn, "transfer", transferArgs(pg.c.router, 10), [rules2.token!]);
  expect("P2.3 the key still moves IN to the router through the orphan", "SUCCESS (why revoke must remove token rules)", brief(orphanUse), orphanUse.ok);
  const rm = await pg.ownerRemoveRule(rules2.token!, `remove orphan token rule ${rules2.token}`);
  const v3 = await pg.sessionView([key]);
  expect("P2.4 orphan removed; orphanTokenRules empty", "[]", { removed: rm.ok, orphans: v3.orphans }, rm.ok && v3.orphans.length === 0);
  const after = await pg.sessionTry("IN.transfer → router [removed token rule]", pg.c.tIn, "transfer", transferArgs(pg.c.router, 10), [rules2.token!]);
  expect("P2.5 the same transfer after removing the orphan", "rejected", { ok: after.ok, stage: after.stage, errorCodes: after.errorCodes }, rejected(after));
} catch (e) {
  out.error = String((e as Error)?.stack ?? e);
  say("ERROR", e);
} finally {
  out.checks = checks;
  out.txs = pg.txLog;
  out.events = pg.events.map((e) => ({ step: e.step, ok: e.ok, summary: e.summary, errorCodes: e.errorCodes }));
  out.finished = new Date().toISOString();
  console.log(JSON.stringify(out, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
  say(`${checks.filter((c) => c.pass).length}/${checks.length} checks as expected`);
}
