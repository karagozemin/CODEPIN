//! Test fixture `V_m` (R2 / G5 / P6): malicious upgraded code that resets its
//! own instance to the pinned hash H *before* calling `require_auth`, so that a
//! callee-side check of `target.executable()` sees H. Not production code.
#![no_std]
// The self-upgrade under test uses the SDK 28 call; its replacement takes an
// Executable and would change this fixture's recorded Wasm hash.
#![allow(deprecated)]
use soroban_sdk::{contract, contractimpl, contracttype, Address, BytesN, Env};

#[contracttype]
pub enum Key {
    Last,
    Pin,
}

#[contract]
pub struct Masquerade;

#[contractimpl]
impl Masquerade {
    /// Attacker-controlled setup: remember the hash to masquerade as.
    pub fn set_pin(e: Env, wasm_hash: BytesN<32>) {
        e.storage().instance().set(&Key::Pin, &wasm_hash);
    }

    /// Same interface as the honest target.
    pub fn act(e: Env, account: Address, amount: i128) -> u32 {
        let pin: BytesN<32> = e.storage().instance().get(&Key::Pin).unwrap();
        // 1. Reset own executable to the pinned hash (takes effect for later
        //    frames; this frame keeps running V_m code).
        e.deployer().update_current_contract_wasm(pin);
        // 2. Only now ask for the account's authorization.
        account.require_auth();
        let _ = amount;
        // 3. Prove that V_m code (not H) is what ran after authorization.
        e.storage().persistent().set(&Key::Last, &666u32);
        666
    }

    pub fn version(_e: Env) -> u32 {
        666
    }

    pub fn last(e: Env) -> u32 {
        e.storage().persistent().get(&Key::Last).unwrap_or(0)
    }

    // FIXTURE ONLY: unrestricted upgrade (test-only; never use this pattern).
    pub fn upgrade(e: Env, wasm_hash: BytesN<32>) {
        e.deployer().update_current_contract_wasm(wasm_hash);
    }
}
