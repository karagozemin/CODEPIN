//! Architecture D (pin policy): D1–D8 plus one standing-permission flow, local host.
//! Account: the verbatim OZ example account at 1f88887 (Wasm, stock
//! `ExecutionEntryPoint::execute`). Pin: contracts/codepin-pin, installed on a
//! CallContract(<account>) rule. Real Ed25519 signatures, explicit auth trees,
//! no mock_all_auths. Failures are attributed by calling the account's
//! `__check_auth` directly with the same signed entry (§8.1).
use codepin_tests::{
    fixtures::{
        Admin, MutatorPolicy, OpenPolicy, RecipientGuardPolicy, ResetThenExecute,
        ResetThenExecuteClient, SimpleThresholdPolicy, SpendingLimitPolicy,
    },
    harness::*,
    wasm,
};
use soroban_sdk::{
    auth::Context,
    map,
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::{SorobanAuthorizationEntry, SorobanAuthorizedInvocation},
    Address, BytesN, Env, Executable, IntoVal, Map, MuxedAddress, String, Symbol, Val, Vec,
};
use stellar_accounts::{
    policies::{
        recipient_guard::RecipientGuardAccountParams,
        simple_threshold::SimpleThresholdAccountParams, spending_limit::SpendingLimitAccountParams,
    },
    smart_account::ContextRuleType,
};

mod pin {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/codepin_pin.wasm");
}
mod target {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_target_v1.wasm");
}
mod vm {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_masquerade.wasm");
}
mod router {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_router_v1.wasm");
}

// codepin-pin error codes
const NOT_EXECUTE: u32 = 4102;
const TARGET_NOT_ALLOWED: u32 = 4104;
const FN_NOT_ALLOWED: u32 = 4105;
const EXEC_NOT_ALLOWED: u32 = 4106;
const NO_SIGNERS: u32 = 4107;
const NOT_ALL_SIGNERS: u32 = 4108;

type R = Result<Val, std::string::String>;

struct W {
    e: Env,
    account: Address,
    verifier: Address,
    owner: Ed25519Key,
    k: std::vec::Vec<Ed25519Key>,
    outsider: Ed25519Key,
    pin: Address,
    target: Address,
    h1: BytesN<32>,
    h2: BytesN<32>,
    hm: BytesN<32>,
    router: Address,
    r1: BytesN<32>,
    r2: BytesN<32>,
    t_in: Address,
    t_out: Address,
}

const OWNER_RULE: u32 = 0;

fn world() -> W {
    let e = Env::default();
    let h1 = e.deployer().upload_contract_wasm(wasm::TARGET_V1);
    let h2 = e.deployer().upload_contract_wasm(wasm::TARGET_V2);
    let hm = e.deployer().upload_contract_wasm(wasm::MASQUERADE);
    let r1 = e.deployer().upload_contract_wasm(wasm::ROUTER_V1);
    let r2 = e.deployer().upload_contract_wasm(wasm::ROUTER_V2);
    let h_pin = e.deployer().upload_contract_wasm(wasm::PIN);
    let h_acct = e.deployer().upload_contract_wasm(wasm::OZ_ACCOUNT);
    let verifier = register_verifier(&e);
    let owner = ed25519_key(&e, &verifier, 0x51);
    let account = e.register(
        wasm::OZ_ACCOUNT,
        (
            String::from_str(&e, "owner"),
            vec![&e, owner.signer.clone()],
            Map::<Address, Val>::new(&e),
        ),
    );
    let pin = e.register(wasm::PIN, ());
    let target = e.register(wasm::TARGET_V1, ());
    let router = e.register(wasm::ROUTER_V1, ());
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
    let k = (0x61u8..=0x64)
        .map(|s| ed25519_key(&e, &verifier, s))
        .collect();
    let outsider = ed25519_key(&e, &verifier, 0x7f);
    std::println!(
        "[D setup] account={account:?} (H_acct={}) pin={pin:?} (H_pin={}) target={target:?} H1={} H2={} H_m={} router={router:?} R1={} R2={} t_in={t_in:?}",
        hex32(&h_acct), hex32(&h_pin), hex32(&h1), hex32(&h2), hex32(&hm), hex32(&r1), hex32(&r2)
    );
    W {
        e,
        account,
        verifier,
        owner,
        k,
        outsider,
        pin,
        target,
        h1,
        h2,
        hm,
        router,
        r1,
        r2,
        t_in,
        t_out,
    }
}

// ------------------------------------------------------------------ helpers

fn pcfg(w: &W, entries: &[(&Address, &[&BytesN<32>], &[&str])]) -> Val {
    let e = &w.e;
    let mut m: Map<Address, pin::PinTarget> = Map::new(e);
    for (a, hs, fs) in entries {
        let mut ex = Vec::new(e);
        for h in hs.iter() {
            ex.push_back((*h).clone());
        }
        let mut fns = Vec::new(e);
        for f in fs.iter() {
            fns.push_back(Symbol::new(e, f));
        }
        m.set(
            (*a).clone(),
            pin::PinTarget {
                executables: ex,
                fns,
            },
        );
    }
    m.into_val(e)
}

fn pin_policy(w: &W, cfg: Val) -> Map<Address, Val> {
    map![&w.e, (w.pin.clone(), cfg)]
}

fn self_rule(w: &W, keys: &[&Ed25519Key], policies: Map<Address, Val>) -> u32 {
    let signers = keys.iter().map(|k| k.signer.clone()).collect();
    add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(w.account.clone()),
        signers,
        policies,
    )
}

fn tok_rule(w: &W, keys: &[&Ed25519Key], limit: Option<i128>) -> u32 {
    let policies = match limit {
        Some(l) => {
            let sl = w.e.register(SpendingLimitPolicy, ());
            map![
                &w.e,
                (
                    sl,
                    SpendingLimitAccountParams {
                        spending_limit: l,
                        period_ledgers: 17_280
                    }
                    .into_val(&w.e)
                )
            ]
        }
        None => map![&w.e],
    };
    let signers = keys.iter().map(|k| k.signer.clone()).collect();
    add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(w.t_in.clone()),
        signers,
        policies,
    )
}

fn inv_of(
    w: &W,
    contract: &Address,
    f: &str,
    args: &Vec<Val>,
    subs: std::vec::Vec<SorobanAuthorizedInvocation>,
) -> SorobanAuthorizedInvocation {
    let sc = args.iter().map(|v| to_scval(&w.e, v)).collect();
    invocation_with(contract, f, sc, subs)
}

fn exec_args(w: &W, target: &Address, f: &str, args: &Vec<Val>) -> Vec<Val> {
    vec![
        &w.e,
        target.into_val(&w.e),
        Symbol::new(&w.e, f).into_val(&w.e),
        args.into_val(&w.e),
    ]
}

fn exec_inv(
    w: &W,
    target: &Address,
    f: &str,
    args: &Vec<Val>,
    subs: std::vec::Vec<SorobanAuthorizedInvocation>,
) -> SorobanAuthorizedInvocation {
    inv_of(
        w,
        &w.account,
        "execute",
        &exec_args(w, target, f, args),
        subs,
    )
}

fn call(w: &W, contract: &Address, f: &str, args: Vec<Val>) -> R {
    match w
        .e
        .try_invoke_contract::<Val, soroban_sdk::Error>(contract, &Symbol::new(&w.e, f), args)
    {
        Ok(Ok(v)) => Ok(v),
        Ok(Err(c)) => Err(std::format!("conversion {c:?}")),
        Err(Ok(err)) => Err(std::format!("{err:?}")),
        Err(Err(ie)) => Err(std::format!("{ie:?}")),
    }
}

fn execute(w: &W, target: &Address, f: &str, args: &Vec<Val>) -> R {
    call(w, &w.account, "execute", exec_args(w, target, f, args))
}

fn act_args(w: &W) -> Vec<Val> {
    vec![&w.e, w.account.into_val(&w.e), 100i128.into_val(&w.e)]
}

fn swap_args(w: &W, amount: i128) -> Vec<Val> {
    vec![
        &w.e,
        w.account.into_val(&w.e),
        w.t_in.into_val(&w.e),
        t_out_of(w).into_val(&w.e),
        amount.into_val(&w.e),
        (2 * amount).into_val(&w.e),
    ]
}

fn t_out_of(w: &W) -> Address {
    w.t_out.clone()
}

fn transfer_node(w: &W, amount: i128) -> SorobanAuthorizedInvocation {
    let args = vec![
        &w.e,
        w.account.into_val(&w.e),
        w.router.into_val(&w.e),
        amount.into_val(&w.e),
    ];
    inv_of(w, &w.t_in, "transfer", &args, std::vec![])
}

fn transfer_ctx(w: &W, amount: i128) -> Context {
    contract_ctx(
        &w.e,
        &w.t_in,
        "transfer",
        vec![
            &w.e,
            w.account.into_val(&w.e),
            w.router.into_val(&w.e),
            amount.into_val(&w.e),
        ],
    )
}

fn exec_ctx(w: &W, target: &Address, f: &str, args: &Vec<Val>) -> Context {
    contract_ctx(&w.e, &w.account, "execute", exec_args(w, target, f, args))
}

fn sign(
    w: &W,
    rules: &[u32],
    keys: &[&Ed25519Key],
    nonce: i64,
    inv: SorobanAuthorizedInvocation,
) -> SorobanAuthorizationEntry {
    signed_entry(&w.e, &w.account, rules, keys, nonce, inv)
}

/// Attributes a failure: the account's own `__check_auth` on the same entry.
fn attr(w: &W, entry: &SorobanAuthorizationEntry, ctxs: Vec<Context>) -> std::string::String {
    std::format!(
        "{:?}",
        check_auth_direct_ctxs(&w.e, &w.account, entry, ctxs)
    )
}

fn code(c: u32) -> std::string::String {
    std::format!("Error(Contract, #{c})")
}

/// Re-runs a failing execute without `try_` and returns the host's panic text
/// (first lines: the HostError and the newest diagnostic events).
fn host_reason(
    w: &W,
    entry: &SorobanAuthorizationEntry,
    target: &Address,
    f: &str,
    args: &Vec<Val>,
) -> std::string::String {
    w.e.set_auths(std::slice::from_ref(entry));
    let prev = std::panic::take_hook();
    std::panic::set_hook(std::boxed::Box::new(|_| {}));
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        w.e.invoke_contract::<Val>(
            &w.account,
            &Symbol::new(&w.e, "execute"),
            exec_args(w, target, f, args),
        );
    }));
    std::panic::set_hook(prev);
    match r {
        Ok(()) => "no panic".into(),
        Err(p) => {
            let msg = p
                .downcast_ref::<std::string::String>()
                .cloned()
                .or_else(|| p.downcast_ref::<&str>().map(|x| x.to_string()))
                .unwrap_or_default();
            msg.lines()
                .filter(|l| !l.trim().is_empty())
                .take(40)
                .collect::<std::vec::Vec<_>>()
                .join(" || ")
        }
    }
}

fn bal(w: &W, t: &Address, who: &Address) -> i128 {
    TokenClient::new(&w.e, t).balance(who)
}

fn dworld() -> W {
    world()
}

// ================================================================== D1

#[test]
fn d1_pin_rejects_every_non_execute_self_call() {
    let w = dworld();
    let e = &w.e;
    let k1 = &w.k[0];
    let attacker = &w.outsider;
    let open = e.register(OpenPolicy, ());
    let self_calls: std::vec::Vec<(&str, Vec<Val>)> = std::vec![
        (
            "add_signer",
            vec![
                e,
                OWNER_RULE.into_val(e),
                attacker.signer.clone().into_val(e)
            ]
        ),
        (
            "batch_add_signer",
            vec![
                e,
                OWNER_RULE.into_val(e),
                vec![e, attacker.signer.clone()].into_val(e)
            ]
        ),
        (
            "remove_signer",
            vec![e, OWNER_RULE.into_val(e), 0u32.into_val(e)]
        ),
        (
            "add_policy",
            vec![e, OWNER_RULE.into_val(e), open.into_val(e), ().into_val(e)]
        ),
        ("remove_policy", vec![e, 1u32.into_val(e), 0u32.into_val(e)]),
        (
            "add_context_rule",
            vec![
                e,
                ContextRuleType::Default.into_val(e),
                String::from_str(e, "x").into_val(e),
                Option::<u32>::None.into_val(e),
                vec![e, attacker.signer.clone()].into_val(e),
                Map::<Address, Val>::new(e).into_val(e),
            ],
        ),
        ("remove_context_rule", vec![e, OWNER_RULE.into_val(e)]),
        (
            "update_context_rule_name",
            vec![
                e,
                OWNER_RULE.into_val(e),
                String::from_str(e, "x").into_val(e)
            ]
        ),
        (
            "update_context_rule_valid_until",
            vec![e, OWNER_RULE.into_val(e), Some(1u32).into_val(e)]
        ),
        ("upgrade", vec![e, w.r2.into_val(e), w.account.into_val(e)]),
    ];

    let rule = self_rule(
        &w,
        &[k1],
        pin_policy(&w, pcfg(&w, &[(&w.target, &[&w.h1], &["act"])])),
    );
    for (i, (f, args)) in self_calls.iter().enumerate() {
        let entry = sign(
            &w,
            &[rule],
            &[k1],
            10 + i as i64,
            inv_of(&w, &w.account, f, args, std::vec![]),
        );
        e.set_auths(std::slice::from_ref(&entry));
        let r = call(&w, &w.account, f, args.clone());
        let a = attr(
            &w,
            &entry,
            vec![e, contract_ctx(e, &w.account, f, args.clone())],
        );
        std::println!("[D1 with pin] {f}: {r:?} | attribution {a}");
        assert!(r.is_err(), "{f} must be rejected");
        assert!(
            a.contains(&code(NOT_EXECUTE)),
            "{f}: rejected by the pin (4102), got {a}"
        );
    }
    assert_eq!(
        w.account.executable(),
        Some(Executable::Wasm(
            e.deployer().upload_contract_wasm(wasm::OZ_ACCOUNT)
        ))
    );

    // Positive control: the same key on the same kind of rule WITHOUT the pin
    // can add an attacker signer to the owner rule (OZ: self-call rules are admin).
    let w = dworld();
    let k1 = &w.k[0];
    let rule = self_rule(&w, &[k1], map![&w.e]);
    let (f, args) = (
        "add_signer",
        vec![
            &w.e,
            OWNER_RULE.into_val(&w.e),
            w.outsider.signer.clone().into_val(&w.e),
        ],
    );
    w.e.set_auths(&[sign(
        &w,
        &[rule],
        &[k1],
        1,
        inv_of(&w, &w.account, f, &args, std::vec![]),
    )]);
    let r = call(&w, &w.account, f, args);
    std::println!("[D1 control, no pin] add_signer(owner rule, attacker): {r:?}");
    assert!(
        r.is_ok(),
        "control: without the pin the self-call rule is an admin rule"
    );
}

// ================================================================== D2

#[test]
fn d2_no_target_rule_direct_calls_fail() {
    let w = dworld();
    let k1 = &w.k[0];
    let rule = self_rule(
        &w,
        &[k1],
        pin_policy(&w, pcfg(&w, &[(&w.target, &[&w.h1], &["act"])])),
    );

    // k1 signs a direct target.act entry (no execute) using the only rule it has.
    let entry = sign(
        &w,
        &[rule],
        &[k1],
        1,
        inv_of(&w, &w.target, "act", &act_args(&w), std::vec![]),
    );
    w.e.set_auths(std::slice::from_ref(&entry));
    let r = call(&w, &w.target, "act", act_args(&w));
    let a = attr(
        &w,
        &entry,
        vec![&w.e, contract_ctx(&w.e, &w.target, "act", act_args(&w))],
    );
    std::println!("[D2 direct act, rule={rule}] {r:?} | attribution {a}");
    assert!(r.is_err());
    // OZ: the context (target.act) is not covered by the named rule
    assert!(a.contains("#3002"), "{a}");
    assert_eq!(target::Client::new(&w.e, &w.target).last(), 0);

    // Same, naming the owner rule id (k1 is not its signer).
    let entry = sign(
        &w,
        &[OWNER_RULE],
        &[k1],
        2,
        inv_of(&w, &w.target, "act", &act_args(&w), std::vec![]),
    );
    w.e.set_auths(std::slice::from_ref(&entry));
    let r = call(&w, &w.target, "act", act_args(&w));
    let a = attr(
        &w,
        &entry,
        vec![&w.e, contract_ctx(&w.e, &w.target, "act", act_args(&w))],
    );
    std::println!("[D2 direct act, owner rule] {r:?} | attribution {a}");
    assert!(r.is_err());
    assert!(a.contains("#3002"), "{a}");

    // Via execute: allowed.
    w.e.set_auths(&[sign(
        &w,
        &[rule],
        &[k1],
        3,
        exec_inv(&w, &w.target, "act", &act_args(&w), std::vec![]),
    )]);
    let r = execute(&w, &w.target, "act", &act_args(&w));
    std::println!("[D2 via execute] {r:?}");
    assert!(r.is_ok());

    // Control: if the owner ALSO gives k1 a CallContract(target) rule, the
    // direct path opens. D2 is a configuration property, not enforced by the pin.
    let tr = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(w.target.clone()),
        std::vec![k1.signer.clone()],
        map![&w.e],
    );
    target::Client::new(&w.e, &w.target).upgrade(&w.h2);
    w.e.set_auths(&[sign(
        &w,
        &[tr],
        &[k1],
        4,
        inv_of(&w, &w.target, "act", &act_args(&w), std::vec![]),
    )]);
    let r = call(&w, &w.target, "act", act_args(&w));
    std::println!("[D2 control: with a target rule, direct call on H2] {r:?}");
    assert!(
        r.is_ok(),
        "documents: a target rule for the key bypasses the pin"
    );
}

// ================================================================== D3

#[test]
fn d3_target_fn_and_stellar_asset_rejections() {
    let w = dworld();
    let k1 = &w.k[0];
    let other_router = w.e.register(wasm::ROUTER_V1, ()); // same code R1, not in the map
    let cfg = pcfg(
        &w,
        &[
            (&w.router, &[&w.r1], &["swap"]),
            (&w.t_in, &[&w.r1], &["transfer"]),
        ],
    );
    let rule = self_rule(&w, &[k1], pin_policy(&w, cfg));
    let pay = vec![
        &w.e,
        w.account.into_val(&w.e),
        w.outsider_addr().into_val(&w.e),
        100i128.into_val(&w.e),
    ];
    let cases: std::vec::Vec<(&str, Address, &str, Vec<Val>, u32)> = std::vec![
        (
            "target not in map",
            other_router.clone(),
            "swap",
            swap_args(&w, 100),
            TARGET_NOT_ALLOWED
        ),
        (
            "fn not allowed (version)",
            w.router.clone(),
            "version",
            vec![&w.e],
            FN_NOT_ALLOWED
        ),
        (
            "fn not allowed (upgrade)",
            w.router.clone(),
            "upgrade",
            vec![&w.e, w.r2.into_val(&w.e)],
            FN_NOT_ALLOWED
        ),
        (
            "StellarAsset listed with transfer",
            w.t_in.clone(),
            "transfer",
            pay.clone(),
            EXEC_NOT_ALLOWED
        ),
        (
            "StellarAsset, other fn",
            w.t_in.clone(),
            "approve",
            pay,
            FN_NOT_ALLOWED
        ),
    ];
    for (i, (label, t, f, args, want)) in cases.into_iter().enumerate() {
        let entry = sign(
            &w,
            &[rule],
            &[k1],
            10 + i as i64,
            exec_inv(&w, &t, f, &args, std::vec![]),
        );
        w.e.set_auths(std::slice::from_ref(&entry));
        let r = execute(&w, &t, f, &args);
        let a = attr(&w, &entry, vec![&w.e, exec_ctx(&w, &t, f, &args)]);
        std::println!("[D3 {label}] {r:?} | attribution {a}");
        assert!(r.is_err(), "{label}");
        assert!(a.contains(&code(want)), "{label}: want {want}, got {a}");
    }
    assert_eq!(bal(&w, &w.t_in, &w.account), 1_000);
    assert_eq!(
        w.router.executable(),
        Some(Executable::Wasm(w.r1.clone())),
        "router not upgraded"
    );

    // Unconfigured SAC (the default): not in the map.
    let w2 = dworld();
    let rule = self_rule(
        &w2,
        &[&w2.k[0]],
        pin_policy(&w2, pcfg(&w2, &[(&w2.router, &[&w2.r1], &["swap"])])),
    );
    let pay = vec![
        &w2.e,
        w2.account.into_val(&w2.e),
        w2.outsider_addr().into_val(&w2.e),
        100i128.into_val(&w2.e),
    ];
    let entry = sign(
        &w2,
        &[rule],
        &[&w2.k[0]],
        1,
        exec_inv(&w2, &w2.t_in, "transfer", &pay, std::vec![]),
    );
    w2.e.set_auths(std::slice::from_ref(&entry));
    let r = execute(&w2, &w2.t_in, "transfer", &pay);
    let a = attr(
        &w2,
        &entry,
        vec![&w2.e, exec_ctx(&w2, &w2.t_in, "transfer", &pay)],
    );
    std::println!("[D3 StellarAsset, default config] {r:?} | attribution {a}");
    assert!(a.contains(&code(TARGET_NOT_ALLOWED)));
    assert_eq!(bal(&w2, &w2.t_in, &w2.account), 1_000);
}

trait OutsiderAddr {
    fn outsider_addr(&self) -> Address;
}
impl OutsiderAddr for W {
    fn outsider_addr(&self) -> Address {
        self.verifier.clone() // any address that is not the account; receives nothing in these tests
    }
}

// ================================================================== D4

#[test]
fn d4_changed_executable_rejected_before_invocation() {
    // (a) router upgraded to malicious R2 before the call.
    let w = dworld();
    let k1 = &w.k[0];
    let rule = self_rule(
        &w,
        &[k1],
        pin_policy(&w, pcfg(&w, &[(&w.router, &[&w.r1], &["swap"])])),
    );
    let tr = tok_rule(&w, &[k1], None);
    router::Client::new(&w.e, &w.router).upgrade(&w.r2);
    let entry = sign(
        &w,
        &[rule, tr],
        &[k1],
        1,
        exec_inv(
            &w,
            &w.router,
            "swap",
            &swap_args(&w, 100),
            std::vec![transfer_node(&w, 100)],
        ),
    );
    w.e.set_auths(std::slice::from_ref(&entry));
    let r = execute(&w, &w.router, "swap", &swap_args(&w, 100));
    let a = attr(
        &w,
        &entry,
        vec![
            &w.e,
            exec_ctx(&w, &w.router, "swap", &swap_args(&w, 100)),
            transfer_ctx(&w, 100),
        ],
    );
    std::println!(
        "[D4a router on R2] {r:?} | attribution {a} | t_in={}",
        bal(&w, &w.t_in, &w.account)
    );
    assert!(a.contains(&code(EXEC_NOT_ALLOWED)));
    assert_eq!(
        bal(&w, &w.t_in, &w.account),
        1_000,
        "v2 never pulled the input"
    );

    // (b) masquerade: V_m (H_m) configured as H1; V_m would reset itself to H1 inside act.
    let w = dworld();
    let k1 = &w.k[0];
    let v = w.e.register(wasm::MASQUERADE, ());
    vm::Client::new(&w.e, &v).set_pin(&w.h1);
    let rule = self_rule(
        &w,
        &[k1],
        pin_policy(&w, pcfg(&w, &[(&v, &[&w.h1], &["act"])])),
    );
    let entry = sign(
        &w,
        &[rule],
        &[k1],
        1,
        exec_inv(&w, &v, "act", &act_args(&w), std::vec![]),
    );
    w.e.set_auths(std::slice::from_ref(&entry));
    let r = execute(&w, &v, "act", &act_args(&w));
    let a = attr(
        &w,
        &entry,
        vec![&w.e, exec_ctx(&w, &v, "act", &act_args(&w))],
    );
    std::println!(
        "[D4b masquerade] {r:?} | attribution {a} | last={} exec={:?}",
        vm::Client::new(&w.e, &v).last(),
        v.executable()
    );
    assert!(a.contains(&code(EXEC_NOT_ALLOWED)));
    assert_eq!(vm::Client::new(&w.e, &v).last(), 0, "V_m's act never ran");
    assert_eq!(
        v.executable(),
        Some(Executable::Wasm(w.hm.clone())),
        "V_m never reset itself"
    );

    // (c) control: V_m reset to H1 in an EARLIER, separate transaction. The pin
    // passes and H1's code really runs (configuration-bound: it checks what is there now).
    let w = dworld();
    let k1 = &w.k[0];
    let v = w.e.register(wasm::MASQUERADE, ());
    let rule = self_rule(
        &w,
        &[k1],
        pin_policy(&w, pcfg(&w, &[(&v, &[&w.h1], &["act"])])),
    );
    vm::Client::new(&w.e, &v).upgrade(&w.h1);
    w.e.set_auths(&[sign(
        &w,
        &[rule],
        &[k1],
        1,
        exec_inv(&w, &v, "act", &act_args(&w), std::vec![]),
    )]);
    let r = execute(&w, &v, "act", &act_args(&w));
    std::println!(
        "[D4c reset in earlier tx] {r:?} last={}",
        target::Client::new(&w.e, &v).last()
    );
    assert!(r.is_ok());
    assert_eq!(target::Client::new(&w.e, &v).last(), 1, "H1's act ran");

    // (d) same transaction, earlier frame: bundler resets V_m to H1, then calls execute.
    let w = dworld();
    let k1 = &w.k[0];
    let v = w.e.register(wasm::MASQUERADE, ());
    let rule = self_rule(
        &w,
        &[k1],
        pin_policy(&w, pcfg(&w, &[(&v, &[&w.h1], &["act"])])),
    );
    let b = w.e.register(ResetThenExecute, ());
    w.e.set_auths(&[sign(
        &w,
        &[rule],
        &[k1],
        1,
        exec_inv(&w, &v, "act", &act_args(&w), std::vec![]),
    )]);
    let r = ResetThenExecuteClient::new(&w.e, &b).try_run(
        &v,
        &w.h1,
        &w.account,
        &Symbol::new(&w.e, "act"),
        &act_args(&w),
    );
    log_auth_tree(&w.e, "D4d");
    std::println!(
        "[D4d reset earlier in same tx] {r:?} last={}",
        target::Client::new(&w.e, &v).last()
    );
    assert!(r.is_ok());
    assert_eq!(target::Client::new(&w.e, &v).last(), 1, "H1's act ran");
}

// ================================================================== D5

/// One D5 case: rule shape × signer set, run with and without the pin.
fn d5_case(
    label: &str,
    keys_on_rule: &[usize],
    extra: Option<&str>,
    signing: &[usize],
    outsider: bool,
    pin_on: bool,
) -> (R, std::string::String) {
    let w = dworld();
    let rule_keys: std::vec::Vec<&Ed25519Key> = keys_on_rule.iter().map(|i| &w.k[*i]).collect();
    let mut policies = map![&w.e];
    match extra {
        Some("threshold2") => {
            let st = w.e.register(SimpleThresholdPolicy, ());
            policies.set(
                st,
                SimpleThresholdAccountParams { threshold: 2 }.into_val(&w.e),
            );
        }
        Some("open") => {
            let op = w.e.register(OpenPolicy, ());
            policies.set(op, ().into_val(&w.e));
        }
        _ => {}
    }
    if pin_on {
        policies.set(w.pin.clone(), pcfg(&w, &[(&w.target, &[&w.h1], &["act"])]));
    }
    let created = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        self_rule(&w, &rule_keys, policies.clone())
    }));
    let Ok(rule) = created else {
        return (
            Err("rule creation rejected by OZ".into()),
            std::string::String::new(),
        );
    };
    let mut signers: std::vec::Vec<&Ed25519Key> = signing.iter().map(|i| &w.k[*i]).collect();
    if outsider {
        signers.push(&w.outsider);
    }
    let entry = sign(
        &w,
        &[rule],
        &signers,
        1,
        exec_inv(&w, &w.target, "act", &act_args(&w), std::vec![]),
    );
    w.e.set_auths(std::slice::from_ref(&entry));
    let r = execute(&w, &w.target, "act", &act_args(&w));
    let a = if r.is_err() {
        attr(
            &w,
            &entry,
            vec![&w.e, exec_ctx(&w, &w.target, "act", &act_args(&w))],
        )
    } else {
        "-".into()
    };
    std::println!("[D5 {label} | pin={pin_on}] {r:?} | attribution {a}");
    (r, a)
}

#[test]
fn d5_pin_never_weakens_signer_requirements() {
    struct Case {
        label: &'static str,
        rule: &'static [usize],
        extra: Option<&'static str>,
        signing: &'static [usize],
        outsider: bool,
        without_pin_ok: Option<bool>, // None = rule cannot be created without the pin
        with_pin_ok: bool,
    }
    let cases = [
        Case {
            label: "2 signers, no policy; 1 signs",
            rule: &[0, 1],
            extra: None,
            signing: &[0],
            outsider: false,
            without_pin_ok: Some(false),
            with_pin_ok: false,
        },
        Case {
            label: "2 signers, no policy; 2 sign",
            rule: &[0, 1],
            extra: None,
            signing: &[0, 1],
            outsider: false,
            without_pin_ok: Some(true),
            with_pin_ok: true,
        },
        Case {
            label: "2 signers, no policy; 1 + outsider",
            rule: &[0, 1],
            extra: None,
            signing: &[0],
            outsider: true,
            without_pin_ok: Some(false),
            with_pin_ok: false,
        },
        Case {
            label: "3 signers, threshold 2; 1 signs",
            rule: &[0, 1, 2],
            extra: Some("threshold2"),
            signing: &[0],
            outsider: false,
            without_pin_ok: Some(false),
            with_pin_ok: false,
        },
        Case {
            label: "3 signers, threshold 2; 2 sign",
            rule: &[0, 1, 2],
            extra: Some("threshold2"),
            signing: &[0, 1],
            outsider: false,
            without_pin_ok: Some(true),
            with_pin_ok: true,
        },
        Case {
            label: "3 signers, threshold 2; 1 + outsider",
            rule: &[0, 1, 2],
            extra: Some("threshold2"),
            signing: &[0],
            outsider: true,
            without_pin_ok: Some(false),
            with_pin_ok: false,
        },
        Case {
            label: "3 signers, threshold 2; 0 sign",
            rule: &[0, 1, 2],
            extra: Some("threshold2"),
            signing: &[],
            outsider: false,
            without_pin_ok: Some(false),
            with_pin_ok: false,
        },
        Case {
            label: "0 signers, no other policy; 0 sign",
            rule: &[],
            extra: None,
            signing: &[],
            outsider: false,
            without_pin_ok: None,
            with_pin_ok: false,
        },
        Case {
            label: "1 signer, open policy; 0 sign",
            rule: &[0],
            extra: Some("open"),
            signing: &[],
            outsider: false,
            without_pin_ok: Some(true),
            with_pin_ok: false,
        },
    ];
    for c in cases.iter() {
        let (without, _) = d5_case(c.label, c.rule, c.extra, c.signing, c.outsider, false);
        let (with, a) = d5_case(c.label, c.rule, c.extra, c.signing, c.outsider, true);
        match c.without_pin_ok {
            Some(ok) => assert_eq!(without.is_ok(), ok, "{} without pin: {without:?}", c.label),
            None => assert_eq!(
                without.as_ref().err().map(|x| x.as_str()),
                Some("rule creation rejected by OZ"),
                "{}",
                c.label
            ),
        }
        assert_eq!(
            with.is_ok(),
            c.with_pin_ok,
            "{} with pin: {with:?}",
            c.label
        );
        // Non-weakening: whenever the rule rejected without the pin, it rejects with it.
        if let Some(false) = c.without_pin_ok {
            assert!(with.is_err(), "{}: pin weakened the rule", c.label);
        }
        if c.label == "2 signers, no policy; 1 signs" {
            assert!(a.contains(&code(NOT_ALL_SIGNERS)), "{a}");
        }
        if c.label.ends_with("0 sign") && c.extra != Some("threshold2") {
            assert!(a.contains(&code(NO_SIGNERS)), "{}: {a}", c.label);
        }
    }
}

// ================================================================== D6 (= R7 for D)

#[test]
fn d6_nested_token_transfer_under_execute() {
    let shapes = [
        "no child",
        "transfer child, token rule",
        "swap child > transfer, token rule",
        "transfer child, no token rule",
    ];
    for shape in shapes {
        let w = dworld();
        let k1 = &w.k[0];
        let rule = self_rule(
            &w,
            &[k1],
            pin_policy(&w, pcfg(&w, &[(&w.router, &[&w.r1], &["swap"])])),
        );
        let args = swap_args(&w, 100);
        let (entry, ctxs) = match shape {
            "no child" => (
                sign(
                    &w,
                    &[rule],
                    &[k1],
                    1,
                    exec_inv(&w, &w.router, "swap", &args, std::vec![]),
                ),
                vec![&w.e, exec_ctx(&w, &w.router, "swap", &args)],
            ),
            "transfer child, token rule" => {
                let tr = tok_rule(&w, &[k1], None);
                (
                    sign(
                        &w,
                        &[rule, tr],
                        &[k1],
                        1,
                        exec_inv(
                            &w,
                            &w.router,
                            "swap",
                            &args,
                            std::vec![transfer_node(&w, 100)],
                        ),
                    ),
                    vec![
                        &w.e,
                        exec_ctx(&w, &w.router, "swap", &args),
                        transfer_ctx(&w, 100),
                    ],
                )
            }
            "swap child > transfer, token rule" => {
                let tr = tok_rule(&w, &[k1], None);
                let swap = inv_of(
                    &w,
                    &w.router,
                    "swap",
                    &args,
                    std::vec![transfer_node(&w, 100)],
                );
                let rr = add_rule(
                    &w.e,
                    &w.account,
                    ContextRuleType::CallContract(w.router.clone()),
                    std::vec![k1.signer.clone()],
                    map![&w.e],
                );
                (
                    sign(
                        &w,
                        &[rule, rr, tr],
                        &[k1],
                        1,
                        exec_inv(&w, &w.router, "swap", &args, std::vec![swap]),
                    ),
                    vec![
                        &w.e,
                        exec_ctx(&w, &w.router, "swap", &args),
                        contract_ctx(&w.e, &w.router, "swap", args.clone()),
                        transfer_ctx(&w, 100),
                    ],
                )
            }
            _ => (
                sign(
                    &w,
                    &[rule, rule],
                    &[k1],
                    1,
                    exec_inv(
                        &w,
                        &w.router,
                        "swap",
                        &args,
                        std::vec![transfer_node(&w, 100)],
                    ),
                ),
                vec![
                    &w.e,
                    exec_ctx(&w, &w.router, "swap", &args),
                    transfer_ctx(&w, 100),
                ],
            ),
        };
        w.e.set_auths(std::slice::from_ref(&entry));
        let r = execute(&w, &w.router, "swap", &args);
        let a = if r.is_err() {
            attr(&w, &entry, ctxs)
        } else {
            "-".into()
        };
        if r.is_ok() {
            log_auth_tree(&w.e, &std::format!("D6 {shape}"));
            log_cost(&w.e, &std::format!("D6 {shape}"));
        }
        let reason = if r.is_err() {
            host_reason(&w, &entry, &w.router, "swap", &args)
        } else {
            std::string::String::new()
        };
        std::println!(
            "[D6 {shape}] {r:?} | attribution {a} | t_in={} ",
            bal(&w, &w.t_in, &w.account)
        );
        if r.is_err() {
            std::println!("[D6 {shape}] host reason: {reason}");
        }
        match shape {
            "transfer child, token rule" => {
                assert!(r.is_ok() && bal(&w, &w.t_in, &w.account) == 900)
            }
            "transfer child, no token rule" => {
                assert!(
                    r.is_err() && a.contains("#3002"),
                    "token context needs a rule for the key: {a}"
                );
            }
            _ => {
                // __check_auth accepted the tree; the host then found no node for
                // the nested t_in.transfer(from = account) called by the router.
                assert!(r.is_err() && a == "Ok(())", "{a}");
                assert!(
                    reason.contains("Unauthorized function call for address"),
                    "{reason}"
                );
                assert!(reason.contains("transfer"), "{reason}");
            }
        }
        assert!(r.is_ok() || bal(&w, &w.t_in, &w.account) == 1_000);
    }
}

#[test]
fn d6_spending_limit_runs_on_nested_transfer() {
    for (limit, amount, ok) in [(150i128, 100i128, true), (50, 100, false)] {
        let w = dworld();
        let k1 = &w.k[0];
        let rule = self_rule(
            &w,
            &[k1],
            pin_policy(&w, pcfg(&w, &[(&w.router, &[&w.r1], &["swap"])])),
        );
        let tr = tok_rule(&w, &[k1], Some(limit));
        let args = swap_args(&w, amount);
        let entry = sign(
            &w,
            &[rule, tr],
            &[k1],
            1,
            exec_inv(
                &w,
                &w.router,
                "swap",
                &args,
                std::vec![transfer_node(&w, amount)],
            ),
        );
        w.e.set_auths(std::slice::from_ref(&entry));
        let r = execute(&w, &w.router, "swap", &args);
        let a = if r.is_err() {
            attr(
                &w,
                &entry,
                vec![
                    &w.e,
                    exec_ctx(&w, &w.router, "swap", &args),
                    transfer_ctx(&w, amount),
                ],
            )
        } else {
            "-".into()
        };
        std::println!(
            "[D6 spending_limit {limit}, swap {amount}] {r:?} | attribution {a} | t_in={}",
            bal(&w, &w.t_in, &w.account)
        );
        assert_eq!(r.is_ok(), ok);
        if !ok {
            assert!(a.contains(&code(3221)), "SpendingLimitExceeded, got {a}");
            assert_eq!(bal(&w, &w.t_in, &w.account), 1_000);
        }
    }
}

#[test]
fn d6_cost_with_and_without_pin() {
    for pin_on in [false, true] {
        let w = dworld();
        let k1 = &w.k[0];
        let policies = if pin_on {
            pin_policy(&w, pcfg(&w, &[(&w.router, &[&w.r1], &["swap"])]))
        } else {
            map![&w.e]
        };
        let rule = self_rule(&w, &[k1], policies);
        let tr = tok_rule(&w, &[k1], None);
        let args = swap_args(&w, 100);
        w.e.set_auths(&[sign(
            &w,
            &[rule, tr],
            &[k1],
            1,
            exec_inv(
                &w,
                &w.router,
                "swap",
                &args,
                std::vec![transfer_node(&w, 100)],
            ),
        )]);
        let r = execute(&w, &w.router, "swap", &args);
        log_cost(&w.e, &std::format!("D6 cost execute swap, pin={pin_on}"));
        assert!(r.is_ok(), "{r:?}");
    }
}

#[test]
fn d6_token_rule_also_covers_direct_transfers() {
    // The nested transfer needs a CallContract(token) rule for the key. That
    // rule is not reachable only through execute: the key can sign a direct
    // token.transfer that never passes the pin. Bounded only by the token
    // rule's own policies.
    for guard_on in [false, true] {
        let w = dworld();
        let k1 = &w.k[0];
        let rule = self_rule(
            &w,
            &[k1],
            pin_policy(&w, pcfg(&w, &[(&w.router, &[&w.r1], &["swap"])])),
        );
        let sl = w.e.register(SpendingLimitPolicy, ());
        let mut policies = map![
            &w.e,
            (
                sl,
                SpendingLimitAccountParams {
                    spending_limit: 300,
                    period_ledgers: 17_280
                }
                .into_val(&w.e)
            )
        ];
        if guard_on {
            let rg = w.e.register(RecipientGuardPolicy, ());
            policies.set(
                rg,
                RecipientGuardAccountParams {
                    recipients: vec![&w.e, MuxedAddress::from(w.router.clone())],
                }
                .into_val(&w.e),
            );
        }
        let tr = add_rule(
            &w.e,
            &w.account,
            ContextRuleType::CallContract(w.t_in.clone()),
            std::vec![k1.signer.clone()],
            policies,
        );
        let thief = w.e.register(Admin, ());
        let args = vec![
            &w.e,
            w.account.into_val(&w.e),
            thief.into_val(&w.e),
            200i128.into_val(&w.e),
        ];
        let entry = sign(
            &w,
            &[tr],
            &[k1],
            1,
            inv_of(&w, &w.t_in, "transfer", &args, std::vec![]),
        );
        w.e.set_auths(std::slice::from_ref(&entry));
        let r = call(&w, &w.t_in, "transfer", args.clone());
        let a = if r.is_err() {
            attr(
                &w,
                &entry,
                vec![&w.e, contract_ctx(&w.e, &w.t_in, "transfer", args)],
            )
        } else {
            "-".into()
        };
        std::println!("[D6 direct token transfer to non-router, recipient_guard={guard_on}] {r:?} | attribution {a} | thief={}", bal(&w, &w.t_in, &thief));
        // Pinned swap still works with the recipient guard on (router is allowlisted).
        let sargs = swap_args(&w, 100);
        w.e.set_auths(&[sign(
            &w,
            &[rule, tr],
            &[k1],
            2,
            exec_inv(
                &w,
                &w.router,
                "swap",
                &sargs,
                std::vec![transfer_node(&w, 100)],
            ),
        )]);
        let s_ok = execute(&w, &w.router, "swap", &sargs);
        std::println!("[D6 pinned swap, recipient_guard={guard_on}] {s_ok:?}");
        assert!(s_ok.is_ok());
        if guard_on {
            assert!(a.contains(&code(3245)), "RecipientNotAllowed, got {a}");
            assert_eq!(bal(&w, &w.t_in, &thief), 0);
        } else {
            assert!(
                r.is_ok(),
                "documents: without a recipient guard the token rule allows direct transfers"
            );
            assert_eq!(bal(&w, &w.t_in, &thief), 200);
        }
    }
}

// ================================================================== D7

#[test]
fn d7_policy_after_pin_can_change_target_before_invoke() {
    for order in ["pin then mutator", "mutator then pin"] {
        let w = dworld();
        let k1 = &w.k[0];
        let mutator = w.e.register(MutatorPolicy, ());
        let mcfg: Val = (w.router.clone(), w.r2.clone()).into_val(&w.e);
        let pcfg_v = pcfg(&w, &[(&w.router, &[&w.r1], &["swap"])]);
        let (first, first_cfg, second, second_cfg) = if order == "pin then mutator" {
            (w.pin.clone(), pcfg_v, mutator.clone(), mcfg)
        } else {
            (mutator.clone(), mcfg, w.pin.clone(), pcfg_v)
        };
        let rule = self_rule(&w, &[k1], map![&w.e, (first, first_cfg)]);
        // add_policy appends: `second` runs after `first`.
        w.e.as_contract(&w.account, || {
            stellar_accounts::smart_account::add_policy(&w.e, rule, &second, second_cfg)
        });
        let tr = tok_rule(&w, &[k1], None);
        let args = swap_args(&w, 100);
        let entry = sign(
            &w,
            &[rule, tr],
            &[k1],
            1,
            exec_inv(
                &w,
                &w.router,
                "swap",
                &args,
                std::vec![transfer_node(&w, 100)],
            ),
        );
        w.e.set_auths(std::slice::from_ref(&entry));
        let r = execute(&w, &w.router, "swap", &args);
        let a = if r.is_err() {
            attr(
                &w,
                &entry,
                vec![
                    &w.e,
                    exec_ctx(&w, &w.router, "swap", &args),
                    transfer_ctx(&w, 100),
                ],
            )
        } else {
            "-".into()
        };
        std::println!("[D7 {order}] attribution {a}");
        if r.is_err() {
            assert!(a.contains(&code(EXEC_NOT_ALLOWED)), "{a}");
        }
        std::println!(
            "[D7 {order}] {r:?} | router exec after = {} | t_in={} t_out={}",
            if w.router.executable() == Some(Executable::Wasm(w.r2.clone())) {
                "R2"
            } else {
                "R1"
            },
            bal(&w, &w.t_in, &w.account),
            bal(&w, &t_out_of(&w), &w.account)
        );
        if order == "pin then mutator" {
            assert!(r.is_ok(), "{r:?}");
            assert_eq!(
                (
                    bal(&w, &w.t_in, &w.account),
                    bal(&w, &t_out_of(&w), &w.account)
                ),
                (900, 0),
                "R2 ran: input taken, nothing paid"
            );
        } else {
            assert!(r.is_err());
            assert_eq!(bal(&w, &w.t_in, &w.account), 1_000);
        }
    }
}

#[test]
fn d7b_pin_last_on_its_rule_does_not_close_the_window() {
    // The pin is the only (so the last) policy on the self rule. A policy on a
    // LATER context's rule (here the token rule, context 1) still runs after
    // the pin's enforce (context 0) and before execute invokes the target.
    let w = dworld();
    let k1 = &w.k[0];
    let rule = self_rule(
        &w,
        &[k1],
        pin_policy(&w, pcfg(&w, &[(&w.router, &[&w.r1], &["swap"])])),
    );
    let mutator = w.e.register(MutatorPolicy, ());
    let rg = w.e.register(RecipientGuardPolicy, ());
    let tr = add_rule(
        &w.e,
        &w.account,
        ContextRuleType::CallContract(w.t_in.clone()),
        std::vec![k1.signer.clone()],
        map![
            &w.e,
            (
                rg,
                RecipientGuardAccountParams {
                    recipients: vec![&w.e, MuxedAddress::from(w.router.clone())]
                }
                .into_val(&w.e)
            ),
            (mutator, (w.router.clone(), w.r2.clone()).into_val(&w.e))
        ],
    );
    let args = swap_args(&w, 100);
    w.e.set_auths(&[sign(
        &w,
        &[rule, tr],
        &[k1],
        1,
        exec_inv(
            &w,
            &w.router,
            "swap",
            &args,
            std::vec![transfer_node(&w, 100)],
        ),
    )]);
    let r = execute(&w, &w.router, "swap", &args);
    std::println!(
        "[D7b pin last on self rule, mutator on token rule] {r:?} | router after = {} | t_in={} t_out={}",
        if w.router.executable() == Some(Executable::Wasm(w.r2.clone())) { "R2" } else { "R1" },
        bal(&w, &w.t_in, &w.account),
        bal(&w, &t_out_of(&w), &w.account)
    );
    assert!(r.is_ok(), "{r:?}");
    assert_eq!(
        (
            bal(&w, &w.t_in, &w.account),
            bal(&w, &t_out_of(&w), &w.account)
        ),
        (900, 0),
        "R2 ran: window not closed"
    );
}

// ================================================================== standing-permission flow

#[test]
fn d_flow_session_key_swaps_on_pinned_router_end_to_end() {
    let w = dworld();
    let e = &w.e;
    let k1 = &w.k[0];
    let owner = &w.owner;
    let mut nonce = 100i64;
    let mut owner_call = |f: &str, args: Vec<Val>| -> R {
        nonce += 1;
        e.set_auths(&[sign(
            &w,
            &[OWNER_RULE],
            &[owner],
            nonce,
            inv_of(&w, &w.account, f, &args, std::vec![]),
        )]);
        call(&w, &w.account, f, args)
    };

    // 1. Owner installs the session rule (pin) and the token rule (spending_limit 300), with real owner signatures.
    let sess = owner_call(
        "add_context_rule",
        vec![
            e,
            ContextRuleType::CallContract(w.account.clone()).into_val(e),
            String::from_str(e, "session").into_val(e),
            Option::<u32>::None.into_val(e),
            vec![e, k1.signer.clone()].into_val(e),
            pin_policy(&w, pcfg(&w, &[(&w.router, &[&w.r1], &["swap"])])).into_val(e),
        ],
    );
    std::println!(
        "[flow 1 owner adds session rule] {:?}",
        sess.as_ref().map(|_| "ok")
    );
    let sl = e.register(SpendingLimitPolicy, ());
    let rg = e.register(RecipientGuardPolicy, ());
    let tokr = owner_call(
        "add_context_rule",
        vec![
            e,
            ContextRuleType::CallContract(w.t_in.clone()).into_val(e),
            String::from_str(e, "session-token").into_val(e),
            Option::<u32>::None.into_val(e),
            vec![e, k1.signer.clone()].into_val(e),
            {
                let m: Map<Address, Val> = map![
                    e,
                    (
                        sl,
                        IntoVal::<Env, Val>::into_val(
                            &SpendingLimitAccountParams {
                                spending_limit: 300,
                                period_ledgers: 17_280
                            },
                            e
                        )
                    ),
                    (
                        rg,
                        IntoVal::<Env, Val>::into_val(
                            &RecipientGuardAccountParams {
                                recipients: vec![e, MuxedAddress::from(w.router.clone())]
                            },
                            e
                        )
                    )
                ];
                m.into_val(e)
            },
        ],
    );
    std::println!(
        "[flow 1 owner adds token rule (spending_limit 300 + recipient_guard router-only)] {:?}",
        tokr.as_ref().map(|_| "ok")
    );
    assert!(sess.is_ok() && tokr.is_ok());
    let (s_rule, t_rule) = (1u32, 2u32);
    let k_swap = |nonce: i64, amount: i128| -> (R, SorobanAuthorizationEntry) {
        let args = swap_args(&w, amount);
        let entry = sign(
            &w,
            &[s_rule, t_rule],
            &[k1],
            nonce,
            exec_inv(
                &w,
                &w.router,
                "swap",
                &args,
                std::vec![transfer_node(&w, amount)],
            ),
        );
        e.set_auths(std::slice::from_ref(&entry));
        (execute(&w, &w.router, "swap", &args), entry)
    };
    let tout = t_out_of(&w);
    let bals = || (bal(&w, &w.t_in, &w.account), bal(&w, &tout, &w.account));

    // 2. Session key swaps twice within the limit.
    let (r, _) = k_swap(1, 100);
    std::println!("[flow 2 swap 100] {r:?} {:?}", bals());
    assert!(r.is_ok());
    let (r, _) = k_swap(2, 100);
    std::println!("[flow 2 swap 100] {r:?} {:?}", bals());
    assert!(r.is_ok());
    assert_eq!(bals(), (800, 400));

    // 3. Over the 300 limit.
    let (r, entry) = k_swap(3, 150);
    let a = attr(
        &w,
        &entry,
        vec![
            e,
            exec_ctx(&w, &w.router, "swap", &swap_args(&w, 150)),
            transfer_ctx(&w, 150),
        ],
    );
    std::println!("[flow 3 swap 150, cumulative 350 > 300] {r:?} | attribution {a}");
    assert!(a.contains(&code(3221)));

    // 4. Router replaced by malicious R2: the session key's next swap is refused.
    router::Client::new(e, &w.router).upgrade(&w.r2);
    let (r, entry) = k_swap(4, 50);
    let a = attr(
        &w,
        &entry,
        vec![
            e,
            exec_ctx(&w, &w.router, "swap", &swap_args(&w, 50)),
            transfer_ctx(&w, 50),
        ],
    );
    std::println!(
        "[flow 4 router on R2, swap 50] {r:?} | attribution {a} {:?}",
        bals()
    );
    assert!(a.contains(&code(EXEC_NOT_ALLOWED)));
    assert_eq!(bals(), (800, 400));

    // 5. Session key tries admin and direct paths.
    let args = vec![
        e,
        OWNER_RULE.into_val(e),
        w.outsider.signer.clone().into_val(e),
    ];
    let entry = sign(
        &w,
        &[s_rule],
        &[k1],
        5,
        inv_of(&w, &w.account, "add_signer", &args, std::vec![]),
    );
    e.set_auths(std::slice::from_ref(&entry));
    let r = call(&w, &w.account, "add_signer", args.clone());
    let a = attr(
        &w,
        &entry,
        vec![e, contract_ctx(e, &w.account, "add_signer", args)],
    );
    std::println!("[flow 5 session key add_signer] {r:?} | attribution {a}");
    assert!(a.contains(&code(NOT_EXECUTE)));

    // 5b. Session key signs a direct token transfer to a non-router address (no pin on this path).
    let thief = e.register(Admin, ());
    let targs = vec![
        e,
        w.account.into_val(e),
        thief.into_val(e),
        50i128.into_val(e),
    ];
    let entry = sign(
        &w,
        &[t_rule],
        &[k1],
        7,
        inv_of(&w, &w.t_in, "transfer", &targs, std::vec![]),
    );
    e.set_auths(std::slice::from_ref(&entry));
    let r = call(&w, &w.t_in, "transfer", targs.clone());
    let a = attr(
        &w,
        &entry,
        vec![e, contract_ctx(e, &w.t_in, "transfer", targs)],
    );
    std::println!(
        "[flow 5b session key direct transfer to thief] {r:?} | attribution {a} | thief={}",
        bal(&w, &w.t_in, &thief)
    );
    assert!(a.contains(&code(3245)), "RecipientNotAllowed, got {a}");
    assert_eq!(bal(&w, &w.t_in, &thief), 0);

    // 6. Owner revokes the session rule; the session key can no longer execute.
    router::Client::new(e, &w.router).upgrade(&w.r1);
    let rv = owner_call("remove_context_rule", vec![e, s_rule.into_val(e)]);
    std::println!(
        "[flow 6 owner removes session rule] {:?}",
        rv.as_ref().map(|_| "ok")
    );
    assert!(rv.is_ok());
    let (r, entry) = k_swap(6, 10);
    let a = attr(
        &w,
        &entry,
        vec![
            e,
            exec_ctx(&w, &w.router, "swap", &swap_args(&w, 10)),
            transfer_ctx(&w, 10),
        ],
    );
    std::println!(
        "[flow 6 session swap after revoke] {r:?} | attribution {a} {:?}",
        bals()
    );
    assert!(r.is_err());
    // OZ: the signed rule id no longer exists (ContextRuleNotFound)
    assert!(a.contains(&code(3000)), "{a}");
    assert_eq!(bals(), (800, 400));

    // 7. Owner path unaffected: owner swaps through execute on its Default rule.
    let args = swap_args(&w, 100);
    e.set_auths(&[sign(
        &w,
        &[OWNER_RULE, OWNER_RULE],
        &[owner],
        999,
        exec_inv(
            &w,
            &w.router,
            "swap",
            &args,
            std::vec![transfer_node(&w, 100)],
        ),
    )]);
    let r = execute(&w, &w.router, "swap", &args);
    std::println!("[flow 7 owner swap] {r:?} {:?}", bals());
    assert!(r.is_ok());
}

// ================================================================== D8
// What the pin does not constrain: arguments. On a router whose `swap` pays a
// separate `to` address, a session key can send the output anywhere and set
// min_out to 0. The pin only checks target, function and executable; the
// recipient guard on the token rule only sees the input transfer (account ->
// router), not the router's payout. The loss is bounded by the token rule's
// spending limit.

#[test]
fn d8_pin_does_not_constrain_arguments() {
    let w = dworld();
    let e = &w.e;
    let k1 = &w.k[0];
    let h_rt = e.deployer().upload_contract_wasm(wasm::ROUTER_TO);
    let rt = e.register(wasm::ROUTER_TO, ());
    // Fund the new router's OUT reserve from the v1 router's reserve (setup only).
    e.as_contract(&w.router, || {
        TokenClient::new(e, &w.t_out).transfer(&w.router, &rt, &5_000);
    });
    let attacker = e.register(Admin, ());

    let s_rule = self_rule(
        &w,
        &[k1],
        pin_policy(&w, pcfg(&w, &[(&rt, &[&h_rt], &["swap"])])),
    );
    let sl = e.register(SpendingLimitPolicy, ());
    let rg = e.register(RecipientGuardPolicy, ());
    let t_rule = add_rule(
        e,
        &w.account,
        ContextRuleType::CallContract(w.t_in.clone()),
        std::vec![k1.signer.clone()],
        map![
            e,
            (
                sl,
                SpendingLimitAccountParams {
                    spending_limit: 300,
                    period_ledgers: 17_280
                }
                .into_val(e)
            ),
            (
                rg,
                RecipientGuardAccountParams {
                    recipients: vec![e, MuxedAddress::from(rt.clone())],
                }
                .into_val(e)
            )
        ],
    );

    let swap = |nonce: i64, amount: i128, min_out: i128, to: &Address| {
        let args = vec![
            e,
            w.account.into_val(e),
            w.t_in.into_val(e),
            w.t_out.into_val(e),
            amount.into_val(e),
            min_out.into_val(e),
            to.into_val(e),
        ];
        let targs = vec![e, w.account.into_val(e), rt.into_val(e), amount.into_val(e)];
        let entry = sign(
            &w,
            &[s_rule, t_rule],
            &[k1],
            nonce,
            exec_inv(
                &w,
                &rt,
                "swap",
                &args,
                std::vec![inv_of(&w, &w.t_in, "transfer", &targs, std::vec![])],
            ),
        );
        e.set_auths(std::slice::from_ref(&entry));
        let r = execute(&w, &rt, "swap", &args);
        let ctxs = vec![
            e,
            exec_ctx(&w, &rt, "swap", &args),
            contract_ctx(e, &w.t_in, "transfer", targs),
        ];
        (r, attr(&w, &entry, ctxs))
    };
    let bals = || {
        (
            bal(&w, &w.t_in, &w.account),
            bal(&w, &w.t_out, &w.account),
            bal(&w, &w.t_out, &attacker),
        )
    };

    // 1. Session key swaps 100 IN with min_out 0 and to = attacker: accepted.
    let (r, _) = swap(1, 100, 0, &attacker);
    std::println!("[D8 swap 100, min_out 0, to attacker] {r:?} {:?}", bals());
    assert!(r.is_ok(), "documents: the pin does not constrain arguments");
    assert_eq!(bals(), (900, 0, 200));

    // 2. Control: the same key, to = account, works as intended.
    let (r, _) = swap(2, 50, 100, &w.account);
    std::println!("[D8 control swap 50, to account] {r:?} {:?}", bals());
    assert!(r.is_ok());
    assert_eq!(bals(), (850, 100, 200));

    // 3. Bounded by the spending limit: cumulative 100 + 50 + 200 = 350 > 300.
    let (r, a) = swap(3, 200, 0, &attacker);
    std::println!(
        "[D8 swap 200 to attacker, over the limit] {r:?} | attribution {a} {:?}",
        bals()
    );
    assert!(a.contains(&code(3221)), "SpendingLimitExceeded, got {a}");
    assert_eq!(bals(), (850, 100, 200));
}
