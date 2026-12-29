// Optional swap before an invoice payment. The caller owns the order and
// settlement journal. Never mark an invoice paid from this adapter.
import { Networks, type Keypair } from "@stellar/stellar-sdk";
import attested from "../../deployments/testnet-v2-attested.json" with { type: "json" };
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

// Choose once from trusted local configuration. Never infer the deployment
// from the order, a diagnostic event or a relay response.
export function createInvoiceAdapter(deployment: "experimental" | "attested") {
  if (deployment !== "experimental" && deployment !== "attested")
    throw Error("Unknown invoice deployment");
  const manifest = deployment === "attested" ? attested : experiment;
  if (manifest.network !== Networks.TESTNET) throw Error("Unexpected invoice network");
  const guard = manifest.guard;
  const guardHash = manifest.wasm.guard;

  async function invoiceQuote(source: Pick<Keypair, "publicKey">, terms: SwapTerms) {
    const order = { ...terms };
    if (order.guard !== guard) throw Error("Unexpected network or guard");
    const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
    if (
      (await net.server.getNetwork()).passphrase !== Networks.TESTNET ||
      (await executableOf(net, guard)) !== "wasm:" + guardHash
    )
      throw Error("Unexpected network or guard");
    const quote = await propose(net, source, order);
    if (quote.report.unresolved.length) throw Error("Resolve every instance before approval");
    return quote;
  }

  // Obtain account, terms and pins from the wallet's trusted order, never from
  // the relayer response. Compare the entire signed invocation before sponsorship.
  function checkOrder(
    encoded: string,
    profile: ReviewAccount,
    terms: SwapTerms,
    pins: VersionPin[],
    ledger: number,
  ) {
    if (
      profile.network !== Networks.TESTNET ||
      profile.guard !== guard ||
      terms.guard !== guard ||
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

  function replacement(terms: SwapTerms, old: VersionPin[], next: VersionPin[], approvedHash: string) {
    if (terms.guard !== guard) throw Error("Unexpected invoice configuration");
    return reviewPoolReplacement(swapV2(terms, old), swapV2(terms, next), terms, approvedHash);
  }

  function nextAction(stage: FailureStage, events: string[]) {
    const decision = relayDecision(stage, events, "", undefined, guard);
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

  return Object.freeze({ invoiceQuote, checkOrder, replacement, nextAction });
}

// Preserve the original Invoice 201 API and its deployment.
export const { invoiceQuote, checkOrder, replacement, nextAction } = createInvoiceAdapter("experimental");
