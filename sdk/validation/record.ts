import assert from "node:assert/strict";
import { Networks, TransactionBuilder, scValToNative, xdr, type Transaction } from "@stellar/stellar-sdk";
import { viewDiagnostics, viewTx, withoutNodeTiming } from "../scripts/tx-evidence.js";
import type { Net } from "../src/net.js";

export function describe(envelope: string, diagnostics: string[], result: string) {
  const tx = TransactionBuilder.fromXDR(envelope, Networks.TESTNET) as Transaction;
  const metrics: Record<string, string> = {};
  for (const raw of diagnostics) {
    const { topics, data } = xdr.DiagnosticEvent.fromXDR(raw, "base64").event.body.v0;
    if (topics.length >= 2 && scValToNative(topics[0]) === "core_metrics")
      metrics[String(scValToNative(topics[1]))] = String(scValToNative(data));
  }
  const v = viewTx(envelope);
  return {
    hash: Buffer.from(tx.hash()).toString("hex"),
    source: v.source,
    contract: v.contract,
    fn: v.fn,
    authBytes: v.authBytes,
    feeStroops: String(xdr.TransactionResult.fromXDR(result, "base64").feeCharged),
    metrics,
    ...viewDiagnostics(diagnostics),
  };
}

export async function capture(net: Net, hash: string) {
  const r = await net.server.getTransaction(hash);
  assert(r.status === "FAILED" || r.status === "SUCCESS");
  const envelope = r.envelopeXdr.toXDR("base64"),
    result = r.resultXdr.toXDR("base64");
  const diagnostics = withoutNodeTiming((r.diagnosticEventsXdr ?? []).map((e) => e.toXDR("base64")));
  const decoded = describe(envelope, diagnostics, result);
  assert.equal(decoded.hash, hash);
  return { ledger: r.ledger, status: r.status, ...decoded, envelope, result, diagnostics };
}
