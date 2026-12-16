/**
 * Pure decoders for transaction evidence (no network): what an envelope
 * authorizes and loads. Used by verify-onchain.ts on live data and by
 * test/tx-evidence.test.ts on the XDR kept in docs/evidence/tx-xdr.json,
 * which outlives RPC retention and testnet resets.
 */
import { createHash } from "node:crypto";
import { Address, Networks, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";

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
