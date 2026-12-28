/**
 * Proposals: build, sign, submit. A guarded proposal's signature covers the target's
 * code hash (guard.call); a normal one covers only contract, function and arguments.
 */
import { TransactionBuilder, rpc, scValToNative, xdr, type Transaction } from "@stellar/stellar-sdk";
import { SimulationError, field, invokeOp } from "@codepin/net";
import { codesFromDiagnostics, codesFromSim } from "@codepin/ops";
import { relayDecision } from "@codepin/decision";
import { guardedCall } from "@codepin/calls";
import { GUARD, PASSPHRASE } from "./config";
import { AppError } from "./errors";
import { countNodes, credentialAddress, readTree, transfersFrom } from "./authTree";
import { balances, closeTime, codeOf, net, payer, token } from "./chain";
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
  if (!account) throw new AppError("No account", "Make a wallet first.");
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

/** How long a transaction built here stays valid. */
const TX_SECONDS = 600;

async function finish(p: Proposal, r: Pick<Outcome, "stage" | "hash" | "ledger" | "codes" | "ranWasm" | "before"> & { ok: boolean; diagnostics: string[] }): Promise<void> {
  const [after, closedAt] = await Promise.all([balances(p.account), r.hash ? closeTime(r.hash) : undefined]);
  const { ok, diagnostics, ...rest } = r;
  const status = ok ? "executed" : p.mode === "guarded" && relayDecision(r.stage === "ledger" ? "failed" : "simulation", diagnostics, GUARD.id).reason === "version" ? "refused" : "failed";
  updateProposal(p.id, { outcome: { ...rest, status, closedAt, after }, sent: undefined });
}

/** Sends a signed transaction. Its hash is saved first, so the result can be read later if the connection drops. */
async function sendTracked(p: Proposal, tx: Transaction, before: Record<string, string>, ranWasm: string | null): Promise<void> {
  updateProposal(p.id, { sent: { hash: Buffer.from(tx.hash()).toString("hex"), at: new Date().toISOString(), before, ranWasm } });
  const r = await net.send(tx);
  if (r.status === "ERROR(send)") {
    updateProposal(p.id, { sent: undefined });
    throw new AppError("The network didn't accept the transaction", `It wasn't added to a ledger${r.resultCode ? ` (${r.resultCode})` : ""}. Try again.`);
  }
  if (r.status !== "SUCCESS" && r.status !== "FAILED") return; // still unconfirmed: `sent` stays
  await finish(p, { ok: r.status === "SUCCESS", stage: "ledger", hash: r.hash, ledger: r.ledger, codes: codesFromDiagnostics(r.diagnostics), diagnostics: r.diagnostics, ranWasm, before });
}

/** Reads the result of a transaction that was sent but not confirmed. */
export async function checkSent(p: Proposal): Promise<void> {
  const t = p.sent;
  if (!t) return;
  const r = await net.server.pollTransaction(t.hash, { attempts: 12 }); // about two ledgers
  if (r.status === "SUCCESS" || r.status === "FAILED") {
    const diagnostics = (r.diagnosticEventsXdr ?? []).map((d) => d.toXDR("base64"));
    const codes = codesFromDiagnostics(diagnostics);
    return finish(p, { ok: r.status === "SUCCESS", stage: "ledger", hash: t.hash, ledger: r.ledger, codes, diagnostics, ranWasm: t.ranWasm, before: t.before });
  }
  if (Date.now() < Date.parse(t.at) + (TX_SECONDS + 30) * 1000) throw new AppError("Not confirmed yet", "The network hasn't reported a result. Check again in a few seconds.");
  if (Date.parse(t.at) < Number(r.oldestLedgerCloseTime) * 1000) throw new AppError("The result is no longer available here", "The RPC server has already dropped records from that time. Open the transaction in the explorer to see what happened.");
  updateProposal(p.id, { sent: undefined });
  throw new AppError("The transaction expired", "It never reached a ledger, so nothing happened on chain. You can submit the proposal again.");
}

/**
 * Simulates with the signed authorization and sends it if the network accepts it.
 * Unless `despiteChange`, stops without sending if the target's code isn't the approved code.
 */
export async function submitProposal(p: Proposal, despiteChange: boolean): Promise<"done" | "code-changed"> {
  const [before, ranWasm] = await Promise.all([balances(p.account), codeOf(p.target)]);
  if (ranWasm !== p.approvedWasm && !despiteChange) return "code-changed";
  let tx: Transaction;
  try {
    ({ tx } = await net.prepare(payer(), signedOp(p)));
  } catch (e) {
    if (!(e instanceof SimulationError)) throw e;
    await finish(p, { ok: false, stage: "simulation", codes: codesFromSim(e), diagnostics: (e.sim.events ?? []).map(d => d.toXDR("base64")), ranWasm, before });
    return "done";
  }
  await sendTracked(p, tx, before, ranWasm);
  return "done";
}

/**
 * Sends the signed call with the resources prepared at signing time, skipping the
 * simulation that already refused it, so the refusal is recorded on chain.
 */
export async function recordRefusal(p: Proposal): Promise<void> {
  if (!p.signed) throw new AppError("Not signed", "Sign the proposal first.");
  const [before, ranWasm] = await Promise.all([balances(p.account), codeOf(p.target)]);
  const key = payer();
  const tx = new TransactionBuilder(await net.server.getAccount(key.publicKey()), { fee: p.signed.fee, networkPassphrase: PASSPHRASE })
    .addOperation(signedOp(p))
    .setSorobanData(p.signed.sorobanData)
    .setTimeout(TX_SECONDS)
    .build();
  tx.sign(key);
  await sendTracked(p, tx, before, ranWasm);
}

// ------------------------------------------------------------------ status

export type ProposalStatus = "awaiting" | "ready" | "changed" | "expired" | "sent" | "executed" | "executed-changed" | "refused" | "failed" | "discarded";

/** Status shown for a proposal. `currentCode` undefined: not read yet. */
export function statusOf(p: Proposal, currentCode: string | null | undefined, ledger?: number): ProposalStatus {
  if (p.discardedAt) return "discarded";
  if (p.sent) return "sent";
  if (p.outcome) return p.outcome.status === "executed" && ranOtherCode(p) ? "executed-changed" : p.outcome.status;
  if (currentCode !== undefined && currentCode !== p.approvedWasm) return "changed";
  if (p.signed && ledger !== undefined && ledger > p.signed.expirationLedger) return "expired";
  return p.signed ? "ready" : "awaiting";
}
export const isOpen = (s: ProposalStatus) => s === "awaiting" || s === "ready" || s === "changed" || s === "expired" || s === "sent";

/**
 * It executed while the target ran code other than the code the proposal was made for.
 * Only possible for a normal authorization: the guard checks the code in the same transaction.
 */
export const ranOtherCode = (p: Proposal) => p.mode === "normal" && p.outcome?.status === "executed" && p.outcome.ranWasm !== undefined && p.outcome.ranWasm !== p.approvedWasm;

/** Balance changes of the account across the outcome, in raw units; unchanged tokens are left out. */
export function balanceChanges(o: Outcome): { token: string; change: bigint }[] {
  const { before, after } = o;
  if (!before || !after) return [];
  return Object.keys(before).map((t) => ({ token: t, change: BigInt(after[t] ?? before[t]) - BigInt(before[t]) })).filter((x) => x.change !== 0n);
}
