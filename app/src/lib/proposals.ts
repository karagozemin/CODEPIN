/**
 * Proposals: build, sign, submit. A guarded proposal's signature covers the target's
 * code hash (guard.call); a normal one covers only contract, function and arguments.
 */
import { Operation, TransactionBuilder, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { SimulationError, field, invokeOp } from "@codepin/net";
import { codesFromSim, type Attempt } from "@codepin/ops";
import { guardedCall } from "@codepin/calls";
import { GUARD, PASSPHRASE } from "./config";
import { AppError } from "./errors";
import { countNodes, credentialAddress, readTree, transfersFrom } from "./authTree";
import { balances, closeTime, codeOf, net, ops, payer, token } from "./chain";
import { signInvocation } from "./wallet";
import { getState, setState, updateProposal, type ArgView, type Outcome, type Proposal } from "./store";

const toJson = (v: unknown) => (typeof v === "bigint" ? v.toString() : typeof v === "string" ? v : JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

/** What is sent to the network for a proposal. */
function callOf(p: Pick<Proposal, "mode" | "account" | "target" | "fn" | "argsXdr" | "approvedWasm">) {
  const args = p.argsXdr.map((a) => xdr.ScVal.fromXDR(a, "base64"));
  if (p.mode === "normal") return { contract: p.target, fn: p.fn, args };
  const g = guardedCall({ guard: GUARD.id, account: p.account, target: p.target, expectedWasm: p.approvedWasm, fn: p.fn, args });
  return { contract: g.contract, fn: g.fn, args: g.args };
}

export interface Draft {
  mode: Proposal["mode"];
  target: string;
  fn: string;
  approvedWasm: string;
  args: { name: string; type: string; val: xdr.ScVal; note?: string }[];
}

/**
 * Simulates the call to learn the exact tree the account must authorize (nested token
 * transfers included), and checks that its root is the call being proposed.
 */
export async function createProposal(d: Draft): Promise<Proposal> {
  const account = getState().account?.id;
  if (!account) throw new AppError("No account", "Create an account on the Testnet page first.");
  const argsXdr = d.args.map((a) => a.val.toXDR("base64"));
  const base = { mode: d.mode, account, target: d.target, fn: d.fn, argsXdr, approvedWasm: d.approvedWasm };
  const call = callOf(base);
  const sim = await net.simulate(await net.build(payer(), invokeOp(call.contract, call.fn, call.args)), "record");
  if (!rpc.Api.isSimulationSuccess(sim)) throw new SimulationError(rpc.Api.isSimulationError(sim) ? sim.error : "simulation failed", sim);
  const entries = sim.result?.auth ?? [];
  // The fee key's own authorization needs no entry signature; every other one does.
  const mine = entries.filter((e) => credentialAddress(e) === account);
  const others = entries.filter((e) => ![undefined, account].includes(credentialAddress(e)));
  if (mine.length !== 1 || others.length) throw new AppError("This call can't be proposed here", mine.length + others.length ? "It needs more than one authorization." : "It doesn't ask the account for authorization, so there is nothing to sign.");
  const invocation = field(mine[0], "rootInvocation") as xdr.SorobanAuthorizedInvocation;
  const tree = readTree(invocation);
  const same = tree.contract === call.contract && tree.fn === call.fn && tree.args.length === call.args.length && tree.args.every((a, i) => a.toXDR("base64") === call.args[i].toXDR("base64"));
  if (!same) throw new AppError("This call can't be proposed here", "The network asks the account to authorize a different call than the one proposed.");
  const transfers = transfersFrom(tree, account);
  await Promise.all(transfers.map((t) => token(t.token)));
  const p: Proposal = {
    ...base,
    id: crypto.randomUUID().slice(0, 8),
    args: d.args.map((a): ArgView => ({ name: a.name, type: a.type, value: toJson(scValToNative(a.val)), note: a.note })),
    transfers,
    invocationXdr: invocation.toXDR("base64"),
    contexts: countNodes(tree),
    createdAt: new Date().toISOString(),
  };
  setState((s) => ({ proposals: [p, ...s.proposals] }));
  return p;
}

/** Passkey signature, then a full check against the network before the proposal counts as ready. */
export async function signProposal(p: Proposal): Promise<void> {
  if ((await codeOf(p.target)) !== p.approvedWasm) throw new AppError("Code changed since approval", "The contract no longer runs the approved code. Nothing was signed.");
  const { entry, expiration } = await signInvocation(xdr.SorobanAuthorizedInvocation.fromXDR(p.invocationXdr, "base64"), p.contexts);
  const call = callOf(p);
  const { tx, sim } = await net.prepare(payer(), invokeOp(call.contract, call.fn, call.args, [entry]));
  updateProposal(p.id, {
    signed: {
      entryXdr: entry.toXDR("base64"),
      at: new Date().toISOString(),
      expirationLedger: expiration,
      sorobanData: sim.transactionData.build().toXDR("base64"),
      fee: tx.fee,
    },
  });
}

function signedOp(p: Proposal): xdr.Operation {
  if (!p.signed) throw new AppError("Not signed", "Sign the proposal first.");
  const call = callOf(p);
  return invokeOp(call.contract, call.fn, call.args, [xdr.SorobanAuthorizationEntry.fromXDR(p.signed.entryXdr, "base64")]);
}

async function finish(p: Proposal, a: Attempt, before: Record<string, string>): Promise<Outcome> {
  const [after, closedAt] = await Promise.all([balances(p.account), a.hash ? closeTime(a.hash) : undefined]);
  const refused = a.errorCodes.includes(1) && p.mode === "guarded";
  const o: Outcome = {
    status: a.ok ? "executed" : refused ? "refused" : "failed",
    stage: a.stage === "simulation" ? "simulation" : "ledger",
    hash: a.hash, ledger: a.ledger, closedAt, codes: a.errorCodes, before, after,
  };
  updateProposal(p.id, { outcome: o });
  return o;
}

/** Simulates with the signed authorization and sends it if the network accepts it. */
export async function submitProposal(p: Proposal): Promise<Outcome> {
  const before = await balances(p.account);
  const o = ops();
  let a: Attempt;
  try {
    const { tx } = await net.prepare(payer(), signedOp(p));
    a = await o.submit(tx, undefined, "submit proposal");
  } catch (e) {
    if (!(e instanceof SimulationError)) throw e;
    a = { ok: false, stage: "simulation", errorCodes: codesFromSim(e) };
  }
  return finish(p, a, before);
}

/**
 * Sends the signed call with the resources prepared at signing time, skipping the
 * simulation that already refused it, so the refusal is recorded on chain.
 */
export async function recordRefusal(p: Proposal): Promise<Outcome> {
  if (!p.signed) throw new AppError("Not signed", "Sign the proposal first.");
  const before = await balances(p.account);
  const key = payer();
  const tx = new TransactionBuilder(await net.server.getAccount(key.publicKey()), { fee: p.signed.fee, networkPassphrase: PASSPHRASE })
    .addOperation(signedOp(p) as ReturnType<typeof Operation.invokeContractFunction>)
    .setSorobanData(p.signed.sorobanData)
    .setTimeout(300)
    .build();
  tx.sign(key);
  return finish(p, await ops().submit(tx, undefined, "record refusal"), before);
}

// ------------------------------------------------------------------ status

export type ProposalStatus = "awaiting" | "ready" | "changed" | "expired" | "executed" | "refused" | "failed" | "discarded";

/** Status shown for a proposal. `currentCode` undefined: not read yet. */
export function statusOf(p: Proposal, currentCode: string | null | undefined, ledger?: number): ProposalStatus {
  if (p.discardedAt) return "discarded";
  if (p.outcome) return p.outcome.status;
  if (currentCode !== undefined && currentCode !== p.approvedWasm) return "changed";
  if (p.signed && ledger !== undefined && ledger > p.signed.expirationLedger) return "expired";
  return p.signed ? "ready" : "awaiting";
}
export const isOpen = (s: ProposalStatus) => s === "awaiting" || s === "ready" || s === "changed" || s === "expired";
