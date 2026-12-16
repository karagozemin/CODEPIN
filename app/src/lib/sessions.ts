/** Session keys: install, read with `codepin check`, use and revoke. */
import { Address, Keypair, scValToNative, type xdr } from "@stellar/stellar-sdk";
import { field } from "@codepin/net";
import { fetchAccountSnapshot } from "@codepin/chain";
import { checkSession, installSession, planSessionRevoke, type AccountSnapshot, type CheckResult, type PlannedCall } from "@codepin/session";
import { ed25519Signer, randomNonce, signOzAuthEntry } from "@codepin/ozAuth";
import { i128, sessionExecute } from "@codepin/calls";
import { CHECK_OPTIONS, KIT, PASSPHRASE, PIN, RECIPIENT_GUARD, SPENDING_LIMIT } from "./config";
import { AppError } from "./errors";
import { net, ops, payer } from "./chain";
import { submitAdmin } from "./wallet";
import { demoOf, getState, setState } from "./store";

export interface SessionView { snapshot: AccountSnapshot; check: CheckResult }

export async function readSessions(account: string): Promise<SessionView> {
  const o = CHECK_OPTIONS;
  const snapshot = await fetchAccountSnapshot(net, payer(), account, o.pinWasm, o.recipientGuardWasm, o.spendingLimitWasm);
  return { snapshot, check: checkSession(snapshot, o) };
}

/** One planned `add_context_rule` call as `kit.rules.add` arguments. */
async function addRule(call: PlannedCall) {
  const { createEd25519Signer } = await import("smart-account-kit");
  const [type, name, , signers, policies] = call.args;
  const [, contract] = scValToNative(type) as [string, string];
  const [, verifier, key] = (scValToNative(signers) as [string, string, Uint8Array][])[0];
  const map = new Map<string, unknown>();
  for (const e of field(policies, "map") as xdr.ScMapEntry[]) map.set(Address.fromScVal(field(e, "key")).toString(), field(e, "val"));
  const { hash, result } = await submitAdmin((k) =>
    k.rules.add({ tag: "CallContract", values: [contract] } as never, scValToNative(name) as string, [createEd25519Signer(verifier, Buffer.from(key))], map),
  );
  return { ruleId: Number(result.id), detail: hash };
}

/** Rules that let a key spend a token although the key is on no pinned rule: an unfinished install or revocation. */
export function leftoverRules({ snapshot, check }: SessionView): number[] {
  return snapshot.rules
    .filter((r) => r.type.kind === "CallContract" && r.type.contract !== snapshot.account && !r.signers.some((k) => check.sessionKeys.includes(k)))
    .map((r) => r.id);
}

/** One session key's rules: the pinned ones and its token rules. */
export function rulesOf(key: string, { snapshot, check }: SessionView) {
  const on = (id: number) => !!snapshot.rules.find((r) => r.id === id)?.signers.includes(key);
  return { pinned: check.sessionRules.filter(on), tokens: check.tokenRules.filter((t) => on(t.ruleId)) };
}

export interface SessionDraft { target: string; wasm: string; fn: string; token: string; limit: bigint; periodLedgers: number }

/** Two passkey prompts: the token rule, then the pinned rule. */
export async function installKey(d: SessionDraft, onStep: (label: string) => void): Promise<void> {
  const account = getState().account!.id;
  const kp = Keypair.random();
  // Saved before the first rule exists, so a half-finished install can still be identified and removed.
  const record = { secret: kp.secret(), publicKey: kp.publicKey(), target: d.target, createdAt: new Date().toISOString() };
  let first = true;
  let cause: unknown; // installSession reports only the message
  const r = await installSession(
    {
      account, pin: PIN.id, session: ed25519Signer(KIT.ed25519Verifier, kp),
      targets: [{ contract: d.target, wasmHashes: [d.wasm], fns: [d.fn] }],
      tokenRules: [{ token: d.token, recipientGuard: RECIPIENT_GUARD.id, spendingLimit: { policy: SPENDING_LIMIT.id, limit: d.limit, periodLedgers: d.periodLedgers } }],
    },
    async (call) => {
      onStep(first ? "Confirm the token rule (1 of 2)" : "Confirm the pinned rule (2 of 2)");
      try {
        const x = await addRule(call);
        if (first) setState(() => ({ session: { ...record, tokenRule: x.ruleId } }));
        first = false;
        return x;
      } catch (e) {
        cause = e;
        throw e;
      }
    },
  ).catch((e) => { throw Object.assign(e, { cause }); });
  setState(() => ({ session: { ...record, tokenRule: r.tokenRules[0], sessionRule: r.sessionRule } }));
}

/** Removes the key's rules: the pinned rule first, then its token rules. One prompt each. */
export async function revokeKey(pinned: number[], tokenRules: number[], onStep: (label: string) => void): Promise<void> {
  const account = getState().account!.id;
  const [first, ...rest] = pinned;
  const ids = first === undefined ? tokenRules : planSessionRevoke(account, first, [...rest, ...tokenRules]).map((c) => Number(scValToNative(c.args[0])));
  for (const [i, id] of ids.entries()) {
    onStep(`Confirm removing rule ${id} (${i + 1} of ${ids.length})`);
    await submitAdmin((k) => k.rules.remove(id));
  }
  setState(() => ({ session: undefined }));
}

/** The session key, held in this browser, swaps through the account. No passkey prompt. */
export async function useKey(amount: bigint) {
  const s = getState(), d = demoOf(s), key = s.session;
  if (!s.account || !d || key?.sessionRule === undefined || key.tokenRule === undefined) throw new AppError("No session key", "Install a session key first.");
  const a = (x: string) => Address.fromString(x).toScVal();
  const c = sessionExecute({
    account: s.account.id, target: d.router, fn: "swap",
    args: [a(s.account.id), a(d.pay), a(d.receive), i128(amount), i128((amount * 19n) / 10n)],
    transfers: [{ token: d.pay, to: d.router, amount }],
  });
  const entry = await signOzAuthEntry({
    account: s.account.id, invocation: c.invocation, nonce: randomNonce(), expirationLedger: (await net.latestLedger()) + 500,
    networkPassphrase: PASSPHRASE, ruleIds: [key.sessionRule, key.tokenRule], signers: [ed25519Signer(KIT.ed25519Verifier, Keypair.fromSecret(key.secret))],
  });
  return ops().attempt(c.contract, c.fn, c.args, [entry], "enforce", "session swap");
}
