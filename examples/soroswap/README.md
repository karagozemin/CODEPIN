# Single-hop Soroswap orders on Testnet

The experimental adapter connects the existing V2 SwapGuard to Soroswap.
The local tests and read-only probes require no wallet or funding. Only the
explicit Testnet submission command below creates accounts and spends test XLM.

## Reproduce

Use the [repository prerequisites](../../Makefile) and run from the repository
root. The first run needs network access for dependencies and Testnet Wasm.

```sh
make test-soroswap
```

This downloads the router, factory and pair by SHA-256 from Stellar Testnet RPC,
checks the bytes, builds the local adapter and runs the Rust tests and SDK
comparison. The Wasm cache and unsigned invocation vector stay under
`target/soroswap/`. After setup, repeat the local checks with
`make test-soroswap-local`. The ordinary `make test` target skips this opt-in
experiment.

Run `make verify-soroswap-live` separately to query the public XLM → USDC pool.
The [probe](../../sdk/validation/soroswap-market.ts) checks the Testnet passphrase,
[router and factory addresses](https://github.com/soroswap/core/blob/6438eb78a5470a82bb857ab029fa5da58135b6dd/public/testnet.contracts.json),
executable identities, factory registration, router pair derivation, asset
order, reserves and a quote. It rejects unexpected authorization requests.
Read the ledger numbers alongside each result. Multiple RPC reads can span
ledgers. A reset, upgrade or unavailable archive can invalidate these checks.
Review any changes to the identities before updating the pins.

## What the owner signs

The [SDK profile](../../sdk/src/soroswap.ts) builds two separate authorizations.
First, `stage(owner, floor, deadline)` writes one temporary quote per owner.
It grants no transfer rights. The floor must be positive and the deadline
must be within the next hour. The quote can expire earlier if its temporary
ledger entry expires. A new quote replaces the prior one. An earlier signed
swap can still work if the exact terms are restored before its authorization
expires. Replacing a quote is not revocation.

Second, the owner signs the entire invocation below. The [adapter](../../contracts/codepin-soroswap/src/lib.rs)
checks that the recipient is the owner, that the router points to the expected
factory and that the declared pool matches the router's derived pair. It then
calls Soroswap with the owner as both payer and recipient.

```text
SwapGuard.swap_v2(owner, adapter, terms, pins)
└── adapter.swap(owner, owner, pool, input, output, amount)
    └── router.swap_exact_tokens_for_tokens(amount, floor, path, owner, deadline)
        └── input.transfer(owner, pool, amount)
```

The guard checks the selected adapter, router, factory, pair and two Stellar
Asset Contracts. The guard's net debit and credit limits are independent of
the router's output floor. The [local tests](../../tests/tests/soroswap.rs)
use fresh instances, synthetic liquidity and real Ed25519 signatures on a
local network ID. They compare owner balances, pool balances and reserves.
The SDK check reconstructs the full invocation and compares its XDR with the
one signed in Rust.

Use `soroswapOrder(order)` to build the two calls from trusted inputs. Pass the
signed entry, trusted account profile, expected order, phase, ledger and current
Unix time in seconds to `reviewSoroswap`. Review verifies one external Ed25519
signer and a single rule repeated for each context. It does not query the
network. Check the guard separately and verify the other code pins against
current ledger state. A successful swap consumes the quote. A failed call
rolls back the removal. Never fund the adapter or grant it allowances.

## Optional Testnet submission

The [runner](../../sdk/validation/soroswap-run.ts) requires a clean checkout,
authenticated GitHub CLI and a successful manual run of `.github/workflows/ci.yml`
for the checked-out commit. The [build check](../../scripts/verify-soroswap-build.py)
checks the repository, source commit, jobs, archive digest and GitHub build
attestation before funding a disposable payer. The adapter, OpenZeppelin
account and verifier must all match subjects of the same verified statement.
The existing V2 guard must also match the attested build and its release hash. The earlier fixed-quote fixture is test-only.

The following command **writes to Stellar Testnet**. Run only for a new trial.
Supply the numeric Actions run ID in `RUN_ID`.

```sh
cd sdk
node --import tsx validation/soroswap-run.ts --disposable-testnet "$RUN_ID"
```

The runner creates fresh keys in memory, deploys the adapter, verifier and
account, then sends two test XLM to the account. Each swap spends one test
XLM. The direct swap and protected swap use separate quotes with a 0.5%
output tolerance rounded down in base units. Account setup and staging incur
additional fees. The deliberately tight debit case runs only in enforcing
simulation. It must identify the expected guard and error 4206. No rejected
simulation has a transaction hash. The runner checks successful submissions
against RPC and Horizon. If a check fails, reconcile the printed hashes before
another run. The runner does not save private keys.

This experiment is unaudited. The selected pins do not cover arbitrary
downstream calls. Local costs do not predict Testnet fees. See the
[test log](../../docs/test-log.md#soroswap-per-order-adapter) for measured results.
