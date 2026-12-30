#![no_std]
// Local compatibility fixture only. Never grant the adapter assets or permissions.
// SwapGuard checks the signed net limits. The owner also signs the exact Soroswap
// child call (one hop, same payer and recipient, router floor and deadline).
use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, panic_with_error, symbol_short, vec,
    Address, Env, Vec,
};

#[contractclient(name = "RouterClient")]
pub trait Router {
    fn get_factory(e: Env) -> Address;
    fn router_pair_for(e: Env, input: Address, output: Address) -> Address;
    fn swap_exact_tokens_for_tokens(
        e: Env,
        amount: i128,
        floor: i128,
        path: Vec<Address>,
        to: Address,
        deadline: u64,
    ) -> Vec<i128>;
}

#[contracterror]
#[derive(Clone, Copy)]
pub enum RouteError {
    InvalidTerms = 4301,
    WrongFactory = 4302,
    WrongPool = 4303,
}

#[contract]
pub struct SingleHop;

#[contractimpl]
impl SingleHop {
    pub fn __constructor(e: Env, router: Address, factory: Address, floor: i128, deadline: u64) {
        assert!(floor > 0 && deadline > e.ledger().timestamp());
        e.storage()
            .instance()
            .set(&symbol_short!("route"), &(router, factory, floor, deadline));
    }

    pub fn swap(
        e: Env,
        owner: Address,
        receiver: Address,
        pool: Address,
        input: Address,
        output: Address,
        amount: i128,
    ) -> Vec<i128> {
        owner.require_auth();
        if owner != receiver || input == output || amount <= 0 {
            panic_with_error!(&e, RouteError::InvalidTerms);
        }
        let (router, factory, floor, deadline): (Address, Address, i128, u64) =
            e.storage().instance().get(&symbol_short!("route")).unwrap();
        let client = RouterClient::new(&e, &router);
        if client.get_factory() != factory {
            panic_with_error!(&e, RouteError::WrongFactory);
        }
        if client.router_pair_for(&input, &output) != pool {
            panic_with_error!(&e, RouteError::WrongPool);
        }
        client.swap_exact_tokens_for_tokens(
            &amount,
            &floor,
            &vec![&e, input, output],
            &owner,
            &deadline,
        )
    }
}
