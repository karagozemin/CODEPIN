//! Wasm fixtures built by scripts/build-fixtures.sh.
pub const TARGET_V1: &[u8] = include_bytes!("../../target/wasm32v1-none/release/fx_target_v1.wasm");
pub const TARGET_V2: &[u8] = include_bytes!("../../target/wasm32v1-none/release/fx_target_v2.wasm");
pub const MASQUERADE: &[u8] =
    include_bytes!("../../target/wasm32v1-none/release/fx_masquerade.wasm");
pub const SELFUPDATE_A: &[u8] =
    include_bytes!("../../target/wasm32v1-none/release/fx_selfupdate_a.wasm");
pub const SELFUPDATE_B: &[u8] =
    include_bytes!("../../target/wasm32v1-none/release/fx_selfupdate_b.wasm");
pub const COMPAT: &[u8] = include_bytes!("../../target/wasm32v1-none/release/fx_compat.wasm");
pub const GUARD: &[u8] = include_bytes!("../../target/wasm32v1-none/release/codepin_guard.wasm");
pub const VAULT: &[u8] = include_bytes!("../../target/wasm32v1-none/release/fx_vault.wasm");
pub const DEPUTY: &[u8] = include_bytes!("../../target/wasm32v1-none/release/fx_deputy.wasm");
pub const ROUTER_V1: &[u8] = include_bytes!("../../target/wasm32v1-none/release/fx_router_v1.wasm");
pub const ROUTER_V2: &[u8] = include_bytes!("../../target/wasm32v1-none/release/fx_router_v2.wasm");
pub const ROUTER_TO: &[u8] = include_bytes!("../../target/wasm32v1-none/release/fx_router_to.wasm");
pub const PIN: &[u8] = include_bytes!("../../target/wasm32v1-none/release/codepin_pin.wasm");
pub const OZ_ACCOUNT: &[u8] =
    include_bytes!("../../target/wasm32v1-none/release/fx_oz_account.wasm");
