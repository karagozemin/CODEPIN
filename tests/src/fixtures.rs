//! Native (non-Wasm) fixtures: a stock OZ smart account and a test-only
//! callee-side pin policy. Neither is a CODEPIN product component.
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype,
    crypto::Hash,
    panic_with_error, Address, Bytes, BytesN, Env, Executable, Map, Val, Vec,
};
use stellar_accounts::{
    policies::Policy,
    smart_account::{
        do_check_auth, AuthDigestPreimage, AuthPayload, ContextRule, ContextRuleType, Signer,
        SmartAccount, SmartAccountError,
    },
    verifiers::{ed25519, Verifier},
};

/// Ed25519 verifier, same as OZ `examples/multisig-smart-account/ed25519-verifier`
/// at 1f88887 (OZ's own `testutils::TestEd25519Verifier` is crate-private).
#[contract]
pub struct Ed25519Verifier;

#[contractimpl]
impl Verifier for Ed25519Verifier {
    type KeyData = BytesN<32>;
    type SigData = BytesN<64>;

    fn verify(e: &Env, hash: Bytes, key_data: BytesN<32>, sig_data: BytesN<64>) -> bool {
        ed25519::verify(e, &hash, &key_data, &sig_data)
    }

    fn canonicalize_key(e: &Env, key_data: BytesN<32>) -> Bytes {
        ed25519::canonicalize_key(e, &key_data)
    }

    fn batch_canonicalize_key(e: &Env, key_data: Vec<BytesN<32>>) -> Vec<Bytes> {
        ed25519::batch_canonicalize_key(e, &key_data)
    }
}

/// Stock OZ smart account at the pinned revision: `__check_auth` delegates to
/// `do_check_auth`, plus the default `SmartAccount` trait. No CODEPIN logic.
#[contract]
pub struct OzAccount;

#[contractimpl]
impl CustomAccountInterface for OzAccount {
    type Error = SmartAccountError;
    type Signature = AuthPayload;

    fn __check_auth(
        e: Env,
        signature_payload: Hash<32>,
        signatures: AuthPayload,
        auth_contexts: Vec<Context>,
    ) -> Result<(), Self::Error> {
        do_check_auth(&e, &signature_payload, &signatures, &auth_contexts)
    }
}

#[contractimpl(contracttrait)]
impl SmartAccount for OzAccount {}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum PinError {
    NoSigners = 9001,
    NotInstalled = 9002,
    ExecutableMismatch = 9003,
    UnsupportedContext = 9004,
}

#[contracttype]
pub enum PinKey {
    Pin(Address, u32),
    /// Executable observed by the last *successful* enforce (evidence the check ran).
    LastSeen(Address, u32),
}

/// TEST-ONLY callee-side pin policy used by R2: on enforce, requires the
/// context's target to currently report `Executable::Wasm(pin)`. This is the
/// minimal shape of a "configuration-bound" pin, used here to test whether
/// it can be masqueraded. It is not the (dropped) Architecture C policy.
#[contract]
pub struct TestPinPolicy;

#[contractimpl]
impl Policy for TestPinPolicy {
    type AccountParams = BytesN<32>;

    fn enforce(
        e: &Env,
        context: Context,
        authenticated_signers: Vec<Signer>,
        context_rule: ContextRule,
        smart_account: Address,
    ) {
        smart_account.require_auth();
        if authenticated_signers.is_empty() {
            panic_with_error!(e, PinError::NoSigners);
        }
        let pin: BytesN<32> = e
            .storage()
            .persistent()
            .get(&PinKey::Pin(smart_account.clone(), context_rule.id))
            .unwrap_or_else(|| panic_with_error!(e, PinError::NotInstalled));
        match context {
            Context::Contract(c) => {
                let seen = c.contract.executable();
                if seen != Some(Executable::Wasm(pin)) {
                    panic_with_error!(e, PinError::ExecutableMismatch);
                }
                e.storage().persistent().set(
                    &PinKey::LastSeen(smart_account, context_rule.id),
                    &seen.unwrap(),
                );
            }
            _ => panic_with_error!(e, PinError::UnsupportedContext),
        }
    }

    fn install(
        e: &Env,
        install_params: BytesN<32>,
        context_rule: ContextRule,
        smart_account: Address,
    ) {
        smart_account.require_auth();
        e.storage().persistent().set(
            &PinKey::Pin(smart_account, context_rule.id),
            &install_params,
        );
    }

    fn uninstall(e: &Env, context_rule: ContextRule, smart_account: Address) {
        smart_account.require_auth();
        e.storage()
            .persistent()
            .remove(&PinKey::Pin(smart_account, context_rule.id));
    }
}

#[contractimpl]
impl TestPinPolicy {
    pub fn last_seen(e: Env, smart_account: Address, rule_id: u32) -> Option<Executable> {
        e.storage()
            .persistent()
            .get(&PinKey::LastSeen(smart_account, rule_id))
    }
}

/// TEST-ONLY: a plain contract used as a token admin (mint via `as_contract`).
#[contract]
pub struct Admin;

#[contractimpl]
impl Admin {}

/// TEST-ONLY bundler for G5: in ONE transaction, first resets `vm` to `h`
/// (V_m's own unrestricted upgrade), then performs a guarded call.
#[contract]
pub struct Bundler;

#[contractimpl]
impl Bundler {
    #[allow(clippy::too_many_arguments)]
    pub fn reset_then_call(
        e: Env,
        vm: Address,
        h: BytesN<32>,
        guard: Address,
        account: Address,
        expected: Executable,
        func: soroban_sdk::Symbol,
        args: Vec<Val>,
    ) -> Val {
        e.invoke_contract::<()>(
            &vm,
            &soroban_sdk::Symbol::new(&e, "upgrade"),
            soroban_sdk::vec![&e, soroban_sdk::IntoVal::into_val(&h, &e)],
        );
        let call_args: Vec<Val> = soroban_sdk::vec![
            &e,
            soroban_sdk::IntoVal::into_val(&account, &e),
            soroban_sdk::IntoVal::into_val(&vm, &e),
            soroban_sdk::IntoVal::into_val(&expected, &e),
            soroban_sdk::IntoVal::into_val(&func, &e),
            soroban_sdk::IntoVal::into_val(&args, &e),
        ];
        e.invoke_contract::<Val>(&guard, &soroban_sdk::Symbol::new(&e, "call"), call_args)
    }
}

// ------------------------------------------------------------------ OZ policy contracts
// Thin wrappers around the OZ policy modules at 1f88887, written like OZ's
// examples/multisig-smart-account/*-policy contracts. Policy logic is OZ's.

use stellar_accounts::policies::{recipient_guard, simple_threshold, spending_limit};

#[contract]
pub struct SpendingLimitPolicy;

#[contractimpl]
impl Policy for SpendingLimitPolicy {
    type AccountParams = spending_limit::SpendingLimitAccountParams;
    fn enforce(
        e: &Env,
        context: Context,
        signers: Vec<Signer>,
        rule: ContextRule,
        account: Address,
    ) {
        spending_limit::enforce(e, &context, &signers, &rule, &account)
    }
    fn install(e: &Env, p: Self::AccountParams, rule: ContextRule, account: Address) {
        spending_limit::install(e, &p, &rule, &account)
    }
    fn uninstall(e: &Env, rule: ContextRule, account: Address) {
        spending_limit::uninstall(e, &rule, &account)
    }
}

#[contract]
pub struct RecipientGuardPolicy;

#[contractimpl]
impl Policy for RecipientGuardPolicy {
    type AccountParams = recipient_guard::RecipientGuardAccountParams;
    fn enforce(
        e: &Env,
        context: Context,
        signers: Vec<Signer>,
        rule: ContextRule,
        account: Address,
    ) {
        recipient_guard::enforce(e, &context, &signers, &rule, &account)
    }
    fn install(e: &Env, p: Self::AccountParams, rule: ContextRule, account: Address) {
        recipient_guard::install(e, &p, &rule, &account)
    }
    fn uninstall(e: &Env, rule: ContextRule, account: Address) {
        recipient_guard::uninstall(e, &rule, &account)
    }
}

#[contract]
pub struct SimpleThresholdPolicy;

#[contractimpl]
impl Policy for SimpleThresholdPolicy {
    type AccountParams = simple_threshold::SimpleThresholdAccountParams;
    fn enforce(
        e: &Env,
        context: Context,
        signers: Vec<Signer>,
        rule: ContextRule,
        account: Address,
    ) {
        simple_threshold::enforce(e, &context, &signers, &rule, &account)
    }
    fn install(e: &Env, p: Self::AccountParams, rule: ContextRule, account: Address) {
        simple_threshold::install(e, &p, &rule, &account)
    }
    fn uninstall(e: &Env, rule: ContextRule, account: Address) {
        simple_threshold::uninstall(e, &rule, &account)
    }
}

/// TEST-ONLY: a policy that approves everything, including an empty signer
/// set. OZ permits a rule with policies and no signers; this models a
/// misconfigured (or deliberately open) account for G7b. Never use.
#[contract]
pub struct OpenPolicy;

#[contractimpl]
impl Policy for OpenPolicy {
    type AccountParams = Val;
    fn enforce(_e: &Env, _c: Context, _s: Vec<Signer>, _r: ContextRule, account: Address) {
        account.require_auth();
    }
    fn install(_e: &Env, _p: Val, _r: ContextRule, account: Address) {
        account.require_auth();
    }
    fn uninstall(_e: &Env, _r: ContextRule, account: Address) {
        account.require_auth();
    }
}

/// TEST-ONLY for G8: in ONE transaction, repoints a CAP-85 executable reference
/// (owner = fx-compat, unauthenticated `publish`) and then makes a guarded call.
#[contract]
pub struct Repointer;

#[contractimpl]
impl Repointer {
    #[allow(clippy::too_many_arguments)]
    pub fn repoint_then_call(
        e: Env,
        owner: Address,
        tag: soroban_sdk::String,
        h: BytesN<32>,
        guard: Address,
        account: Address,
        target: Address,
        expected: Executable,
        func: soroban_sdk::Symbol,
        args: Vec<Val>,
    ) -> Val {
        use soroban_sdk::IntoVal;
        e.invoke_contract::<()>(
            &owner,
            &soroban_sdk::Symbol::new(&e, "publish"),
            soroban_sdk::vec![&e, tag.into_val(&e), h.into_val(&e)],
        );
        let call_args: Vec<Val> = soroban_sdk::vec![
            &e,
            account.into_val(&e),
            target.into_val(&e),
            expected.into_val(&e),
            func.into_val(&e),
            args.into_val(&e),
        ];
        e.invoke_contract::<Val>(&guard, &soroban_sdk::Symbol::new(&e, "call"), call_args)
    }
}

/// TEST-ONLY for D7: a policy that, inside the account's `__check_auth`,
/// upgrades a configured target (via the target's own unauthenticated test
/// `upgrade`). Models any policy or verifier that runs after the pin check and
/// can change the target before `execute` invokes it. Never use.
#[contract]
pub struct MutatorPolicy;

#[contracttype]
pub enum MutatorKey {
    Cfg(Address),
}

#[contractimpl]
impl Policy for MutatorPolicy {
    type AccountParams = (Address, BytesN<32>);
    fn enforce(e: &Env, _c: Context, _s: Vec<Signer>, _r: ContextRule, account: Address) {
        let (target, h): (Address, BytesN<32>) = e
            .storage()
            .persistent()
            .get(&MutatorKey::Cfg(account))
            .unwrap();
        e.invoke_contract::<()>(
            &target,
            &soroban_sdk::Symbol::new(e, "upgrade"),
            soroban_sdk::vec![e, soroban_sdk::IntoVal::into_val(&h, e)],
        );
    }
    fn install(e: &Env, p: (Address, BytesN<32>), _r: ContextRule, account: Address) {
        account.require_auth();
        e.storage().persistent().set(&MutatorKey::Cfg(account), &p);
    }
    fn uninstall(e: &Env, _r: ContextRule, account: Address) {
        account.require_auth();
        e.storage().persistent().remove(&MutatorKey::Cfg(account));
    }
}

/// TEST-ONLY for D4: in ONE transaction, resets a target via its unauthenticated
/// test `upgrade`, then calls the OZ account's stock `execute`.
#[contract]
pub struct ResetThenExecute;

#[contractimpl]
impl ResetThenExecute {
    pub fn run(
        e: Env,
        vm: Address,
        h: BytesN<32>,
        account: Address,
        func: soroban_sdk::Symbol,
        args: Vec<Val>,
    ) -> Val {
        use soroban_sdk::IntoVal;
        e.invoke_contract::<()>(
            &vm,
            &soroban_sdk::Symbol::new(&e, "upgrade"),
            soroban_sdk::vec![&e, h.into_val(&e)],
        );
        e.invoke_contract::<Val>(
            &account,
            &soroban_sdk::Symbol::new(&e, "execute"),
            soroban_sdk::vec![&e, vm.into_val(&e), func.into_val(&e), args.into_val(&e)],
        )
    }
}
