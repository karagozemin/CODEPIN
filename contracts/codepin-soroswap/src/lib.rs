#![no_std]
// Experimental single-hop adapter. Do not fund it or give it allowances.
// A temporary quote is not authority to transfer. The owner must separately
// authorize the complete SwapGuard -> adapter -> router -> SAC invocation.
use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, panic_with_error, symbol_short, vec,
    Address, Env, Executable, Vec,
};

#[contractclient(name = "Soroswap")]
pub trait Exchange {
    fn get_factory(env: Env) -> Address;
    fn router_pair_for(env: Env, token_a: Address, token_b: Address) -> Address;
    fn swap_exact_tokens_for_tokens(
        env: Env,
        amount_in: i128,
        amount_out_min: i128,
        path: Vec<Address>,
        to: Address,
        deadline: u64,
    ) -> Vec<i128>;
}

#[contracterror]
#[derive(Clone, Copy)]
pub enum AdapterError {
    Route = 4301,
    Factory = 4302,
    Pool = 4303,
    MissingQuote = 4304,
    Deadline = 4305,
    Floor = 4306,
}

#[contract]
pub struct Adapter;

#[contractimpl]
impl Adapter {
    pub fn __constructor(env: Env, exchange: Address, factory: Address) {
        env.storage()
            .instance()
            .set(&symbol_short!("market"), &(exchange, factory));
    }

    // One slot per owner. A replacement cannot change the signed router child.
    // The host removes expired temporary entries. Enforce wall time independently.
    pub fn stage(env: Env, owner: Address, floor: i128, deadline: u64) {
        owner.require_auth();
        if floor < 1 {
            panic_with_error!(&env, AdapterError::Floor);
        }
        let now = env.ledger().timestamp();
        if deadline <= now || deadline - now > 3600 {
            panic_with_error!(&env, AdapterError::Deadline);
        }
        env.storage().temporary().set(&owner, &(floor, deadline));
    }

    pub fn swap(
        env: Env,
        owner: Address,
        receiver: Address,
        pool: Address,
        input: Address,
        output: Address,
        amount: i128,
    ) -> Vec<i128> {
        owner.require_auth();
        if receiver != owner
            || input == output
            || amount < 1
            || input.executable() != Some(Executable::StellarAsset)
            || output.executable() != Some(Executable::StellarAsset)
        {
            panic_with_error!(&env, AdapterError::Route);
        }
        let quotes = env.storage().temporary();
        let (floor, deadline): (i128, u64) = quotes
            .get(&owner)
            .unwrap_or_else(|| panic_with_error!(&env, AdapterError::MissingQuote));
        if env.ledger().timestamp() >= deadline {
            panic_with_error!(&env, AdapterError::Deadline);
        }
        quotes.remove(&owner);
        let (exchange, factory): (Address, Address) = env
            .storage()
            .instance()
            .get(&symbol_short!("market"))
            .unwrap();
        let market = Soroswap::new(&env, &exchange);
        if market.get_factory() != factory {
            panic_with_error!(&env, AdapterError::Factory);
        }
        if market.router_pair_for(&input, &output) != pool {
            panic_with_error!(&env, AdapterError::Pool);
        }
        market.swap_exact_tokens_for_tokens(
            &amount,
            &floor,
            &vec![&env, input, output],
            &owner,
            &deadline,
        )
    }
}
