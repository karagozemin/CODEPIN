import {
  Address,
  hash,
  Keypair,
  Networks,
  scValToNative,
  TransactionBuilder,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { reviewSoroswap } from "../src/soroswap.js";
import { verifyReviewSignature } from "../src/reviewSignature.js";
import record from "../../docs/review/soroswap-xdr.json" with { type: "json" };

type Receipt = typeof record.direct;
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Inconsistent Soroswap receipt");
}

// These are archival inputs. The digest covers the profile, timestamps and
// operation metadata too. Only a ledger comparison can confirm inclusion.
function decode(row: Receipt, phase: "direct" | "stage" | "protectedSwap") {
  const { profile, order } = record;
  const tx = TransactionBuilder.fromXDR(row.envelope, Networks.TESTNET) as Transaction;
  check(hex(tx.hash()) === row.hash && tx.operations.length === 1 && tx.signatures.length === 1);
  check(Keypair.fromPublicKey(tx.source).verify(tx.hash(), tx.signatures[0].signature));
  const result = xdr.TransactionResult.fromXDR(row.result, "base64");
  check(result.result.type === "txSuccess");
  const op = tx.operations[0];
  check(op.type === "invokeHostFunction" && "invokeContract" in op.func && op.auth?.length === 1);
  const entry = op.auth[0];
  const call = op.func.invokeContract;
  const root = entry.rootInvocation.function;
  check("contractFn" in root && root.contractFn.toXDR("base64") === call.toXDR("base64"));
  if (phase === "direct") {
    check(verifyReviewSignature(entry, profile, 2).expiry >= row.ledger);
    check(Address.fromScAddress(call.contractAddress).toString() === order.router);
    check(String(call.functionName) === "swap_exact_tokens_for_tokens");
    const [amount, , path, to] = call.args.map((v) => scValToNative(v));
    check(amount === BigInt(order.amount) && to === order.owner);
    check(path.length === 2 && path[0] === order.input && path[1] === order.output);
  } else {
    reviewSoroswap(entry.toXDR("base64"), profile, order, phase, row.ledger, row.createdAt);
  }
  return {
    hash: row.hash,
    ledger: row.ledger,
    fee: BigInt(String(result.feeCharged)),
    bytes: entry.toXDR().length,
  };
}

function balances(row: Receipt) {
  const { owner, input, output, pool, amount } = record.order;
  const meta = xdr.TransactionMeta.fromXDR(row.meta, "base64");
  check("v4" in meta && meta.v4.sorobanMeta?.returnValue);
  const [paid, received] = scValToNative(meta.v4.sorobanMeta.returnValue);
  check(typeof paid === "bigint" && paid === BigInt(amount) && typeof received === "bigint" && received > 0n);
  const before = new Map<string, bigint>(),
    after = new Map<string, bigint>();
  for (const op of meta.v4.operations) {
    for (const change of op.changes) {
      const entry =
        "state" in change
          ? change.state
          : "created" in change
            ? change.created
            : "updated" in change
              ? change.updated
              : null;
      if (entry?.data.type !== "contractData") continue;
      const data = entry.data.contractData;
      if (data.key.type !== "scvVec") continue;
      const [kind, holder] = scValToNative(data.key);
      if (kind !== "Balance") continue;
      const id = Address.fromScAddress(data.contract).toString() + holder;
      const value = scValToNative(data.val).amount;
      check(typeof value === "bigint");
      if ("created" in change) before.set(id, 0n);
      const destination = "state" in change ? before : after;
      check(!destination.has(id));
      destination.set(id, value);
    }
  }
  const movement = (id: string, delta: bigint) => {
    const start = before.get(id),
      end = after.get(id);
    check(start !== undefined && end !== undefined && end - start === delta);
    return { start, end };
  };
  check(before.size === 4 && after.size === 4);
  movement(input + pool, paid);
  movement(output + pool, -received);
  return { paid, received, xlm: movement(input + owner, -paid), usdc: movement(output + owner, received) };
}

export function readSoroswap(raw = record) {
  try {
    check(
      hex(hash(Buffer.from(JSON.stringify(raw)))) ===
        "1ca1dec2127d9f496161cc534b6b84e0a04d70dff7e0075eab6ab6fc56915532",
    );
    check(raw.profile.network === Networks.TESTNET);
    const direct = { ...decode(raw.direct, "direct"), ...balances(raw.direct) };
    const stage = decode(raw.stage, "stage");
    const guarded = { ...decode(raw.protected, "protectedSwap"), ...balances(raw.protected) };
    check(direct.ledger < stage.ledger && stage.ledger < guarded.ledger);
    check(direct.xlm.end === guarded.xlm.start && direct.usdc.end === guarded.usdc.start);
    check(guarded.paid <= BigInt(raw.order.maxDebit) && guarded.received >= BigInt(raw.order.minCredit));
    return { direct, stage, guarded, order: raw.order };
  } catch {
    return null;
  }
}

export const horizon = (id: string) => "https://horizon-testnet.stellar.org/transactions/" + id;

export async function checkHorizon(request = fetch) {
  const results = await Promise.all(
    [record.direct, record.stage, record.protected].map(async (r) => {
      try {
        const response = await request(horizon(r.hash), {
          signal: AbortSignal.timeout(12000),
          cache: "no-store",
        });
        if (!response.ok) return "unavailable";
        const data = await response.json();
        return data.hash === r.hash &&
          data.successful === true &&
          data.ledger === r.ledger &&
          data.envelope_xdr === r.envelope &&
          data.result_xdr === r.result &&
          Date.parse(data.created_at) === r.createdAt * 1000
          ? "matched"
          : "mismatch";
      } catch {
        return "unavailable";
      }
    }),
  );
  if (results.includes("mismatch")) return "mismatch";
  return results.every((x) => x === "matched") ? "matched" : "unavailable";
}
