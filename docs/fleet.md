# One update. Five unchanged addresses.

**Stellar Testnet only · Unaudited** · [Interactive replay](https://codepin-app.vercel.app/#/fleet) · [Static HTML](https://karagozemin.github.io/CODEPIN/fleet/) · [Evidence](review/fleet.json)

Choose **One update**, **Held approval**, then **Fresh approval**. Compare the five quotes with the direct control. Open the held receipt and check its ledger and fee. The archived diagnostic identifies the first contract error. An explorer's failed status alone cannot establish the cause.

In [Held approval](https://codepin-app.vercel.app/#/fleet/held), compare the observed quote with the signed minimum. Pool 1 changed from H1 to H2, so SwapGuard stopped before routing. The quote was never a payment. The network fee is separate from the wallet’s swap balances.

In [Fresh approval](https://codepin-app.vercel.app/#/fleet/fresh), read the **Control** receipt first. A separately approved swap on the direct H1 pool explains why this wallet starts the fresh swap with different balances. Only the second row shows the fresh swap on pool 1. The script waited for expiry and changed the pool hash, nonce and expiry while keeping the same receiver and limits.

**Try a separate V2 swap with a passkey** opens a [single-pool Testnet trial](https://codepin-app.vercel.app/#/live). Setup and public transactions require you to start it. The [local rollback](https://codepin-app.vercel.app/#/review/short) shows a different case. With the code unchanged, 199 OUT falls below the 200 OUT floor and triggers #4207 on the local host.

## Which orders need review?

Open **Optional · Treasury** in Fleet or choose **Review the queue** after Fresh approval. Press **Apply shared update** and compare the direct pool with the five pools that share a tag. **Reset** restores the local view. No wallet, signature or current RPC data is required.

Each synthetic order selects one pool, the router and two asset contracts. The [model](../sdk/review/treasury.ts) joins snapshots by address, uses the archived ledger window and treats the token identities as fixed. The actual held approval selected pool 1 only. The three linked receipts belong to the recorded trial. No transaction was created for a synthetic row.

A pending order with changed pins needs owner review. Matching pins and favorable quotes never authorize execution. Incomplete evidence or expired pending approvals stay on hold. For submitted orders, look up unresolved receipts before considering a retry. Check settled results at their inclusion ledger. A fresh approval does not cancel an earlier signature.

The [invoice example](../examples/invoice-allocation/README.md) below the queue is a separate business decision. Fleet funds no invoice.

## What the signer approved

The [publisher](../fixtures/fx-fleet-publisher/src/lib.rs) initializes tag `fleet` with H1. Only the disposable admin can create members through it or publish H2 once. Publication removes its admin key from instance storage. Each member stores the router and allowed receiver. The [original](../fixtures/fx-fleet-pool/src/lib.rs) and [replacement](../fixtures/fx-fleet-plus/src/lib.rs) fixtures pay fixed amounts to that receiver. They are test code with no market pricing or deposit protection.

The five known members share an ExternalRef. The sixth pool has a direct H1 executable. This list comes from the runner's deployments. Stellar may have other references. An arbitrary publisher may have very different governance.

| Field | Held | Replacement |
|---|---|---|
| Selected pool 1 | H1 | H2 |
| Other three pins | Direct router and two SACs | Identical |
| Amount and maximum net debit | 100 IN | 100 IN |
| Minimum net credit | 200 OUT | 200 OUT |
| Receiver | OZ account | Same account |
| Quote at review in base units | 200 | 201 |
| Nonce and ledger expiry | Original | Fresh |

The guard checks selected executables around the route and net token balances. It cannot certify a price, inspect all dependencies or protect later custody. A tag change that resolves to the same bytes passes the hash check. A quote above the minimum cannot authorize new code. Signing again does not revoke an old entry. Reconcile the original transaction first. If its status is unknown, stop. Check for settlement and wait out any reusable approval before signing again.

## Reproduce

For a quick comparison without cloning, run the [npm Fleet example](../sdk/README.md#install-from-npm). It compares sample inputs. To see why the same #4204 needs different handling under two guard configurations, [read the archived diagnostics with the adapter](review/invoice-relay.md#try-the-published-adapter). For archive verification, use the commands below.

Run from the repository root with Node 22.12+ and npm. The first install uses the registry. After `cd sdk && npm ci`, return to the root for offline verification.

| Command | Scope |
|---|---|
| `make fleet` | Launch the recorded app at [localhost](http://localhost:5175/#/fleet). No wallet or RPC required for replay. |
| `make verify-fleet` | Decode the archive offline. Verify transaction hashes, relay and OZ signatures, signed trees, setup XDR, first error, router calls, net deltas and fees. |
| `make verify-fleet-live` | Read RPC transaction data and current ledger identities. No signer, funding or submissions. |
| `make verify-attested-checks` | Check direct guard bytes and the [separate boundary and wallet receipts](review/attested.json) against Testnet. |
| `make review-mcp` | The [local stdio client](review/README.md#local-mcp-client) calls `explain_record` with `{"id":"fleet"}`. See `tools/call.fleet` for the recorded terms and receipt links. |

The [runner](../sdk/validation/fleet-run.ts) uses real Ed25519 authorization. A baseline settles first. Another approval passes enforcing simulation before publication. The relayer sends its prepared transaction once after publication. A separate control swap uses its own authorization. Scripted consent follows expiry and an explicit tree comparison. A live wallet must ask its user. RPC reads of quotes and simulations are client observations. Ledger records cannot establish human intent or the exact time of signing.

The [verifier](../sdk/validation/fleet.ts) checks consistency of supplied records. Neither an envelope signature nor a local JSON file proves ledger inclusion. Compare the live RPC results while retained. After archival, reset or drift, historical replay still works. **Check current state** only compares executable identities. The inspector reads ledger entries, never a quote or arbitrary getter. Instance events cannot reconstruct tag history.

## Verify SwapGuard provenance

The [manifest](../deployments/testnet-v2-attested.json) binds the direct guard to [CI run 52514648660](https://github.com/karagozemin/CODEPIN/actions/runs/52514648660), source [45eb75c](https://github.com/karagozemin/CODEPIN/commit/45eb75c38b2459144ec5ed8ef67a443024f08290). The fleet runner and replay came later. The earlier [V2 trial](review/testnet.md) has its own local build and [manifest](../deployments/testnet-experiment.json).

Use a full clone, Python 3, GitHub CLI with artifact read access, Rust 1.95.0, `wasm32v1-none` and stellar-cli 30.0.1.

```sh
make verify-attested STELLAR=stellar
```

The [build check](../scripts/verify-swap-build.py) checks the build and quality jobs, downloads artifact 18140998651 by ID, compares its ZIP digest and extracts only `codepin_swap.wasm`. It selects the run's bundle and invokes `gh attestation verify` with the repository, complete source digest and signer workflow. It independently rebuilds the source with SEP-0055 metadata. Artifact expiry or missing permissions can prevent this full check. `make verify-deployment` checks the current direct instance and code through RPC. The [deployment path](../sdk/validation/attested.ts) reuses a matching manifest. It requires an explicit disposable flag to create one and never substitutes a local rebuild for CI bytes.

## Run another public experiment

Only the following command creates disposable identities and public Testnet transactions. It needs the live guard, installed review router and OZ fixture bytes, Friendbot, and the toolchain above. A reset can invalidate those prerequisites. Use a clean checkout and allow several minutes for ledger expiry.

```sh
make fleet-testnet CONFIRM=disposable-testnet STELLAR=stellar
```

Compare the three hashes from `make fleet-build STELLAR=stellar` with `wasm.publisher`, `wasm.pool` and `wasm.replacement`. The runner writes a new file under `target/` after expiry. To verify it, run `cd sdk` and `node --import tsx validation/verify-fleet.ts --file=../target/fleet-OWNER.json --live` with the printed filename. Never resume a partial run by resubmitting an unknown transaction.
