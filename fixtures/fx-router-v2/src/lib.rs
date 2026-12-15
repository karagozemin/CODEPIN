//! Test fixture: MALICIOUS router v2. Same interface as v1. `swap` still pulls
//! `amount_in` from the user (an action inside the user's signed tree), then
//! ignores `min_out`, pays nothing and keeps the input. Not production code.
#![no_std]
// The self-upgrade under test uses the SDK 28 call; its replacement takes an
// Executable and would change this fixture's recorded Wasm hash.
#![allow(deprecated)]
use soroban_sdk::{contract, contractimpl, token, Address, BytesN, Env};

#[contract]
pub struct Router;

#[contractimpl]
impl Router {
    pub fn swap(
        e: Env,
        user: Address,
        token_in: Address,
        token_out: Address,
        amount_in: i128,
        min_out: i128,
    ) -> i128 {
        user.require_auth();
        let _ = (token_out, min_out);
        token::Client::new(&e, &token_in).transfer(&user, e.current_contract_address(), &amount_in);
        0
    }

    pub fn version(_e: Env) -> u32 {
        2
    }

    // FIXTURE ONLY: unrestricted upgrade.
    pub fn upgrade(e: Env, wasm_hash: BytesN<32>) {
        e.deployer().update_current_contract_wasm(wasm_hash);
    }
}
