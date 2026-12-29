// Optional swap before an invoice payment. The caller owns the order and
// settlement journal. Never mark an invoice paid from this adapter.
import { Networks, type Keypair } from "@stellar/stellar-sdk";
import { executableOf } from "./chain.js";
import { classifyRelay, type FailureStage, type InvoiceReason } from "./decision.js";
import { discoverSwap, selectSwap } from "./discovery.js";
import { Net, invokeOp } from "./net.js";
import {
  decodeSwap, reviewPoolReplacement, swapRoute, swapV2,
  type ReviewAccount, type SwapTerms, type VersionPin,
} from "./swap.js";

export type InvoiceDeployment = "experimental" | "attested";
export interface InvoiceExplanation {
  kind: ReturnType<typeof actionFor>["kind"];
  stage: FailureStage;
  reason: InvoiceReason;
  expectedGuard: string;
  emitter?: string;
  code?: number;
}

// Minimal Testnet manifest projection, checked against both manifests in tests.
const guards = {
  experimental: "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
  attested: "CB4K4PBLMA2GE6C3KOBR3KI7MWYNXFLX5ST2PN6YO6723IIAGLTA4VT2",
};
const guardHash = "e5a031e6d130ebdfda7d364059790e6d225a134c0eac96531f054c1856450dde";

export async function propose(net: Net, source: Pick<Keypair, "publicKey">, terms: SwapTerms) {
  const call = swapRoute(terms);
  const tx = await net.build(source, invokeOp(call.contract, call.fn, call.args));
  const report = await discoverSwap(net.server, tx);
  // Display terms, report.observed and report.unresolved. Keep authorizationRoots separate.
  // Only the owner can choose the exact reviewed (address, code) pairs.
  return { report, draft: (confirmed: VersionPin[]) => selectSwap(terms, report, confirmed) };
}

function actionFor(decision: ReturnType<typeof classifyRelay>) {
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

// Choose once from trusted local configuration. Never infer the deployment
// from the order, a diagnostic event or a relay response.
export function createInvoiceAdapter(deployment: InvoiceDeployment) {
  if (deployment !== "experimental" && deployment !== "attested")
    throw Error("Unknown invoice deployment");
  const guard = guards[deployment];
  const config = Object.freeze({ name: deployment, network: Networks.TESTNET, guard, guardHash });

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
    return actionFor(classifyRelay(stage, events, "", undefined, guard));
  }

  function explainAction(stage: FailureStage, events?: readonly string[]): InvoiceExplanation {
    const decision = classifyRelay(stage, events, "", undefined, guard);
    const { reason, emitter, code } = decision;
    return {
      kind: actionFor(decision).kind, stage, reason, expectedGuard: guard,
      ...(emitter !== undefined && { emitter }),
      ...(code !== undefined && { code }),
    };
  }

  return Object.freeze({ deployment: config, invoiceQuote, checkOrder, replacement, nextAction, explainAction });
}

export type InvoiceAdapter = ReturnType<typeof createInvoiceAdapter>;
