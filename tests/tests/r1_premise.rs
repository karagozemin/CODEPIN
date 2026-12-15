//! R1 (premise): a real signature produced for target code H is still honored
//! after the target is upgraded to H2, because the signed payload contains no
//! executable. Direct-auth flow on a stock OZ smart account. Local host only;
//! the testnet re-run (C4) is separate.
use codepin_tests::{fixtures::OzAccount, harness::*, wasm};
use soroban_sdk::{map, Address, Env, Executable};
use stellar_accounts::smart_account::ContextRuleType;

mod target {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_target_v1.wasm");
}

struct Setup {
    e: Env,
    account: Address,
    target: Address,
    owner: Ed25519Key,
    rule: u32,
    h2: soroban_sdk::BytesN<32>,
}

fn setup() -> Setup {
    let e = Env::default();
    let h1 = e.deployer().upload_contract_wasm(wasm::TARGET_V1);
    let h2 = e.deployer().upload_contract_wasm(wasm::TARGET_V2);
    let target = e.register(wasm::TARGET_V1, ());
    let account = e.register(OzAccount, ());
    let verifier = register_verifier(&e);
    let owner = ed25519_key(&e, &verifier, 0x11);
    let rule = add_rule(
        &e,
        &account,
        ContextRuleType::CallContract(target.clone()),
        std::vec![owner.signer.clone()],
        map![&e],
    );
    std::println!(
        "[R1 setup] account={account:?} target={target:?} rule_id={rule} H={} H2={}",
        hex32(&h1),
        hex32(&h2)
    );
    assert_eq!(target.executable(), Some(Executable::Wasm(h1)));
    Setup {
        e,
        account,
        target,
        owner,
        rule,
        h2,
    }
}

fn act_inv(s: &Setup, amount: i128) -> soroban_sdk::xdr::SorobanAuthorizedInvocation {
    invocation(
        &s.target,
        "act",
        std::vec![to_scval(&s.e, s.account.clone()), to_scval(&s.e, amount)],
    )
}

fn act_ctx(s: &Setup, amount: i128) -> soroban_sdk::auth::Context {
    use soroban_sdk::IntoVal;
    contract_ctx(
        &s.e,
        &s.target,
        "act",
        soroban_sdk::vec![
            &s.e,
            s.account.clone().into_val(&s.e),
            amount.into_val(&s.e)
        ],
    )
}

#[test]
fn r1_control_signature_valid_on_original_code() {
    let s = setup();
    let entry = signed_entry(
        &s.e,
        &s.account,
        &[s.rule],
        &[&s.owner],
        1,
        act_inv(&s, 100),
    );
    s.e.set_auths(&[entry]);
    let c = target::Client::new(&s.e, &s.target);
    let r = c.act(&s.account, &100);
    log_auth_tree(&s.e, "R1 control");
    assert_eq!(r, 1);
    assert_eq!(c.last(), 1);
}

#[test]
fn r1_premise_stale_signature_honored_after_upgrade() {
    let s = setup();
    // 1. Signer signs while the target runs H.
    let entry = signed_entry(
        &s.e,
        &s.account,
        &[s.rule],
        &[&s.owner],
        1,
        act_inv(&s, 100),
    );
    // 2. Target admin upgrades to H2 before the entry is submitted.
    let c = target::Client::new(&s.e, &s.target);
    c.upgrade(&s.h2);
    assert_eq!(s.target.executable(), Some(Executable::Wasm(s.h2.clone())));
    // 3. The unchanged, previously signed entry is submitted.
    s.e.set_auths(&[entry]);
    let r = c.try_act(&s.account, &100);
    log_auth_tree(&s.e, "R1 premise");
    log_cost(&s.e, "R1 premise");
    std::println!("[R1 premise] result={r:?} last={}", c.last());
    assert_eq!(
        r,
        Ok(Ok(2)),
        "stale signature should be honored and v2 code should run"
    );
    assert_eq!(c.last(), 2);
}

#[test]
fn r1_negative_tampered_signature_rejected() {
    let s = setup();
    let entry = signed_entry(
        &s.e,
        &s.account,
        &[s.rule],
        &[&s.owner],
        1,
        act_inv(&s, 100),
    );
    let bad = tamper_signature(&s.e, &entry);
    s.e.set_auths(std::slice::from_ref(&bad));
    let r = target::Client::new(&s.e, &s.target).try_act(&s.account, &100);
    // Read before the attribution call below, which replaces the diagnostics.
    let diag = diag_text(&s.e);
    let direct = check_auth_direct(&s.e, &s.account, &bad, act_ctx(&s, 100));
    std::println!("[R1 neg tampered] attribution: direct __check_auth = {direct:?}");
    std::println!("[R1 neg tampered] result={r:?}");
    log_diag_errors(&s.e, "R1 neg tampered");
    assert_eq!(
        std::format!("{direct:?}"),
        "Err(Ok(Error(Crypto, InvalidInput)))"
    );
    assert!(
        std::format!("{r:?}").contains(CONTEXT_INVALID_ACTION),
        "{r:?}"
    );
    assert!(diag.contains(AUTH_FAILED), "{diag}");
}

#[test]
fn r1_negative_different_args_rejected() {
    let s = setup();
    let entry = signed_entry(
        &s.e,
        &s.account,
        &[s.rule],
        &[&s.owner],
        1,
        act_inv(&s, 100),
    );
    s.e.set_auths(&[entry]);
    let r = target::Client::new(&s.e, &s.target).try_act(&s.account, &101);
    std::println!("[R1 neg args] result={r:?}");
    log_diag_errors(&s.e, "R1 neg args");
    assert_rejected_with(&s.e, &std::format!("{r:?}"), AUTH_FAILED);
}

#[test]
fn r1_negative_replay_rejected() {
    let s = setup();
    let entry = signed_entry(
        &s.e,
        &s.account,
        &[s.rule],
        &[&s.owner],
        1,
        act_inv(&s, 100),
    );
    s.e.set_auths(std::slice::from_ref(&entry));
    let c = target::Client::new(&s.e, &s.target);
    assert_eq!(c.act(&s.account, &100), 1);
    s.e.set_auths(&[entry]);
    let r = c.try_act(&s.account, &100);
    std::println!("[R1 neg replay] result={r:?}");
    log_diag_errors(&s.e, "R1 neg replay");
    assert_rejected_with(&s.e, &std::format!("{r:?}"), AUTH_REPLAY);
}

#[test]
fn r1_negative_wrong_key_rejected() {
    let s = setup();
    let verifier = register_verifier(&s.e);
    let outsider = ed25519_key(&s.e, &verifier, 0x99);
    let entry = signed_entry(
        &s.e,
        &s.account,
        &[s.rule],
        &[&outsider],
        1,
        act_inv(&s, 100),
    );
    s.e.set_auths(std::slice::from_ref(&entry));
    let r = target::Client::new(&s.e, &s.target).try_act(&s.account, &100);
    // Read before the attribution call below, which replaces the diagnostics.
    let diag = diag_text(&s.e);
    let direct = check_auth_direct(&s.e, &s.account, &entry, act_ctx(&s, 100));
    std::println!("[R1 neg outsider] attribution: direct __check_auth = {direct:?}");
    std::println!("[R1 neg outsider] result={r:?}");
    log_diag_errors(&s.e, "R1 neg outsider");
    assert_eq!(
        direct,
        Err(Ok(soroban_sdk::Error::from_contract_error(3002)))
    );
    assert!(
        std::format!("{r:?}").contains(CONTEXT_INVALID_ACTION),
        "{r:?}"
    );
    assert!(diag.contains(AUTH_FAILED), "{diag}");
}
