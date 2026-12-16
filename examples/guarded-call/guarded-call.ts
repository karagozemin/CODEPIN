/**
 * The README's "Use it in your app" snippet, as a function that compiles.
 * sdk/test/readme-snippet.test.ts checks that the README shows this code, and
 * that the signed entry's root is the guard and contains the expected hash.
 */
import { guardedCall, i128, nativeToScVal, randomNonce, signOzAuthEntry, type OzExternalSigner } from "../../sdk/src/index.js";

export interface SwapParams {
  guard: string;
  account: string;
  router: string;
  tokenIn: string;
  tokenOut: string;
  expectedWasm: string;
  signers: OzExternalSigner[];
  expirationLedger: number;
  networkPassphrase: string;
}

export async function signGuardedSwap(p: SwapParams) {
  const { guard, account, router, tokenIn, tokenOut, expectedWasm, signers, expirationLedger, networkPassphrase } = p;
  // README:start
  const addr = (id: string) => nativeToScVal(id, { type: "address" });
  const call = guardedCall({
    guard, account, target: router, expectedWasm, // the Wasm hash you reviewed
    fn: "swap", args: [addr(account), addr(tokenIn), addr(tokenOut), i128(100), i128(190)],
    transfers: [{ token: tokenIn, to: router, amount: 100 }], // the transfer the swap makes
  });
  const ruleIds = Array(call.contexts).fill(0); // the account's default rule
  const entry = await signOzAuthEntry({
    account, invocation: call.invocation, ruleIds, signers,
    nonce: randomNonce(), expirationLedger, networkPassphrase,
  });
  // README:end
  return { call, entry };
}
