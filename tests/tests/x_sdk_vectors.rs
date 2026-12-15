//! Cross-implementation vectors: the TypeScript SDK (sdk/test/ozAuth.test.ts)
//! must reproduce these bytes exactly. Regenerate with
//! `cargo test -p codepin-tests --test x_sdk_vectors`.
use codepin_tests::harness::*;
use soroban_sdk::{testutils::Ledger, vec, xdr::ScVal, Address, Bytes, BytesN, Env};
use stellar_accounts::smart_account::{AuthDigestPreimage, AuthPayload, Signer};

#[test]
fn write_vectors() {
    let e = Env::default();
    // Testnet network id, so the payload matches what the SDK computes for testnet.
    let pass = "Test SDF Network ; September 2015";
    let nid = e
        .crypto()
        .sha256(&Bytes::from_slice(&e, pass.as_bytes()))
        .to_array();
    e.ledger().with_mut(|l| l.network_id = nid);

    let account = Address::from_str(
        &e,
        "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFCT4",
    );
    let target = Address::from_str(
        &e,
        "CBKMUZNFQIAL775XBB2W2GP5CNHBM5YGH6C3XB7AY6SUVO2IBU3VYK2V",
    );
    let verifier = Address::from_str(
        &e,
        "CBRIAA73VOIKPZYM5G3LGPF3NGCFXLR3IW22MKEYJAB3QBOMTUTRCASK",
    );
    let inv = invocation(
        &target,
        "act",
        std::vec![to_scval(&e, account.clone()), to_scval(&e, 100i128)],
    );
    let nonce: i64 = 1234567890123;
    let payload = signature_payload_with_exp(&e, nonce, 4242, &inv);
    let preimage = AuthDigestPreimage {
        account: account.clone(),
        signature_payload: payload.clone(),
        context_rule_ids: vec![&e, 0u32, 3u32],
    };
    let digest = preimage.digest(&e);

    let k1 = ed25519_dalek::SigningKey::from_bytes(&[1u8; 32]);
    let k2 = ed25519_dalek::SigningKey::from_bytes(&[2u8; 32]);
    let s1 = Signer::External(
        verifier.clone(),
        Bytes::from_array(&e, k1.verifying_key().as_bytes()),
    );
    let s2 = Signer::External(
        verifier.clone(),
        Bytes::from_array(&e, k2.verifying_key().as_bytes()),
    );
    let sig = Bytes::from_array(&e, &[9u8; 64]);
    // Map keys are sorted by the host; insertion order must not matter.
    let ap = AuthPayload {
        signers: soroban_sdk::map![&e, (s2, sig.clone()), (s1, sig)],
        context_rule_ids: vec![&e, 0u32, 3u32],
    };
    let ap_xdr = soroban_sdk::xdr::WriteXdr::to_xdr_base64(
        &to_scval(&e, ap),
        soroban_sdk::xdr::Limits::none(),
    )
    .unwrap();

    let json = std::format!(
        "{{\n  \"network_passphrase\": \"{pass}\",\n  \"account\": \"{}\",\n  \"target\": \"{}\",\n  \"verifier\": \"{}\",\n  \"nonce\": \"{nonce}\",\n  \"expiration_ledger\": 4242,\n  \"amount\": \"100\",\n  \"rule_ids\": [0, 3],\n  \"signature_payload_hex\": \"{}\",\n  \"auth_digest_hex\": \"{}\",\n  \"auth_payload_scval_xdr_b64\": \"{}\",\n  \"note\": \"signers: ed25519 seeds [1;32] and [2;32], signature bytes [9;64]\"\n}}\n",
        "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFCT4",
        "CBKMUZNFQIAL775XBB2W2GP5CNHBM5YGH6C3XB7AY6SUVO2IBU3VYK2V",
        "CBRIAA73VOIKPZYM5G3LGPF3NGCFXLR3IW22MKEYJAB3QBOMTUTRCASK",
        hex32(&payload),
        hex32(&digest),
        ap_xdr
    );
    std::fs::create_dir_all("../sdk/test").unwrap();
    std::fs::write("../sdk/test/vectors.json", &json).unwrap();
    std::println!("{json}");
    let _: (ScVal, BytesN<32>) = (ScVal::Void, payload);
}
