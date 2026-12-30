import { Address, Keypair, StrKey, scValToNative, xdr } from "@stellar/stellar-sdk";
import { authDigest, authPayloadScVal, signaturePayload } from "./ozAuth.js";
import type { ReviewAccount } from "./swap.js";

// Shared only by profiles that have already matched the full invocation tree.
export function verifyReviewSignature(
  entry: xdr.SorobanAuthorizationEntry,
  account: ReviewAccount,
  contexts: number,
) {
  const owner = account.owner;
  if (
    !("address" in entry.credentials) ||
    !account.network ||
    !/^[0-9a-f]{64}$/.test(account.key) ||
    !StrKey.isValidContract(account.verifier) ||
    !Number.isInteger(account.rule) ||
    account.rule < 0 ||
    account.rule > 0xffffffff
  )
    throw new Error("Invalid account profile");
  const c = entry.credentials.address;
  if (Address.fromScAddress(c.address).toString() !== owner) throw new Error("Unexpected account");
  const root = entry.rootInvocation;
  const nonce = c.nonce.toString(),
    expiry = c.signatureExpirationLedger;
  const ids = Array<number>(contexts).fill(account.rule);
  const payload = signaturePayload(account.network, BigInt(nonce), expiry, root);
  const keyData = Buffer.from(account.key, "hex");
  if (!("map" in c.signature)) throw new Error("Missing OZ signature");
  const signers = c.signature.map?.[1]?.val;
  if (!signers || !("map" in signers) || !signers.map?.length) throw new Error("Missing signer");
  const signature = Buffer.from(scValToNative(signers.map[0].val));
  const signer = { verifier: account.verifier, keyData, sign: () => signature };
  const expected = authPayloadScVal([{ signer, signature }], ids);
  if (
    expected.toXDR("base64") !== c.signature.toXDR("base64") ||
    !Keypair.fromPublicKey(StrKey.encodeEd25519PublicKey(keyData)).verify(
      authDigest(owner, payload, ids),
      signature,
    )
  )
    throw new Error("Invalid OZ signature or rule");
  return { expiry, nonce };
}
