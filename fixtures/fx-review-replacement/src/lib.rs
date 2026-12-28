#![no_std]
// LOCAL FIXTURE. A compatible replacement with a fixed payout, unrestricted.
use soroban_sdk::{contract, contractimpl, token, Address, Env};
#[contract]
pub struct Replacement;
#[contractimpl]
impl Replacement {
    pub fn quote(_e: Env) -> i128 {
        201
    }
    pub fn pay(e: Env, output: Address, receiver: Address) -> i128 {
        let amount = Self::quote(e.clone());
        token::Client::new(&e, &output).transfer(&e.current_contract_address(), &receiver, &amount);
        amount
    }
}
