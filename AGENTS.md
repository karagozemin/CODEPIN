# AGENTS.md

Guidance for humans and coding agents working in this repo.

## Ground rules

- **Evidence over expectation.** Record runtime results only in `docs/test-log.md`. A test is PASS only if it ran and its assertion held. Label local-host results and testnet results separately. Never mark an unexecuted test as passing.
- **Diagnose before concluding.** When a test fails, check the setup, attribute the error (diagnostic events, `check_auth_direct`), run a control, then classify. A setup failure is not a refutation.
- **Real signatures only.** Security tests sign real `SorobanAuthorizationEntry` trees with Ed25519 (`tests/src/harness.rs`, `sdk/src/ozAuth.ts`). Do not use `mock_all_auths` or `mock_auths`.
- **No private names without consent.** Don't name people whose feedback came from private channels unless they agreed to it. Those who agreed are in `docs/design-input.md`; use only the roles given there. Do not claim endorsement, partnership or adoption by anyone.

## Pins (don't change without recording why)

- OpenZeppelin `stellar-contracts` at `1f88887cacd8b4788226db406dbee32527293858`, and `soroban-sdk = 28.0.0` (required by that OZ revision).
- Rust 1.95.0, `wasm32v1-none`.
- Build Wasm with `stellar contract build`. Plain `cargo build` is refused by SDK 28. Published V1 Wasm (deployed Route Guard and Session Pin) is built only by CI (`.github/workflows/ci.yml`, stellar-cli 30.0.1, SEP-0055 `source_repo` meta, GitHub build attestation); deploy only attested Wasm (`sdk/scripts/deploy-ci.ts`). The historical experimental SwapGuard deployment used matching local builds (deployments/testnet-experiment.json). Keep that provenance separate from V1 and the direct attested V2 release (deployments/testnet-v2-attested.json, sdk/validation/attested.ts). The CLI version is embedded in each Wasm, so the Day 1–2 hashes in `docs/test-log.md` reproduce only with stellar-cli 27.0.0 (`make check-hashes-cli27`); changed 2026-12-15, see test log D2.20. Send CAP-85 operations with stellar-cli ≥ 30.
- `@stellar/stellar-sdk` 17.4.0 (exact) in `sdk/`.

## Hash stability

The Day 1–2 Wasm hashes in `docs/test-log.md` must still reproduce with stellar-cli 27.0.0. `///` doc comments in contracts go into the contract spec and change the hash, so use `//` in fixtures. After touching any contract, run `./scripts/build-fixtures.sh`; changing the guard or pin needs a new CI build, attestation and deployment.

## Fixtures are test-only

`fixtures/*` contain deliberately unsafe code: an unauthenticated `upgrade()`, and a malicious masquerade contract. Never copy them into product code. `fx-oz-*` are verbatim copies of OZ example `contract.rs` files; keep them byte-identical to upstream.

## Commands

```bash
make review          # verify the replay data and serve the app at /#/review
make verify-v2       # V2 archive verification, offline after dependency setup
make verify-v2-live  # read-only Horizon and RPC comparison
make app             # web app on http://localhost:5175; needs only Node.js
make test            # Rust tests, SDK and app typecheck + tests, and both guard import checks (finds env.json itself)
make test-rust       # only: cargo test -p codepin-tests -- --test-threads=1
make build           # every Wasm (./scripts/build-fixtures.sh)
make setup           # npm ci in sdk/ and app/
make verify-onchain  # re-checks the recorded testnet evidence; needs only Node.js
cd e2e && npm ci && npm run app   # the app end to end (testnet, needs Chrome and a built app)
```

The app, playground, SDK tests and app tests install missing npm packages. `demo`, `test` and `test-rust` also build the Wasm when a contract's source is newer.

## Commits

Commit at the end of every work block; the history is evidence of when work happened. Never rewrite pushed history.
