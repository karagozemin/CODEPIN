//! CODEPIN Route Guard (Architecture B): signature-bound executable pinning for one-off authorizations.
//!
//! `call(account, target, expected, func, args)`:
//! 1. `account.require_auth()`: the account's signed tree contains this node,
//!    so `target`, `expected`, `func` and `args` are all part of what it signed;
//! 2. rejects `target == guard` and any top-level argument equal to the guard;
//! 3. asserts `target.executable() == Some(expected)` (CAP-85 refs resolved by the host);
//! 4. invokes `target.func(args)`. The target's own `require_auth` calls still need
//!    the account's signed child nodes; the guard grants nothing.
//!
//! Only host code runs between step 3 and step 4. The guard has no storage, no
//! admin and no upgrade entry point, and must be deployed directly from its
//! Wasm hash (never as a CAP-85 ExternalRef).
//!
//! Known limit (confused deputy): the guard is the direct invoker of every
//! target, so anything granted to the guard's address is usable by anyone.
//! The top-level argument check is partial; nested occurrences are not
//! detected. The guard must hold nothing and be granted nothing.
#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, panic_with_error, Address, Env, Executable, Symbol,
    TryFromVal, Val, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum GuardError {
    /// The target's current executable is not the signed `expected` one.
    ExecutableMismatch = 1,
    /// The guard may not call itself.
    TargetIsGuard = 2,
    /// A top-level argument is the guard's own address.
    GuardAddressInArgs = 3,
}

#[contract]
pub struct CodepinGuard;

#[contractimpl]
impl CodepinGuard {
    pub fn call(
        e: Env,
        account: Address,
        target: Address,
        expected: Executable,
        func: Symbol,
        args: Vec<Val>,
    ) -> Val {
        account.require_auth();

        let me = e.current_contract_address();
        if target == me {
            panic_with_error!(&e, GuardError::TargetIsGuard);
        }
        for arg in args.iter() {
            if let Ok(addr) = Address::try_from_val(&e, &arg) {
                if addr == me {
                    panic_with_error!(&e, GuardError::GuardAddressInArgs);
                }
            }
        }

        if target.executable() != Some(expected) {
            panic_with_error!(&e, GuardError::ExecutableMismatch);
        }
        e.invoke_contract::<Val>(&target, &func, args)
    }
}
