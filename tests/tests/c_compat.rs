//! C1/C2: SDK 28 executable APIs at runtime on the local host (soroban-env-host 28.x).
use codepin_tests::{harness::hex32, wasm};
use soroban_sdk::{BytesN, Env, Executable, String};

mod compat {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_compat.wasm");
}

#[test]
fn c1_executable_reports_wasm_hash_and_accepts_executable_arg() {
    let e = Env::default();
    let h1 = e.deployer().upload_contract_wasm(wasm::TARGET_V1);
    let h2 = e.deployer().upload_contract_wasm(wasm::TARGET_V2);
    let target = e.register(wasm::TARGET_V1, ());
    let compat = compat::Client::new(&e, &e.register(wasm::COMPAT, ()));
    std::println!("[C1] H={} H2={}", hex32(&h1), hex32(&h2));

    let got = compat.exec_of(&target);
    std::println!("[C1] exec_of(target)={got:?}");
    assert_eq!(got, Some(compat::Executable::Wasm(h1.clone())));
    assert!(compat.matches(&target, &compat::Executable::Wasm(h1.clone())));
    assert!(!compat.matches(&target, &compat::Executable::Wasm(h2.clone())));
    // Same check from the test side (SDK type, not the imported one).
    assert_eq!(target.executable(), Some(Executable::Wasm(h1)));
}

#[test]
fn c2_external_ref_resolves_and_follows_owner_updates() {
    let e = Env::default();
    let h1 = e.deployer().upload_contract_wasm(wasm::TARGET_V1);
    let h2 = e.deployer().upload_contract_wasm(wasm::TARGET_V2);
    let owner = compat::Client::new(&e, &e.register(wasm::COMPAT, ()));
    let tag = String::from_str(&e, "fleet");

    owner.publish(&tag, &h1);
    let child = owner.deploy_ref(&tag, &BytesN::from_array(&e, &[7; 32]));
    let before = child.executable();
    std::println!("[C2] child={child:?} executable(before)={before:?}");
    assert_eq!(before, Some(Executable::Wasm(h1)));

    // Fleet-wide update by the reference owner; child's own instance untouched.
    owner.publish(&tag, &h2);
    let after = child.executable();
    std::println!("[C2] executable(after owner update)={after:?}");
    assert_eq!(after, Some(Executable::Wasm(h2)));
}
