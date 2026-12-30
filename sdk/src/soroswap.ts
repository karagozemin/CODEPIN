// Experimental single-hop profile. The caller supplies independently reviewed
// addresses, code hashes and terms. Never infer trust from the relayer's tree.
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { i128 } from "./calls.js";
import { contractFn } from "./ozAuth.js";
import { verifyReviewSignature } from "./reviewSignature.js";
import { swapV2, units, type ReviewAccount } from "./swap.js";

export interface SoroswapOrder {
  guard: string;
  owner: string;
  adapter: string;
  router: string;
  factory: string;
  pool: string;
  input: string;
  output: string;
  hashes: { adapter: string; router: string; factory: string; pool: string };
  amount: string;
  maxDebit: string;
  minCredit: string;
  floor: string;
  deadline: number;
}

const addr = (a: string) => Address.fromString(a).toScVal();

export function soroswapOrder(order: SoroswapOrder) {
  const { owner, guard, adapter, router, factory, pool, input, output, hashes, deadline } = order;
  if (new Set([owner, guard, adapter, router, factory, pool, input, output]).size !== 8)
    throw new Error("Conflicting route addresses");
  if (!Number.isSafeInteger(deadline) || deadline < 1 || units(order.floor) === 0n)
    throw new Error("Invalid Soroswap quote");
  const terms = {
    guard,
    owner,
    receiver: owner,
    router: adapter,
    input,
    output,
    pool,
    amount: order.amount,
    maxDebit: order.maxDebit,
    minCredit: order.minCredit,
  };
  const root = swapV2(terms, [
    { address: adapter, code: hashes.adapter },
    { address: pool, code: hashes.pool },
    { address: input, code: "sac" },
    { address: output, code: "sac" },
    { address: router, code: hashes.router },
    { address: factory, code: hashes.factory },
  ]);
  const amount = i128(units(order.amount));
  const stageArgs = [addr(owner), i128(units(order.floor)), nativeToScVal(BigInt(deadline), { type: "u64" })];
  const stage = {
    contract: adapter,
    fn: "stage",
    args: stageArgs,
    contexts: 1,
    invocation: contractFn(adapter, "stage", stageArgs),
  };
  const pull = contractFn(input, "transfer", [addr(owner), addr(pool), amount]);
  const fn = "swap_exact_tokens_for_tokens";
  const args = [
    amount,
    stageArgs[1],
    xdr.ScVal.scvVec([addr(input), addr(output)]),
    addr(owner),
    stageArgs[2],
  ];
  const route = contractFn(router, fn, args, [pull]);
  const child = contractFn(
    adapter,
    "swap",
    [addr(owner), addr(owner), addr(pool), addr(input), addr(output), amount],
    [route],
  );
  const invocation = contractFn(guard, "swap_v2", root.args, [child]);
  return { stage, protectedSwap: { ...root, contexts: 4, invocation } };
}

// Match the full XDR before signing or relaying. A successful review says
// nothing about current on-chain executable hashes, liquidity or settlement.
export function reviewSoroswap(
  encoded: string,
  account: ReviewAccount,
  expected: SoroswapOrder,
  phase: "stage" | "protectedSwap",
  ledger: number,
  now: number,
) {
  if (
    account.owner !== expected.owner ||
    account.guard !== expected.guard ||
    !encoded ||
    encoded.length > 16384 ||
    !Number.isSafeInteger(ledger) ||
    ledger < 1 ||
    !Number.isSafeInteger(now) ||
    now < 1 ||
    expected.deadline <= now ||
    expected.deadline - now > 3600 ||
    (phase !== "stage" && phase !== "protectedSwap")
  )
    throw new Error("Invalid profile, phase or deadline");
  const call = soroswapOrder(expected)[phase];
  const entry = xdr.SorobanAuthorizationEntry.fromXDR(encoded, "base64");
  if (
    entry.toXDR("base64") !== encoded ||
    entry.rootInvocation.toXDR("base64") !== call.invocation.toXDR("base64")
  )
    throw new Error("Unexpected Soroswap authorization");
  const { expiry, nonce } = verifyReviewSignature(entry, account, call.contexts);
  if (expiry < ledger) throw new Error("Expired authorization");
  // Staging signs only these fields. Never present it as approval of a swap.
  const common = {
    owner: expected.owner,
    adapter: expected.adapter,
    floor: expected.floor,
    deadline: expected.deadline,
    network: account.network,
    nonce,
    expiry,
  };
  if (phase === "stage") return { phase, ...common };
  const { guard, router, factory, pool, input, output, amount, maxDebit, minCredit, hashes } = expected;
  return {
    phase,
    ...common,
    guard,
    router,
    factory,
    pool,
    input,
    output,
    amount,
    maxDebit,
    minCredit,
    hashes: { adapter: hashes.adapter, router: hashes.router, factory: hashes.factory, pool: hashes.pool },
  };
}
