// Optional swap before an invoice payment. The caller owns the order and
// settlement journal. Never mark an invoice paid from this adapter.
import { Networks, type Keypair } from "@stellar/stellar-sdk";
import experiment from "../../deployments/testnet-experiment.json" with { type: "json" };
import {
  Net,
  decodeSwap,
  executableOf,
  relayDecision,
  swapV2,
  reviewPoolReplacement,
  type SwapTerms,
  type VersionPin,
  type ReviewAccount,
  type FailureStage,
} from "../src/index.js";
import { propose } from "./example.js";

export async function invoiceQuote(source: Pick<Keypair, "publicKey">, terms: SwapTerms) {
  const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
  if (
    (await net.server.getNetwork()).passphrase !== Networks.TESTNET ||
    terms.guard !== experiment.guard ||
    (await executableOf(net, terms.guard)) !== "wasm:" + experiment.wasm.guard
  )
    throw Error("Unexpected network or guard");
  const quote = await propose(net, source, { ...terms });
  if (quote.report.unresolved.length) throw Error("Resolve every instance before approval");
  return quote;
}

// Obtain account, terms and pins from the wallet's trusted order, never from
// the relayer response. Compare the entire signed invocation before sponsorship.
export function checkOrder(
  encoded: string,
  profile: ReviewAccount,
  terms: SwapTerms,
  pins: VersionPin[],
  ledger: number,
) {
  if (
    profile.network !== Networks.TESTNET ||
    profile.guard !== experiment.guard ||
    !Number.isSafeInteger(ledger) ||
    ledger < 1
  )
    throw Error("Unexpected invoice configuration");
  const a = decodeSwap(encoded, profile);
  if (ledger > a.expiry) throw Error("Expired order");
  const expected = swapV2(terms, pins);
  if (expected.invocation.toXDR("base64") !== swapV2(a, a.pins).invocation.toXDR("base64"))
    throw Error("Invoice funding terms changed");
  return { nonce: a.nonce, expiry: a.expiry, expected };
}
export function replacement(terms: SwapTerms, old: VersionPin[], next: VersionPin[], approvedHash: string) {
  return reviewPoolReplacement(swapV2(terms, old), swapV2(terms, next), terms, approvedHash);
}
export function nextAction(stage: FailureStage, events: string[]) {
  const decision = relayDecision(stage, events, "", undefined, experiment.guard);
  switch (decision.action) {
    case "review":
      return { kind: "owner-review", code: decision.code } as const;
    case "inspect-auth":
      return { kind: "check-account" } as const;
    case "resimulate":
      return { kind: "check-footprint" } as const;
    case "reconcile":
      return { kind: "lookup-receipt" } as const;
    case "investigate":
      return { kind: "hold" } as const;
  }
}
