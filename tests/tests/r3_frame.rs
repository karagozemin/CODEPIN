//! R3: after `update_current_contract_wasm`, the running frame keeps executing
//! its original code; the instance (and `executable()`) already reports the
//! new hash; later frames run the new code.
use codepin_tests::{harness::hex32, wasm};
use soroban_sdk::{Env, Executable};

mod a {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/fx_selfupdate_a.wasm");
}

#[test]
fn r3_frame_keeps_old_code_after_self_update() {
    let e = Env::default();
    let ha = e.deployer().upload_contract_wasm(wasm::SELFUPDATE_A);
    let hb = e.deployer().upload_contract_wasm(wasm::SELFUPDATE_B);
    let addr = e.register(wasm::SELFUPDATE_A, ());
    let c = a::Client::new(&e, &addr);
    std::println!(
        "[R3] contract={addr:?} H_A={} H_B={}",
        hex32(&ha),
        hex32(&hb)
    );
    assert_eq!(c.id(), 10);

    let (ran, observed) = c.go(&hb);
    std::println!("[R3] go() returned id={ran} observed_in_frame={observed:?}");
    assert_eq!(
        ran, 10,
        "code A should still be running in the updating frame"
    );
    assert_eq!(observed, Some(a::Executable::Wasm(hb.clone())));

    let next = c.id();
    std::println!(
        "[R3] next frame id={next} executable={:?}",
        addr.executable()
    );
    assert_eq!(next, 11, "a new frame should run code B");
    assert_eq!(addr.executable(), Some(Executable::Wasm(hb)));
}
