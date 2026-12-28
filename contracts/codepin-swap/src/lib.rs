#![no_std]
// Opt-in V2. One explicit swap ABI. Never grant this address assets or permissions.
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, token, vec, Address,
    Env, Executable, IntoVal, Symbol, Val, Vec,
};

#[contracttype]
#[derive(Clone)]
pub struct Terms {
    pub pool: Address,
    pub receiver: Address,
    pub input: Address,
    pub output: Address,
    pub amount: i128,
    pub max_debit: i128,
    pub min_credit: i128,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum SwapError {
    InvalidTerms = 4201,
    InvalidPins = 4202,
    UnsupportedToken = 4203,
    ChangedBefore = 4204,
    ChangedAfter = 4205,
    ExcessDebit = 4206,
    ShortCredit = 4207,
    Arithmetic = 4208,
}

type Pins = Vec<(Address, Executable)>;

fn check(e: &Env, pins: &Pins, error: SwapError) {
    for (address, expected) in pins.iter() {
        if address.executable() != Some(expected) {
            panic_with_error!(e, error);
        }
    }
}

fn validate(e: &Env, owner: &Address, router: &Address, t: &Terms, pins: &Pins) {
    let me = e.current_contract_address();
    if t.input == t.output
        || router == &t.pool
        || owner == &me
        || t.receiver == me
        || t.amount <= 0
        || t.max_debit <= 0
        || t.min_credit <= 0
    {
        panic_with_error!(e, SwapError::InvalidTerms);
    }
    if pins.len() < 4 || pins.len() > 8 {
        panic_with_error!(e, SwapError::InvalidPins);
    }
    let mut required = 0;
    let mut last: Option<Address> = None;
    for (address, code) in pins.iter() {
        if address == me || last.as_ref().is_some_and(|a| a >= &address) {
            panic_with_error!(e, SwapError::InvalidPins);
        }
        if address == t.input || address == t.output {
            if code != Executable::StellarAsset {
                panic_with_error!(e, SwapError::UnsupportedToken);
            }
            required += 1;
        } else {
            if !matches!(code, Executable::Wasm(_)) {
                panic_with_error!(e, SwapError::InvalidPins);
            }
            if &address == router || address == t.pool {
                required += 1;
            }
        }
        last = Some(address);
    }
    if required != 4 {
        panic_with_error!(e, SwapError::InvalidPins);
    }
}

#[contract]
pub struct SwapGuard;

#[contractimpl]
impl SwapGuard {
    pub fn swap_v2(
        e: Env,
        owner: Address,
        router: Address,
        terms: Terms,
        pins: Vec<(Address, Executable)>,
    ) -> Val {
        owner.require_auth();
        validate(&e, &owner, &router, &terms, &pins);
        let input = token::Client::new(&e, &terms.input);
        let output = token::Client::new(&e, &terms.output);
        // No token callback until both implementations are known to be built-ins.
        check(&e, &pins, SwapError::ChangedBefore);
        let start_in = input.balance(&owner);
        let start_out = output.balance(&terms.receiver);
        let args = vec![
            &e,
            owner.into_val(&e),
            terms.receiver.into_val(&e),
            terms.pool.into_val(&e),
            terms.input.into_val(&e),
            terms.output.into_val(&e),
            terms.amount.into_val(&e),
        ];
        let function = Symbol::new(&e, "swap");
        check(&e, &pins, SwapError::ChangedBefore);
        let result = e.invoke_contract::<Val>(&router, &function, args);
        let end_in = input.balance(&owner);
        let end_out = output.balance(&terms.receiver);
        check(&e, &pins, SwapError::ChangedAfter);
        let debit = start_in
            .checked_sub(end_in)
            .unwrap_or_else(|| panic_with_error!(&e, SwapError::Arithmetic));
        let credit = end_out
            .checked_sub(start_out)
            .unwrap_or_else(|| panic_with_error!(&e, SwapError::Arithmetic));
        if debit > terms.max_debit {
            panic_with_error!(&e, SwapError::ExcessDebit);
        }
        if credit < terms.min_credit {
            panic_with_error!(&e, SwapError::ShortCredit);
        }
        result
    }
}
