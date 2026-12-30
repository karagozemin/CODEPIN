# One-hop Soroswap feasibility check

This experiment checks whether the existing V2 SwapGuard can wrap Soroswap
without changing the guard. It separates a public Testnet quote from local
execution. No wallet, secret, funding or transaction submission is required.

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
The [probe](../../sdk/validation/soroswap.ts) checks the Testnet passphrase,
[router and factory addresses](https://github.com/soroswap/core/blob/6438eb78a5470a82bb857ab029fa5da58135b6dd/public/testnet.contracts.json),
executable identities, factory registration, router pair derivation, asset
order, reserves and a quote. It rejects unexpected authorization requests.
Read the ledger numbers alongside each result. Multiple RPC reads can span
ledgers. A reset, upgrade or unavailable archive can invalidate these checks.
Review any changes to the identities before updating the pins.

## What the owner signs

SwapGuard calls a fixed `swap` interface. The [test adapter](../../fixtures/fx-soroswap-router/src/lib.rs)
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

## Limits

The fixture fixes its router, factory, floor and deadline at construction.
Do not deploy it or grant it permissions. A wallet integration still needs
per-order terms and a review path that validates all four contexts before
signing. The existing three-context review helper cannot describe this tree.
The local host does not reproduce Testnet account state, fees or settlement.
See the [test log](../../docs/test-log.md#soroswap-single-hop-feasibility) for measurements.
