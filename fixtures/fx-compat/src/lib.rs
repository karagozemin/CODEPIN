//! C1/C2 compatibility probe (SDK 28 against host and P30 testnet). Not production code.
#![no_std]
use soroban_sdk::{
    contract, contractimpl, Address, BytesN, ContractExecutable, ContractExecutableRef, Env,
    Executable, String,
};

#[contract]
pub struct Compat;

#[contractimpl]
impl Compat {
    /// C1: `Address::executable()` plus `Executable` accepted as an argument.
    pub fn matches(_e: Env, target: Address, expected: Executable) -> bool {
        target.executable() == Some(expected)
    }

    /// C1: raw read.
    pub fn exec_of(_e: Env, target: Address) -> Option<Executable> {
        target.executable()
    }

    /// C2: publish/overwrite a CAP-85 executable reference owned by this contract.
    pub fn publish(e: Env, tag: String, wasm_hash: BytesN<32>) {
        e.executable_refs().set(&tag, &wasm_hash);
    }

    /// C2: deploy a contract whose executable is ExternalRef(this, tag).
    pub fn deploy_ref(e: Env, tag: String, salt: BytesN<32>) -> Address {
        e.deployer().with_current_contract(salt).deploy_contract(
            ContractExecutable::ExternalRef(ContractExecutableRef {
                owner: e.current_contract_address(),
                tag,
            }),
            (),
        )
    }

    pub fn ping(_e: Env) -> u32 {
        7
    }
}
