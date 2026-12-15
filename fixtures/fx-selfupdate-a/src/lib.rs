//! Test fixture for R3: self-update probe, code A. Not production code.
#![no_std]
// The self-upgrade under test uses the SDK 28 call; its replacement takes an
// Executable and would change this fixture's recorded Wasm hash.
#![allow(deprecated)]
use soroban_sdk::{contract, contractimpl, Address, BytesN, Env, Executable};

#[contract]
pub struct SelfUpdateA;

#[contractimpl]
impl SelfUpdateA {
    /// Identifier compiled into this code: 10 = A, 11 = B.
    pub fn id(_e: Env) -> u32 {
        10
    }

    /// Updates own Wasm to `new_hash`, then reports (identifier of the code
    /// still running this frame, executable observed after the update).
    pub fn go(e: Env, new_hash: BytesN<32>) -> (u32, Option<Executable>) {
        e.deployer().update_current_contract_wasm(new_hash);
        let observed = e.current_contract_address().executable();
        (10, observed)
    }

    /// Executable of another address, observed from inside this frame.
    pub fn exec_of(_e: Env, who: Address) -> Option<Executable> {
        who.executable()
    }
}
