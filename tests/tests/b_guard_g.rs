//! Architecture B: remaining Route Guard acceptance tests G1–G3, G7, G8, G9(b)–(d).
//! Local host (soroban-env-host 28.0.2). Real Ed25519 signatures, explicit
//! auth trees, no mock_all_auths. Accounts are the stock OZ account fixture;
//! policies are OZ's policy modules at 1f88887 (thin wrappers).
use codepin_tests::{
    fixtures::{
        Admin, OpenPolicy, OzAccount, RecipientGuardPolicy, Repointer, RepointerClient,
        SimpleThresholdPolicy, SpendingLimitPolicy,
    },
    harness::*,
    wasm,
};
use soroban_sdk::{
    auth::Context,
    map,
    token::{StellarAssetClient, TokenClient},
    xdr::{ScVal, SorobanAuthorizationEntry, SorobanAuthorizedInvocation},
    Address, BytesN, Env, Executable, IntoVal, Map, MuxedAddress, String, Symbol, TryFromVal, Val,
    Vec,
};
use stellar_accounts::{
    policies::{
        recipient_guard::RecipientGuardAccountParams,
        simple_threshold::SimpleThresholdAccountParams, spending_limit::SpendingLimitAccountParams,
    },
    smart_account::ContextRuleType,
};

mod guard {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/codepin_guard.wasm");
}
mod target {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_target_v1.wasm");
}
mod compat {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_compat.wasm");
}
mod deputy {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_deputy.wasm");
}

const MISMATCH: soroban_sdk::Error = soroban_sdk::Error::from_contract_error(1);
const GUARD_IN_ARGS: soroban_sdk::Error = soroban_sdk::Error::from_contract_error(3);

type CallResult = Result<
    Result<Val, soroban_sdk::ConversionError>,
    Result<soroban_sdk::Error, soroban_sdk::InvokeError>,
>;

struct W {
    e: Env,
    account: Address,
    verifier: Address,
    guard: Address,
    h1: BytesN<32>,
    h2: BytesN<32>,
}

fn world() -> W {
    let e = Env::default();
    let h1 = e.deployer().upload_contract_wasm(wasm::TARGET_V1);
    let h2 = e.deployer().upload_contract_wasm(wasm::TARGET_V2);
    let guard = e.register(wasm::GUARD, ());
    let account = e.register(OzAccount, ());
    let verifier = register_verifier(&e);
    W {
        e,
        account,
        verifier,
        guard,
        h1,
        h2,
    }
}

fn sv<T: IntoVal<Env, Val>>(e: &Env, v: T) -> ScVal {
    to_scval(e, v)
}

fn ginv(
    w: &W,
    target: &Address,
    expected: &guard::Executable,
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
            sv(&w.e, expected.clone()),
            sv(&w.e, Symbol::new(&w.e, func)),
            sv(&w.e, args.clone()),
        ],
        subs,
    )
}

fn gcall(
    w: &W,
    target: &Address,
    expected: &guard::Executable,
    func: &str,
    args: &Vec<Val>,
) -> CallResult {
    guard::Client::new(&w.e, &w.guard).try_call(
        &w.account,
        target,
        expected,
        &Symbol::new(&w.e, func),
        args,
    )
}

fn ctx(e: &Env, contract: &Address, f: &str, args: Vec<Val>) -> Context {
    contract_ctx(e, contract, f, args)
}

fn guard_ctx(
    w: &W,
    target: &Address,
    expected: &guard::Executable,
    func: &str,
    args: &Vec<Val>,
) -> Context {
    ctx(
        &w.e,
        &w.guard,
        "call",
        soroban_sdk::vec![
            &w.e,
            w.account.into_val(&w.e),
            target.into_val(&w.e),
            expected.into_val(&w.e),
            Symbol::new(&w.e, func).into_val(&w.e),
            args.into_val(&w.e)
        ],
    )
}

// ================================================================== token helpers

struct Tok {
    token: Address,
}

fn token(w: &W, mint: i128) -> Tok {
    let admin = w.e.register(Admin, ());
    let token =
        w.e.register_stellar_asset_contract_v2(admin.clone())
            .address();
    w.e.as_contract(&admin, || {
        StellarAssetClient::new(&w.e, &token).mint(&w.account, &mint)
    });
    Tok { token }
}

fn bal(w: &W, t: &Tok, who: &Address) -> i128 {
    TokenClient::new(&w.e, &t.token).balance(who)
}

fn transfer_args(w: &W, to: &Address, amount: i128) -> Vec<Val> {
    soroban_sdk::vec![
        &w.e,
        w.account.into_val(&w.e),
        to.into_val(&w.e),
        amount.into_val(&w.e)
    ]
}

/// Delegate key with a rule for the guard and a rule for the token (with `policies`).
fn delegate_rules(
    w: &W,
    t: &Tok,
    seed: u8,
    token_policies: Map<Address, Val>,
) -> (Ed25519Key, u32, u32) {
    let k = ed25519_key(&w.e, &w.verifier, seed);
    let r_guard = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(w.guard.clone()),
        std::vec![k.signer.clone()],
        map![&w.e],
    );
    let r_token = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(t.token.clone()),
        std::vec![k.signer.clone()],
        token_policies,
    );
    (k, r_guard, r_token)
}

/// Guarded `token.transfer(account → to, amount)` signed by `k` with rules [r_guard, r_token].
fn guarded_transfer(
    w: &W,
    t: &Tok,
    k: &Ed25519Key,
    rules: [u32; 2],
    nonce: i64,
    to: &Address,
    amount: i128,
) -> (SorobanAuthorizationEntry, CallResult) {
    let sac = guard::Executable::StellarAsset;
    let args = transfer_args(w, to, amount);
    let child = invocation(
        &t.token,
        "transfer",
        std::vec![
            sv(&w.e, w.account.clone()),
            sv(&w.e, to.clone()),
            sv(&w.e, amount)
        ],
    );
    let entry = signed_entry(
        &w.e,
        &w.account,
        &rules,
        &[k],
        nonce,
        ginv(w, &t.token, &sac, "transfer", &args, std::vec![child]),
    );
    w.e.set_auths(std::slice::from_ref(&entry));
    let r = gcall(w, &t.token, &sac, "transfer", &args);
    (entry, r)
}

fn attribute(
    w: &W,
    t: &Tok,
    entry: &SorobanAuthorizationEntry,
    to: &Address,
    amount: i128,
    label: &str,
) -> std::string::String {
    let sac = guard::Executable::StellarAsset;
    let args = transfer_args(w, to, amount);
    let ctxs = soroban_sdk::vec![
        &w.e,
        guard_ctx(w, &t.token, &sac, "transfer", &args),
        ctx(&w.e, &t.token, "transfer", args.clone())
    ];
    let a = std::format!(
        "{:?}",
        check_auth_direct_ctxs(&w.e, &w.account, entry, ctxs)
    );
    std::println!("[{label}] attribution: direct __check_auth = {a}");
    a
}

// ================================================================== G1 spending_limit

#[test]
fn g1_spending_limit_enforced_on_guarded_transfer() {
    let w = world();
    let t = token(&w, 1_000);
    let sl = w.e.register(SpendingLimitPolicy, ());
    let params = SpendingLimitAccountParams {
        spending_limit: 100,
        period_ledgers: 1_000,
    };
    let (k, rg, rt) = delegate_rules(
        &w,
        &t,
        0x51,
        map![&w.e, (sl.clone(), params.into_val(&w.e))],
    );
    let to = w.e.register(Admin, ());

    // Positive: 60 within the 100 limit.
    let (_, r1) = guarded_transfer(&w, &t, &k, [rg, rt], 1, &to, 60);
    log_auth_tree(&w.e, "G1 within");
    std::println!(
        "[G1 within limit 60] {r1:?} balances acct={} to={}",
        bal(&w, &t, &w.account),
        bal(&w, &t, &to)
    );
    assert!(r1.is_ok());
    assert_eq!(bal(&w, &t, &to), 60);

    // Negative: another 60 would make 120 > 100 within the period.
    let (e2, r2) = guarded_transfer(&w, &t, &k, [rg, rt], 2, &to, 60);
    std::println!("[G1 over limit, cumulative 120] {r2:?}");
    log_diag_errors(&w.e, "G1 over");
    let a = attribute(&w, &t, &e2, &to, 60, "G1 over");
    assert!(
        std::format!("{r2:?}").contains(CONTEXT_INVALID_ACTION),
        "{r2:?}"
    );
    assert_eq!(
        a, "Err(Ok(Error(Contract, #3221)))",
        "SpendingLimitExceeded"
    );
    assert_eq!(bal(&w, &t, &to), 60, "token not moved: target not invoked");

    // Negative: single transfer above the limit.
    let (e3, r3) = guarded_transfer(&w, &t, &k, [rg, rt], 3, &to, 150);
    std::println!("[G1 single 150] {r3:?}");
    let a = attribute(&w, &t, &e3, &to, 150, "G1 single 150");
    assert!(
        std::format!("{r3:?}").contains(CONTEXT_INVALID_ACTION),
        "{r3:?}"
    );
    assert_eq!(
        a, "Err(Ok(Error(Contract, #3221)))",
        "SpendingLimitExceeded"
    );
    assert_eq!(bal(&w, &t, &to), 60);
}

// ================================================================== G2 nested + spending_limit

#[test]
fn g2_nested_token_context_still_enforced_under_guard() {
    // R7(B) (b_guard.rs) covers the plain nested tree and its negatives.
    // G2b adds a delegate whose TOKEN rule carries spending_limit, and routes
    // guard.call → vault.deposit → token.transfer: does the limit apply to the
    // nested transfer context?
    let w = world();
    let t = token(&w, 1_000);
    let h_vault = w.e.deployer().upload_contract_wasm(wasm::VAULT);
    let vault = w.e.register(wasm::VAULT, ());
    let sl = w.e.register(SpendingLimitPolicy, ());
    let k = ed25519_key(&w.e, &w.verifier, 0x52);
    let rg = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(w.guard.clone()),
        std::vec![k.signer.clone()],
        map![&w.e],
    );
    let rv = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(vault.clone()),
        std::vec![k.signer.clone()],
        map![&w.e],
    );
    let params = SpendingLimitAccountParams {
        spending_limit: 50,
        period_ledgers: 1_000,
    };
    let rt = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(t.token.clone()),
        std::vec![k.signer.clone()],
        map![&w.e, (sl, params.into_val(&w.e))],
    );

    let run = |nonce: i64, amount: i128| {
        let args = soroban_sdk::vec![
            &w.e,
            w.account.into_val(&w.e),
            t.token.into_val(&w.e),
            amount.into_val(&w.e)
        ];
        let tx = invocation(
            &t.token,
            "transfer",
            std::vec![
                sv(&w.e, w.account.clone()),
                sv(&w.e, vault.clone()),
                sv(&w.e, amount)
            ],
        );
        let dep = invocation_with(
            &vault,
            "deposit",
            std::vec![
                sv(&w.e, w.account.clone()),
                sv(&w.e, t.token.clone()),
                sv(&w.e, amount)
            ],
            std::vec![tx],
        );
        let exp = guard::Executable::Wasm(h_vault.clone());
        let entry = signed_entry(
            &w.e,
            &w.account,
            &[rg, rv, rt],
            &[&k],
            nonce,
            ginv(&w, &vault, &exp, "deposit", &args, std::vec![dep]),
        );
        w.e.set_auths(std::slice::from_ref(&entry));
        let r = gcall(&w, &vault, &exp, "deposit", &args);
        let ctxs = soroban_sdk::vec![
            &w.e,
            guard_ctx(&w, &vault, &exp, "deposit", &args),
            ctx(&w.e, &vault, "deposit", args.clone()),
            ctx(
                &w.e,
                &t.token,
                "transfer",
                soroban_sdk::vec![
                    &w.e,
                    w.account.into_val(&w.e),
                    vault.into_val(&w.e),
                    amount.into_val(&w.e)
                ]
            ),
        ];
        // Attribute failures only: a successful direct check would itself
        // record spending in the policy and distort later steps.
        let a = if r.is_err() {
            std::format!(
                "{:?}",
                check_auth_direct_ctxs(&w.e, &w.account, &entry, ctxs)
            )
        } else {
            "-".into()
        };
        if r.is_err() {
            std::println!(
                "[G2b amount {amount}] attribution: direct __check_auth (3 contexts) = {a}"
            );
        }
        (r, a)
    };
    let (ok, _) = run(1, 40);
    log_auth_tree(&w.e, "G2b within");
    std::println!("[G2b nested deposit 40, limit 50] {ok:?}");
    assert!(ok.is_ok());
    let (over, a) = run(2, 20);
    std::println!("[G2b nested deposit 20 (cumulative 60 > 50)] {over:?}");
    log_diag_errors(&w.e, "G2b over");
    // spending_limit must apply to the nested token.transfer context.
    assert!(
        std::format!("{over:?}").contains(CONTEXT_INVALID_ACTION),
        "{over:?}"
    );
    assert_eq!(
        a, "Err(Ok(Error(Contract, #3221)))",
        "SpendingLimitExceeded"
    );
    assert_eq!(bal(&w, &t, &vault), 40);
}

// ================================================================== G3 recipient_guard

#[test]
fn g3_recipient_guard_enforced_on_guarded_transfer() {
    let w = world();
    let t = token(&w, 1_000);
    let rgp = w.e.register(RecipientGuardPolicy, ());
    let allowed = w.e.register(Admin, ());
    let other = w.e.register(Admin, ());
    let params = RecipientGuardAccountParams {
        recipients: soroban_sdk::vec![&w.e, MuxedAddress::from(allowed.clone())],
    };
    let (k, rg, rt) = delegate_rules(&w, &t, 0x53, map![&w.e, (rgp, params.into_val(&w.e))]);

    let (_, ok) = guarded_transfer(&w, &t, &k, [rg, rt], 1, &allowed, 10);
    std::println!("[G3 listed recipient] {ok:?}");
    assert!(ok.is_ok());
    let (e2, bad) = guarded_transfer(&w, &t, &k, [rg, rt], 2, &other, 10);
    std::println!("[G3 unlisted recipient] {bad:?}");
    let a = attribute(&w, &t, &e2, &other, 10, "G3 unlisted");
    assert!(
        std::format!("{bad:?}").contains(CONTEXT_INVALID_ACTION),
        "{bad:?}"
    );
    assert_eq!(a, "Err(Ok(Error(Contract, #3245)))", "RecipientNotAllowed");
    assert_eq!(bal(&w, &t, &other), 0);
    assert_eq!(bal(&w, &t, &allowed), 10);
}

// ================================================================== G7 signer sets

fn act_args(w: &W) -> Vec<Val> {
    soroban_sdk::vec![&w.e, w.account.into_val(&w.e), 100i128.into_val(&w.e)]
}

fn act_entry(
    w: &W,
    target: &Address,
    rule: u32,
    keys: &[&Ed25519Key],
    nonce: i64,
) -> SorobanAuthorizationEntry {
    let exp = guard::Executable::Wasm(w.h1.clone());
    let child = invocation(
        target,
        "act",
        std::vec![sv(&w.e, w.account.clone()), sv(&w.e, 100i128)],
    );
    signed_entry(
        &w.e,
        &w.account,
        &[rule, rule],
        keys,
        nonce,
        ginv(w, target, &exp, "act", &act_args(w), std::vec![child]),
    )
}

fn act_ctxs(w: &W, target: &Address) -> Vec<Context> {
    let exp = guard::Executable::Wasm(w.h1.clone());
    soroban_sdk::vec![
        &w.e,
        guard_ctx(w, target, &exp, "act", &act_args(w)),
        ctx(&w.e, target, "act", act_args(w))
    ]
}

#[test]
fn g7a_account_level_signer_sets_on_unmodified_account() {
    let w = world();
    let target = w.e.register(wasm::TARGET_V1, ());
    let th = w.e.register(SimpleThresholdPolicy, ());
    let k1 = ed25519_key(&w.e, &w.verifier, 0x61);
    let k2 = ed25519_key(&w.e, &w.verifier, 0x62);
    let k3 = ed25519_key(&w.e, &w.verifier, 0x63);
    let outsider = ed25519_key(&w.e, &w.verifier, 0x69);
    let rule = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::Default,
        std::vec![k1.signer.clone(), k2.signer.clone(), k3.signer.clone()],
        map![
            &w.e,
            (
                th,
                SimpleThresholdAccountParams { threshold: 2 }.into_val(&w.e)
            )
        ],
    );
    let exp = guard::Executable::Wasm(w.h1.clone());

    let cases: [(&str, std::vec::Vec<&Ed25519Key>, bool, u32); 5] = [
        // (label, keys, expect_ok, account's error when rejected)
        ("2-of-3 correct", std::vec![&k1, &k2], true, 0),
        // OZ simple_threshold: ThresholdNotMet
        ("empty signer set", std::vec![], false, 3202),
        ("1-of-3 (insufficient)", std::vec![&k1], false, 3202),
        // OZ smart_account: a signature from a key that is not on the rule
        (
            "1 rule signer + outsider",
            std::vec![&k1, &outsider],
            false,
            3016,
        ),
        ("outsider only", std::vec![&outsider], false, 3016),
    ];
    for (i, (label, keys, expect_ok, want)) in cases.into_iter().enumerate() {
        let entry = act_entry(&w, &target, rule, &keys, 10 + i as i64);
        w.e.set_auths(std::slice::from_ref(&entry));
        let r = gcall(&w, &target, &exp, "act", &act_args(&w));
        let direct = check_auth_direct_ctxs(&w.e, &w.account, &entry, act_ctxs(&w, &target));
        std::println!("[G7a {label}] result={r:?} | direct __check_auth = {direct:?}");
        log_diag_errors(&w.e, &std::format!("G7a {label}"));
        assert_eq!(r.is_ok(), expect_ok, "{label}");
        if !expect_ok {
            // Rejected by the account (its __check_auth), not by the guard.
            assert_eq!(
                direct,
                Err(Ok(soroban_sdk::Error::from_contract_error(want))),
                "{label}: account must reject"
            );
            assert!(
                std::format!("{r:?}").contains(CONTEXT_INVALID_ACTION),
                "{r:?}"
            );
            assert!(!matches!(&r, Err(Ok(e)) if *e == MISMATCH || *e == GUARD_IN_ARGS));
        }
    }
    assert_eq!(
        target::Client::new(&w.e, &target).last(),
        1,
        "only the 2-of-3 case ran"
    );
}

#[test]
fn g7b_policy_accepting_empty_signers_is_not_overridden_by_guard() {
    // Documenting test: OZ permits a rule with policies and no signers. If such
    // a policy approves, a guarded call with ZERO signatures succeeds. The guard
    // cannot and does not add a signer requirement (§16.1).
    let w = world();
    let target = w.e.register(wasm::TARGET_V1, ());
    let open = w.e.register(OpenPolicy, ());
    let rule = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::Default,
        std::vec![],
        map![&w.e, (open, ().into_val(&w.e))],
    );
    let entry = act_entry(&w, &target, rule, &[], 1);
    w.e.set_auths(&[entry]);
    let exp = guard::Executable::Wasm(w.h1.clone());
    let r = gcall(&w, &target, &exp, "act", &act_args(&w));
    std::println!("[G7b zero signers, open policy] {r:?}");
    assert!(
        r.is_ok(),
        "expected to succeed: limitation recorded, not a guard guarantee"
    );
}

#[test]
fn g7c_guard_level_requires_the_named_accounts_authorization() {
    let w = world();
    let target = w.e.register(wasm::TARGET_V1, ());
    let k = ed25519_key(&w.e, &w.verifier, 0x71);
    let rule = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::Default,
        std::vec![k.signer.clone()],
        map![&w.e],
    );
    let exp = guard::Executable::Wasm(w.h1.clone());

    // (i) No authorization entry at all.
    w.e.set_auths(&[]);
    let r = gcall(&w, &target, &exp, "act", &act_args(&w));
    std::println!("[G7c no entry] {r:?}");
    log_diag_errors(&w.e, "G7c no entry");
    assert_rejected_with(&w.e, &std::format!("{r:?}"), AUTH_FAILED);

    // (ii) A valid entry for a DIFFERENT account B, whose root names account A.
    let other = w.e.register(OzAccount, ());
    let kb = ed25519_key(&w.e, &w.verifier, 0x72);
    let rb = add_rule(
        &w.e,
        &other,
        ContextRuleType::Default,
        std::vec![kb.signer.clone()],
        map![&w.e],
    );
    let child = invocation(
        &target,
        "act",
        std::vec![sv(&w.e, w.account.clone()), sv(&w.e, 100i128)],
    );
    let inv = ginv(&w, &target, &exp, "act", &act_args(&w), std::vec![child]);
    let entry_b = signed_entry(&w.e, &other, &[rb, rb], &[&kb], 1, inv);
    w.e.set_auths(&[entry_b]);
    let r2 = gcall(&w, &target, &exp, "act", &act_args(&w));
    std::println!("[G7c entry for another account] {r2:?}");
    log_diag_errors(&w.e, "G7c other account");
    assert_rejected_with(&w.e, &std::format!("{r2:?}"), AUTH_FAILED);
    assert_eq!(target::Client::new(&w.e, &target).last(), 0);
    let _ = rule;
}

// ================================================================== G8 CAP-85

struct Cap85 {
    owner: Address,
    tag: String,
    child: Address,
    rule: u32,
    key: Ed25519Key,
}

fn cap85(w: &W, initial: &BytesN<32>) -> Cap85 {
    let owner = w.e.register(wasm::COMPAT, ());
    let tag = String::from_str(&w.e, "fleet");
    let c = compat::Client::new(&w.e, &owner);
    c.publish(&tag, initial);
    let child = c.deploy_ref(&tag, &BytesN::from_array(&w.e, &[8; 32]));
    let key = ed25519_key(&w.e, &w.verifier, 0x81);
    let rule = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::Default,
        std::vec![key.signer.clone()],
        map![&w.e],
    );
    std::println!(
        "[G8 setup] ref owner={owner:?} child={child:?} executable={:?}",
        child.executable()
    );
    Cap85 {
        owner,
        tag,
        child,
        rule,
        key,
    }
}

#[test]
fn g8_cap85_unchanged_reference_succeeds() {
    let w = world();
    let c = cap85(&w, &w.h1);
    w.e.set_auths(&[act_entry(&w, &c.child, c.rule, &[&c.key], 1)]);
    let r = gcall(
        &w,
        &c.child,
        &guard::Executable::Wasm(w.h1.clone()),
        "act",
        &act_args(&w),
    );
    std::println!("[G8 unchanged ref] {r:?}");
    assert_eq!(u32::try_from_val(&w.e, &r.unwrap().unwrap()).unwrap(), 1);
}

#[test]
fn g8_cap85_repointed_in_earlier_tx_rejected() {
    let w = world();
    let c = cap85(&w, &w.h1);
    let entry = act_entry(&w, &c.child, c.rule, &[&c.key], 1);
    compat::Client::new(&w.e, &c.owner).publish(&c.tag, &w.h2); // fleet-wide update; child untouched
    std::println!(
        "[G8 earlier tx] child executable now {:?}",
        c.child.executable()
    );
    w.e.set_auths(&[entry]);
    let r = gcall(
        &w,
        &c.child,
        &guard::Executable::Wasm(w.h1.clone()),
        "act",
        &act_args(&w),
    );
    std::println!("[G8 earlier tx] {r:?}");
    assert_eq!(r.err(), Some(Ok(MISMATCH)));
    assert_eq!(target::Client::new(&w.e, &c.child).last(), 0);
}

fn repoint_then_call(w: &W, c: &Cap85, to: &BytesN<32>) -> CallResult {
    let rp = w.e.register(Repointer, ());
    RepointerClient::new(&w.e, &rp).try_repoint_then_call(
        &c.owner,
        &c.tag,
        to,
        &w.guard,
        &w.account,
        &c.child,
        &Executable::Wasm(w.h1.clone()),
        &Symbol::new(&w.e, "act"),
        &act_args(w),
    )
}

#[test]
fn g8_cap85_repointed_earlier_in_same_tx_rejected() {
    let w = world();
    let c = cap85(&w, &w.h1);
    w.e.set_auths(&[act_entry(&w, &c.child, c.rule, &[&c.key], 1)]);
    let r = repoint_then_call(&w, &c, &w.h2);
    std::println!("[G8 same tx → H2] {r:?}");
    log_diag_errors(&w.e, "G8 same tx");
    assert_eq!(r.err(), Some(Ok(MISMATCH)));
    assert_eq!(target::Client::new(&w.e, &c.child).last(), 0);
}

#[test]
fn g8_cap85_repointed_back_to_h_in_same_tx_runs_h() {
    let w = world();
    let c = cap85(&w, &w.h2); // currently H2
    w.e.set_auths(&[act_entry(&w, &c.child, c.rule, &[&c.key], 1)]);
    let r = repoint_then_call(&w, &c, &w.h1);
    std::println!(
        "[G8 same tx → H] {r:?} last={}",
        target::Client::new(&w.e, &c.child).last()
    );
    assert_eq!(
        u32::try_from_val(&w.e, &r.unwrap().unwrap()).unwrap(),
        1,
        "H code (act → 1) ran"
    );
}

// ================================================================== G9 guard authority

fn third_party(w: &W, seed: u8) -> (Ed25519Key, u32) {
    let k = ed25519_key(&w.e, &w.verifier, seed);
    let r = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::Default,
        std::vec![k.signer.clone()],
        map![&w.e],
    );
    (k, r)
}

#[test]
fn g9b_guard_address_nested_in_vec_argument_is_not_detected() {
    // Expected to SUCCEED: documents the confused-deputy limit (§16.4).
    let w = world();
    let h_dep = w.e.deployer().upload_contract_wasm(wasm::DEPUTY);
    let dep = w.e.register(wasm::DEPUTY, ());
    let (k, r) = third_party(&w, 0x91);
    let list: Vec<Address> = soroban_sdk::vec![&w.e, w.guard.clone()];
    let args = soroban_sdk::vec![&w.e, list.into_val(&w.e)];
    let exp = guard::Executable::Wasm(h_dep);
    // The account's tree has only the guard node: deputy.poke needs no account auth.
    let entry = signed_entry(
        &w.e,
        &w.account,
        &[r],
        &[&k],
        1,
        ginv(&w, &dep, &exp, "poke", &args, std::vec![]),
    );
    w.e.set_auths(&[entry]);
    let res = gcall(&w, &dep, &exp, "poke", &args);
    std::println!("[G9b guard nested in Vec arg; require_auth(guard) inside target] {res:?}");
    assert!(
        res.is_ok(),
        "expected: require_auth(guard) is satisfied because the guard is the direct invoker"
    );
}

#[test]
fn g9c_contract_storing_guard_as_admin_is_administrable_by_anyone() {
    // Expected to SUCCEED: documents the confused-deputy limit (§16.4).
    let w = world();
    let h_dep = w.e.deployer().upload_contract_wasm(wasm::DEPUTY);
    let dep = w.e.register(wasm::DEPUTY, ());
    deputy::Client::new(&w.e, &dep).init(&w.guard); // someone set the guard as admin
    let (k, r) = third_party(&w, 0x92); // an unrelated account
    let args: Vec<Val> = soroban_sdk::vec![&w.e];
    let exp = guard::Executable::Wasm(h_dep);
    let entry = signed_entry(
        &w.e,
        &w.account,
        &[r],
        &[&k],
        1,
        ginv(&w, &dep, &exp, "admin_action", &args, std::vec![]),
    );
    w.e.set_auths(&[entry]);
    let res = gcall(&w, &dep, &exp, "admin_action", &args);
    std::println!(
        "[G9c admin = guard; third party calls admin_action] {res:?} flag={}",
        deputy::Client::new(&w.e, &dep).flag()
    );
    assert!(res.is_ok());
    assert_eq!(deputy::Client::new(&w.e, &dep).flag(), 1);
}

#[test]
fn g9d_assets_sent_to_guard_cannot_be_moved_via_top_level_from() {
    let w = world();
    let t = token(&w, 1_000);
    // Unrelated transfer sends 50 to the guard address (no guard involvement).
    let admin2 = w.e.register(Admin, ());
    let _ = admin2;
    w.e.set_auths(&[]);
    // Move 50 from the account to the guard with a properly signed direct entry.
    let (owner, r_owner) = third_party(&w, 0x93);
    let send = invocation(
        &t.token,
        "transfer",
        std::vec![
            sv(&w.e, w.account.clone()),
            sv(&w.e, w.guard.clone()),
            sv(&w.e, 50i128)
        ],
    );
    w.e.set_auths(&[signed_entry(
        &w.e,
        &w.account,
        &[r_owner],
        &[&owner],
        1,
        send,
    )]);
    TokenClient::new(&w.e, &t.token).transfer(&w.account, &w.guard, &50);
    assert_eq!(bal(&w, &t, &w.guard), 50);

    // A third party tries a guarded token.transfer(from = guard, to = attacker).
    let attacker = w.e.register(Admin, ());
    let sac = guard::Executable::StellarAsset;
    let args = soroban_sdk::vec![
        &w.e,
        w.guard.into_val(&w.e),
        attacker.into_val(&w.e),
        50i128.into_val(&w.e)
    ];
    let entry = signed_entry(
        &w.e,
        &w.account,
        &[r_owner],
        &[&owner],
        2,
        ginv(&w, &t.token, &sac, "transfer", &args, std::vec![]),
    );
    w.e.set_auths(&[entry]);
    let r = gcall(&w, &t.token, &sac, "transfer", &args);
    std::println!("[G9d transfer(from = guard) via guard] {r:?}");
    assert_eq!(r.err(), Some(Ok(GUARD_IN_ARGS)));
    assert_eq!(bal(&w, &t, &w.guard), 50);
}

#[test]
fn g9d2_guard_authority_does_not_extend_past_its_direct_callee() {
    // Deputy stores the guard as admin and calls token.transfer(from = admin).
    // The token's require_auth(guard) is NOT satisfied: the guard is not the
    // token's direct invoker (the deputy is), and the guard has no __check_auth.
    let w = world();
    let t = token(&w, 1_000);
    let (owner, r_owner) = third_party(&w, 0x94);
    let send = invocation(
        &t.token,
        "transfer",
        std::vec![
            sv(&w.e, w.account.clone()),
            sv(&w.e, w.guard.clone()),
            sv(&w.e, 50i128)
        ],
    );
    w.e.set_auths(&[signed_entry(
        &w.e,
        &w.account,
        &[r_owner],
        &[&owner],
        1,
        send,
    )]);
    TokenClient::new(&w.e, &t.token).transfer(&w.account, &w.guard, &50);

    let h_dep = w.e.deployer().upload_contract_wasm(wasm::DEPUTY);
    let dep = w.e.register(wasm::DEPUTY, ());
    deputy::Client::new(&w.e, &dep).init(&w.guard);
    let attacker = w.e.register(Admin, ());
    let args = soroban_sdk::vec![
        &w.e,
        t.token.into_val(&w.e),
        attacker.into_val(&w.e),
        50i128.into_val(&w.e)
    ];
    let exp = guard::Executable::Wasm(h_dep);
    let entry = signed_entry(
        &w.e,
        &w.account,
        &[r_owner],
        &[&owner],
        2,
        ginv(&w, &dep, &exp, "sweep", &args, std::vec![]),
    );
    w.e.set_auths(&[entry]);
    let r = gcall(&w, &dep, &exp, "sweep", &args);
    std::println!("[G9d2 deputy.sweep(token, attacker) with admin = guard] {r:?}");
    log_diag_errors(&w.e, "G9d2");
    // deputy.sweep needs the guard's authorization, which no entry gives.
    // Checked before the balance reads below, which replace the diagnostics.
    assert_rejected_with(&w.e, &std::format!("{r:?}"), AUTH_FAILED);
    std::println!(
        "[G9d2] guard balance={} attacker balance={}",
        bal(&w, &t, &w.guard),
        bal(&w, &t, &attacker)
    );
    assert_eq!(bal(&w, &t, &w.guard), 50, "tokens at the guard stay stuck");
}
