// Local host only. The two guards run the same router, pool, SACs and OZ rule.
use codepin_tests::{
    fixtures::{Admin, OzAccount},
    harness::*,
    wasm,
};
use serde_json::{json, Value};
use soroban_sdk::{
    map,
    testutils::Ledger,
    token::{StellarAssetClient, TokenClient},
    xdr::{Limits, WriteXdr},
    Bytes, Env, IntoVal, Symbol, Val, Vec,
};
use stellar_accounts::smart_account::ContextRuleType;

mod swap {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/codepin_swap.wasm");
}
mod pool {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_review_pool.wasm");
}
const ROUTER: &[u8] = include_bytes!("../../target/wasm32v1-none/release/fx_review_router.wasm");
const NETWORK: &str = "CODEPIN local host / swap review v2";

fn sample(case: &str, expected: u32) -> Value {
    let e = Env::default();
    let nid = e
        .crypto()
        .sha256(&Bytes::from_slice(&e, NETWORK.as_bytes()))
        .to_array();
    e.ledger().with_mut(|l| {
        l.network_id = nid;
        l.sequence_number = 50
    });
    let old = case.starts_with("v1");
    let guard = e.register(if old { wasm::GUARD } else { swap::WASM }, ());
    let router = e.register(ROUTER, ());
    let pool = e.register(pool::WASM, ());
    let r = e.deployer().upload_contract_wasm(ROUTER);
    let p = e.deployer().upload_contract_wasm(pool::WASM);
    let new = e.deployer().upload_contract_wasm(*include_bytes!(
        "../../target/wasm32v1-none/release/fx_review_replacement.wasm"
    ));
    let account = e.register(OzAccount, ());
    let verifier = register_verifier(&e);
    let key = ed25519_key(&e, &verifier, 0xA1);
    let rule = add_rule(
        &e,
        &account,
        ContextRuleType::Default,
        vec![key.signer.clone()],
        map![&e],
    );
    let admin = e.register(Admin, ());
    let receiver = e.register(Admin, ());
    let input = e
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let output = e
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    e.as_contract(&admin, || {
        StellarAssetClient::new(&e, &input).mint(&account, &1000);
        StellarAssetClient::new(&e, &output).mint(&pool, &10000);
    });
    let pc = pool::Client::new(&e, &pool);
    pc.set(&200, &None);
    let original_quote = pc.quote();
    let amount = if case == "over" { 101i128 } else { 100 };
    let terms = swap::Terms {
        pool: pool.clone(),
        receiver: receiver.clone(),
        input: input.clone(),
        output: if case == "same" {
            input.clone()
        } else {
            output.clone()
        },
        amount,
        max_debit: 100,
        min_credit: if case == "zero" { 0 } else { 200 },
    };
    use swap::Executable::{StellarAsset, Wasm};
    let mut selected = vec![
        (router.clone(), Wasm(r.clone())),
        (pool.clone(), Wasm(p.clone())),
        (input.clone(), StellarAsset),
        (output.clone(), StellarAsset),
    ];
    selected.sort_by(|a, b| a.0.cmp(&b.0));
    match case {
        "duplicate" => selected.push(selected.last().unwrap().clone()),
        "missing" => selected.retain(|(a, _)| a != &pool),
        "unsupported" => {
            selected.iter_mut().find(|(a, _)| a == &input).unwrap().1 = Wasm(r.clone())
        }
        "unordered" => selected.reverse(),
        _ => (),
    }
    let pins = Vec::from_slice(&e, &selected);
    let args: Vec<Val> = soroban_sdk::vec![
        &e,
        account.into_val(&e),
        receiver.into_val(&e),
        pool.into_val(&e),
        input.into_val(&e),
        output.into_val(&e),
        amount.into_val(&e)
    ];
    let pull = invocation(
        &input,
        "transfer",
        vec![
            to_scval(&e, &account),
            to_scval(&e, &pool),
            to_scval(&e, amount),
        ],
    );
    let child = invocation_with(
        &router,
        "swap",
        args.iter().map(|x| to_scval(&e, x)).collect(),
        vec![pull],
    );
    let (name, root) = if old {
        (
            "call",
            soroban_sdk::vec![
                &e,
                account.into_val(&e),
                router.into_val(&e),
                Wasm(r.clone()).into_val(&e),
                Symbol::new(&e, "swap").into_val(&e),
                args.into_val(&e)
            ],
        )
    } else {
        (
            "swap_v2",
            soroban_sdk::vec![
                &e,
                account.into_val(&e),
                router.into_val(&e),
                terms.into_val(&e),
                pins.into_val(&e)
            ],
        )
    };
    let (target, name, mut root, inv, contexts) = if case == "direct" {
        (&router, "swap", args, child, 2)
    } else {
        let inv = invocation_with(
            &guard,
            name,
            root.iter().map(|x| to_scval(&e, x)).collect(),
            vec![child],
        );
        (&guard, name, root, inv, 3)
    };
    let mut entry = signed_entry(&e, &account, &vec![rule; contexts], &[&key], 1, inv);
    let quote = if case == "short" { 199 } else { 200 };
    pc.set(&quote, &case.ends_with("post").then_some(new.clone()));
    if case == "before" || case == "fresh" {
        pc.upgrade(&new);
    }
    let observed = pc.quote();
    if case == "fresh" {
        // Refuse the old entry first, then repeat with a different nonce and pool pin.
        e.set_auths(std::slice::from_ref(&entry));
        let refused = e.try_invoke_contract::<Val, soroban_sdk::Error>(
            &guard,
            &Symbol::new(&e, name),
            root.clone(),
        );
        assert_eq!(
            refused.unwrap_err().unwrap(),
            soroban_sdk::Error::from_contract_error(4204)
        );
        selected.iter_mut().find(|(a, _)| a == &pool).unwrap().1 = Wasm(new.clone());
        root.set(3, Vec::from_slice(&e, &selected).into_val(&e));
        let mut inv = entry.root_invocation.clone();
        inv.function =
            invocation(&guard, name, root.iter().map(|x| to_scval(&e, x)).collect()).function;
        entry = signed_entry(&e, &account, &[rule; 3], &[&key], 2, inv);
    }
    if case == "boundary" {
        e.ledger()
            .with_mut(|l| l.sequence_number = EXPIRATION_LEDGER);
    }
    if case == "expired" {
        e.ledger()
            .with_mut(|l| l.sequence_number = EXPIRATION_LEDGER + 1);
    }
    if case == "tampered" {
        let mut changed = terms.clone();
        changed.min_credit = 1;
        root.set(2, changed.into_val(&e));
    }
    let snapshot = || {
        let mut map = serde_json::Map::new();
        for address in [&router, &pool, &input, &output] {
            let code = match address.executable().unwrap() {
                soroban_sdk::Executable::Wasm(h) => hex32(&h),
                soroban_sdk::Executable::StellarAsset => "sac".into(),
                _ => panic!(),
            };
            map.insert(address.to_string().to_string(), json!(code));
        }
        map
    };
    let balances = || {
        [
            TokenClient::new(&e, &input).balance(&account),
            TokenClient::new(&e, &output).balance(&receiver),
            TokenClient::new(&e, &input).balance(&pool),
            TokenClient::new(&e, &output).balance(&pool),
        ]
        .map(|x| x.to_string())
    };
    let before = snapshot();
    let start = balances();
    e.set_auths(std::slice::from_ref(&entry));
    let result =
        e.try_invoke_contract::<Val, soroban_sdk::Error>(target, &Symbol::new(&e, name), root);
    let cost = e.cost_estimate().resources();
    let diag = diag_text(&e);
    let error = match result {
        Ok(Ok(_)) => 0,
        Err(Ok(x)) if x.is_type(soroban_sdk::xdr::ScErrorType::Contract) => x.get_code(),
        _ if case == "expired" || case == "tampered" => {
            assert!(
                result.is_err()
                    && diag.contains(if case == "expired" {
                        "Error(Auth, InvalidInput)"
                    } else {
                        "Error(Auth,"
                    }),
                "{result:?} {diag}"
            );
            9999
        }
        _ => panic!("{case} {result:?} {diag}"),
    };
    assert_eq!(error, expected, "{case} {result:?} {diag}");
    let end = balances();
    assert_eq!(start, ["1000", "0", "0", "10000"]);
    if case == "fresh" {
        assert_eq!(end, ["900", "201", "100", "9799"]);
    } else if error == 0 {
        assert_eq!(end, ["900", "200", "100", "9800"]);
    } else {
        assert_eq!(end, start);
    }
    let settled = snapshot();
    if case == "v1-post" {
        assert_ne!(before, settled);
        assert_eq!(settled[&pool.to_string().to_string()], hex32(&new));
    } else {
        assert_eq!(before, settled);
    }
    let bytes = entry.to_xdr(Limits::none()).unwrap();
    json!({"case":case,"entry":entry.to_xdr_base64(Limits::none()).unwrap(),"network":NETWORK,
        "ledger":e.ledger().sequence(),"verifier":verifier.to_string().to_string(),"rule":rule,
        "key":hex32(&soroban_sdk::BytesN::from_array(&e,key.key.verifying_key().as_bytes())),
        "before":before,"settled":settled,"start":start,"end":end,"error":error,
        "quote":original_quote.to_string(),"currentQuote":observed.to_string(),
        "cost":{"instructions":cost.instructions,"memory":cost.mem_bytes,"authBytes":bytes.len()}})
}

#[test]
fn exact_bounds_and_rollbacks() {
    let records = vec![
        sample("exact", 0),
        sample("before", 4204),
        sample("post", 4205),
        sample("short", 4207),
        sample("over", 4206),
        sample("v1", 0),
        sample("fresh", 0),
    ];
    if let Ok(path) = std::env::var("CODEPIN_LOCAL_RECORD") {
        std::fs::write(path, serde_json::to_string_pretty(&records).unwrap() + "\n").unwrap();
    }
}
#[test]
fn post_control_v1_allows_pool_upgrade() {
    sample("v1-post", 0);
}
#[test]
fn malformed_selections() {
    for case in ["duplicate", "missing", "unordered"] {
        sample(case, 4202);
    }
    sample("unsupported", 4203);
    sample("same", 4201);
    sample("zero", 4201);
}
#[test]
fn authorization_precedes_checks() {
    sample("tampered", 9999);
    sample("boundary", 0);
    sample("expired", 9999);
}

// Fresh, identical local state per measurement. Rotate the execution order.
// Host counters exclude fixture setup, signing and post-run balance reads.
#[test]
fn matched_swap_benchmark() {
    const ROUNDS: usize = 9;
    let names = ["direct", "v1", "exact"];
    let mut samples = [vec![], vec![], vec![]];
    let mut baseline = None;
    for round in 0..ROUNDS {
        for step in 0..names.len() {
            let index = (round + step) % names.len();
            let row = sample(names[index], 0);
            let common = [
                "network",
                "ledger",
                "key",
                "verifier",
                "rule",
                "before",
                "start",
                "end",
                "currentQuote",
            ]
            .map(|field| row[field].clone());
            assert_eq!(baseline.get_or_insert_with(|| common.clone()), &common);
            samples[index].push(row["cost"].clone());
        }
    }
    println!("Local Soroban host / {ROUNDS} trials per route / 100 IN -> 200 OUT");
    println!("route | instructions | memory bytes | auth XDR bytes (median [min..max])");
    for (label, rows) in ["Direct", "V1 Route Guard", "V2 SwapGuard"]
        .into_iter()
        .zip(samples)
    {
        let metrics = ["instructions", "memory", "authBytes"].map(|field| {
            let mut values: std::vec::Vec<_> =
                rows.iter().map(|r| r[field].as_u64().unwrap()).collect();
            values.sort_unstable();
            assert!(values[0] > 0);
            format!(
                "{} [{}..{}]",
                values[ROUNDS / 2],
                values[0],
                values[ROUNDS - 1]
            )
        });
        println!("{label} | {}", metrics.join(" | "));
    }
}
