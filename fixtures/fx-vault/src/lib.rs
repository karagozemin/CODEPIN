//! Test fixture: vault whose `deposit` pulls tokens from the depositor, so the
//! depositor's authorization is needed at two levels (vault + token). Used for
//! R7/G2/D6. Not production code.
#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env};

#[contracttype]
pub enum Key {
    Balance(Address),
}

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    pub fn deposit(e: Env, from: Address, token: Address, amount: i128) -> i128 {
        from.require_auth();
        token::Client::new(&e, &token).transfer(&from, &e.current_contract_address(), &amount);
        let key = Key::Balance(from);
        let bal: i128 = e.storage().persistent().get(&key).unwrap_or(0) + amount;
        e.storage().persistent().set(&key, &bal);
        bal
    }

    pub fn balance(e: Env, of: Address) -> i128 {
        e.storage().persistent().get(&Key::Balance(of)).unwrap_or(0)
    }
}
