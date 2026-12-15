# CODEPIN

**CODEPIN binds a Soroban authorization to the exact code that will run.**

A Soroban authorization signature covers the contract address, the function and the arguments, but not the contract's code. If the code changes between signing and submission, the same signature is still accepted. This repo shows that on the Protocol 30 testnet (R1), and evaluates contracts that put the expected executable hash into what the signer signs.

## Status

- **Work in progress** for Stellar Hacks: Full Orbit. Nothing here is audited.
- **The architecture is not yet chosen.** The Route Guard (B) and an account-policy variant (D) are being evaluated; the decision will be recorded in [`docs/ab-decision.md`](docs/ab-decision.md) once the remaining tests are diagnosed.
- **[`docs/test-log.md`](docs/test-log.md) is the source of all results.** Every claim in this README links back to it, with commands, contract IDs and transaction hashes. Anything not in the test log is not a result.

## What is measured so far

All results, commands, contract IDs and transaction hashes are in [`docs/test-log.md`](docs/test-log.md).

| Claim | Evidence |
|---|---|
| A signature made for code H is accepted after an upgrade to H2, if the holder re-simulates | R1: local host, and P30 testnet tx `58919352…f740` |
| A check made by the callee's account policy during `require_auth` can be passed by malicious code that swaps itself to the pinned hash first | R2 (local host); consistent with an independent host-level test |
| The Route Guard spike rejects a changed target, and a masquerading target, **before the target runs** | R4(B), R5(B): local host, and testnet txs `5648b6e1…66dc`, `36df5b05…1429` (contract error #1) |

## What CODEPIN does not claim

- **It protects immediate operations only, not funds left in custody.** Pinning helps when the whole effect happens inside the signed transaction: a swap with a minimum output, a payment forwarded onward, a batch payout. It does **not** protect funds that stay in a contract after the transaction, such as a deposit into a vault. A later upgrade of that contract can still take them, and no signature is involved then.
- It does not stop a contract from being upgraded, and it does not judge whether new code is safe.
- It does not protect direct-auth flows that skip the guard. Routing through the guard is opt-in, chosen per signature (G6b).
- It does not pin the code of contracts that the target calls in turn. Only the directly called target is pinned.
- It does not protect contract state or configuration.
- Anything given to the guard's address (assets, allowances, roles) can be used by anyone. The guard must hold nothing.
- New code still can't exceed the signed authorization tree. CODEPIN never claims that it can.

## Layout

```
contracts/codepin-guard   Route Guard spike (Architecture B): stateless, no admin, no upgrade
sdk/                      TypeScript SDK (P0). Module 1: OZ smart-account auth entries (JS SDK 17.4.0)
tests/                    Rust tests: real Ed25519 signatures, explicit auth trees, no mock_all_auths
fixtures/                 Test-only contracts (see warning below)
scripts/                  build, testnet and Wasm-import checks
docs/                     test log, evidence, architecture decision
```

## Pinned versions and why

- **OpenZeppelin `stellar-contracts` at `1f88887`** (v0.9.0-rc.1). Its `smart_account` module is the account model CODEPIN works with.
- **`soroban-sdk = 28.0.0`, not 30.** OZ `1f88887` depends on soroban-sdk 28, and mixing SDK majors in one contract build isn't supported. SDK-28 contracts deploy and run on the Protocol 30 testnet (checks C1–C3 in the test log), including CAP-85 executable references.
- **stellar-cli.** 27.0.0 is used to build Wasm, and the fixture hashes in the test log depend on it. **30.0.1 or newer** is needed to send CAP-85 operations on P30, because older CLIs can't decode the P30 XDR.
- **Rust 1.95.0** with target `wasm32v1-none` (`rust-toolchain.toml`).

## ⚠️ Test fixtures are not examples

- `fixtures/fx-target-*`, `fx-masquerade` and `fx-selfupdate-*` expose an **unauthenticated `upgrade()`**. It stands in for the upgrade power a target's admin already has, so the tests can change code on demand. **It is test-only and must never be copied into real contracts.**
- `fx-masquerade` is deliberately malicious.
- `fx-oz-account` and `fx-oz-ed25519-verifier` are verbatim copies of OpenZeppelin's example `contract.rs` files at `1f88887`.

Doc comments (`///`) in contracts become part of the contract spec, so they change the Wasm hash. Use `//` in fixtures whose hashes are recorded.

## Reproduce

```bash
./scripts/build-fixtures.sh                          # builds all Wasm, prints sha256
cargo test -p codepin-tests -- --test-threads=1      # Rust suite (local host 28.0.2)
python3 scripts/check-guard-imports.py target/wasm32v1-none/release/codepin_guard.wasm \
  ~/.cargo/registry/src/*/soroban-env-common-28.0.2/env.json
cd sdk && npm ci && npm test                         # TS SDK vectors (must match Rust byte-for-byte)
CODEPIN_ADMIN_SECRET=S... npx tsx scripts/testnet-day2.ts > out.json   # testnet R1/R4(B)/R5(B)
```

## Future work

- **Protocol level (ecosystem feedback).** Bind an authorization to the target's Wasm hash *as of transaction start*. A host-level check of the executable at `require_auth` time is not safe today, for the same reason as R2: the target can swap its own instance before asking for authorization.

## License

MIT
