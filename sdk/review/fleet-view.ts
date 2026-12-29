import { Networks, TransactionBuilder, xdr, type Transaction } from "@stellar/stellar-sdk";
import { decodeSwap, units } from "../src/swap.js";
import type archive from "../../docs/review/fleet.json";

type Fleet = typeof archive;
type Swap = Fleet["stale"] | Fleet["fresh"];

const balance = (state: Swap["before"]) => `${state.input} IN / ${state.output} OUT`;
export const movement = (row: Swap) => `${balance(row.before)} → ${balance(row.after)}`;

// verifyFleet checks signatures, diagnostics and operation changes offline.
// Only join receipts for the same wallet, network and pair in the replay.
export function fleetView(f: Fleet) {
  try {
    const { terms: t, stale, unchanged, fresh, direct, wasm } = f;
    const rows = [f.baseline, stale, unchanged, fresh];
    if (t.owner !== f.profile.owner || t.receiver !== t.owner || direct === t.pool) return null;
    const fields = [
      "guard",
      "router",
      "pool",
      "owner",
      "receiver",
      "input",
      "output",
      "amount",
      "maxDebit",
      "minCredit",
    ] as const;
    for (const [i, row] of rows.entries()) {
      const { receipt: r, approval: a } = row;
      const previous = rows[i - 1];
      const pool = row === unchanged ? direct : t.pool;
      const tx = TransactionBuilder.fromXDR(r.envelope, Networks.TESTNET) as Transaction;
      const [op] = tx.operations;
      if (tx.operations.length !== 1 || op.type !== "invokeHostFunction" || op.auth?.length !== 1)
        return null;
      const signed = decodeSwap(op.auth[0].toXDR("base64"), f.profile);
      const pin = signed.pins.find((p) => p.address === pool);
      const result = xdr.TransactionResult.fromXDR(r.result, "base64");
      const debit = units(row.before.input) - units(row.after.input);
      const credit = units(row.after.output) - units(row.before.output);
      if (
        a.network !== Networks.TESTNET ||
        a.network !== f.profile.network ||
        fields.some((key) => signed[key] !== a[key] || a[key] !== (key === "pool" ? pool : t[key])) ||
        signed.nonce !== a.nonce ||
        signed.expiry !== a.expiry ||
        signed.pins.length !== 4 ||
        pin?.code !== (row === fresh ? wasm.replacement : wasm.pool) ||
        String(result.feeCharged) !== r.feeStroops ||
        debit !== (row === stale ? 0n : units(signed.amount)) ||
        credit !== (row === stale ? 0n : units(row.before.quote)) ||
        r.contract !== t.guard ||
        r.ledger !== row.meta.ledger ||
        BigInt(r.feeStroops) <= 0n ||
        r.status !== (row === stale ? "FAILED" : "SUCCESS") ||
        result.result.type !== (row === stale ? "txFailed" : "txSuccess") ||
        Buffer.from(tx.hash()).toString("hex") !== r.hash ||
        (previous && (previous.receipt.ledger >= r.ledger || balance(previous.after) !== balance(row.before)))
      )
        return null;
    }
    const error = stale.receipt.firstContractError;
    if (
      error?.contract !== t.guard ||
      error.code !== 4204 ||
      stale.receipt.calls.includes(t.router + ".swap") ||
      stale.before.pool !== "wasm:" + wasm.replacement ||
      unchanged.before.pool !== "wasm:" + wasm.pool ||
      fresh.before.pool !== stale.before.pool ||
      !stale.receipt.diagnostics.length ||
      !stale.before.quote ||
      stale.before.quote !== f.after.pools[0].quote ||
      stale.approval.expiry >= fresh.ledger ||
      stale.approval.nonce === fresh.approval.nonce
    )
      return null;
    const paid = BigInt(fresh.before.input) - BigInt(fresh.after.input);
    const received = BigInt(fresh.after.output) - BigInt(fresh.before.output);
    return {
      rows,
      comparison: `Minimum ${t.minCredit} OUT · Quote ${stale.before.quote} OUT`,
      reason: "The code changed. SwapGuard stopped before routing.",
      original: `${t.amount} IN → ${units(f.baseline.after.output) - units(f.baseline.before.output)} OUT`,
      refusal: `Refused · #${error.code}`,
      settlement: `${paid} IN → ${received} OUT`,
      renewal: `The held approval expired at ledger ${stale.approval.expiry}. The script approved H2 for pool 1 with a new nonce and expiry.`,
      limits: `Same receiver · Max ${t.maxDebit} IN · Min ${t.minCredit} OUT`,
    };
  } catch {
    // Missing or malformed evidence must not produce an inferred balance history.
    return null;
  }
}
