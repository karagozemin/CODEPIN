/**
 * What smart-account-kit 0.11.1's wallet-mutation check lets its headless signer
 * sign. No network: the IDs are made up and nothing is submitted. Run: `npm run mutation-check`.
 *
 * The check (`assertWalletMutationIntent`) visits every call in the authorization
 * tree and looks for one on the signing account itself whose function is `execute`,
 * `upgrade`, or a signer, policy or rule change. Case 3 shows it isn't about the root.
 */
import { Address, Keypair, Networks, StrKey, xdr as kxdr } from "@stellar/stellar-sdk";
import { Ed25519Signer, KNOWN_AUTH_DIGEST_SCHEMES, signAuthEntryWithSigners } from "smart-account-kit";
import { guardedCall, i128, sessionExecute } from "../../sdk/src/calls.js";
import { contractFn } from "../../sdk/src/ozAuth.js";
import { Address as CAddress, type xdr } from "../../sdk/src/stellar.js";

const id = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n));
const [account, router, tokenIn, tokenOut, guard, verifier] = [1, 2, 3, 4, 5, 6].map(id);
const a = (s: string) => CAddress.fromString(s).toScVal();
const swap = { account, target: router, fn: "swap", args: [a(account), a(tokenIn), a(tokenOut), i128(100), i128(190)], transfers: [{ token: tokenIn, to: router, amount: 100 }] };

const execute = sessionExecute(swap);
const guarded = guardedCall({ ...swap, guard, expectedWasm: "11".repeat(32) });
const nested = contractFn(guard, "call", guarded.args, [execute.invocation]);

const signer = Ed25519Signer.fromSecret(Keypair.random().secret(), verifier);
async function sign(invocation: xdr.SorobanAuthorizedInvocation, contexts: number): Promise<string> {
  const entry = new kxdr.SorobanAuthorizationEntry({
    credentials: kxdr.SorobanCredentials.sorobanCredentialsAddress(
      new kxdr.SorobanAddressCredentials({ address: Address.fromString(account).toScAddress(), nonce: 1n as any, signatureExpirationLedger: 0, signature: kxdr.ScVal.scvVoid() }),
    ),
    rootInvocation: kxdr.SorobanAuthorizedInvocation.fromXDR(invocation.toXDR("base64"), "base64"),
  });
  try {
    await signAuthEntryWithSigners(entry, [signer], {
      networkPassphrase: Networks.TESTNET,
      authDigestScheme: KNOWN_AUTH_DIGEST_SCHEMES["c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1"], // stellar-accounts v0.8.0
      contextRuleIds: Array(contexts).fill(0),
      expiration: 1000,
    });
    return "signed";
  } catch (e: any) {
    return `refused: ${e.name} ${e.code}: ${e.message} ${JSON.stringify(e.context ?? {})}`;
  }
}

const results = [
  ["1. guard.call -> router.swap -> token.transfer (guardedCall)", await sign(guarded.invocation, 3), "signed"],
  ["2. account.execute -> token.transfer (sessionExecute)", await sign(execute.invocation, 2), "refused"],
  ["3. guard.call -> account.execute (made up, to test a nested call)", await sign(nested, 3), "refused"],
] as const;
for (const [name, got, want] of results) console.log(`${got.startsWith(want) ? "ok  " : "FAIL"} ${name}\n       ${got}`);
process.exit(results.every(([, got, want]) => got.startsWith(want)) ? 0 : 1);
