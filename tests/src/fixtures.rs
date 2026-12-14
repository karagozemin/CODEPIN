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
/// it can be masqueraded. It is not the Architecture C spike.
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
                e.storage()
                    .persistent()
                    .set(&PinKey::LastSeen(smart_account, context_rule.id), &seen.unwrap());
            }
            _ => panic_with_error!(e, PinError::UnsupportedContext),
        }
    }

    fn install(e: &Env, install_params: BytesN<32>, context_rule: ContextRule, smart_account: Address) {
        smart_account.require_auth();
        e.storage()
            .persistent()
            .set(&PinKey::Pin(smart_account, context_rule.id), &install_params);
    }

    fn uninstall(e: &Env, context_rule: ContextRule, smart_account: Address) {
        smart_account.require_auth();
        e.storage().persistent().remove(&PinKey::Pin(smart_account, context_rule.id));
    }
}

#[contractimpl]
impl TestPinPolicy {
    pub fn last_seen(e: Env, smart_account: Address, rule_id: u32) -> Option<Executable> {
        e.storage().persistent().get(&PinKey::LastSeen(smart_account, rule_id))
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
        e.invoke_contract::<()>(&vm, &soroban_sdk::Symbol::new(&e, "upgrade"), soroban_sdk::vec![&e, soroban_sdk::IntoVal::into_val(&h, &e)]);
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
