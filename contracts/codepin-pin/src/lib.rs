// CODEPIN pin policy: Architecture D spike.
//
// Installed on an OZ smart account's CallContract(<account itself>) rule, the
// rule that covers the account's own `execute(target, target_fn, target_args)`
// context. On enforce it reads `target` and `target_fn` from the execute args
// and requires, from a per-(account, rule) configuration map:
//   target -> (allowed Wasm hashes, allowed function names)
// that the target is listed, the function is listed, and the target's
// executable *right now* is one of the listed Wasm hashes.
//
// Configuration-bound, not signature-bound: the check reads the account's
// configuration at enforce time, not something the signer signed. It runs in
// the account's __check_auth, before `execute` invokes the target, so the
// target's frame has not started when the hash is read. Other policies and
// verifiers on the same authorization can still run after this check and
// before the invoke (documented limitation, test D7).
//
// Signer non-weakening: OZ requires every rule signer only when a rule has no
// policies. Adding this policy to a policy-less rule would therefore lower the
// requirement to "whatever the policies demand". When this is the rule's only
// policy, enforce requires every rule signer (the requirement the rule had
// before). In every case it requires at least one authenticated signer.
//
// Function arguments are not constrained. StellarAsset targets never match
// (their executable is not Wasm). Test-spike code; not audited.
#![no_std]
use soroban_sdk::{
    auth::{Context, ContractContext},
    contract, contracterror, contractimpl, contracttype, panic_with_error, Address, BytesN, Env,
    Executable, Map, Symbol, TryFromVal, Vec,
};
use stellar_accounts::{
    policies::Policy,
    smart_account::{ContextRule, ContextRuleType, Signer},
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum PinError {
    NotInstalled = 4101,
    NotExecute = 4102,
    MalformedArgs = 4103,
    TargetNotAllowed = 4104,
    FnNotAllowed = 4105,
    ExecutableNotAllowed = 4106,
    NoSigners = 4107,
    NotAllSigners = 4108,
    AlreadyInstalled = 4109,
    BadConfig = 4110,
    WrongRuleType = 4111,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PinTarget {
    pub executables: Vec<BytesN<32>>,
    pub fns: Vec<Symbol>,
}

#[contracttype]
enum Key {
    Config(Address, u32),
}

const TTL_THRESHOLD: u32 = 17_280 * 7;
const TTL_EXTEND: u32 = 17_280 * 30;

#[contract]
pub struct CodepinPin;

#[contractimpl]
impl Policy for CodepinPin {
    type AccountParams = Map<Address, PinTarget>;

    fn enforce(
        e: &Env,
        context: Context,
        authenticated_signers: Vec<Signer>,
        context_rule: ContextRule,
        smart_account: Address,
    ) {
        // Signers first: never lower the rule's prior signer requirement.
        if authenticated_signers.is_empty() {
            panic_with_error!(e, PinError::NoSigners);
        }
        if context_rule.policies.len() == 1
            && authenticated_signers.len() != context_rule.signers.len()
        {
            panic_with_error!(e, PinError::NotAllSigners);
        }

        // Only the account's own `execute` passes. Every other self-call
        // (rule/signer/policy management, upgrade) is rejected.
        let args = match context {
            Context::Contract(ContractContext {
                contract,
                fn_name,
                args,
            }) if contract == smart_account && fn_name == Symbol::new(e, "execute") => args,
            _ => panic_with_error!(e, PinError::NotExecute),
        };
        if args.len() != 3 {
            panic_with_error!(e, PinError::MalformedArgs);
        }
        let target = Address::try_from_val(e, &args.get_unchecked(0))
            .unwrap_or_else(|_| panic_with_error!(e, PinError::MalformedArgs));
        let target_fn = Symbol::try_from_val(e, &args.get_unchecked(1))
            .unwrap_or_else(|_| panic_with_error!(e, PinError::MalformedArgs));

        let key = Key::Config(smart_account.clone(), context_rule.id);
        let config: Map<Address, PinTarget> = e
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| panic_with_error!(e, PinError::NotInstalled));
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);

        let entry = config
            .get(target.clone())
            .unwrap_or_else(|| panic_with_error!(e, PinError::TargetNotAllowed));
        if !entry.fns.contains(target_fn) {
            panic_with_error!(e, PinError::FnNotAllowed);
        }
        match target.executable() {
            Some(Executable::Wasm(h)) if entry.executables.contains(&h) => {}
            _ => panic_with_error!(e, PinError::ExecutableNotAllowed),
        }
    }

    fn install(
        e: &Env,
        install_params: Map<Address, PinTarget>,
        context_rule: ContextRule,
        smart_account: Address,
    ) {
        smart_account.require_auth();
        if context_rule.context_type != ContextRuleType::CallContract(smart_account.clone()) {
            panic_with_error!(e, PinError::WrongRuleType);
        }
        if install_params.is_empty() {
            panic_with_error!(e, PinError::BadConfig);
        }
        for (target, t) in install_params.iter() {
            if target == smart_account
                || target == e.current_contract_address()
                || t.executables.is_empty()
                || t.fns.is_empty()
            {
                panic_with_error!(e, PinError::BadConfig);
            }
        }
        let key = Key::Config(smart_account, context_rule.id);
        if e.storage().persistent().has(&key) {
            panic_with_error!(e, PinError::AlreadyInstalled);
        }
        e.storage().persistent().set(&key, &install_params);
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
    }

    fn uninstall(e: &Env, context_rule: ContextRule, smart_account: Address) {
        smart_account.require_auth();
        e.storage()
            .persistent()
            .remove(&Key::Config(smart_account, context_rule.id));
    }
}

#[contractimpl]
impl CodepinPin {
    pub fn config(e: Env, smart_account: Address, rule_id: u32) -> Option<Map<Address, PinTarget>> {
        e.storage()
            .persistent()
            .get(&Key::Config(smart_account, rule_id))
    }
}
