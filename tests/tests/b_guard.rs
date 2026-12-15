//! Architecture B (Route Guard): R4(B)-R7(B), G4, G5, G6a/b on the local host.
//! Real Ed25519 signatures, explicit auth trees, no mock_all_auths.
use codepin_tests::{
    fixtures::{Admin, Bundler, BundlerClient, OzAccount},
    harness::*,
    wasm,
};
use soroban_sdk::{
    map, testutils::Address as _, token::StellarAssetClient, token::TokenClient, xdr::ScVal,
    xdr::SorobanAuthorizedInvocation, Address, BytesN, Env, Executable, IntoVal, Symbol,
    TryFromVal, Val, Vec,
};
use stellar_accounts::smart_account::ContextRuleType;

mod guard {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/codepin_guard.wasm");
}
mod target {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_target_v1.wasm");
}
mod vm {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_masquerade.wasm");
}
mod vault {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_vault.wasm");
}

/// GuardError codes (contracts/codepin-guard).
const MISMATCH: soroban_sdk::Error = soroban_sdk::Error::from_contract_error(1);
const GUARD_IN_ARGS: soroban_sdk::Error = soroban_sdk::Error::from_contract_error(3);

struct W {
    e: Env,
    account: Address,
    owner: Ed25519Key,
    rule: u32,
    guard: Address,
    target: Address,
    h1: BytesN<32>,
    h2: BytesN<32>,
    hm: BytesN<32>,
}

fn world() -> W {
    let e = Env::default();
    let h1 = e.deployer().upload_contract_wasm(wasm::TARGET_V1);
    let h2 = e.deployer().upload_contract_wasm(wasm::TARGET_V2);
    let hm = e.deployer().upload_contract_wasm(wasm::MASQUERADE);
    let hg = e.deployer().upload_contract_wasm(wasm::GUARD);
    let guard = e.register(wasm::GUARD, ());
    let target = e.register(wasm::TARGET_V1, ());
    let account = e.register(OzAccount, ());
    let verifier = register_verifier(&e);
    let owner = ed25519_key(&e, &verifier, 0x33);
    // Owner/multisig-style Default rule (covers every context).
    let rule = add_rule(
        &e,
        &account,
        ContextRuleType::Default,
        std::vec![owner.signer.clone()],
        map![&e],
    );
    std::println!(
        "[B setup] account={account:?} guard={guard:?} (H_guard={}) target={target:?} H={} H2={} H_m={}",
        hex32(&hg), hex32(&h1), hex32(&h2), hex32(&hm)
    );
    assert_eq!(guard.executable(), Some(Executable::Wasm(hg)));
    W {
        e,
        account,
        owner,
        rule,
        guard,
        target,
        h1,
        h2,
        hm,
    }
}

fn sv<T: IntoVal<Env, Val>>(e: &Env, v: T) -> ScVal {
    to_scval(e, v)
}

fn act_args(w: &W, amount: i128) -> Vec<Val> {
    soroban_sdk::vec![&w.e, w.account.into_val(&w.e), amount.into_val(&w.e)]
}

/// guard.call(account, target, expected, func, args) with the given signed children.
fn guard_inv(
    w: &W,
    target: &Address,
    expected: &BytesN<32>,
    func: &str,
    args: &Vec<Val>,
    subs: std::vec::Vec<SorobanAuthorizedInvocation>,
) -> SorobanAuthorizedInvocation {
    invocation_with(
        &w.guard,
        "call",
        std::vec![
            sv(&w.e, w.account.clone()),
            sv(&w.e, target.clone()),
            sv(&w.e, guard::Executable::Wasm(expected.clone())),
            sv(&w.e, Symbol::new(&w.e, func)),
            sv(&w.e, args.clone()),
        ],
        subs,
    )
}

fn act_child(w: &W, target: &Address, amount: i128) -> SorobanAuthorizedInvocation {
    invocation(
        target,
        "act",
        std::vec![sv(&w.e, w.account.clone()), sv(&w.e, amount)],
    )
}

/// Standard guarded act: signs guard.call(… expected=H …) → target.act(account, 100).
fn signed_guarded_act(w: &W, nonce: i64) -> soroban_sdk::xdr::SorobanAuthorizationEntry {
    let inv = guard_inv(
        w,
        &w.target,
        &w.h1,
        "act",
        &act_args(w, 100),
        std::vec![act_child(w, &w.target, 100)],
    );
    signed_entry(&w.e, &w.account, &[w.rule, w.rule], &[&w.owner], nonce, inv)
}

fn gcall(
    w: &W,
    target: &Address,
    expected: &BytesN<32>,
    func: &str,
    args: &Vec<Val>,
) -> Result<
    Result<Val, soroban_sdk::ConversionError>,
    Result<soroban_sdk::Error, soroban_sdk::InvokeError>,
> {
    guard::Client::new(&w.e, &w.guard).try_call(
        &w.account,
        target,
        &guard::Executable::Wasm(expected.clone()),
        &Symbol::new(&w.e, func),
        args,
    )
}

fn as_u32(e: &Env, v: Val) -> u32 {
    u32::try_from_val(e, &v).unwrap()
}

// ---------------------------------------------------------------- R4(B), R6(B)

#[test]
fn r4b_r6b_control_guarded_call_on_pinned_code() {
    let w = world();
    w.e.set_auths(&[signed_guarded_act(&w, 1)]);
    let r = gcall(&w, &w.target, &w.h1, "act", &act_args(&w, 100));
    log_auth_tree(&w.e, "R4b control");
    log_cost(&w.e, "R4b control");
    std::println!("[R4b control] result={r:?}");
    // R6(B): target's require_auth(account) satisfied by the signed child node.
    assert_eq!(as_u32(&w.e, r.unwrap().unwrap()), 1);
    assert_eq!(target::Client::new(&w.e, &w.target).last(), 1);
}

#[test]
fn r4b_stale_signature_rejected_after_upgrade() {
    let w = world();
    let entry = signed_guarded_act(&w, 1);
    target::Client::new(&w.e, &w.target).upgrade(&w.h2);
    w.e.set_auths(&[entry]);
    let r = gcall(&w, &w.target, &w.h1, "act", &act_args(&w, 100));
    std::println!("[R4b] result={r:?}");
    log_diag_errors(&w.e, "R4b");
    assert_eq!(r.err(), Some(Ok(MISMATCH)));
    // No state change: v2's act never ran.
    assert_eq!(target::Client::new(&w.e, &w.target).last(), 0);
}

#[test]
fn r6b_negative_tree_without_target_child_rejected() {
    let w = world();
    let inv = guard_inv(&w, &w.target, &w.h1, "act", &act_args(&w, 100), std::vec![]);
    w.e.set_auths(&[signed_entry(
        &w.e,
        &w.account,
        &[w.rule],
        &[&w.owner],
        1,
        inv,
    )]);
    let r = gcall(&w, &w.target, &w.h1, "act", &act_args(&w, 100));
    std::println!("[R6b neg] result={r:?}");
    log_diag_errors(&w.e, "R6b neg");
    // The guard must not substitute for the account's auth on the target.
    assert_rejected_with(&w.e, &std::format!("{r:?}"), AUTH_FAILED);
    assert_eq!(target::Client::new(&w.e, &w.target).last(), 0);
}

// ---------------------------------------------------------------- R5(B), G5

#[test]
fn r5b_masquerade_rejected_before_vm_runs() {
    let w = world();
    let entry = signed_guarded_act(&w, 1);
    target::Client::new(&w.e, &w.target).upgrade(&w.hm);
    vm::Client::new(&w.e, &w.target).set_pin(&w.h1);
    w.e.set_auths(&[entry]);
    let r = gcall(&w, &w.target, &w.h1, "act", &act_args(&w, 100));
    std::println!("[R5b] result={r:?}");
    log_diag_errors(&w.e, "R5b");
    assert_eq!(r.err(), Some(Ok(MISMATCH)));
    // V_m never ran: no marker, and it never swapped itself to H.
    assert_eq!(vm::Client::new(&w.e, &w.target).last(), 0);
    assert_eq!(w.target.executable(), Some(Executable::Wasm(w.hm.clone())));
}

#[test]
fn g5_earlier_separate_tx_reset_runs_h() {
    let w = world();
    let entry = signed_guarded_act(&w, 1);
    target::Client::new(&w.e, &w.target).upgrade(&w.hm);
    // Earlier transaction: V_m resets itself to H.
    vm::Client::new(&w.e, &w.target).upgrade(&w.h1);
    w.e.set_auths(&[entry]);
    let r = gcall(&w, &w.target, &w.h1, "act", &act_args(&w, 100));
    std::println!("[G5 earlier tx] result={r:?}");
    assert_eq!(
        as_u32(&w.e, r.unwrap().unwrap()),
        1,
        "H code (act -> 1) runs, not V_m (666)"
    );
}

#[test]
fn g5_reset_earlier_in_same_tx_runs_h() {
    let w = world();
    let bundler = w.e.register(Bundler, ());
    let entry = signed_guarded_act(&w, 1);
    target::Client::new(&w.e, &w.target).upgrade(&w.hm);
    vm::Client::new(&w.e, &w.target).set_pin(&w.h1);
    w.e.set_auths(&[entry]);
    // One invocation tree: bundler → V_m.upgrade(H) ; bundler → guard.call → target.act
    let r = BundlerClient::new(&w.e, &bundler).try_reset_then_call(
        &w.target,
        &w.h1,
        &w.guard,
        &w.account,
        &Executable::Wasm(w.h1.clone()),
        &Symbol::new(&w.e, "act"),
        &act_args(&w, 100),
    );
    log_auth_tree(&w.e, "G5 same tx");
    std::println!(
        "[G5 same tx] result={r:?} last={}",
        target::Client::new(&w.e, &w.target).last()
    );
    let v = r.unwrap().unwrap();
    assert_eq!(
        as_u32(&w.e, v),
        1,
        "after an earlier-frame reset, the target really runs H"
    );
    assert_eq!(target::Client::new(&w.e, &w.target).last(), 1);
}

// ---------------------------------------------------------------- R7(B)

struct Tok {
    token: Address,
    vault: Address,
    h_vault: BytesN<32>,
}

fn token_world(w: &W) -> Tok {
    let admin = w.e.register(Admin, ());
    let sac = w.e.register_stellar_asset_contract_v2(admin.clone());
    let token = sac.address();
    w.e.as_contract(&admin, || {
        StellarAssetClient::new(&w.e, &token).mint(&w.account, &1_000)
    });
    let h_vault = w.e.deployer().upload_contract_wasm(wasm::VAULT);
    let vault = w.e.register(wasm::VAULT, ());
    std::println!(
        "[R7b setup] token(SAC)={token:?} vault={vault:?} H_vault={}",
        hex32(&h_vault)
    );
    Tok {
        token,
        vault,
        h_vault,
    }
}

fn deposit_args(w: &W, t: &Tok, amount: i128) -> Vec<Val> {
    soroban_sdk::vec![
        &w.e,
        w.account.into_val(&w.e),
        t.token.into_val(&w.e),
        amount.into_val(&w.e)
    ]
}

fn deposit_tree(
    w: &W,
    t: &Tok,
    amount: i128,
    token_node: Option<i128>,
) -> SorobanAuthorizedInvocation {
    let mut vault_subs = std::vec![];
    if let Some(a) = token_node {
        vault_subs.push(invocation(
            &t.token,
            "transfer",
            std::vec![
                sv(&w.e, w.account.clone()),
                sv(&w.e, t.vault.clone()),
                sv(&w.e, a)
            ],
        ));
    }
    let deposit = invocation_with(
        &t.vault,
        "deposit",
        std::vec![
            sv(&w.e, w.account.clone()),
            sv(&w.e, t.token.clone()),
            sv(&w.e, amount)
        ],
        vault_subs,
    );
    guard_inv(
        w,
        &t.vault,
        &t.h_vault,
        "deposit",
        &deposit_args(w, t, amount),
        std::vec![deposit],
    )
}

#[test]
fn r7b_nested_token_transfer_with_signed_grandchild() {
    let w = world();
    let t = token_world(&w);
    let inv = deposit_tree(&w, &t, 100, Some(100));
    w.e.set_auths(&[signed_entry(
        &w.e,
        &w.account,
        &[w.rule, w.rule, w.rule],
        &[&w.owner],
        1,
        inv,
    )]);
    let r = gcall(
        &w,
        &t.vault,
        &t.h_vault,
        "deposit",
        &deposit_args(&w, &t, 100),
    );
    log_auth_tree(&w.e, "R7b");
    log_cost(&w.e, "R7b");
    std::println!("[R7b] result={r:?}");
    assert!(r.is_ok());
    assert_eq!(TokenClient::new(&w.e, &t.token).balance(&w.account), 900);
    assert_eq!(TokenClient::new(&w.e, &t.token).balance(&t.vault), 100);
}

#[test]
fn r7b_negative_missing_token_node_rejected() {
    let w = world();
    let t = token_world(&w);
    let inv = deposit_tree(&w, &t, 100, None);
    w.e.set_auths(&[signed_entry(
        &w.e,
        &w.account,
        &[w.rule, w.rule],
        &[&w.owner],
        1,
        inv,
    )]);
    let r = gcall(
        &w,
        &t.vault,
        &t.h_vault,
        "deposit",
        &deposit_args(&w, &t, 100),
    );
    std::println!("[R7b neg missing] result={r:?}");
    log_diag_errors(&w.e, "R7b neg missing");
    assert_rejected_with(&w.e, &std::format!("{r:?}"), AUTH_FAILED);
    assert_eq!(TokenClient::new(&w.e, &t.token).balance(&w.account), 1_000);
}

#[test]
fn r7b_negative_different_token_amount_rejected() {
    let w = world();
    let t = token_world(&w);
    let inv = deposit_tree(&w, &t, 100, Some(99));
    w.e.set_auths(&[signed_entry(
        &w.e,
        &w.account,
        &[w.rule, w.rule, w.rule],
        &[&w.owner],
        1,
        inv,
    )]);
    let r = gcall(
        &w,
        &t.vault,
        &t.h_vault,
        "deposit",
        &deposit_args(&w, &t, 100),
    );
    std::println!("[R7b neg amount] result={r:?}");
    log_diag_errors(&w.e, "R7b neg amount");
    assert_rejected_with(&w.e, &std::format!("{r:?}"), AUTH_FAILED);
    assert_eq!(TokenClient::new(&w.e, &t.token).balance(&w.account), 1_000);
}

// ---------------------------------------------------------------- G4

#[test]
fn g4_each_mutation_invalidates_authorization() {
    // Positive control is r4b_r6b_control_guarded_call_on_pinned_code.
    let cases = ["expected", "target", "func", "args"];
    for case in cases {
        let w = world();
        let other_target = w.e.register(wasm::TARGET_V1, ()); // same code H, different address
        w.e.set_auths(&[signed_guarded_act(&w, 1)]);
        let r = match case {
            "expected" => gcall(&w, &w.target, &w.h2, "act", &act_args(&w, 100)),
            "target" => gcall(&w, &other_target, &w.h1, "act", &act_args(&w, 100)),
            "func" => gcall(&w, &w.target, &w.h1, "version", &act_args(&w, 100)),
            _ => gcall(&w, &w.target, &w.h1, "act", &act_args(&w, 101)),
        };
        std::println!("[G4 {case}] result={r:?}");
        log_diag_errors(&w.e, &std::format!("G4 {case}"));
        assert_rejected_with(&w.e, &std::format!("{r:?}"), AUTH_FAILED);
        assert!(
            !matches!(&r, Err(Ok(e)) if *e == MISMATCH),
            "{case}: must fail at authorization (require_auth runs first), not at the hash check"
        );
        assert_eq!(target::Client::new(&w.e, &w.target).last(), 0);
        assert_eq!(target::Client::new(&w.e, &other_target).last(), 0);
    }
}

// ---------------------------------------------------------------- G6

#[test]
fn g6a_guard_bound_entry_cannot_authorize_direct_call() {
    let w = world();
    w.e.set_auths(&[signed_guarded_act(&w, 1)]);
    let r = target::Client::new(&w.e, &w.target).try_act(&w.account, &100);
    std::println!("[G6a] direct target.act with guard-bound entry: {r:?}");
    log_diag_errors(&w.e, "G6a");
    assert_rejected_with(&w.e, &std::format!("{r:?}"), AUTH_FAILED);
    assert_eq!(target::Client::new(&w.e, &w.target).last(), 0);
}

#[test]
fn g6b_delegate_can_sign_independent_direct_authorization() {
    // Documents §15.3: routing through the guard is opt-in. A delegate whose
    // rules allow guarded use of the target necessarily has a rule covering
    // the target directly, so it can sign a direct entry that skips the guard.
    let w = world();
    let verifier = register_verifier(&w.e);
    let delegate = ed25519_key(&w.e, &verifier, 0x44);
    let r_guard = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(w.guard.clone()),
        std::vec![delegate.signer.clone()],
        map![&w.e],
    );
    let r_target = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(w.target.clone()),
        std::vec![delegate.signer.clone()],
        map![&w.e],
    );

    // Guarded path works for the delegate.
    let inv = guard_inv(
        &w,
        &w.target,
        &w.h1,
        "act",
        &act_args(&w, 100),
        std::vec![act_child(&w, &w.target, 100)],
    );
    w.e.set_auths(&[signed_entry(
        &w.e,
        &w.account,
        &[r_guard, r_target],
        &[&delegate],
        1,
        inv,
    )]);
    let guarded = gcall(&w, &w.target, &w.h1, "act", &act_args(&w, 100));
    std::println!("[G6b guarded] {guarded:?}");
    assert!(guarded.is_ok());

    // Same delegate, after an upgrade to H2, signs a NEW direct entry: succeeds.
    target::Client::new(&w.e, &w.target).upgrade(&w.h2);
    let direct = signed_entry(
        &w.e,
        &w.account,
        &[r_target],
        &[&delegate],
        2,
        act_child(&w, &w.target, 100),
    );
    w.e.set_auths(&[direct]);
    let r = target::Client::new(&w.e, &w.target).try_act(&w.account, &100);
    std::println!("[G6b direct, bypassing guard] {r:?}");
    assert_eq!(
        r,
        Ok(Ok(2)),
        "expected: opt-in routing can be skipped by the signer"
    );
}

#[test]
fn guard_rejects_top_level_guard_address_and_self_target() {
    // Partial G9 (a) only; G9 (b)-(d) are Day 3.
    let w = world();
    let args = soroban_sdk::vec![&w.e, w.guard.into_val(&w.e), 100i128.into_val(&w.e)];
    let inv = guard_inv(&w, &w.target, &w.h1, "act", &args, std::vec![]);
    w.e.set_auths(&[signed_entry(
        &w.e,
        &w.account,
        &[w.rule],
        &[&w.owner],
        1,
        inv,
    )]);
    let r = gcall(&w, &w.target, &w.h1, "act", &args);
    std::println!("[G9a partial] {r:?}");
    assert_eq!(r.err(), Some(Ok(GUARD_IN_ARGS)));
    let _ = Address::generate(&w.e);
}
