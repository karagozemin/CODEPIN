# Development

**Testnet only · Unaudited.** Both versions are on `main`. The app builds against repository source. For V1 and V2 outside the repo, install [codepin-sdk 0.2.0](../sdk/README.md#install-from-npm). Check the [consumer dependency tree](../sdk/README.md#consumer-dependency-check) separately.

## Fleet and release checks

[Launch or verify the fleet](fleet.md) without a wallet. Build with `cd app && npm ci && npm run build && npx vite preview --port 4177`. From `sdk/` run `npm ci && npx tsx playground/build-site.ts ../target/site --check` and serve the result with `python3 -m http.server 4178 --directory ../target/site`. From `e2e/` run `npm ci && npm run fleet` with Chrome. The last two inspector checks need Testnet. Use `make verify-attested STELLAR=stellar` with CLI 30.0.1 and GitHub CLI for [the release build](fleet.md#verify-swapguard-provenance). Keep CLI 27.0.0 output separate for historical hashes and review costs.

### Treasury review

From the repository root, run `make verify-demo` and start `make app`. Open [the local queue](http://localhost:5175/#/fleet/treasury) or use **Optional · Treasury** in Fleet. In the built preview on port 4177, test the queue and the six separate swap decisions from `e2e/` after `npm ci`.

```sh
node --import tsx treasury.e2e.ts
node --import tsx demo.e2e.ts
```

These checks allow only the app's own GET requests by default. Use an existing directory in `SCREENSHOTS` to capture the queue. The browser's invoice counter resets on reload. To exercise database persistence instead, run the [SQLite and optional PostgreSQL examples](../examples/invoice-allocation/README.md#try-it) with Node 24. They use temporary local databases and stay outside the Node 22.12 test path.

## Prerequisites

| Tool | Version | Why |
|---|---|---|
| Git and Make | Available on PATH | Checkout and root commands |
| Node.js with npm | 22.12 or newer | TypeScript SDK, tests, playground |
| Rust | 1.95.0 with target `wasm32v1-none` | pinned in `rust-toolchain.toml`; rustup installs it on first use |
| stellar-cli | any recent (25.2.0 or newer; CI uses 30.0.1) | builds the Wasm (soroban-sdk 28 refuses plain `cargo build`) |
| python3 | any 3.x | import checks for Route Guard and SwapGuard |

The CLI embeds its version in Wasm. Use 30.0.1 and the CI metadata for [V1 deployment verification](verification.md#rebuild-the-code-and-compare-it-with-the-chain). The [V2 experiment](review/testnet.md#build-boundary) used matching local builds. Use CLI 27.0.0 without CI metadata for historical hashes and byte-for-byte local review reproduction. Force a rebuild with `make build STELLAR=/path/to/stellar` when switching versions.

## From a fresh clone

```bash
git clone https://github.com/karagozemin/CODEPIN.git
cd CODEPIN
make review     # Verify examples and start http://localhost:5175/#/review
```

The app and read-only checks need Node, npm and Make. Use a second terminal in the checkout for the following commands. The first install needs registry access.

| Command | Scope |
|---|---|
| `make app` | Start the same V1 and V2 app without running the review verifier. |
| `make verify-demo` and `make verify-demo LIVE=1` | Check the archived transactions, synthetic queue and separate invoice transfers. Live mode also compares public Testnet records through Horizon. |
| `make review-json` and `make review-mcp` | Inspect [recorded examples](review/README.md) and test the local stdio tools. |
| `make verify-v2` | Decode the V2 archive offline after installation. |
| `make verify-v2-live` and `make verify-onchain` | Read Testnet for V2 and V1 respectively. The V1 command writes `verify-onchain.out.json`. |
| `make prereqs` and `make test` | Check build tools, then run local Rust tests with real signatures, SDK and app type checks and tests, and both Wasm import checks. |
| `make reproduce-review` | Generate local host results with CLI 27 fixtures and compare to the committed JSON. |
| `make verify-build STELLAR=/path/to/stellar-30.0.1` | Rebuild the V1 guard and policy and compare with Testnet. |

`make setup` checks prerequisites and runs `npm ci` for the SDK and app. `make test` and the playground targets build missing or stale Wasm. `make test-sdk` alone does not build the fixtures needed by spec tests. To build the application and both Pages walkthroughs after setup, run these commands from the root.

```sh
npm run build --prefix app
(cd sdk && npx tsx playground/build-site.ts ../dist/pages --check)
```

Serve `dist/pages` as a directory with both `index.html` and `v2/index.html`. [Browser checks](review/README.md#browser-checks) cover the app’s read-only routes. Use a disposable checkout for tests that write historical screenshot paths.

## Live Testnet workflows

**These flows send transactions.** Use disposable accounts. The passkey app uses `/#/play` for V1 and `/#/live` for [V2](review/testnet.md). For V1 without passkeys, `make demo` serves a playground at `http://127.0.0.1:5173`. Creating a world needs Friendbot. Open `/#recorded` there for earlier runs without funding. `make demo-cli` runs the V1 scenario directly.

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

From `sdk/`, run the V1 read-only checks below. Set `ACCOUNT` to a smart account contract ID and `SOURCE` to a public G address that exists on Testnet.

```bash
npx tsx scripts/verify-onchain.ts > out.json
npx tsx src/cli.ts check "$ACCOUNT" --source "$SOURCE" --json
```

The scripts `testnet-day2.ts`, `testnet-d.ts` and `testnet-revoke.ts` under `sdk/scripts/` submit transactions. The first two require `CODEPIN_ADMIN_SECRET`. The V1 deployment script `deploy-ci.ts` also writes the V1 manifest. Keep deployment and evidence collection separate from review.

## Pinned versions and why

- **OpenZeppelin `stellar-contracts` at `1f88887`** (v0.9.0-rc.1). Its `smart_account` module is the account model CODEPIN works with.
- **`soroban-sdk = 28.0.0`.** OZ `1f88887` depends on soroban-sdk 28, and mixing SDK majors in one contract build isn't supported. SDK-28 contracts deploy and run on the Protocol 30 testnet (checks C1–C3 in the test log), including CAP-85 executable references.
- **stellar-cli.** CI builds the published Wasm with **30.0.1**, a checksum-pinned release binary. Use CLI 30 or newer to send CAP-85 operations on Protocol 30. The Day 1–2 records were built with 27.0.0, and their hashes reproduce only with that CLI, because the CLI version is written into each Wasm.
- **Rust 1.95.0** with target `wasm32v1-none` (`rust-toolchain.toml`).

## Test fixtures are not examples

- `fixtures/fx-target-*`, `fx-masquerade` and `fx-selfupdate-*` expose an **unauthenticated `upgrade()`**. It stands in for the upgrade power a target's admin already has, so the tests can change code on demand. **It is test-only and must never be copied into real contracts.**
- `fx-masquerade` is deliberately malicious. The V2 pool fixture allows unrestricted upgrades and payouts.
- `fx-oz-account` and `fx-oz-ed25519-verifier` are verbatim copies of OpenZeppelin's example `contract.rs` files at `1f88887`.

Doc comments (`///`) in contracts become part of the contract spec, so they change the Wasm hash. Use `//` in fixtures whose hashes are recorded.

## Pilot roadmap

Seek independent wallet and treasury pilots on Testnet. Measure time from installation to the first correctly reviewed proposal, record where integration stalls and collect developer feedback on recovery after a code change. Publish reproducible examples with consent. [Invoice Relay](review/invoice-relay.md) was a requested, AI-operated Testnet exercise. Independent pilots remain a goal.
