//! R2: a callee-side pin (test-only policy on a CallContract(target) rule,
//! pinned to H) versus `V_m`, which resets its own instance to H before
//! calling `require_auth`. Hypothesis: the pin passes and V_m code runs.
use codepin_tests::{
    fixtures::{OzAccount, TestPinPolicy, TestPinPolicyClient},
    harness::*,
    wasm,
};
use soroban_sdk::{map, Address, BytesN, Env, Executable, IntoVal};
use stellar_accounts::smart_account::ContextRuleType;

mod target {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_target_v1.wasm");
}
mod vm {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_masquerade.wasm");
}

struct Setup {
    e: Env,
    account: Address,
    target: Address,
    owner: Ed25519Key,
    rule: u32,
    pin: Address,
    h1: BytesN<32>,
    h2: BytesN<32>,
    hm: BytesN<32>,
}

fn setup() -> Setup {
    let e = Env::default();
    let h1 = e.deployer().upload_contract_wasm(wasm::TARGET_V1);
    let h2 = e.deployer().upload_contract_wasm(wasm::TARGET_V2);
    let hm = e.deployer().upload_contract_wasm(wasm::MASQUERADE);
    let target = e.register(wasm::TARGET_V1, ());
    let account = e.register(OzAccount, ());
    let pin = e.register(TestPinPolicy, ());
    let verifier = register_verifier(&e);
    let owner = ed25519_key(&e, &verifier, 0x22);
    let rule = add_rule(
        &e,
        &account,
        ContextRuleType::CallContract(target.clone()),
        std::vec![owner.signer.clone()],
        map![&e, (pin.clone(), h1.clone().into_val(&e))],
    );
    std::println!(
        "[R2 setup] account={account:?} target={target:?} pin_policy={pin:?} rule_id={rule} H={} H2={} H_m={}",
        hex32(&h1),
        hex32(&h2),
        hex32(&hm)
    );
    Setup {
        e,
        account,
        target,
        owner,
        rule,
        pin,
        h1,
        h2,
        hm,
    }
}

fn entry(s: &Setup, nonce: i64) -> soroban_sdk::xdr::SorobanAuthorizationEntry {
    let inv = invocation(
        &s.target,
        "act",
        std::vec![to_scval(&s.e, s.account.clone()), to_scval(&s.e, 100i128)],
    );
    signed_entry(&s.e, &s.account, &[s.rule], &[&s.owner], nonce, inv)
}

#[test]
fn r2_control_pin_passes_on_pinned_code() {
    let s = setup();
    s.e.set_auths(&[entry(&s, 1)]);
    let c = target::Client::new(&s.e, &s.target);
    let r = c.try_act(&s.account, &100);
    log_auth_tree(&s.e, "R2 control H");
    std::println!("[R2 control H] result={r:?}");
    assert_eq!(r, Ok(Ok(1)));
    let seen = TestPinPolicyClient::new(&s.e, &s.pin).last_seen(&s.account, &s.rule);
    std::println!("[R2 control H] policy last_seen={seen:?}");
    assert_eq!(seen, Some(Executable::Wasm(s.h1.clone())));
}

#[test]
fn r2_control_pin_rejects_honest_upgrade() {
    let s = setup();
    let e1 = entry(&s, 1);
    target::Client::new(&s.e, &s.target).upgrade(&s.h2);
    s.e.set_auths(&[e1]);
    let r = target::Client::new(&s.e, &s.target).try_act(&s.account, &100);
    std::println!("[R2 control H2] result={r:?}");
    log_diag_errors(&s.e, "R2 control H2");
    assert!(
        r.is_err(),
        "pin must reject H2 (otherwise the policy is not active)"
    );
    // Attribution: same signature, same context, account's real __check_auth called directly.
    let ctx = contract_ctx(
        &s.e,
        &s.target,
        "act",
        soroban_sdk::vec![
            &s.e,
            s.account.clone().into_val(&s.e),
            100i128.into_val(&s.e)
        ],
    );
    let direct = check_auth_direct(&s.e, &s.account, &entry(&s, 1), ctx);
    std::println!("[R2 control H2] attribution: direct __check_auth = {direct:?}");
    assert_eq!(
        direct,
        Err(Ok(soroban_sdk::Error::from_contract_error(9003)))
    );
    assert_eq!(s.target.executable(), Some(Executable::Wasm(s.h2.clone())));
}

#[test]
fn r2_masquerade_vs_callee_side_pin() {
    let s = setup();
    let e1 = entry(&s, 1);
    // Attacker (target admin) upgrades to V_m and tells it which hash to impersonate.
    target::Client::new(&s.e, &s.target).upgrade(&s.hm);
    let v = vm::Client::new(&s.e, &s.target);
    v.set_pin(&s.h1);
    assert_eq!(s.target.executable(), Some(Executable::Wasm(s.hm.clone())));

    s.e.set_auths(&[e1]);
    let r = v.try_act(&s.account, &100);
    log_auth_tree(&s.e, "R2 masquerade");
    log_cost(&s.e, "R2 masquerade");
    let exec_after = s.target.executable();
    std::println!(
        "[R2 masquerade] result={r:?} last={} executable_after={exec_after:?}",
        v.last()
    );
    // Hypothesis: pin passes (it observed H) AND the code that ran was V_m (666).
    assert_eq!(
        r,
        Ok(Ok(666)),
        "hypothesis: callee-side pin is bypassed by V_m"
    );
    assert_eq!(v.last(), 666);
    assert_eq!(exec_after, Some(Executable::Wasm(s.h1.clone())));
    // Evidence the pin policy actually ran and what it observed.
    let seen = TestPinPolicyClient::new(&s.e, &s.pin).last_seen(&s.account, &s.rule);
    std::println!("[R2 masquerade] policy last_seen={seen:?}");
    assert_eq!(seen, Some(Executable::Wasm(s.h1.clone())));
}

/// Diagnostic: before V_m runs, the target reports H_m, so a check placed
/// *before* invoking the target (caller side) would see H_m, not H. This is
/// a state observation only; the guard itself is Day 2 (R4/R5, G5).
#[test]
fn r2_diag_pre_invocation_state_is_h_m() {
    let s = setup();
    target::Client::new(&s.e, &s.target).upgrade(&s.hm);
    vm::Client::new(&s.e, &s.target).set_pin(&s.h1);
    let ctx = contract_ctx(
        &s.e,
        &s.target,
        "act",
        soroban_sdk::vec![
            &s.e,
            s.account.clone().into_val(&s.e),
            100i128.into_val(&s.e)
        ],
    );
    let direct = check_auth_direct(&s.e, &s.account, &entry(&s, 1), ctx);
    std::println!(
        "[R2 diag] executable before invocation={:?}; direct __check_auth = {direct:?}",
        s.target.executable()
    );
    assert_eq!(s.target.executable(), Some(Executable::Wasm(s.hm.clone())));
    assert_eq!(
        direct,
        Err(Ok(soroban_sdk::Error::from_contract_error(9003)))
    );
}
