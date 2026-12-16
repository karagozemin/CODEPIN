/**
 * CODEPIN SDK, module 2: Architecture D session keys: installer, checker, revoke plan.
 *
 * - `planSessionInstall` builds the owner's `add_context_rule` calls for a
 *   session key: token rules first (each with an OZ `recipient_guard` limited
 *   to the pinned targets and, unless the caller opts out with
 *   `unlimitedSpending: true`, a `spending_limit`), then the session rule
 *   on `CallContract(<account>)` with the CODEPIN pin as its only (so last)
 *   policy. It refuses plans that would leave a key with a token rule but no
 *   recipient guard, or with a rule covering a pinned target.
 * - `checkSession` inspects an account snapshot and reports the unsafe
 *   configurations listed at its definition (test log D2.11, D2.12). It sees the
 *   account as it is at that moment; nothing stops a later rule change.
 *
 * What D does NOT do (ARCHITECTURE.md, section 7; test log D2.11/D2.12): it does not
 * close the window between the pin check and the invoke (D7); policies on
 * later contexts run after the pin. Use the guard (module 3) when that matters.
 */
import type { AddressArg } from "./spec.js";
import { Address, xdr } from "@stellar/stellar-sdk";
import { signerScVal, type OzExternalSigner } from "./ozAuth.js";

const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const addr = (a: string) => Address.fromString(a).toScVal();
const bytes = (hex: string) => xdr.ScVal.scvBytes(Buffer.from(hex, "hex"));

/**
 * Wasm hashes this SDK recognises by default.
 * - codepinPin: the CI-built, attested pin deployed on testnet (docs/verification.md).
 * - OZ policies: the verbatim OZ examples as built for the Day 1–2 records (stellar-cli 27.0.0).
 * The checker trusts a policy by its Wasm hash. Pass CheckOptions (or `codepin check
 * --pin-wasm/--rg-wasm`) to recognise other builds, e.g. your own local build.
 */
export const KNOWN_WASM = {
  codepinPin: "6e1f4a48485f84b46369d85f875dd5ef660f69cdb0c0e2ccf49cbf338144e62a",
  ozRecipientGuardPolicy: "00f88ab35bd05e3d9ad94c508cb9cbca5d0344e23d8654747ddbe9a4925dd3d9",
  ozSpendingLimitPolicy: "566bb5e10522298ac4a2be87bb9ba2e604fa4974499bbe3d420361275534790b",
} as const;

/** Pin builds recognised by default: the CI-built one, and the stellar-cli 27.0.0 build used on Day 1–2. */
export const KNOWN_PIN_WASM: readonly string[] = [
  KNOWN_WASM.codepinPin,
  "5d5f144d20c0d6963d30501ae765f0030726db1095cdcd371556255f67bb40ef",
];

/**
 * OZ recipient_guard example builds recognised by default: the CI-built,
 * attested one (what the playground and the testnet scripts deploy), and the
 * stellar-cli 27.0.0 build used on Day 1–2.
 */
export const KNOWN_RG_WASM: readonly string[] = [
  "c1f4e846fd2ec2528eb8c2bd8b0e16da1dcf2d64bf383f8da8dc2680f0b7de83",
  KNOWN_WASM.ozRecipientGuardPolicy,
];

/** OZ spending_limit example builds recognised by default: CI-built and stellar-cli 27.0.0. */
export const KNOWN_SL_WASM: readonly string[] = [
  "5d581ad3793546a20d505df0a42de86f0c2ea428a13ee9be00a4f099d7d389c2",
  KNOWN_WASM.ozSpendingLimitPolicy,
];

/** OZ `smart_account::MAX_NAME_SIZE` at 1f88887. */
export const OZ_MAX_NAME_BYTES = 20;

export interface PinTarget {
  contract: string;
  wasmHashes: string[];
  fns: string[];
}

export interface SpendingLimitPlan {
  /** Deployed OZ spending_limit policy contract. */
  policy: string;
  /** Most the key can transfer per period, in the token's smallest unit. */
  limit: bigint;
  periodLedgers: number;
}

/**
 * Restrictive by default: a token rule needs a recipient guard and a spending
 * limit. The limit can only be left out by writing `unlimitedSpending: true`.
 */
export type TokenRulePlan = {
  token: string;
  /** Deployed OZ recipient_guard policy contract. Required: the installer refuses without it. */
  recipientGuard: string;
} & ({ spendingLimit: SpendingLimitPlan; unlimitedSpending?: false } | { spendingLimit?: undefined; unlimitedSpending: true });

export interface SessionPlan {
  account: string;
  pin: string;
  session: Pick<OzExternalSigner, "verifier" | "keyData">;
  targets: PinTarget[];
  tokenRules: TokenRulePlan[];
  name?: string;
  validUntil?: number;
}

export interface PlannedCall {
  label: string;
  contract: string;
  fn: "add_context_rule";
  args: xdr.ScVal[];
}

export class PlanError extends Error {}

function cmpBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/** Soroban map with Address keys, sorted the way the host orders them. */
function addressMap(entries: [string, xdr.ScVal][]): xdr.ScVal {
  const sorted = [...entries].sort(([a], [b]) =>
    cmpBytes(Address.fromString(a).toScAddress().toXDR(), Address.fromString(b).toScAddress().toXDR()),
  );
  return xdr.ScVal.scvMap(sorted.map(([k, v]) => new xdr.ScMapEntry({ key: addr(k), val: v })));
}

/** contracttype struct → ScMap with symbol keys in sorted order. */
function struct(fields: Record<string, xdr.ScVal>): xdr.ScVal {
  return xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((k) => new xdr.ScMapEntry({ key: sym(k), val: fields[k] })),
  );
}

export function pinConfigScVal(targets: PinTarget[]): xdr.ScVal {
  return addressMap(
    targets.map((t) => [
      t.contract,
      struct({
        executables: xdr.ScVal.scvVec(t.wasmHashes.map(bytes)),
        fns: xdr.ScVal.scvVec(t.fns.map(sym)),
      }),
    ]),
  );
}

function addContextRuleArgs(
  type: xdr.ScVal,
  name: string,
  validUntil: number | undefined,
  signer: Pick<OzExternalSigner, "verifier" | "keyData">,
  policies: [string, xdr.ScVal][],
): xdr.ScVal[] {
  return [
    type,
    xdr.ScVal.scvString(name),
    validUntil === undefined ? xdr.ScVal.scvVoid() : xdr.ScVal.scvU32(validUntil),
    xdr.ScVal.scvVec([signerScVal(signer)]),
    addressMap(policies),
  ];
}

/**
 * Validates a session plan and returns the owner calls in install order:
 * every token rule (recipient guard included) before the session rule, so the
 * pin never exists while a token rule of the same key lacks a recipient guard.
 */
export function planSessionInstall(p: SessionPlan): PlannedCall[] {
  if (p.targets.length === 0) throw new PlanError("no pinned targets");
  const targets = new Set<string>();
  for (const t of p.targets) {
    if (t.contract === p.account || t.contract === p.pin) throw new PlanError(`target ${t.contract} is the account or the pin`);
    if (t.wasmHashes.length === 0 || t.fns.length === 0) throw new PlanError(`target ${t.contract} needs at least one Wasm hash and one function`);
    for (const h of t.wasmHashes) if (!/^[0-9a-f]{64}$/.test(h)) throw new PlanError(`bad Wasm hash ${h}`);
    if (targets.has(t.contract)) throw new PlanError(`duplicate target ${t.contract}`);
    targets.add(t.contract);
  }
  const tokens = new Set<string>();
  for (const r of p.tokenRules) {
    if (!r.recipientGuard) throw new PlanError(`token rule for ${r.token} has no recipient_guard: refusing (a session key's token rule allows direct transfers)`);
    // The type already says this; plans also arrive from untyped JavaScript.
    const { spendingLimit: sl, unlimitedSpending } = r as { spendingLimit?: SpendingLimitPlan; unlimitedSpending?: boolean };
    if (sl && unlimitedSpending) throw new PlanError(`token rule for ${r.token} has both a spending limit and unlimitedSpending`);
    if (!sl && unlimitedSpending !== true) {
      throw new PlanError(`token rule for ${r.token} has no spending limit: refusing. The pin doesn't constrain arguments, so nothing else caps what the key can spend. Set unlimitedSpending: true to opt out`);
    }
    if (sl && (sl.limit <= 0n || !Number.isInteger(sl.periodLedgers) || sl.periodLedgers <= 0)) {
      throw new PlanError(`token rule for ${r.token}: the spending limit and its period must be positive`);
    }
    if (targets.has(r.token)) throw new PlanError(`token ${r.token} is also a pinned target: the key would get a direct rule for a pinned target`);
    if (r.token === p.account) throw new PlanError("token rule on the account itself");
    if (tokens.has(r.token)) throw new PlanError(`duplicate token rule ${r.token}`);
    tokens.add(r.token);
  }
  const name = p.name ?? "cp-session";
  const tokenName = `${name}-t`;
  // OZ rejects rule names over MAX_NAME_SIZE = 20 bytes (#3015 NameTooLong).
  for (const n of [name, tokenName]) {
    if (Buffer.byteLength(n, "utf8") > OZ_MAX_NAME_BYTES) throw new PlanError(`rule name "${n}" exceeds ${OZ_MAX_NAME_BYTES} bytes`);
  }
  // Recipients in host address order, so the encoding doesn't depend on input order.
  const recipients = xdr.ScVal.scvVec(
    [...targets]
      .sort((a, b) => cmpBytes(Address.fromString(a).toScAddress().toXDR(), Address.fromString(b).toScAddress().toXDR()))
      .map(addr),
  );
  const calls: PlannedCall[] = p.tokenRules.map((r) => {
    const policies: [string, xdr.ScVal][] = [[r.recipientGuard, struct({ recipients })]];
    if (r.spendingLimit) {
      policies.push([
        r.spendingLimit.policy,
        struct({
          period_ledgers: xdr.ScVal.scvU32(r.spendingLimit.periodLedgers),
          spending_limit: i128(r.spendingLimit.limit),
        }),
      ]);
    }
    return {
      label: `token rule ${r.token}`,
      contract: p.account,
      fn: "add_context_rule",
      args: addContextRuleArgs(xdr.ScVal.scvVec([sym("CallContract"), addr(r.token)]), tokenName, p.validUntil, p.session, policies),
    };
  });
  // The pin is the only policy on the session rule, hence the last. Its
  // enforce then also requires every rule signer (D5).
  calls.push({
    label: "session rule (pin)",
    contract: p.account,
    fn: "add_context_rule",
    args: addContextRuleArgs(
      xdr.ScVal.scvVec([sym("CallContract"), addr(p.account)]),
      name,
      p.validUntil,
      p.session,
      [[p.pin, pinConfigScVal(p.targets)]],
    ),
  });
  return calls;
}

function i128(n: bigint): xdr.ScVal {
  const mask = (1n << 64n) - 1n;
  return xdr.ScVal.scvI128(
    new xdr.Int128Parts({
      hi: xdr.Int64.fromString(BigInt.asIntN(64, n >> 64n).toString()),
      lo: xdr.Uint64.fromString((n & mask).toString()),
    }),
  );
}

// ---------------------------------------------------------------- checker

export type RuleType = { kind: "Default" } | { kind: "CallContract"; contract: string } | { kind: "Other"; name: string };

export interface RuleInfo {
  id: number;
  type: RuleType;
  /** Canonical signer ids: `ext:<verifier>:<hex key>` or `del:<address>`. */
  signers: string[];
  /** Policy contract addresses in enforcement order. */
  policies: string[];
}

export type GapCode =
  | "RULE_COUNT_UNREADABLE"
  | "RULE_UNREADABLE"
  | "RULES_MISSING"
  | "POLICY_UNREADABLE"
  | "PIN_CONFIG_UNREADABLE"
  | "RECIPIENTS_UNREADABLE"
  | "SPENDING_LIMIT_UNREADABLE"
  | "PINNED_FN_SPEC_UNAVAILABLE"
  | "NO_PINNED_RULE";

/** Something the check needed but couldn't read. Any gap makes the verdict INCOMPLETE (or FAIL). */
export interface Gap {
  code: GapCode;
  ruleId?: number;
  message: string;
}

export interface SpendingLimitInfo {
  limit: bigint;
  periodLedgers: number;
}

export interface AccountSnapshot {
  account: string;
  /** What could not be read. An empty list is the reader's statement that the snapshot is complete. */
  gaps: Gap[];
  /** Latest ledger before the first and after the last read: the reads are not atomic. */
  ledgers?: { from: number; to: number };
  rules: RuleInfo[];
  /** Wasm hash (hex) of each policy contract seen on the account's rules; null if not Wasm. */
  policyWasm: Record<string, string | null>;
  /** Pin config per session rule id (from `pin.config(account, rule_id)`). */
  pinConfig: Record<number, PinTarget[]>;
  /** recipient_guard allowlist per rule id (from `get_recipients`). */
  recipients: Record<number, string[]>;
  /** spending_limit configuration per rule id (from `get_spending_limit_data`). */
  spendingLimits: Record<number, SpendingLimitInfo>;
  /**
   * Address-typed arguments of each pinned function, read from the spec of
   * every pinned Wasm: `fnAddressArgs[target][fn]`. null: spec or function not found.
   * Absent: not fetched, which is reported as a gap.
   */
  fnAddressArgs?: Record<string, Record<string, AddressArg[] | null>>;
}

export type FindingCode =
  | "PIN_NOT_LAST"
  | "PIN_NOT_CONFIGURED"
  | "KEY_HAS_TARGET_RULE"
  | "KEY_HAS_DEFAULT_RULE"
  | "KEY_HAS_UNPINNED_SELF_RULE"
  | "TOKEN_RULE_WITHOUT_RECIPIENT_GUARD"
  | "RECIPIENT_NOT_PINNED_TARGET";

export interface Finding {
  code: FindingCode;
  ruleId: number;
  message: string;
}

export type WarningCode = "PINNED_FN_TAKES_ADDRESS" | "NO_SPENDING_LIMIT" | "UNRECOGNISED_POLICY";

/** Not an unsafe configuration by itself: something the check can't rule out or the pin doesn't constrain. */
export interface Warning {
  code: WarningCode;
  ruleId: number;
  target?: string;
  fn?: string;
  message: string;
}

/**
 * FAIL: an unsafe configuration was found.
 * INCOMPLETE: none was found, but something couldn't be read, so one could have been missed.
 * WARN: everything was read and nothing unsafe was found, but there are warnings to review.
 * PASS: everything was read; no findings and no warnings.
 */
export type Verdict = "PASS" | "WARN" | "INCOMPLETE" | "FAIL";

/** What a session key may do through one of its token rules. */
export interface TokenRuleReport {
  ruleId: number;
  token: string;
  recipients: string[] | null;
  /** null: no recognised spending_limit policy on the rule. */
  spendingLimit: SpendingLimitInfo | null;
}

export interface CheckOptions {
  pinWasm?: string[];
  recipientGuardWasm?: string[];
  spendingLimitWasm?: string[];
}

export interface CheckResult {
  verdict: Verdict;
  /** Shorthand for verdict PASS or WARN. */
  ok: boolean;
  sessionRules: number[];
  sessionKeys: string[];
  pinnedTargets: string[];
  tokenRules: TokenRuleReport[];
  findings: Finding[];
  gaps: Gap[];
  warnings: Warning[];
}

/**
 * Fails when any of these holds for a key on a pinned session rule:
 * - the pin is not the last policy on its rule (PIN_NOT_LAST);
 * - the key has another rule covering a pinned target: CallContract(target),
 *   Default, or a CallContract(<account>) rule without the pin (D1/D2);
 * - any other CallContract rule of the key lacks an OZ recipient_guard, or the
 *   guard allows a recipient that is not a pinned target (D6).
 * Policies are recognised by Wasm hash, not by a caller-supplied address.
 * INCOMPLETE when the snapshot has gaps, or when no rule has a recognised pin
 * (there was nothing to check, or the pin is a build this SDK doesn't know).
 */
export function checkSession(s: AccountSnapshot, o: CheckOptions = {}): CheckResult {
  const pinWasm = new Set(o.pinWasm ?? KNOWN_PIN_WASM);
  const rgWasm = new Set(o.recipientGuardWasm ?? KNOWN_RG_WASM);
  const isPin = (p: string) => pinWasm.has(s.policyWasm[p] ?? "");
  const isRg = (p: string) => rgWasm.has(s.policyWasm[p] ?? "");
  const slWasm = new Set(o.spendingLimitWasm ?? KNOWN_SL_WASM);
  const isSl = (p: string) => slWasm.has(s.policyWasm[p] ?? "");
  const isSelf = (r: RuleInfo) => r.type.kind === "CallContract" && r.type.contract === s.account;

  const findings: Finding[] = [];
  const sessionRules = s.rules.filter((r) => isSelf(r) && r.policies.some(isPin));
  const keys = new Set(sessionRules.flatMap((r) => r.signers));
  const targets = new Set<string>();
  const gaps: Gap[] = [...s.gaps];
  const warnings: Warning[] = [];
  const tokenRules: TokenRuleReport[] = [];
  const hasGap = (code: GapCode, ruleId: number) => gaps.some((g) => g.code === code && g.ruleId === ruleId);
  if (sessionRules.length === 0) {
    gaps.push({ code: "NO_PINNED_RULE", message: "no rule has a recognised CODEPIN pin: either no session key is installed, or the pin is a build this check doesn't know (--pin-wasm)" });
  }
  const unknownPolicies = (r: RuleInfo) => {
    for (const p of r.policies) {
      if (isPin(p) || isRg(p) || isSl(p) || !s.policyWasm[p]) continue;
      warnings.push({ code: "UNRECOGNISED_POLICY", ruleId: r.id, message: `policy ${p} (Wasm ${s.policyWasm[p]}) is not one this check knows; what it does was not inspected` });
    }
  };
  for (const r of sessionRules) {
    unknownPolicies(r);
    const cfg = s.pinConfig[r.id];
    if ((!cfg || cfg.length === 0) && !hasGap("PIN_CONFIG_UNREADABLE", r.id)) findings.push({ code: "PIN_NOT_CONFIGURED", ruleId: r.id, message: "the pin has no configuration for this rule" });
    for (const t of cfg ?? []) targets.add(t.contract);
    if (!isPin(r.policies[r.policies.length - 1])) {
      findings.push({ code: "PIN_NOT_LAST", ruleId: r.id, message: "the pin must be the last policy on its rule" });
    }
  }
  for (const r of s.rules) {
    if (sessionRules.includes(r)) continue;
    const shared = r.signers.filter((k) => keys.has(k));
    if (shared.length === 0) continue;
    if (r.type.kind === "Default") {
      findings.push({ code: "KEY_HAS_DEFAULT_RULE", ruleId: r.id, message: `a session key is on a Default rule, which covers every pinned target directly (${shared.join(", ")})` });
    } else if (r.type.kind === "CallContract" && r.type.contract === s.account) {
      findings.push({ code: "KEY_HAS_UNPINNED_SELF_RULE", ruleId: r.id, message: "a session key is on a self-call rule without the pin (admin access, D1)" });
    } else if (r.type.kind === "CallContract" && targets.has(r.type.contract)) {
      findings.push({ code: "KEY_HAS_TARGET_RULE", ruleId: r.id, message: `a session key has a direct rule for pinned target ${r.type.contract} (D2)` });
    } else if (r.type.kind === "CallContract") {
      unknownPolicies(r);
      const rg = r.policies.filter(isRg);
      const spendingLimit = s.spendingLimits[r.id] ?? null;
      tokenRules.push({ ruleId: r.id, token: r.type.contract, recipients: s.recipients[r.id] ?? null, spendingLimit });
      if (rg.length > 0 && !s.recipients[r.id] && !hasGap("RECIPIENTS_UNREADABLE", r.id)) {
        gaps.push({ code: "RECIPIENTS_UNREADABLE", ruleId: r.id, message: "the recipient_guard's list was not read" });
      }
      if (!spendingLimit) {
        if (r.policies.some(isSl)) {
          if (!hasGap("SPENDING_LIMIT_UNREADABLE", r.id)) gaps.push({ code: "SPENDING_LIMIT_UNREADABLE", ruleId: r.id, message: "the spending limit was not read" });
        } else {
          warnings.push({ code: "NO_SPENDING_LIMIT", ruleId: r.id, message: `rule for ${r.type.contract} has no recognised spending limit: nothing caps how much the session key can move to the allowed recipients` });
        }
      }
      if (rg.length === 0) {
        findings.push({ code: "TOKEN_RULE_WITHOUT_RECIPIENT_GUARD", ruleId: r.id, message: `rule for ${r.type.contract} lets a session key call it directly without a recipient_guard` });
      } else {
        for (const rcp of s.recipients[r.id] ?? []) {
          if (!targets.has(rcp)) {
            findings.push({ code: "RECIPIENT_NOT_PINNED_TARGET", ruleId: r.id, message: `recipient_guard allows ${rcp}, which is not a pinned target` });
          }
        }
      }
    }
  }
  const capped = tokenRules.length > 0 && tokenRules.every((t) => t.spendingLimit);
  const cap = tokenRules.length === 0 ? "This key has no token rule." : capped ? "Its token rules' spending limits cap what it can move." : "At least one of its token rules has no readable spending limit, so nothing caps the loss.";
  for (const r of sessionRules) {
    for (const t of s.pinConfig[r.id] ?? []) {
      for (const fn of t.fns) {
        const args = s.fnAddressArgs?.[t.contract]?.[fn];
        if (!args) {
          gaps.push({ code: "PINNED_FN_SPEC_UNAVAILABLE", ruleId: r.id, message: `could not read ${fn} in the spec of every Wasm pinned for ${t.contract}; its arguments were not inspected` });
        } else if (args.length > 0) {
          const list = args.map((a) => `${a.name}: ${a.type}`).join(", ");
          warnings.push({
            code: "PINNED_FN_TAKES_ADDRESS",
            ruleId: r.id,
            target: t.contract,
            fn,
            message: `${fn} takes address arguments (${list}). The pin does not constrain arguments: a session key can pass any address here, for example a recipient other than the account, and any amount or minimum (such as min_out = 0). ${cap}`,
          });
        }
      }
    }
  }
  const verdict: Verdict = findings.length ? "FAIL" : gaps.length ? "INCOMPLETE" : warnings.length ? "WARN" : "PASS";
  return {
    verdict,
    ok: verdict === "PASS" || verdict === "WARN",
    sessionRules: sessionRules.map((r) => r.id),
    sessionKeys: [...keys],
    pinnedTargets: [...targets],
    tokenRules,
    findings,
    gaps,
    warnings,
  };
}

// ---------------------------------------------------------------- install

export interface InstallStep {
  label: string;
  ok: boolean;
  ruleId?: number;
  detail: unknown;
}

export class InstallError extends Error {
  constructor(
    message: string,
    readonly steps: InstallStep[],
  ) {
    super(message);
  }
}

/**
 * Runs the planned calls in order and stops at the first failure. Token rules
 * (with their recipient guards) come first and the pin rule last, so a failed
 * install can leave guarded token rules behind, never a pin whose key has an
 * unguarded token rule. `submit` signs with the owner and submits one call; it
 * returns the created rule id, or throws.
 */
export async function installSession(
  plan: SessionPlan,
  submit: (call: PlannedCall) => Promise<{ ruleId: number; detail?: unknown }>,
): Promise<{ tokenRules: number[]; sessionRule: number; steps: InstallStep[] }> {
  const calls = planSessionInstall(plan);
  const steps: InstallStep[] = [];
  for (const c of calls) {
    try {
      const r = await submit(c);
      if (!Number.isInteger(r.ruleId)) throw new Error("no rule id returned");
      steps.push({ label: c.label, ok: true, ruleId: r.ruleId, detail: r.detail });
    } catch (e) {
      steps.push({ label: c.label, ok: false, detail: String((e as Error)?.message ?? e) });
      throw new InstallError(`install stopped at "${c.label}"; created rules: [${steps.filter((x) => x.ok).map((x) => x.ruleId).join(", ")}]`, steps);
    }
  }
  const ids = steps.map((x) => x.ruleId!);
  return { tokenRules: ids.slice(0, -1), sessionRule: ids[ids.length - 1], steps };
}

/**
 * Revocation must remove the key's token rules too: a token rule left behind
 * still lets the key transfer to the recipient-guard allowlist (the pinned
 * targets) up to its limit, with no session rule involved (test log D2.13).
 * Order: the session rule first (stops pinned execution), then the token rules.
 */
export function planSessionRevoke(account: string, sessionRule: number, tokenRules: number[]) {
  return [sessionRule, ...tokenRules].map((id) => ({
    label: id === sessionRule ? `remove session rule ${id}` : `remove token rule ${id}`,
    contract: account,
    fn: "remove_context_rule" as const,
    args: [xdr.ScVal.scvU32(id)],
  }));
}

/** Token rules of `sessionKeys` that remain after their session rule is gone (orphans). */
export function orphanTokenRules(s: AccountSnapshot, formerSessionKeys: string[], o: CheckOptions = {}): number[] {
  const live = new Set(checkSession(s, o).sessionKeys);
  const former = new Set(formerSessionKeys.filter((k) => !live.has(k)));
  return s.rules
    .filter((r) => r.type.kind === "CallContract" && r.type.contract !== s.account && r.signers.some((k) => former.has(k)))
    .map((r) => r.id);
}
