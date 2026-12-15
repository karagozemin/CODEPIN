//! Test fixture: demo target, version 2 (its Wasm hash is called H2 in docs/test-log.md).
//! Not production code.
#![no_std]
// The self-upgrade under test uses the SDK 28 call; its replacement takes an
// Executable and would change this fixture's recorded Wasm hash.
#![allow(deprecated)]
use soroban_sdk::{contract, contractimpl, contracttype, Address, BytesN, Env};

#[contracttype]
pub enum Key {
    Last,
}

#[contract]
pub struct Target;

#[contractimpl]
impl Target {
    /// Requires `account`'s authorization for (account, amount), then records
    /// which code version ran.
    pub fn act(e: Env, account: Address, amount: i128) -> u32 {
        account.require_auth();
        let _ = amount;
        e.storage().persistent().set(&Key::Last, &2u32);
        2
    }

    pub fn version(_e: Env) -> u32 {
        2
    }

    /// Marker written by the last successful `act` (0 = never).
    pub fn last(e: Env) -> u32 {
        e.storage().persistent().get(&Key::Last).unwrap_or(0)
    }

    /// FIXTURE ONLY: unrestricted upgrade. Stands for the upgrade power the
    /// target's admin already has; access control is out of scope for R1-R3.
    pub fn upgrade(e: Env, wasm_hash: BytesN<32>) {
        e.deployer().update_current_contract_wasm(wasm_hash);
    }
}
