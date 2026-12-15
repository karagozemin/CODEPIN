//! Builds and signs real Soroban authorization entries for an OZ smart account.
//! Pattern follows OZ `packages/accounts/src/smart_account/test/auth_entries.rs`
//! at 1f88887 (signers sign the `AuthDigestPreimage` digest, not the raw payload).
use ed25519_dalek::{Signer as _, SigningKey};
use soroban_sdk::{
    map,
    testutils::Ledger,
    vec,
    xdr::{
        Hash as XdrHash, HashIdPreimage, HashIdPreimageSorobanAuthorization, InvokeContractArgs,
        Limits, ScVal, SorobanAddressCredentials, SorobanAuthorizationEntry,
        SorobanAuthorizedFunction, SorobanAuthorizedInvocation, SorobanCredentials, VecM, WriteXdr,
    },
    Address, Bytes, BytesN, Env, IntoVal, Map, String, TryFromVal, Val,
};
use stellar_accounts::smart_account::{
    add_context_rule, AuthDigestPreimage, AuthPayload, ContextRuleType, Signer,
};

use crate::fixtures::Ed25519Verifier;

pub const EXPIRATION_LEDGER: u32 = 1_000;

/// An Ed25519 key registered as an OZ `Signer::External` via the OZ test verifier.
pub struct Ed25519Key {
    pub signer: Signer,
    pub key: SigningKey,
}

pub fn ed25519_key(e: &Env, verifier: &Address, seed: u8) -> Ed25519Key {
    let key = SigningKey::from_bytes(&[seed; 32]);
    let pk = Bytes::from_array(e, key.verifying_key().as_bytes());
    Ed25519Key {
        signer: Signer::External(verifier.clone(), pk),
        key,
    }
}

pub fn register_verifier(e: &Env) -> Address {
    e.register(Ed25519Verifier, ())
}

pub fn to_scval<T: IntoVal<Env, Val>>(e: &Env, v: T) -> ScVal {
    ScVal::try_from_val(e, &v.into_val(e)).unwrap()
}

pub fn invocation(
    contract: &Address,
    name: &str,
    args: std::vec::Vec<ScVal>,
) -> SorobanAuthorizedInvocation {
    SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: contract.into(),
            function_name: name.try_into().unwrap(),
            args: args.try_into().unwrap(),
        }),
        sub_invocations: VecM::default(),
    }
}

/// sha256(XDR(HashIdPreimage::SorobanAuthorization{network_id, nonce, exp, invocation})).
/// Note: nothing about any contract's executable is part of this preimage.
pub fn signature_payload(e: &Env, nonce: i64, inv: &SorobanAuthorizedInvocation) -> BytesN<32> {
    signature_payload_with_exp(e, nonce, EXPIRATION_LEDGER, inv)
}

pub fn signature_payload_with_exp(
    e: &Env,
    nonce: i64,
    expiration: u32,
    inv: &SorobanAuthorizedInvocation,
) -> BytesN<32> {
    let preimage = HashIdPreimage::SorobanAuthorization(HashIdPreimageSorobanAuthorization {
        network_id: XdrHash(e.ledger().get().network_id),
        nonce,
        signature_expiration_ledger: expiration,
        invocation: inv.clone(),
    });
    let xdr = preimage.to_xdr(Limits::none()).unwrap();
    e.crypto().sha256(&Bytes::from_slice(e, &xdr)).to_bytes()
}

/// Signs `inv` for `account` with every key in `keys`, selecting `rule_ids`.
pub fn signed_entry(
    e: &Env,
    account: &Address,
    rule_ids: &[u32],
    keys: &[&Ed25519Key],
    nonce: i64,
    inv: SorobanAuthorizedInvocation,
) -> SorobanAuthorizationEntry {
    let mut ids = vec![e];
    for id in rule_ids {
        ids.push_back(*id);
    }
    let preimage = AuthDigestPreimage {
        account: account.clone(),
        signature_payload: signature_payload(e, nonce, &inv),
        context_rule_ids: ids.clone(),
    };
    let digest = preimage.digest(e).to_array();
    let mut signers = map![e];
    for k in keys {
        let sig = Bytes::from_array(e, &k.key.sign(&digest).to_bytes());
        signers.set(k.signer.clone(), sig);
    }
    let payload = AuthPayload {
        signers,
        context_rule_ids: ids,
    };
    SorobanAuthorizationEntry {
        credentials: SorobanCredentials::Address(SorobanAddressCredentials {
            address: account.into(),
            nonce,
            signature_expiration_ledger: EXPIRATION_LEDGER,
            signature: to_scval(e, payload),
        }),
        root_invocation: inv,
    }
}

/// Flips one bit of the first signer's signature (negative control).
pub fn tamper_signature(e: &Env, entry: &SorobanAuthorizationEntry) -> SorobanAuthorizationEntry {
    let mut out = entry.clone();
    if let SorobanCredentials::Address(ref mut c) = out.credentials {
        let mut payload: AuthPayload =
            AuthPayload::try_from_val(e, &Val::try_from_val(e, &c.signature).unwrap()).unwrap();
        let (signer, sig) = payload.signers.iter().next().unwrap();
        let mut raw = sig.to_buffer::<64>().as_slice().to_vec();
        raw[0] ^= 0x01;
        payload.signers.set(signer, Bytes::from_slice(e, &raw));
        c.signature = to_scval(e, payload);
    }
    out
}

/// Adds a context rule to `account` (storage-level, inside the account, as the OZ tests do).
pub fn add_rule(
    e: &Env,
    account: &Address,
    ctx: ContextRuleType,
    signers: std::vec::Vec<Signer>,
    policies: Map<Address, Val>,
) -> u32 {
    e.as_contract(account, || {
        let mut s = vec![e];
        for x in signers {
            s.push_back(x);
        }
        add_context_rule(e, &ctx, &String::from_str(e, "rule"), None, &s, &policies).id
    })
}

pub fn hex32(b: &BytesN<32>) -> std::string::String {
    b.to_array()
        .iter()
        .map(|x| std::format!("{x:02x}"))
        .collect()
}

/// Prints the authorizations the host actually checked during the last invocation.
pub fn log_auth_tree(e: &Env, label: &str) {
    std::println!("[{label}] auth tree checked by host: {:#?}", e.auths());
}

pub fn log_cost(e: &Env, label: &str) {
    std::println!("[{label}] resources: {:?}", e.cost_estimate().resources());
}

/// Prints host diagnostic events that mention an error (failure attribution, §8.1 step 2).
pub fn log_diag_errors(e: &Env, label: &str) {
    use soroban_sdk::testutils::Logs;
    for line in e.logs().all() {
        {
            std::println!("[{label}] diag: {line}");
        }
    }
}

/// Text of the host diagnostic events recorded for the last invocation.
pub fn diag_text(e: &Env) -> std::string::String {
    use soroban_sdk::testutils::Logs;
    e.logs().all().join("\n")
}

/// The error a rejected nested call or authorization surfaces as at the call site.
pub const CONTEXT_INVALID_ACTION: &str = "Error(Context, InvalidAction)";
/// Root cause when the host's authorization check fails: no signed entry matches
/// the call, or the account's `__check_auth` rejected it. The host doesn't surface
/// the account's own error here; attribute that with `check_auth_direct`.
pub const AUTH_FAILED: &str = "Error(Auth, InvalidAction)";
/// Root cause when a nonce is reused (replay).
pub const AUTH_REPLAY: &str = "Error(Auth, ExistingValue)";

/// Asserts a rejection with a known root cause: the call-site result is
/// `Error(Context, InvalidAction)`, and the host's diagnostic events carry `root`.
pub fn assert_rejected_with(e: &Env, result_dbg: &str, root: &str) {
    assert!(
        result_dbg.contains(CONTEXT_INVALID_ACTION),
        "call-site result: {result_dbg}"
    );
    let d = diag_text(e);
    assert!(
        d.contains(root),
        "expected {root} in diagnostics, got:\n{d}"
    );
}

/// Attribution helper (§8.1 step 2): calls the account's real `__check_auth`
/// directly with the payload/signature from `entry` and one explicit context,
/// returning the raw error. Diagnostic only; acceptance results come from the
/// real `set_auths` path.
pub fn check_auth_direct(
    e: &Env,
    account: &Address,
    entry: &SorobanAuthorizationEntry,
    ctx: soroban_sdk::auth::Context,
) -> Result<(), Result<soroban_sdk::Error, soroban_sdk::InvokeError>> {
    let SorobanCredentials::Address(c) = &entry.credentials else {
        panic!("address creds")
    };
    let payload = signature_payload(e, c.nonce, &entry.root_invocation);
    let sig = Val::try_from_val(e, &c.signature).unwrap();
    e.try_invoke_contract_check_auth::<soroban_sdk::Error>(account, &payload, sig, &vec![e, ctx])
}

pub fn contract_ctx(
    e: &Env,
    contract: &Address,
    fn_name: &str,
    args: soroban_sdk::Vec<Val>,
) -> soroban_sdk::auth::Context {
    soroban_sdk::auth::Context::Contract(soroban_sdk::auth::ContractContext {
        contract: contract.clone(),
        fn_name: soroban_sdk::Symbol::new(e, fn_name),
        args,
    })
}

/// Same as [`invocation`] with signed child nodes.
pub fn invocation_with(
    contract: &Address,
    name: &str,
    args: std::vec::Vec<ScVal>,
    subs: std::vec::Vec<SorobanAuthorizedInvocation>,
) -> SorobanAuthorizedInvocation {
    let mut inv = invocation(contract, name, args);
    inv.sub_invocations = subs.try_into().unwrap();
    inv
}

/// Signs `inv` with one key, using rule `rule_id` for each of the `n_contexts`
/// auth contexts the host will pass to `__check_auth` (one per tree node).
pub fn signed_entry_n(
    e: &Env,
    account: &Address,
    rule_ids: &[u32],
    key: &Ed25519Key,
    nonce: i64,
    inv: SorobanAuthorizedInvocation,
) -> SorobanAuthorizationEntry {
    signed_entry(e, account, rule_ids, &[key], nonce, inv)
}

/// [`check_auth_direct`] with several contexts (one per tree node of the account).
pub fn check_auth_direct_ctxs(
    e: &Env,
    account: &Address,
    entry: &SorobanAuthorizationEntry,
    ctxs: soroban_sdk::Vec<soroban_sdk::auth::Context>,
) -> Result<(), Result<soroban_sdk::Error, soroban_sdk::InvokeError>> {
    let SorobanCredentials::Address(c) = &entry.credentials else {
        panic!("address creds")
    };
    let payload = signature_payload(e, c.nonce, &entry.root_invocation);
    let sig = Val::try_from_val(e, &c.signature).unwrap();
    e.try_invoke_contract_check_auth::<soroban_sdk::Error>(account, &payload, sig, &ctxs)
}
