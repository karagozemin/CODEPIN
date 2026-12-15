//! Test fixture for G9 (guard authority / confused deputy). Not production code.
//! Models third-party contracts that grant authority to an address, which a
//! user might (wrongly) set to the CODEPIN guard.
#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env, Vec};

#[contracttype]
pub enum Key {
    Admin,
    Flag,
    Pokes,
}

#[contract]
pub struct Deputy;

#[contractimpl]
impl Deputy {
    // FIXTURE ONLY: unauthenticated one-time init.
    pub fn init(e: Env, admin: Address) {
        e.storage().instance().set(&Key::Admin, &admin);
    }

    // G9(b): requires auth from every address in a Vec argument.
    pub fn poke(e: Env, who: Vec<Address>) -> u32 {
        for a in who.iter() {
            a.require_auth();
        }
        let n: u32 = e.storage().instance().get(&Key::Pokes).unwrap_or(0) + 1;
        e.storage().instance().set(&Key::Pokes, &n);
        n
    }

    // G9(c): admin-only action; the admin address comes from storage.
    pub fn admin_action(e: Env) -> u32 {
        let admin: Address = e.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        e.storage().instance().set(&Key::Flag, &1u32);
        1
    }

    // G9(d2): moves tokens out of the stored admin's balance.
    pub fn sweep(e: Env, token: Address, to: Address, amount: i128) {
        let admin: Address = e.storage().instance().get(&Key::Admin).unwrap();
        token::Client::new(&e, &token).transfer(&admin, &to, &amount);
    }

    pub fn flag(e: Env) -> u32 {
        e.storage().instance().get(&Key::Flag).unwrap_or(0)
    }
}
