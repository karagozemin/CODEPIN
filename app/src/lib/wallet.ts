/**
 * The passkey account, through smart-account-kit. The kit is loaded on first use.
 * The passkey's relying party is this page's host (a passkey made on one site works only there).
 */
import { Address, Keypair, Operation, type Transaction, xdr } from "@stellar/stellar-sdk";
import type { SmartAccountKit } from "smart-account-kit";
import { friendbot } from "@codepin/net";
import { randomNonce } from "@codepin/ozAuth";
import { KIT, PASSPHRASE, RPC_URL, SIGNATURE_LEDGERS } from "./config";
import { AppError } from "./errors";
import { codeOf, net, payer } from "./chain";
import { getState, setState } from "./store";

let kitPromise: Promise<SmartAccountKit> | undefined;
let kitFor: string | undefined;

async function kit(): Promise<SmartAccountKit> {
  const p = getState().payer;
  if (!p) throw new AppError("No testnet account yet", "Make a wallet first.");
  if (!kitPromise || kitFor !== p.publicKey) {
    kitFor = p.publicKey;
    kitPromise = import("smart-account-kit").then(
      ({ SmartAccountKit, IndexedDBStorage }) =>
        new SmartAccountKit({
          rpcUrl: RPC_URL,
          networkPassphrase: PASSPHRASE,
          accountWasmHash: KIT.accountWasm,
          webauthnVerifierAddress: KIT.webauthnVerifier,
          ed25519VerifierAddress: KIT.ed25519Verifier,
          deployerSecret: p.secret,
          rpId: location.hostname,
          rpName: "CODEPIN",
          storage: new IndexedDBStorage(),
          indexerUrl: false,
          timeoutInSeconds: 120,
        }),
    );
    kitPromise.catch(() => (kitPromise = undefined));
  }
  return kitPromise;
}

/** Kit with this browser's account connected. Prompts only if the stored session has expired. */
export async function connectedKit(): Promise<SmartAccountKit> {
  const a = getState().account;
  if (!a) throw new AppError("No account", "Make a wallet first.");
  const k = await kit();
  if (k.contractId === a.id) return k;
  const restored = await k.connectWallet();
  if (restored?.contractId === a.id) return k;
  await k.connectWallet({ contractId: a.id, credentialId: a.credentialId });
  return k;
}

let funding: Promise<void> | undefined;
/** Makes the testnet fee key and funds it with friendbot. Safe to repeat and to call twice at once. */
export function fundPayer(): Promise<void> {
  return (funding ??= fund().finally(() => { funding = undefined; }));
}

async function fund(): Promise<void> {
  let p = getState().payer;
  if (!p) {
    const k = Keypair.random();
    p = { secret: k.secret(), publicKey: k.publicKey(), funded: false };
    setState(() => ({ payer: p }));
  }
  if (p.funded) return;
  await friendbot(p.publicKey);
  setState(() => ({ payer: { ...p!, funded: true } }));
}

export async function createPasskey(): Promise<void> {
  const k = await kit();
  const { credentialId, contractId } = await k.createWallet("CODEPIN", "CODEPIN testnet", {
    autoSubmit: false,
    authenticatorSelection: { residentKey: "preferred" },
  });
  setState(() => ({ pendingCredential: { id: credentialId, contract: contractId } }));
}

/** Deploys the account for the passkey made by createPasskey. Can be retried without a new passkey. */
export async function deployAccount(): Promise<void> {
  const pending = getState().pendingCredential;
  if (!pending) throw new AppError("No passkey", "Create the passkey first.");
  const { id, contract } = pending;
  const k = await kit();
  if ((await codeOf(contract)) !== null) {
    // An earlier attempt reached the network, but its result was never read.
    await k.connectWallet({ contractId: contract, credentialId: id });
    setState(() => ({ account: { id: contract, credentialId: id }, pendingCredential: undefined }));
    return;
  }
  const r = await k.credentials.deploy(id, { autoSubmit: true, forceMethod: "rpc" });
  if (!r.submitResult?.success) throw new AppError("The account wasn't deployed", resultError(r.submitResult));
  setState(() => ({ account: { id: r.contractId, credentialId: id, hash: r.submitResult!.hash }, pendingCredential: undefined }));
}

function resultError(r: unknown): string {
  const e = (r as { error?: { message?: string } } | undefined)?.error;
  return e?.message?.slice(0, 240) ?? "The network gave no reason. Try again.";
}

async function submitKit(tx: Transaction) {
  const hash = Buffer.from(tx.hash()).toString("hex");
  const result = await net.send(tx).catch(() => undefined);
  if (result?.status !== "SUCCESS" || result.hash !== hash)
    throw new AppError("Check the wallet transaction", `Check Testnet transaction ${hash} before retrying.`);
  return hash;
}

/** Signs an invocation tree for the account with the passkey. One prompt. */
export async function signInvocation(invocation: xdr.SorobanAuthorizedInvocation, contexts: number) {
  const k = await connectedKit();
  const expiration = (await net.latestLedger()) + SIGNATURE_LEDGERS;
  const unsigned = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: Address.fromString(k.contractId!).toScAddress(),
        nonce: xdr.Int64.fromString(randomNonce().toString()),
        signatureExpirationLedger: 0,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: invocation,
  });
  // The account's passkey is on its default rule (id 0), one id per call in the tree.
  const signed = await k.signAuthEntry(unsigned.toXDR("base64"), { contextRuleIds: Array<number>(contexts).fill(0), expiration });
  return { entry: xdr.SorobanAuthorizationEntry.fromXDR(signed, "base64"), expiration };
}

/** Signs and submits a change to the account's rules. One prompt. */
export async function submitAdmin(build: (k: SmartAccountKit) => Promise<any>): Promise<{ hash: string; result: any }> {
  const k = await connectedKit();
  const tx = await build(k);
  // Keep Kit's admin-specific prompt and signed auth entries. Re-simulate
  // under enforcement with the same disposable fee bid as other calls.
  const signed = await k.signAdmin(tx);
  const op = signed.built?.operations[0];
  if (signed.built?.operations.length !== 1 || op?.type !== "invokeHostFunction" ||
      !("invokeContract" in op.func) || Address.fromScAddress(op.func.invokeContract.contractAddress).toString() !== k.contractId ||
      !op.auth?.length) throw Error("Unexpected account administration operation");
  const prepared = await net.prepare(payer(), Operation.invokeHostFunction({ func: op.func, auth: op.auth }));
  const hash = await submitKit(prepared.tx);
  return { hash, result: tx.result };
}
