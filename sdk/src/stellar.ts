/**
 * The @stellar/stellar-sdk classes this SDK builds its objects with. An app that
 * loads its own copy of @stellar/stellar-sdk (for example next to a wallet kit)
 * should build CODEPIN-bound XDR, keypairs and addresses from these, and cross to
 * its own copy as base64 XDR.
 */
export { Address, Keypair, scValToNative, xdr } from "@stellar/stellar-sdk";
