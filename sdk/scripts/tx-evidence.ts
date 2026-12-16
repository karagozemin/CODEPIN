/**
 * Pure decoders for transaction evidence (no network): what an envelope
 * authorizes and loads, which tokens moved, and which contract raised an error. Used by verify-onchain.ts on live data and by
 * test/tx-evidence.test.ts on the XDR kept in docs/evidence/tx-xdr.json,
 * which outlives RPC retention and testnet resets.
 */
import { createHash } from "node:crypto";
import { Address, Networks, StrKey, TransactionBuilder, scValToNative, xdr, type Transaction } from "@stellar/stellar-sdk";

const hex = (b: any) => Buffer.from(b?.value ?? b).toString("hex");

export interface TxView {
  source: string;
  sequence: string;
  contract: string;
  fn: string;
  /** base64 XDR of each SorobanAuthorizationEntry, in order. */
  auth: string[];
  authSha256: string[];
  authBytes: number[];
  /** Wasm hashes the transaction declares in its footprint (code it may load). */
  codeHashes: string[];
}

export function viewTx(envelopeXdr: string, passphrase: string = Networks.TESTNET): TxView {
  const tx = TransactionBuilder.fromXDR(envelopeXdr, passphrase) as Transaction;
  const op = tx.operations[0] as any;
  const call = op.func.invokeContract;
  const auth = (op.auth ?? []).map((a: any) => Buffer.from(a.toXDR()));
  const fp = (tx.toEnvelope() as any).v1.tx.ext.sorobanData.resources.footprint;
  return {
    source: tx.source,
    sequence: tx.sequence,
    contract: Address.fromScAddress(call.contractAddress).toString(),
    fn: String(call.functionName),
    auth: auth.map((b: Buffer) => b.toString("base64")),
    authSha256: auth.map((b: Buffer) => createHash("sha256").update(b).digest("hex")),
    authBytes: auth.map((b: Buffer) => b.length),
    codeHashes: [...fp.readOnly, ...fp.readWrite].filter((k: any) => k.type === "contractCode").map((k: any) => hex(k.contractCode.hash)),
  };
}

export interface SameAuthExpectation {
  /** Code the first transaction was prepared for, and the code live when both were submitted. */
  oldCode: string;
  newCode: string;
}

/**
 * Two transactions that carry the same signed authorization, byte for byte, but
 * were prepared for different code. Returns the problems (empty: holds).
 */
export function compareSameAuth(a: TxView, b: TxView, x: SameAuthExpectation): string[] {
  const p: string[] = [];
  if (a.auth.length !== 1 || b.auth.length !== 1) p.push(`expected one authorization entry each, got ${a.auth.length} and ${b.auth.length}`);
  if (a.auth.join() !== b.auth.join()) p.push("authorization entries differ");
  if (a.contract !== b.contract || a.fn !== b.fn) p.push("the transactions call different functions");
  if (a.sequence === b.sequence) p.push("same sequence number: not two separate transactions");
  if (!a.codeHashes.includes(x.oldCode) || a.codeHashes.includes(x.newCode)) p.push("the first footprint should name only the old code");
  if (!b.codeHashes.includes(x.newCode) || b.codeHashes.includes(x.oldCode)) p.push("the second footprint should name only the new code");
  return p;
}

// ---------------------------------------------------------------- what a transaction did

export interface ErrorSource {
  /** Contract whose frame raised the first contract error, and its code. */
  contract: string;
  code: number;
}

export interface DiagView {
  /** First error event that carries a contract error code. Later ones are the same error passing through callers. */
  firstContractError: ErrorSource | null;
  /** Text of the first error event, whatever its type. */
  firstErrorText: string | null;
  /** Every contract call that started, in order: `<contract>.<function>`. */
  calls: string[];
}

const show = (v: any): string => {
  try {
    return JSON.stringify(scValToNative(v), (_k, x) => (typeof x === "bigint" ? x.toString() : x));
  } catch {
    return "?";
  }
};

/**
 * Drops `core_metrics.invoke_time_nsecs`: each RPC node reports its own timing
 * there, so it is the one event that differs between nodes for the same transaction.
 */
export function withoutNodeTiming(events: string[]): string[] {
  return events.filter((b64) => {
    const topics = (xdr.DiagnosticEvent.fromXDR(b64, "base64") as any).event.body.v0.topics as any[];
    return !(scValToNative(topics[0]) === "core_metrics" && scValToNative(topics[1]) === "invoke_time_nsecs");
  });
}

/** Reads the host's diagnostic events (base64 XDR) of one transaction. */
export function viewDiagnostics(events: string[]): DiagView {
  const out: DiagView = { firstContractError: null, firstErrorText: null, calls: [] };
  for (const b64 of events) {
    const ev = (xdr.DiagnosticEvent.fromXDR(b64, "base64") as any).event;
    const topics = ev.body.v0.topics as any[];
    const kind = scValToNative(topics[0]);
    if (kind === "fn_call") {
      out.calls.push(`${StrKey.encodeContract(Buffer.from(scValToNative(topics[1])))}.${scValToNative(topics[2])}`);
    } else if (kind === "error") {
      out.firstErrorText ??= show(ev.body.v0.data);
      const err = scValToNative(topics[1]) as { type?: string; code?: number };
      if (!out.firstContractError && err?.type === "contract" && ev.contractId) {
        out.firstContractError = { contract: StrKey.encodeContract(Buffer.from(String(ev.contractId), "hex")), code: Number(err.code) };
      }
    }
  }
  return out;
}

export interface Move {
  asset: string;
  from: string;
  to: string;
  amount: string;
}

/** Horizon's `asset_balance_changes` (classic assets' contracts), in the token's smallest unit. */
export function movesFromHorizon(changes: { asset_code?: string; from?: string; to?: string; amount: string }[]): Move[] {
  const units = (a: string) => {
    const [i, f = ""] = a.split(".");
    return (BigInt(i) * 10_000_000n + BigInt(f.padEnd(7, "0"))).toString();
  };
  return changes.map((c) => ({ asset: c.asset_code ?? "native", from: c.from ?? "", to: c.to ?? "", amount: units(c.amount) }));
}

export interface Expected {
  /** Exact token movements. */
  moves: Move[];
  /** The contract error and who raised it, or a host error by its text. */
  error?: ErrorSource | { hostText: string };
  /** `<contract>.<function>` that must not have started, or must have. */
  notCalled?: string;
  called?: string;
}

export function checkEffects(x: Expected, d: DiagView, moves: Move[]): string[] {
  const p: string[] = [];
  const key = (m: Move[]) => JSON.stringify(m.map((y) => [y.asset, y.from, y.to, y.amount]).sort());
  if (key(moves) !== key(x.moves)) p.push(`token movements differ: ${JSON.stringify(moves)}`);
  if (!x.error) {
    if (d.firstErrorText) p.push(`unexpected error: ${d.firstErrorText}`);
  } else if ("hostText" in x.error) {
    if (!d.firstErrorText?.includes(x.error.hostText)) p.push(`host error differs: ${d.firstErrorText}`);
    if (d.firstContractError) p.push(`unexpected contract error #${d.firstContractError.code}`);
  } else if (d.firstContractError?.contract !== x.error.contract || d.firstContractError?.code !== x.error.code) {
    p.push(`error source differs: ${JSON.stringify(d.firstContractError)}`);
  }
  if (x.notCalled && d.calls.includes(x.notCalled)) p.push(`${x.notCalled} started`);
  if (x.called && !d.calls.includes(x.called)) p.push(`${x.called} did not start`);
  return p;
}

/** The lines verify-onchain prints about its sources: live services first, saved copies last. */
export function sourceSummary(n: { contracts: number; attested: number; txs: number; diagnostics: string[] }): string[] {
  const live = n.diagnostics.filter((d) => d === "rpc").length;
  const saved = n.diagnostics.length - live;
  return [
    `live, testnet RPC: the code of ${n.contracts} contracts; errors and calls of ${live} of ${n.diagnostics.length} key transactions`,
    `live, Horizon: the outcome of ${n.txs} transactions; the same-entry comparison; token movements of ${n.diagnostics.length} key transactions`,
    `live, GitHub API: the provenance statements of ${n.attested} contracts. Their signatures are not verified here; the full check is gh attestation verify <file> --repo karagozemin/CODEPIN`,
    saved
      ? `archived, docs/evidence/tx-xdr.json: errors and calls of ${saved} of ${n.diagnostics.length} key transactions, which RPC no longer keeps`
      : `archived, docs/evidence/tx-xdr.json: no result; the saved copies were only compared with RPC`,
  ];
}
