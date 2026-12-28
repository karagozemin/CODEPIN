#![no_std]
// LOCAL FIXTURE. Deliberately delegates pricing to a mutable pool.
use soroban_sdk::{contract, contractimpl, token, vec, Address, Env, IntoVal, Symbol};
#[contract]
pub struct Router;
#[contractimpl]
impl Router {
    pub fn swap(
        e: Env,
        owner: Address,
        receiver: Address,
        pool: Address,
        input: Address,
        output: Address,
        amount: i128,
    ) -> i128 {
        owner.require_auth();
        token::Client::new(&e, &input).transfer(&owner, &pool, &amount);
        e.invoke_contract(
            &pool,
            &Symbol::new(&e, "pay"),
            vec![&e, output.into_val(&e), receiver.into_val(&e)],
        )
    }
}
