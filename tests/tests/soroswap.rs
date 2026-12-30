#![cfg(feature = "soroswap")]
// Local host only. The Soroswap programs are the exact Testnet bytes. All
// instances, SACs, liquidity, keys, deadlines and balances are local to a case.
use codepin_tests::{
    fixtures::{Admin, OzAccount},
    harness::*,
};
use soroban_sdk::{
    map,
    testutils::Ledger,
    token::{StellarAssetClient, TokenClient},
    xdr::{Limits, WriteXdr},
    Address, Bytes, Env, Error, IntoVal, Symbol, Val, Vec,
};
use stellar_accounts::smart_account::ContextRuleType;

mod swap {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/codepin_swap.wasm");
}

fn program(e: &Env, name: &str, expected: &str) -> std::vec::Vec<u8> {
    let bytes = std::fs::read(format!(
        "{}/../target/soroswap/{name}.wasm",
        env!("CARGO_MANIFEST_DIR")
    ))
    .expect("run make test-soroswap to prepare external Wasm");
    let hash = e.crypto().sha256(&Bytes::from_slice(e, &bytes)).to_array();
    assert_eq!(hex32(&hash.into_val(e)), expected);
    bytes
}

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
enum Case {
    Direct,
    Protected,
    Debit,
    Credit,
    WrongRouter,
    WrongPair,
    Tamper,
    WrongPool,
    WrongFactory,
    Receiver,
    RouterFloor,
    BadSignature,
    Expired,
    WrongDeadline,
    NoQuote,
    StaleQuote,
    InvalidFloor,
    LongQuote,
    ForgedStage,
    ReplacedQuote,
}

fn run(case: Case) {
    let e = Env::default();
    let nid = e
        .crypto()
        .sha256(&Bytes::from_slice(&e, b"CODEPIN local Soroswap test"))
        .to_array();
    e.ledger().with_mut(|l| {
        l.network_id = nid;
        l.sequence_number = 50;
        l.timestamp = 100;
    });
    let factory_bytes = program(
        &e,
        "factory",
        "86285a9234d3f0d687eaf88efe8d5d72172b38c9a86624c9934c0cbf2aff2993",
    );
    let router_bytes = program(
        &e,
        "router",
        "4b95bbf9caec2c6e00c786f53c5f392c2fcdb8435ac0a862ab5e0645eb65824c",
    );
    let pair_bytes = program(
        &e,
        "pair",
        "8447525edd62f72ffaf52136358034657ea0511a8fec1cd0ebde649f86cca464",
    );
    let factory = e.register(factory_bytes.as_slice(), ());
    let router = e.register(router_bytes.as_slice(), ());
    let pair_hash = e.deployer().upload_contract_wasm(pair_bytes.as_slice());
    let admin = e.register(Admin, ());
    let owner = e.register(OzAccount, ());
    let key = ed25519_key(&e, &register_verifier(&e), 0x62);
    let rule = add_rule(
        &e,
        &owner,
        ContextRuleType::Default,
        vec![key.signer.clone()],
        map![&e],
    );
    let input = e
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let output = e
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let sym = |s: &str| Symbol::new(&e, s);
    e.invoke_contract::<()>(
        &factory,
        &sym("initialize"),
        soroban_sdk::vec![&e, admin.into_val(&e), pair_hash.into_val(&e)],
    );
    e.invoke_contract::<()>(
        &router,
        &sym("initialize"),
        soroban_sdk::vec![&e, factory.into_val(&e)],
    );
    let pool: Address = e.invoke_contract(
        &factory,
        &sym("create_pair"),
        soroban_sdk::vec![&e, input.into_val(&e), output.into_val(&e)],
    );
    e.as_contract(&admin, || {
        let token = StellarAssetClient::new(&e, &input);
        token.mint(&owner, &1_000_000);
        token.mint(&pool, &10_000_000);
        StellarAssetClient::new(&e, &output).mint(&pool, &20_000_000);
    });
    let minted: i128 = e.invoke_contract(
        &pool,
        &sym("deposit"),
        soroban_sdk::vec![&e, admin.into_val(&e)],
    );
    assert!(minted > 0);
    let amount = 100_000i128;
    let path = soroban_sdk::vec![&e, input.clone(), output.clone()];
    let quote: Vec<i128> = e.invoke_contract(
        &router,
        &sym("router_get_amounts_out"),
        soroban_sdk::vec![&e, amount.into_val(&e), path.into_val(&e)],
    );
    let out = quote.get(1).unwrap();
    assert_eq!(out, 197431);
    let deadline = 600u64;
    let floor = if case == Case::RouterFloor {
        out + 1
    } else {
        out
    };
    let adapter_bytes = include_bytes!("../../target/wasm32v1-none/release/codepin_soroswap.wasm");
    let expected_factory = if case == Case::WrongFactory {
        pool.clone()
    } else {
        factory.clone()
    };
    let adapter = e.register(&adapter_bytes[..], (router.clone(), expected_factory));
    let stage = |minimum: i128, until: u64, nonce: i64| {
        let tree = invocation(
            &adapter,
            "stage",
            vec![
                to_scval(&e, &owner),
                to_scval(&e, minimum),
                to_scval(&e, until),
            ],
        );
        let entry = signed_entry(&e, &owner, &[rule], &[&key], nonce, tree);
        let entry = if case == Case::ForgedStage {
            tamper_signature(&e, &entry)
        } else {
            entry
        };
        e.set_auths(&[entry]);
        e.try_invoke_contract::<(), Error>(
            &adapter,
            &sym("stage"),
            soroban_sdk::vec![
                &e,
                owner.into_val(&e),
                minimum.into_val(&e),
                until.into_val(&e)
            ],
        )
    };
    match case {
        Case::NoQuote | Case::Direct => (),
        Case::ForgedStage => {
            let result = stage(floor, deadline, 2);
            assert_rejected_with(&e, &format!("{result:?}"), AUTH_FAILED);
        }
        Case::InvalidFloor => {
            assert_eq!(
                stage(0, deadline, 2).unwrap_err().unwrap(),
                Error::from_contract_error(4306)
            );
        }
        Case::LongQuote => {
            assert_eq!(
                stage(floor, 3701, 2).unwrap_err().unwrap(),
                Error::from_contract_error(4305)
            );
        }
        _ => stage(floor, deadline, 2).unwrap().unwrap(),
    }
    let guard = e.register(swap::WASM, ());
    let pair = if case == Case::WrongPool {
        factory.clone()
    } else {
        pool.clone()
    };
    let receiver = if case == Case::Receiver {
        admin.clone()
    } else {
        owner.clone()
    };
    let terms = swap::Terms {
        pool: pair.clone(),
        receiver: receiver.clone(),
        input: input.clone(),
        output: output.clone(),
        amount,
        max_debit: amount - i128::from(case == Case::Debit),
        min_credit: out + i128::from(case == Case::Credit),
    };
    use swap::Executable::{StellarAsset, Wasm};
    let router_hash = e.deployer().upload_contract_wasm(router_bytes.as_slice());
    let factory_hash = e.deployer().upload_contract_wasm(factory_bytes.as_slice());
    let mut selected = vec![
        (input.clone(), StellarAsset),
        (output.clone(), StellarAsset),
        (
            router.clone(),
            Wasm(if case == Case::WrongRouter {
                factory_hash.clone()
            } else {
                router_hash
            }),
        ),
        (factory.clone(), Wasm(factory_hash.clone())),
        (
            adapter.clone(),
            Wasm(e.deployer().upload_contract_wasm(&adapter_bytes[..])),
        ),
        (
            pool.clone(),
            Wasm(if case == Case::WrongPair {
                factory_hash
            } else {
                pair_hash
            }),
        ),
    ];
    selected.sort_by(|a, b| a.0.cmp(&b.0));
    let pins = Vec::from_slice(&e, &selected);
    let pull = invocation(
        &input,
        "transfer",
        vec![
            to_scval(&e, &owner),
            to_scval(&e, &pool),
            to_scval(&e, amount),
        ],
    );
    let fn_name = "swap_exact_tokens_for_tokens";
    let args: Vec<Val> = soroban_sdk::vec![
        &e,
        amount.into_val(&e),
        floor.into_val(&e),
        path.into_val(&e),
        owner.into_val(&e),
        deadline.into_val(&e)
    ];
    let vals = |v: &Vec<Val>| v.iter().map(|x| to_scval(&e, x)).collect();
    let mut signed_args = args.clone();
    if case == Case::WrongDeadline {
        // The guard arguments are identical. Only the signed router child differs.
        signed_args.set(4, (deadline + 1).into_val(&e));
    }
    let route = invocation_with(&router, fn_name, vals(&signed_args), vec![pull]);
    // Export only the unsigned invocation and public local identities for the SDK comparison.
    let (target, name, mut root, tree, contexts) = if case == Case::Direct {
        (router.clone(), fn_name, args, route, 2)
    } else {
        let adapter_args: Vec<Val> = soroban_sdk::vec![
            &e,
            owner.into_val(&e),
            receiver.into_val(&e),
            pair.into_val(&e),
            input.into_val(&e),
            output.into_val(&e),
            amount.into_val(&e)
        ];
        let child = invocation_with(&adapter, "swap", vals(&adapter_args), vec![route]);
        let root: Vec<Val> = soroban_sdk::vec![
            &e,
            owner.into_val(&e),
            adapter.into_val(&e),
            terms.into_val(&e),
            pins.into_val(&e)
        ];
        let tree = invocation_with(&guard, "swap_v2", vals(&root), vec![child]);
        (guard.clone(), "swap_v2", root, tree, 4)
    };
    let entry = signed_entry(&e, &owner, &vec![rule; contexts], &[&key], 1, tree.clone());
    let entry = if case == Case::BadSignature {
        tamper_signature(&e, &entry)
    } else {
        entry
    };
    if case == Case::ReplacedQuote {
        stage(floor - 1, deadline, 3).unwrap().unwrap();
    }
    if case == Case::StaleQuote {
        e.ledger().with_mut(|l| l.timestamp = deadline);
    }
    if case == Case::Expired {
        e.ledger()
            .with_mut(|l| l.sequence_number = EXPIRATION_LEDGER + 1);
    }
    if case == Case::Tamper {
        let mut forged = terms.clone();
        forged.min_credit = 1;
        root.set(2, forged.into_val(&e));
    }
    let snapshot = || {
        let a = TokenClient::new(&e, &input);
        let b = TokenClient::new(&e, &output);
        let reserves: (i128, i128) =
            e.invoke_contract(&pool, &sym("get_reserves"), soroban_sdk::vec![&e]);
        (
            a.balance(&owner),
            b.balance(&owner),
            a.balance(&pool),
            b.balance(&pool),
            reserves,
        )
    };
    let before = snapshot();
    e.set_auths(std::slice::from_ref(&entry));
    let result = e.try_invoke_contract::<Vec<i128>, Error>(&target, &sym(name), root.clone());
    let cost = e.cost_estimate().resources();
    println!(
        "cpu={} memory={} auth_bytes={}",
        cost.instructions,
        cost.mem_bytes,
        entry.to_xdr(Limits::none()).unwrap().len()
    );
    println!("{case:?}: input={amount}, quoted={out}, result={result:?}");
    match case {
        Case::Direct | Case::Protected => {
            assert_eq!(result.unwrap().unwrap(), quote);
            let (a, b, c, d, reserves) = snapshot();
            assert_eq!(
                (before.0 - a, b - before.1, c - before.2, before.3 - d),
                (amount, out, amount, out)
            );
            let token0: Address = e.invoke_contract(&pool, &sym("token_0"), soroban_sdk::vec![&e]);
            assert_eq!(reserves, if token0 == input { (c, d) } else { (d, c) });
            if case == Case::Protected {
                // A fresh signature cannot reuse a consumed quote.
                let second = signed_entry(&e, &owner, &[rule; 4], &[&key], 4, tree);
                let after = snapshot();
                e.set_auths(&[second]);
                let retry = e.try_invoke_contract::<Vec<i128>, Error>(&target, &sym(name), root);
                assert_eq!(
                    retry.unwrap_err().unwrap(),
                    Error::from_contract_error(4304)
                );
                assert_eq!(snapshot(), after);
                if let Ok(file) = std::env::var("CODEPIN_SOROSWAP_VECTOR") {
                    let id = |a: &Address| a.to_string().to_string();
                    let data = serde_json::json!({
                        "guard":id(&guard),"owner":id(&owner),"pool":id(&pool),"input":id(&input),
                        "output":id(&output),"adapter":id(&adapter),"factory":id(&factory),"router":id(&router),
                        "amount":amount.to_string(),"minimum":out.to_string(),"deadline":deadline,
                        "invocation":entry.root_invocation.to_xdr_base64(Limits::none()).unwrap()
                    });
                    std::fs::write(file, data.to_string()).unwrap();
                }
            }
        }
        _ => {
            match case {
                Case::Expired => {
                    assert_rejected_with(&e, &format!("{result:?}"), "Error(Auth, InvalidInput)")
                }
                Case::Tamper | Case::BadSignature | Case::WrongDeadline | Case::ReplacedQuote => {
                    assert_rejected_with(&e, &format!("{result:?}"), AUTH_FAILED)
                }
                _ => {
                    let code = match case {
                        Case::Debit => 4206,
                        Case::Credit => 4207,
                        Case::WrongRouter | Case::WrongPair => 4204,
                        Case::Receiver => 4301,
                        Case::WrongFactory => 4302,
                        Case::WrongPool => 4303,
                        Case::RouterFloor => 507,
                        Case::NoQuote
                        | Case::ForgedStage
                        | Case::InvalidFloor
                        | Case::LongQuote => 4304,
                        Case::StaleQuote => 4305,
                        _ => unreachable!(),
                    };
                    assert_eq!(
                        result.unwrap_err().unwrap(),
                        Error::from_contract_error(code)
                    );
                }
            }
            assert_eq!(snapshot(), before);
            if case == Case::Debit || case == Case::Credit {
                // A rejected economic check must roll back the adapter's quote
                // consumption too. Retry only with a fresh signature on new terms.
                let mut corrected = terms.clone();
                corrected.max_debit = amount;
                corrected.min_credit = out;
                root.set(2, corrected.into_val(&e));
                let revised =
                    invocation_with(&guard, name, vals(&root), tree.sub_invocations.to_vec());
                let fresh = signed_entry(&e, &owner, &[rule; 4], &[&key], 5, revised);
                e.set_auths(&[fresh]);
                let retry = e.invoke_contract::<Vec<i128>>(&guard, &sym(name), root);
                assert_eq!(retry, quote);
                let after = snapshot();
                assert_eq!((before.0 - after.0, after.1 - before.1), (amount, out));
            }
        }
    }
}
#[test]
fn direct() {
    run(Case::Direct)
}
#[test]
fn protected() {
    run(Case::Protected)
}
#[test]
fn debit() {
    run(Case::Debit)
}
#[test]
fn credit() {
    run(Case::Credit)
}
#[test]
fn wrong_router() {
    run(Case::WrongRouter)
}
#[test]
fn wrong_pair() {
    run(Case::WrongPair)
}
#[test]
fn tamper() {
    run(Case::Tamper)
}
#[test]
fn wrong_pool() {
    run(Case::WrongPool)
}
#[test]
fn router_floor() {
    run(Case::RouterFloor)
}
#[test]
fn wrong_factory() {
    run(Case::WrongFactory)
}
#[test]
fn receiver() {
    run(Case::Receiver)
}
#[test]
fn bad_signature() {
    run(Case::BadSignature)
}
#[test]
fn expired() {
    run(Case::Expired)
}
#[test]
fn wrong_deadline() {
    run(Case::WrongDeadline)
}
#[test]
fn no_quote() {
    run(Case::NoQuote)
}
#[test]
fn quote_at_deadline() {
    run(Case::StaleQuote)
}
#[test]
fn zero_floor() {
    run(Case::InvalidFloor)
}
#[test]
fn deadline_over_one_hour() {
    run(Case::LongQuote)
}
#[test]
fn forged_stage() {
    run(Case::ForgedStage)
}
#[test]
fn replaced_quote() {
    run(Case::ReplacedQuote)
}
