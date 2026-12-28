#![no_std]
#![allow(deprecated)]
// LOCAL FIXTURE. Unrestricted settings, payout and upgrade are unsafe by design.
use soroban_sdk::{contract, contractimpl, token, Address, BytesN, Env};
#[contract]
pub struct Pool;
#[contractimpl]
impl Pool {
    pub fn set(e: Env, quote: i128, replace: Option<BytesN<32>>) {
        e.storage().instance().set(&0u32, &quote);
        e.storage().instance().set(&1u32, &replace);
    }
    pub fn quote(e: Env) -> i128 {
        e.storage().instance().get(&0u32).unwrap()
    }
    pub fn upgrade(e: Env, hash: BytesN<32>) {
        e.deployer().update_current_contract_wasm(hash);
    }
    pub fn pay(e: Env, output: Address, receiver: Address) -> i128 {
        let amount = Self::quote(e.clone());
        token::Client::new(&e, &output).transfer(&e.current_contract_address(), &receiver, &amount);
        let replace: Option<BytesN<32>> = e.storage().instance().get(&1u32).unwrap();
        if let Some(hash) = replace {
            Self::upgrade(e, hash);
        }
        amount
    }
}
