/**
 * CODEPIN SDK, module 3: authorization trees for the two shipped paths.
 *
 * - B (Route Guard): `guardedCall` signs `guard.call(account, target,
 *   Wasm(expected), fn, args)` with the target call as a signed child. The
 *   expected hash is part of what the signer signs (test log D2.4–D2.10).
 * - D (session key): `sessionExecute` signs the account's stock
 *   `execute(target, fn, args)` with each nested `token.transfer(account →
 *   target)` as a signed child placed directly under `execute` (test log D2.11, D6).
 */
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { contractFn } from "./ozAuth.js";

const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const addr = (a: string) => Address.fromString(a).toScVal();
export const i128 = (n: bigint | number) => nativeToScVal(BigInt(n), { type: "i128" });
export const wasmExecutable = (hex: string) => xdr.ScVal.scvVec([sym("Wasm"), xdr.ScVal.scvBytes(Buffer.from(hex, "hex"))]);

export interface NestedTransfer {
  token: string;
  /** Recipient as the target will pass it (for a pull: the target itself). */
  to: string;
  amount: bigint | number;
}

const transferNode = (account: string, t: NestedTransfer) =>
  contractFn(t.token, "transfer", [addr(account), addr(t.to), i128(t.amount)]);

/** Guard (B). The account's own nodes: guard.call → target.fn → [transfers]. Rule ids: one per node. */
export function guardedCall(p: {
  guard: string;
  account: string;
  target: string;
  expectedWasm: string;
  fn: string;
  args: xdr.ScVal[];
  transfers?: NestedTransfer[];
}) {
  const callArgs = [addr(p.account), addr(p.target), wasmExecutable(p.expectedWasm), sym(p.fn), xdr.ScVal.scvVec(p.args)];
  const child = contractFn(p.target, p.fn, p.args, (p.transfers ?? []).map((t) => transferNode(p.account, t)));
  return {
    contract: p.guard,
    fn: "call",
    args: callArgs,
    invocation: contractFn(p.guard, "call", callArgs, [child]),
    /** Number of this account's authorization contexts (= rule ids to supply). */
    contexts: 2 + (p.transfers?.length ?? 0),
  };
}

/** Session key (D). execute → [transfers]; rule ids: [session rule, token rule per transfer]. */
export function sessionExecute(p: { account: string; target: string; fn: string; args: xdr.ScVal[]; transfers?: NestedTransfer[] }) {
  const execArgs = [addr(p.target), sym(p.fn), xdr.ScVal.scvVec(p.args)];
  return {
    contract: p.account,
    fn: "execute",
    args: execArgs,
    invocation: contractFn(p.account, "execute", execArgs, (p.transfers ?? []).map((t) => transferNode(p.account, t))),
    contexts: 1 + (p.transfers?.length ?? 0),
  };
}

/** Stock direct call (no pinning): target.fn → [transfers]. For comparison and demos. */
export function directCall(p: { account: string; target: string; fn: string; args: xdr.ScVal[]; transfers?: NestedTransfer[] }) {
  return {
    contract: p.target,
    fn: p.fn,
    args: p.args,
    invocation: contractFn(p.target, p.fn, p.args, (p.transfers ?? []).map((t) => transferNode(p.account, t))),
    contexts: 1 + (p.transfers?.length ?? 0),
  };
}
