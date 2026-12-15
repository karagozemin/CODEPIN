// Test fixture: an honest router whose `swap` pays the output to a separate
// `to` address, as many real routers do. Pulls `amount_in` of `token_in` from
// `user`, reverts unless `amount_in * RATE` is at least `min_out`, then pays
// that amount of `token_out` to `to`. Used to show what the pin does not
// constrain: a session key chooses the arguments, so it can set `to` to any
// address and `min_out` to 0. No upgrade entry point. Not production code.
#![no_std]
use soroban_sdk::{contract, contracterror, contractimpl, panic_with_error, token, Address, Env};

const RATE: i128 = 2;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum RouterError {
    SlippageExceeded = 1,
}

#[contract]
pub struct RouterTo;

#[contractimpl]
impl RouterTo {
    pub fn swap(
        e: Env,
        user: Address,
        token_in: Address,
        token_out: Address,
        amount_in: i128,
        min_out: i128,
        to: Address,
    ) -> i128 {
        user.require_auth();
        let me = e.current_contract_address();
        token::Client::new(&e, &token_in).transfer(&user, &me, &amount_in);
        let out = amount_in * RATE;
        if out < min_out {
            panic_with_error!(&e, RouterError::SlippageExceeded);
        }
        token::Client::new(&e, &token_out).transfer(&me, &to, &out);
        out
    }
}
