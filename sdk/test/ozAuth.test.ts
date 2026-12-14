import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Keypair, nativeToScVal, Address } from "@stellar/stellar-sdk";
import {
  authDigest,
  authPayloadScVal,
  contractFn,
  signaturePayload,
} from "../src/ozAuth.js";

const v = JSON.parse(readFileSync(new URL("./vectors.json", import.meta.url), "utf8"));

const inv = contractFn(v.target, "act", [
  Address.fromString(v.account).toScVal(),
  nativeToScVal(BigInt(v.amount), { type: "i128" }),
]);

test("signature payload matches Rust host encoding", () => {
  const p = signaturePayload(v.network_passphrase, BigInt(v.nonce), v.expiration_ledger, inv);
  assert.equal(p.toString("hex"), v.signature_payload_hex);
});

test("OZ AuthDigestPreimage digest matches Rust", () => {
  const p = Buffer.from(v.signature_payload_hex, "hex");
  assert.equal(authDigest(v.account, p, v.rule_ids).toString("hex"), v.auth_digest_hex);
});

test("AuthPayload ScVal matches Rust, including host map ordering of signers", () => {
  const k = (seed: number) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, seed));
  const sig = new Uint8Array(64).fill(9);
  const mk = (seed: number) => ({
    signer: { verifier: v.verifier, keyData: k(seed).rawPublicKey(), sign: () => sig },
    signature: sig,
  });
  // Deliberately unsorted input order.
  const scv = authPayloadScVal([mk(2), mk(1)], v.rule_ids);
  assert.equal(scv.toXDR("base64"), v.auth_payload_scval_xdr_b64);
});
