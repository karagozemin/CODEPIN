//! Cross-implementation vectors for SDK module 2 (sdk/test/session.test.ts):
//! the exact `add_context_rule` arguments the installer must produce.
//! Regenerate with `cargo test -p codepin-tests --test x_sdk_session_vectors`.
use codepin_tests::harness::*;
use soroban_sdk::{
    map, vec,
    xdr::{Limits, WriteXdr},
    Address, Bytes, BytesN, Env, IntoVal, Map, MuxedAddress, String, Symbol, Val,
};
use stellar_accounts::{
    policies::{
        recipient_guard::RecipientGuardAccountParams, spending_limit::SpendingLimitAccountParams,
    },
    smart_account::{ContextRuleType, Signer},
};

mod pin {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/codepin_pin.wasm");
}

const ACCOUNT: &str = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFCT4";
const VERIFIER: &str = "CBRIAA73VOIKPZYM5G3LGPF3NGCFXLR3IW22MKEYJAB3QBOMTUTRCASK";
const PIN: &str = "CAJXGFIU32R2SF4BVXV2EB2XSSUPUBQMNXWJWB5GYS7WE76TFPPR7Q7P";
const TARGET1: &str = "CAZLY4W5HLJTS7F55I7ATXL24IZDSA7JKFS5HQI5TTY5HIIJ2O5TQRCV";
const TARGET2: &str = "CA36FQITV33RO5SJFPTNLRQBD6ZNAEJG7F7J5KWCV4OP7SQHDMIZCT33";
const TOKEN: &str = "CDS3FDGQ4JA2V3F26Y4BMWWJEC5TT26RJBN7KIQKUMVO2MAOCMDTSZ7A";
const RG: &str = "CBKMUZNFQIAL775XBB2W2GP5CNHBM5YGH6C3XB7AY6SUVO2IBU3VYK2V";
const SL: &str = "CD3FXVGYSLQFFTW3UH6WFF2OKZH7VERGZJZAMJHTGHBWO4F6URWEJL23";

fn b64(e: &Env, v: Val) -> std::string::String {
    to_scval(e, v).to_xdr_base64(Limits::none()).unwrap()
}

#[test]
fn write_session_vectors() {
    let e = Env::default();
    let a = |s: &str| Address::from_str(&e, s);
    let key = ed25519_dalek::SigningKey::from_bytes(&[7u8; 32]);
    let signer = Signer::External(
        a(VERIFIER),
        Bytes::from_array(&e, key.verifying_key().as_bytes()),
    );
    let h1 = BytesN::from_array(&e, &[0x11; 32]);
    let h2 = BytesN::from_array(&e, &[0x22; 32]);

    let token_policies: Map<Address, Val> = map![
        &e,
        (
            a(RG),
            RecipientGuardAccountParams {
                recipients: vec![
                    &e,
                    MuxedAddress::from(a(TARGET1)),
                    MuxedAddress::from(a(TARGET2))
                ]
            }
            .into_val(&e)
        ),
        (
            a(SL),
            SpendingLimitAccountParams {
                spending_limit: 300,
                period_ledgers: 17_280
            }
            .into_val(&e)
        )
    ];
    let token_args: std::vec::Vec<Val> = std::vec![
        ContextRuleType::CallContract(a(TOKEN)).into_val(&e),
        String::from_str(&e, "cp-session-t").into_val(&e),
        Option::<u32>::None.into_val(&e),
        vec![&e, signer.clone()].into_val(&e),
        token_policies.into_val(&e),
    ];
    let cfg: Map<Address, pin::PinTarget> = map![
        &e,
        (
            a(TARGET1),
            pin::PinTarget {
                executables: vec![&e, h1.clone(), h2.clone()],
                fns: vec![&e, Symbol::new(&e, "swap")]
            }
        ),
        (
            a(TARGET2),
            pin::PinTarget {
                executables: vec![&e, h1.clone()],
                fns: vec![&e, Symbol::new(&e, "act"), Symbol::new(&e, "version")]
            }
        )
    ];
    let session_policies: Map<Address, Val> = map![&e, (a(PIN), cfg.into_val(&e))];
    let session_args: std::vec::Vec<Val> = std::vec![
        ContextRuleType::CallContract(a(ACCOUNT)).into_val(&e),
        String::from_str(&e, "cp-session").into_val(&e),
        Option::<u32>::None.into_val(&e),
        vec![&e, signer].into_val(&e),
        session_policies.into_val(&e),
    ];
    let list = |v: &std::vec::Vec<Val>| {
        v.iter()
            .map(|x| std::format!("\"{}\"", b64(&e, *x)))
            .collect::<std::vec::Vec<_>>()
            .join(", ")
    };
    let json = std::format!(
        "{{\n  \"account\": \"{ACCOUNT}\", \"verifier\": \"{VERIFIER}\", \"pin\": \"{PIN}\",\n  \"target1\": \"{TARGET1}\", \"target2\": \"{TARGET2}\", \"token\": \"{TOKEN}\",\n  \"recipient_guard\": \"{RG}\", \"spending_limit\": \"{SL}\",\n  \"session_key_seed_byte\": 7, \"h1\": \"{}\", \"h2\": \"{}\",\n  \"token_rule_args_b64\": [{}],\n  \"session_rule_args_b64\": [{}]\n}}\n",
        hex32(&h1), hex32(&h2), list(&token_args), list(&session_args)
    );
    std::fs::write("../sdk/test/session-vectors.json", &json).unwrap();
    std::println!("{json}");
}
