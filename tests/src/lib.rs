//! Real-signature authorization harness for CODEPIN validation tests.
//!
//! Every security test signs a real `SorobanAuthorizationEntry` with Ed25519
//! and submits it through `Env::set_auths`, so the host runs the account's
//! real `__check_auth` (OZ `do_check_auth`). `mock_all_auths` is not used.
//! Not production code.
extern crate std;

pub mod fixtures;
pub mod harness;
pub mod wasm;
