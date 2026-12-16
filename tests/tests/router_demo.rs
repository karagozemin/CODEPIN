//! Demo scenario (immediate operation): a swap with min_out, signed while the
//! router runs v1, submitted after the router was replaced by malicious v2.
//! Stock signature: the input is taken, nothing is paid. Guarded signature:
//! rejected before the router runs. Real signatures, no mock_all_auths.
use codepin_tests::{
    fixtures::{Admin, OzAccount},
    harness::*,
    wasm,
};
use soroban_sdk::{
    map,
    token::{StellarAssetClient, TokenClient},
    xdr::{SorobanAuthorizationEntry, SorobanAuthorizedInvocation},
    Address, BytesN, Env, IntoVal, Symbol, Val, Vec,
};
use stellar_accounts::smart_account::ContextRuleType;

mod guard {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/codepin_guard.wasm");
}
mod router {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_router_v1.wasm");
}

const MISMATCH: soroban_sdk::Error = soroban_sdk::Error::from_contract_error(1);
const IN: i128 = 100;
const MIN_OUT: i128 = 190;

struct W {
    e: Env,
    account: Address,
    key: Ed25519Key,
    rule: u32,
    guard: Address,
    router: Address,
    t_in: Address,
    t_out: Address,
    r1: BytesN<32>,
    r2: BytesN<32>,
}

fn world() -> W {
    let e = Env::default();
    let r1 = e.deployer().upload_contract_wasm(wasm::ROUTER_V1);
    let r2 = e.deployer().upload_contract_wasm(wasm::ROUTER_V2);
    let guard = e.register(wasm::GUARD, ());
    let router = e.register(wasm::ROUTER_V1, ());
    let account = e.register(OzAccount, ());
    let verifier = register_verifier(&e);
    let key = ed25519_key(&e, &verifier, 0xA1);
    let rule = add_rule(
        &e,
        &account,
        ContextRuleType::Default,
        std::vec![key.signer.clone()],
        map![&e],
    );
    let admin = e.register(Admin, ());
    let t_in = e
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let t_out = e
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    e.as_contract(&admin, || {
        StellarAssetClient::new(&e, &t_in).mint(&account, &1_000);
        StellarAssetClient::new(&e, &t_out).mint(&router, &10_000);
    });
    std::println!(
        "[demo setup] router={router:?} R1={} R2={} guard={guard:?}",
        hex32(&r1),
        hex32(&r2)
    );
    W {
        e,
        account,
        key,
        rule,
        guard,
        router,
        t_in,
        t_out,
        r1,
        r2,
    }
}

fn swap_args(w: &W) -> Vec<Val> {
    soroban_sdk::vec![
        &w.e,
        w.account.into_val(&w.e),
        w.t_in.into_val(&w.e),
        w.t_out.into_val(&w.e),
        IN.into_val(&w.e),
        MIN_OUT.into_val(&w.e)
    ]
}

fn swap_node(w: &W) -> SorobanAuthorizedInvocation {
    let pull = invocation(
        &w.t_in,
        "transfer",
        std::vec![
            to_scval(&w.e, w.account.clone()),
            to_scval(&w.e, w.router.clone()),
            to_scval(&w.e, IN)
        ],
    );
    invocation_with(
        &w.router,
        "swap",
        std::vec![
            to_scval(&w.e, w.account.clone()),
            to_scval(&w.e, w.t_in.clone()),
            to_scval(&w.e, w.t_out.clone()),
            to_scval(&w.e, IN),
            to_scval(&w.e, MIN_OUT),
        ],
        std::vec![pull],
    )
}

fn stock_entry(w: &W) -> SorobanAuthorizationEntry {
    signed_entry(
        &w.e,
        &w.account,
        &[w.rule, w.rule],
        &[&w.key],
        1,
        swap_node(w),
    )
}

fn guarded_entry(w: &W) -> SorobanAuthorizationEntry {
    let inv = invocation_with(
        &w.guard,
        "call",
        std::vec![
            to_scval(&w.e, w.account.clone()),
            to_scval(&w.e, w.router.clone()),
            to_scval(&w.e, guard::Executable::Wasm(w.r1.clone())),
            to_scval(&w.e, Symbol::new(&w.e, "swap")),
            to_scval(&w.e, swap_args(w)),
        ],
        std::vec![swap_node(w)],
    );
    signed_entry(
        &w.e,
        &w.account,
        &[w.rule, w.rule, w.rule],
        &[&w.key],
        1,
        inv,
    )
}

fn balances(w: &W) -> (i128, i128) {
    (
        TokenClient::new(&w.e, &w.t_in).balance(&w.account),
        TokenClient::new(&w.e, &w.t_out).balance(&w.account),
    )
}

fn stock_swap(w: &W) -> Result<i128, std::string::String> {
    router::Client::new(&w.e, &w.router)
        .try_swap(&w.account, &w.t_in, &w.t_out, &IN, &MIN_OUT)
        .map(|r| r.unwrap())
        .map_err(|e| std::format!("{e:?}"))
}

fn guarded_swap(w: &W) -> Result<Val, std::string::String> {
    guard::Client::new(&w.e, &w.guard)
        .try_call(
            &w.account,
            &w.router,
            &guard::Executable::Wasm(w.r1.clone()),
            &Symbol::new(&w.e, "swap"),
            &swap_args(w),
        )
        .map(|r| r.unwrap())
        .map_err(|e| std::format!("{e:?}"))
}

#[test]
fn demo_control_v1_stock_and_guarded_both_swap() {
    let w = world();
    w.e.set_auths(&[stock_entry(&w)]);
    let r = stock_swap(&w);
    std::println!(
        "[demo control stock v1] {r:?} balances(in,out)={:?}",
        balances(&w)
    );
    assert_eq!(r, Ok(200));
    assert_eq!(balances(&w), (900, 200));

    let w = world();
    w.e.set_auths(&[guarded_entry(&w)]);
    let r = guarded_swap(&w);
    log_auth_tree(&w.e, "demo control guarded v1");
    log_cost(&w.e, "demo control guarded v1");
    std::println!(
        "[demo control guarded v1] {r:?} balances(in,out)={:?}",
        balances(&w)
    );
    assert!(r.is_ok());
    assert_eq!(balances(&w), (900, 200));
}

#[test]
fn demo_control_v1_enforces_min_out() {
    let w = world();
    let mut big = swap_args(&w);
    big.set(4, 201i128.into_val(&w.e));
    let pull = invocation(
        &w.t_in,
        "transfer",
        std::vec![
            to_scval(&w.e, w.account.clone()),
            to_scval(&w.e, w.router.clone()),
            to_scval(&w.e, IN)
        ],
    );
    let node = invocation_with(
        &w.router,
        "swap",
        std::vec![
            to_scval(&w.e, w.account.clone()),
            to_scval(&w.e, w.t_in.clone()),
            to_scval(&w.e, w.t_out.clone()),
            to_scval(&w.e, IN),
            to_scval(&w.e, 201i128)
        ],
        std::vec![pull],
    );
    w.e.set_auths(&[signed_entry(
        &w.e,
        &w.account,
        &[w.rule, w.rule],
        &[&w.key],
        1,
        node,
    )]);
    let r = router::Client::new(&w.e, &w.router).try_swap(&w.account, &w.t_in, &w.t_out, &IN, &201);
    std::println!("[demo control min_out 201 > 200] {r:?}");
    // fx-router RouterError::SlippageExceeded
    assert_eq!(std::format!("{r:?}"), "Err(Ok(Error(Contract, #1)))");
    assert_eq!(balances(&w), (1_000, 0));
}

#[test]
fn demo_stock_signature_loses_input_after_malicious_upgrade() {
    let w = world();
    let entry = stock_entry(&w); // signed while the router runs v1
    router::Client::new(&w.e, &w.router).upgrade(&w.r2);
    w.e.set_auths(&[entry]);
    let r = stock_swap(&w);
    log_auth_tree(&w.e, "demo stock v2");
    std::println!(
        "[demo STOCK after upgrade to v2] {r:?} balances(in,out)={:?}",
        balances(&w)
    );
    assert_eq!(r, Ok(0));
    assert_eq!(
        balances(&w),
        (900, 0),
        "input taken, nothing paid, min_out ignored"
    );
}

#[test]
fn demo_guarded_signature_fails_after_malicious_upgrade() {
    let w = world();
    let entry = guarded_entry(&w); // signed while the router runs v1, pinned to R1
    router::Client::new(&w.e, &w.router).upgrade(&w.r2);
    w.e.set_auths(&[entry]);
    let r = guard::Client::new(&w.e, &w.guard).try_call(
        &w.account,
        &w.router,
        &guard::Executable::Wasm(w.r1.clone()),
        &Symbol::new(&w.e, "swap"),
        &swap_args(&w),
    );
    std::println!(
        "[demo GUARDED after upgrade to v2] {r:?} balances(in,out)={:?}",
        balances(&w)
    );
    assert_eq!(r.err(), Some(Ok(MISMATCH)));
    assert_eq!(balances(&w), (1_000, 0), "no tokens moved");
}
