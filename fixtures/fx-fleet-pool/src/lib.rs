#![no_std]
// Testnet only. Fixed base-unit payout to one disposable receiver.
use soroban_sdk::{contract, contractimpl, token, Address, Env};
#[contract]
pub struct Pool;
#[contractimpl]
impl Pool {
    pub fn __constructor(e: Env, router: Address, receiver: Address) {
        e.storage().instance().set(&0u32, &(router, receiver));
    }
    pub fn quote(_e: Env) -> i128 {
        200
    }
    pub fn pay(e: Env, output: Address, receiver: Address) -> i128 {
        let (router, allowed): (Address, Address) = e.storage().instance().get(&0u32).unwrap();
        router.require_auth();
        assert_eq!(receiver, allowed);
        let amount = Self::quote(e.clone());
        token::Client::new(&e, &output).transfer(&e.current_contract_address(), &receiver, &amount);
        amount
    }
}
