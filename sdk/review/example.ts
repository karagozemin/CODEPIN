// V2 imports from repository source. No signing, funding or submission.
import { type Keypair } from "@stellar/stellar-sdk";
import {
  Net,
  invokeOp,
  discoverSwap,
  selectSwap,
  swapRoute,
  type SwapTerms,
  type VersionPin,
} from "../src/index.js";

export async function propose(net: Net, source: Pick<Keypair, "publicKey">, terms: SwapTerms) {
  const call = swapRoute(terms);
  const tx = await net.build(source, invokeOp(call.contract, call.fn, call.args));
  const report = await discoverSwap(net.server, tx);
  // Display terms, report.observed and report.unresolved. Keep authorizationRoots separate.
  // Only the owner can choose the exact reviewed (address, code) pairs.
  return { report, draft: (confirmed: VersionPin[]) => selectSwap(terms, report, confirmed) };
}
