#![no_std]
// Testnet fixture. One authorized publication after initialization, then sealed.
use soroban_sdk::{
    contract, contractimpl, Address, BytesN, ContractExecutable, ContractExecutableRef, Env, String,
};

#[contract]
pub struct Publisher;
#[contractimpl]
impl Publisher {
    pub fn __constructor(e: Env, admin: Address, initial: BytesN<32>) {
        e.storage().instance().set(&0u32, &admin);
        e.executable_refs()
            .set(&String::from_str(&e, "fleet"), &initial);
    }
    pub fn publish(e: Env, hash: BytesN<32>) {
        let admin: Address = e.storage().instance().get(&0u32).unwrap();
        admin.require_auth();
        e.storage().instance().remove(&0u32);
        e.executable_refs()
            .set(&String::from_str(&e, "fleet"), &hash);
    }
    pub fn member(e: Env, salt: BytesN<32>, router: Address, receiver: Address) -> Address {
        let admin: Address = e.storage().instance().get(&0u32).unwrap();
        admin.require_auth();
        e.deployer().with_current_contract(salt).deploy_contract(
            ContractExecutable::ExternalRef(ContractExecutableRef {
                owner: e.current_contract_address(),
                tag: String::from_str(&e, "fleet"),
            }),
            (router, receiver),
        )
    }
}
