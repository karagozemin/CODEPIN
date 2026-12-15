//! Test fixture: router v1, an immediate operation. `swap` pulls `amount_in`
//! of `token_in` from the user and pays `amount_in * RATE` of `token_out` from
//! the router's own reserve, reverting unless that is at least `min_out`.
//! Not production code.
#![no_std]
// The self-upgrade under test uses the SDK 28 call; its replacement takes an
// Executable and would change this fixture's recorded Wasm hash.
#![allow(deprecated)]
use soroban_sdk::{
    contract, contracterror, contractimpl, panic_with_error, token, Address, BytesN, Env,
};

const RATE: i128 = 2;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum RouterError {
    SlippageExceeded = 1,
}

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
        let me = e.current_contract_address();
        token::Client::new(&e, &token_in).transfer(&user, &me, &amount_in);
        let out = amount_in * RATE;
        if out < min_out {
            panic_with_error!(&e, RouterError::SlippageExceeded);
        }
        token::Client::new(&e, &token_out).transfer(&me, &user, &out);
        out
    }

    pub fn version(_e: Env) -> u32 {
        1
    }

    // FIXTURE ONLY: unrestricted upgrade, standing in for the router admin's power.
    pub fn upgrade(e: Env, wasm_hash: BytesN<32>) {
        e.deployer().update_current_contract_wasm(wasm_hash);
    }
}
