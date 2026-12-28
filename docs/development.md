# Development

How to build, test and run CODEPIN, and why its tools are pinned. Testnet only.

## Prerequisites

| Tool | Version | Why |
|---|---|---|
| Node.js | 22.12 or newer | TypeScript SDK, tests, playground |
| Rust | 1.95.0 with target `wasm32v1-none` | pinned in `rust-toolchain.toml`; rustup installs it on first use |
| stellar-cli | any recent (25.2.0 or newer; CI uses 30.0.1) | builds the Wasm (soroban-sdk 28 refuses plain `cargo build`) |
| python3 | any 3.x | guard import check |

The tests don't depend on Wasm hashes, so any recent CLI works. The CLI writes its own version into each Wasm, so a local build matches the deployed contracts only with stellar-cli 30.0.1 and the CI's `--meta` flag: `make verify-build` does exactly that (see [`verification.md`](verification.md#rebuild-the-code-and-compare-it-with-the-chain)).

## Candidate review

On a checkout containing the [local review](review/README.md), use `make review` for the no-wallet demo. `make review-json` runs offline after dependency installation. Only `make reproduce-review` compares the new machine record byte for byte and requires CLI 27.0.0. Keep its Wasm separate from the CI build. Browser tests that write screenshots into historical paths should run in a disposable clone.

Use [the Testnet runbook](review/testnet.md) for `make verify-v2`, `make verify-v2-live`, the passkey trial and fresh CLI runs. The read-only commands export JSON to stdout. Keep all new trial outputs outside historical evidence paths.

## From a fresh clone

```bash
git clone https://github.com/karagozemin/CODEPIN.git && cd CODEPIN
make app              # the web app on http://localhost:5175 (testnet); needs only Node.js
make verify-onchain   # re-checks the recorded testnet evidence; needs only Node.js
make prereqs          # checks the tools above, which the commands below need
make demo             # playground without passkeys on http://127.0.0.1:5173 (testnet; a fresh world per visitor)
make demo-cli         # the playground's scenario as a script, JSON to stdout (testnet)
make test             # Rust suite (real Ed25519 signatures, local host), SDK and app tests + typecheck, guard import check
make verify-build STELLAR=/path/to/stellar-30.0.1   # deployed guard and pin == this source
```

Each command installs the npm packages if they are missing, and builds the Wasm if it is missing or older than a contract's source. `make setup` and `make build` do those two steps on their own. `make -n -W contracts/codepin-guard/src/lib.rs test` shows the rebuild that a change to the guard would cause.

`make demo` needs testnet access and friendbot. If friendbot is rate-limited, the page says so and creates nothing; open `http://127.0.0.1:5173/#recorded` to see the recorded testnet runs instead.

## Environment variables

None is required to run the app, the playground or the tests.

| Variable | Used by | Meaning |
|---|---|---|
| `STELLAR` | `make build`, `demo`, `test`, `verify-build` | path to the stellar-cli to build with (default: `stellar` on the `PATH`) |
| `PORT` | `make demo` | the playground's port (default 5173) |
| `FRIENDBOT_URL` | `make demo`, `demo-cli`, testnet scripts | another friendbot (default: the public testnet one) |
| `CODEPIN_SOURCE` | `codepin check` | the funded account to simulate from, instead of `--source` |
| `APP_URL` | `cd e2e && npm run app` | test a published copy of the app instead of a local build |
| `CODEPIN_ADMIN_SECRET` | `testnet-day2.ts`, `testnet-d.ts` | secret key of a funded testnet account. Only for recording new evidence |

A full fresh-clone transcript is in `docs/evidence/fresh-clone-transcript.txt`. It was recorded with stellar-cli 27.0.0, before CI builds, and also checked the historical hashes.

## With a wallet kit

[`examples/smart-account-kit`](../examples/smart-account-kit) creates an account with `smart-account-kit` 0.11.1, signs a guarded swap with its passkey, installs a session key through it and runs `codepin check`, then replaces the router and shows the pin rejecting the session key's swap (#4106) on the kit's v0.8.0 account (testnet; test log D2.30, D2.32). Its README lists each place the kit needed a workaround.

## Testnet evidence scripts

Run these from `sdk/`. `CODEPIN_ADMIN_SECRET` is the secret key of a funded testnet account.

```bash
CODEPIN_ADMIN_SECRET=S... npx tsx scripts/testnet-day2.ts > out.json   # R1, R4(B), R5(B)
CODEPIN_ADMIN_SECRET=S... npx tsx scripts/testnet-d.ts > out.json      # D: install, check, flow, D4
npx tsx scripts/testnet-revoke.ts > out.json                           # planSessionRevoke end to end
npx tsx scripts/verify-onchain.ts > out.json                           # re-checks docs/verification.md
npx tsx scripts/deploy-ci.ts <ci-wasm-dir> <run-id> > out.json         # deploys CI-built guard and pin (refuses unattested Wasm)
npx tsx src/cli.ts check <C...account> --source <G...funded account>   # codepin check
```

## Pinned versions and why

- **OpenZeppelin `stellar-contracts` at `1f88887`** (v0.9.0-rc.1). Its `smart_account` module is the account model CODEPIN works with.
- **`soroban-sdk = 28.0.0`, not 30.** OZ `1f88887` depends on soroban-sdk 28, and mixing SDK majors in one contract build isn't supported. SDK-28 contracts deploy and run on the Protocol 30 testnet (checks C1–C3 in the test log), including CAP-85 executable references.
- **stellar-cli.** CI builds the published Wasm with **30.0.1**, a checksum-pinned release binary. 30.0.1 or newer is also needed to send CAP-85 operations on P30. The Day 1–2 records were built with 27.0.0, and their hashes reproduce only with that CLI, because the CLI version is written into each Wasm.
- **Rust 1.95.0** with target `wasm32v1-none` (`rust-toolchain.toml`).

## Test fixtures are not examples

- `fixtures/fx-target-*`, `fx-masquerade` and `fx-selfupdate-*` expose an **unauthenticated `upgrade()`**. It stands in for the upgrade power a target's admin already has, so the tests can change code on demand. **It is test-only and must never be copied into real contracts.**
- `fx-masquerade` is deliberately malicious.
- `fx-oz-account` and `fx-oz-ed25519-verifier` are verbatim copies of OpenZeppelin's example `contract.rs` files at `1f88887`.

Doc comments (`///`) in contracts become part of the contract spec, so they change the Wasm hash. Use `//` in fixtures whose hashes are recorded.
