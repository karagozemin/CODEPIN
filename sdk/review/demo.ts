import {
  Address,
  hash,
  Networks,
  scValToNative,
  TransactionBuilder,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import archive from "../../docs/review/attested.json" with { type: "json" };
import release from "../../deployments/testnet-v2-attested.json" with { type: "json" };
import { swapV2 } from "../src/swap.js";

// The six operations share one controlled pool. They are independent of Fleet.
export const cases = ["before", "exact", "post", "over", "short", "fresh"] as const;
export type Case = (typeof cases)[number];
const codes = { exact: 0, before: 4204, post: 4205, over: 4206, short: 4207, fresh: 0 } as const;
export const route = archive.routes.swap;
export const poolVersions = { H1: release.wasm.pool, H2: release.wasm.replacement };
const expectedDigest = "51db0c4418c3291c672d87e6951cd16100b5ba4a3436435d873dbce9fc645141";
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("SwapGuard archive mismatch");
}

// Only projections are retained for this experiment. The submitted envelope
// is checked separately from Horizon. The error emitter comes from RPC.
function validate(id: Case, r: (typeof archive.receipts)[Case]) {
  const code = codes[id];
  const result = xdr.TransactionResult.fromXDR(r.result, "base64");
  check(result.result.type === (code ? "txFailed" : "txSuccess"));
  check(String(result.feeCharged) === r.feeStroops && r.status === (code ? "FAILED" : "SUCCESS"));
  if (code) {
    check(r.firstContractError?.code === code && r.firstContractError.contract === release.guard);
    check(!r.changes.length && r.value === null);
    return;
  }
  check(r.firstContractError === null && r.value);
  const received = scValToNative(xdr.ScVal.fromXDR(r.value, "base64"));
  check(received === (id === "fresh" ? 201n : 200n));
  const { owner, input, output, pool } = route;
  const expected = new Map([
    [input + owner, -100n],
    [input + pool, 100n],
    [output + pool, -received],
    [output + owner, received],
  ]);
  const start = new Map<string, bigint>();
  const end = new Map<string, bigint>();
  for (const raw of r.changes) {
    const c = xdr.LedgerEntryChange.fromXDR(raw, "base64");
    const entry = "state" in c ? c.state : "updated" in c ? c.updated : null;
    check(entry?.data.type === "contractData");
    const data = entry.data.contractData;
    const [kind, address] = scValToNative(data.key);
    check(kind === "Balance");
    const key = Address.fromScAddress(data.contract).toString() + address;
    const amount = scValToNative(data.val).amount;
    check(typeof amount === "bigint");
    const balances = "state" in c ? start : end;
    check(expected.has(key) && !balances.has(key));
    balances.set(key, amount);
  }
  for (const [key, delta] of expected) {
    const previous = start.get(key);
    check(previous !== undefined && end.get(key) === previous + delta);
  }
}

function debitLimit(id: Case) {
  return id === "over" ? "99" : route.maxDebit;
}

export function readDemo(data = archive) {
  check(Buffer.from(hash(Buffer.from(JSON.stringify(data)))).toString("hex") === expectedDigest);
  check(data.network === Networks.TESTNET && route.guard === release.guard && route.owner === route.receiver);
  check(new Set(cases.map((id) => data.receipts[id].hash)).size === cases.length);
  return cases.map((id) => {
    const receipt = data.receipts[id];
    validate(id, receipt);
    return {
      id,
      receipt,
      code: codes[id],
      cap: Number(debitLimit(id)),
      floor: Number(route.minCredit),
      amount: Number(route.amount),
      // Proposed terms from validation/run.ts. A blocked proposal never settled.
      quote: id === "before" || id === "fresh" ? 201 : id === "short" ? 199 : 200,
      signed: id === "fresh" ? "H2" : "H1",
      observed: id === "before" || id === "fresh" ? "H2" : id === "post" ? "H1 → H2" : "H1",
    };
  });
}
export type Scenario = ReturnType<typeof readDemo>[number];

export async function checkSubmission(id: Case, request = fetch) {
  const row = archive.receipts[id];
  try {
    const res = await request("https://horizon-testnet.stellar.org/transactions/" + row.hash, {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return "unavailable";
    const tx = await res.json();
    if (
      tx.hash !== row.hash ||
      tx.ledger !== row.ledger ||
      tx.successful !== (row.status === "SUCCESS") ||
      tx.fee_charged !== row.feeStroops ||
      tx.result_xdr !== row.result
    )
      return "mismatch";
    const envelope = TransactionBuilder.fromXDR(tx.envelope_xdr, Networks.TESTNET) as Transaction;
    const op = envelope.operations[0];
    const expected = swapV2({ ...route, maxDebit: debitLimit(id) }, [
      { address: route.input, code: "sac" },
      { address: route.output, code: "sac" },
      { address: route.router, code: release.wasm.router },
      { address: route.pool, code: id === "fresh" ? poolVersions.H2 : poolVersions.H1 },
    ]);
    return Buffer.from(envelope.hash()).toString("hex") === row.hash &&
      envelope.operations.length === 1 &&
      op.type === "invokeHostFunction" &&
      "invokeContract" in op.func &&
      op.auth?.length === 1 &&
      op.auth[0].rootInvocation.toXDR("base64") === expected.invocation.toXDR("base64") &&
      "contractFn" in expected.invocation.function &&
      op.func.invokeContract.toXDR("base64") === expected.invocation.function.contractFn.toXDR("base64")
      ? "matched"
      : "mismatch";
  } catch {
    return "unavailable";
  }
}
