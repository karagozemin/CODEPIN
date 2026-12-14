/**
 * CODEPIN SDK, module 1: OpenZeppelin smart-account authorization entries.
 *
 * Builds and signs `SorobanAuthorizationEntry` values for an OpenZeppelin
 * `stellar-accounts` smart account (rev 1f88887), whose `__check_auth`
 * expects an `AuthPayload { signers: Map<Signer, Bytes>, context_rule_ids: Vec<u32> }`
 * and whose signers sign `sha256(XDR(ScVal(AuthDigestPreimage)))`, not the raw
 * Soroban signature payload.
 *
 * Byte-for-byte agreement with the Rust implementation is checked by
 * test/ozAuth.test.ts against vectors generated from Rust
 * (tests/tests/x_sdk_vectors.rs).
 */
import { Address, Keypair, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";

/** An OZ `Signer::External(verifier, key_data)` that can sign a 32-byte digest. */
export interface OzExternalSigner {
  verifier: string;
  keyData: Uint8Array;
  sign(digest: Uint8Array): Uint8Array | Promise<Uint8Array>;
}

/** Ed25519 signer backed by a Stellar `Keypair` (verifier: OZ ed25519 verifier contract). */
export function ed25519Signer(verifier: string, keypair: Keypair): OzExternalSigner {
  return {
    verifier,
    keyData: keypair.rawPublicKey(),
    sign: (digest) => keypair.sign(Buffer.from(digest)),
  };
}

/** `SorobanAuthorizedInvocation` for `contract.fn(args)` with optional signed child nodes. */
export function contractFn(
  contract: string,
  fn: string,
  args: xdr.ScVal[],
  subInvocations: xdr.SorobanAuthorizedInvocation[] = [],
): xdr.SorobanAuthorizedInvocation {
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: Address.fromString(contract).toScAddress(),
        functionName: fn,
        args,
      }),
    ),
    subInvocations,
  });
}

/** sha256(XDR(HashIdPreimage::SorobanAuthorization)). Contains no executable hash. */
export function signaturePayload(
  networkPassphrase: string,
  nonce: bigint,
  expirationLedger: number,
  invocation: xdr.SorobanAuthorizedInvocation,
): Buffer {
  const preimage = xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
    new xdr.HashIdPreimageSorobanAuthorization({
      networkId: hash(Buffer.from(networkPassphrase)),
      nonce: xdr.Int64.fromString(nonce.toString()),
      signatureExpirationLedger: expirationLedger,
      invocation,
    }),
  );
  return Buffer.from(hash(preimage.toXDR()));
}

const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const u32Vec = (ids: number[]) => xdr.ScVal.scvVec(ids.map((i) => xdr.ScVal.scvU32(i)));

/** OZ `AuthDigestPreimage{account, signature_payload, context_rule_ids}.digest()`. */
export function authDigest(account: string, sigPayload: Uint8Array, ruleIds: number[]): Buffer {
  // contracttype struct → ScMap with keys sorted by symbol.
  const m = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: sym("account"), val: Address.fromString(account).toScVal() }),
    new xdr.ScMapEntry({ key: sym("context_rule_ids"), val: u32Vec(ruleIds) }),
    new xdr.ScMapEntry({ key: sym("signature_payload"), val: xdr.ScVal.scvBytes(Buffer.from(sigPayload)) }),
  ]);
  return Buffer.from(hash(m.toXDR()));
}

/** ScVal of OZ `Signer::External(verifier, key_data)`. */
export function signerScVal(s: Pick<OzExternalSigner, "verifier" | "keyData">): xdr.ScVal {
  return xdr.ScVal.scvVec([
    sym("External"),
    Address.fromString(s.verifier).toScVal(),
    xdr.ScVal.scvBytes(Buffer.from(s.keyData)),
  ]);
}

function cmpBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/**
 * Host ordering of `Signer::External` keys (needed because Soroban maps must be
 * sorted): same variant symbol, then verifier address, then key bytes.
 */
function cmpSigner(a: OzExternalSigner, b: OzExternalSigner): number {
  const av = Address.fromString(a.verifier).toScAddress().toXDR();
  const bv = Address.fromString(b.verifier).toScAddress().toXDR();
  return cmpBytes(av, bv) || cmpBytes(a.keyData, b.keyData);
}

export interface SignOzAuthEntryArgs {
  account: string;
  invocation: xdr.SorobanAuthorizedInvocation;
  nonce: bigint;
  expirationLedger: number;
  networkPassphrase: string;
  /** One rule id per auth context the host will pass (one per tree node of this account). */
  ruleIds: number[];
  signers: OzExternalSigner[];
}

/** Builds the OZ `AuthPayload` ScVal from already-computed signatures. */
export function authPayloadScVal(
  signatures: { signer: OzExternalSigner; signature: Uint8Array }[],
  ruleIds: number[],
): xdr.ScVal {
  const sorted = [...signatures].sort((x, y) => cmpSigner(x.signer, y.signer));
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: sym("context_rule_ids"), val: u32Vec(ruleIds) }),
    new xdr.ScMapEntry({
      key: sym("signers"),
      val: xdr.ScVal.scvMap(
        sorted.map(
          ({ signer, signature }) =>
            new xdr.ScMapEntry({ key: signerScVal(signer), val: xdr.ScVal.scvBytes(Buffer.from(signature)) }),
        ),
      ),
    }),
  ]);
}

/** Signs `invocation` for an OZ smart account and returns the auth entry. */
export async function signOzAuthEntry(a: SignOzAuthEntryArgs): Promise<xdr.SorobanAuthorizationEntry> {
  const payload = signaturePayload(a.networkPassphrase, a.nonce, a.expirationLedger, a.invocation);
  const digest = authDigest(a.account, payload, a.ruleIds);
  const signatures = await Promise.all(
    a.signers.map(async (signer) => ({ signer, signature: await signer.sign(digest) })),
  );
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: Address.fromString(a.account).toScAddress(),
        nonce: xdr.Int64.fromString(a.nonce.toString()),
        signatureExpirationLedger: a.expirationLedger,
        signature: authPayloadScVal(signatures, a.ruleIds),
      }),
    ),
    rootInvocation: a.invocation,
  });
}

/** Random non-negative int64 nonce. */
export function randomNonce(): bigint {
  const b = crypto.getRandomValues(new Uint8Array(8));
  b[0] &= 0x7f;
  return BigInt("0x" + Buffer.from(b).toString("hex"));
}

export { nativeToScVal };
