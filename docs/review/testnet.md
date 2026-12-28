# V2 swap trial

Use a clean browser profile on localhost with Node 22.12 or newer. The [experiment manifest](../../deployments/testnet-experiment.json) points to a temporary Testnet deployment. Its Wasm came from two matching local builds. It has no GitHub attestation. Never fund the fixtures with anything valuable. Anyone can change the original pool or call its payout function.

## Try the wallet

1. Run `make review` and open [Try V2 swap](http://localhost:5175/#/live). The [recorded route](http://localhost:5175/#/review) remains available without a passkey or ledger access.
2. Allow Friendbot to fund disposable keys. Create a passkey or use this browser's CODEPIN demo account. The Kit and browser retain wallet state. Setup creates a new router, pool and assets. The signed transaction and the separate relayer key live in this page only.
3. Expand the addresses and check the Testnet guard, owner, receiver, router, pool and two SACs. Review 100 IN maximum and 200 OUT minimum in base units. The quote is observational.
4. Approve with a passkey. The relayer holds the prepared envelope. Change the pool code and compare both hashes. Submit the held swap. Inspect the transaction link and attribution before continuing.
5. Check the replacement box only after reviewing both versions and the unchanged terms. Approve and send with a second passkey gesture. Compare the wallet deltas and the ledger transactions. Fees apply even to a failed submission.

A rejected approval can remain usable if old code returns before expiry. A new signature does not revoke the first one. Leaving discards this demo's in-memory trial. Save transaction hashes before navigating away. If the result is uncertain, reconcile the hash and balances first. Never infer failure from a timeout. For a production wallet, persist a durable journal and reconcile nonces across devices.

## Read-only verification

```sh
make verify-v2 > /tmp/codepin-archive.json
make verify-v2-live > /tmp/codepin-live.json
cmp /tmp/codepin-archive.json /tmp/codepin-live.json
```

The first command reads four named JSON blocks in the [test log](../test-log.md#v2-disposable-testnet-receipts). It recomputes transaction hashes, decodes results and diagnostic events, checks the Ed25519 swap entries, reconstructs passkey call trees and checks recorded balance arithmetic. An archive is a trusted input, with no independent proof of inclusion.

The second command also checks Testnet network identity, executables, Horizon transaction outcomes, operation asset movements, envelope and result XDR, fees, ledgers and RPC events. Only per-node invocation timing is discarded. A missing RPC record, changed fixture or network reset fails this live check. There is no fallback to the archive. Timings and balance snapshots come from the client. The verifier does not reconstruct historical ledger state or independently validate a browser credential ceremony.

## Reproduce with fresh resources

The commands below **write to Testnet**. Use the existing experiment manifest only while its hashes are available. Run from the repository root. Each trial creates disposable resources. The CLI keeps account secrets in memory. The web app separately persists its own Testnet fee key in browser storage.

```sh
cd sdk
npm ci
out=$(mktemp -d)
config=../deployments/testnet-experiment.json
node --import tsx validation/run.ts "$config" "$out/swaps.json" --disposable-testnet
# Compare router, pool, receiver, amounts and hashes before typing the full new pool hash.
node --import tsx validation/wallets.ts "$config" "$out/wallets.json" --disposable-testnet
node --import tsx validation/verify.ts --live --swaps="$out/swaps.json" --wallets="$out/wallets.json" > "$out/verified.json"
```

The last command replaces the CLI and wallet inputs. The two passkey archives remain the browser references. For a new browser run, build the app, serve it with `cd app && npm ci && npm run build && npx vite preview --port 4177 --strictPort`, then run `cd e2e && npm ci && npm run live` in another terminal. The Chrome test writes screenshots and public details to `dist/validation/passkey/`. It uses a virtual authenticator. Run the V1 suite separately with `APP_URL=http://localhost:4177/ APP_EVIDENCE_DIR=../dist/validation/v1 APP_TIMEOUT_MS=240000 npm run app` in e2e. Use `REVIEW_SCREENS=../dist/validation/screens/ npm run review` for the local replay.

| Check | Expected guard behavior |
|---|---|
| Same router, replacement pool | 4204 before router dispatch |
| Pool upgrades during payout | 4205 and rollback |
| Debit 100 with cap 99 | 4206 and rollback |
| Credit 199 with floor 200 | 4207 and rollback |
| Debit 100 and credit 200 | Settle on equality |
| Review new pool, fresh nonce | Accept the new version under unchanged limits |

The CLI prepares failures before the change. The over-cap trial uses the footprint of a separate unsent control. The mid-call trial adds the replacement code and a writable pool instance. These are controlled fixture resource choices. Never treat them as general relayer retry advice. The browser follows the pool-change path only.

## Build boundary

To compare the experiment without deploying, extract two fresh archives of the same contract source. Use this RC checkout with the original experiment contract and fixture sources. In a source ZIP, extract two separate copies and start inside each copy at the build command. Use Rust 1.95.0 with wasm32v1-none and stellar-cli 30.0.1.

```sh
set -eu
work=$(mktemp -d)
for label in a b; do
  mkdir "$work/$label"
  git archive HEAD | tar -x -C "$work/$label"
  (cd "$work/$label" && STELLAR=/absolute/path/to/stellar ./scripts/build-fixtures.sh --meta source_repo=github:karagozemin/CODEPIN &&
    shasum -a 256 target/wasm32v1-none/release/*.wasm > "../$label.sha")
done
cmp "$work/a.sha" "$work/b.sha"
grep codepin_swap "$work/a.sha"
```

Compare the digest with the experiment manifest. The optional `sdk/validation/deploy.ts` takes the two absolute release directories and `--disposable-testnet`. It is scoped to this temporary experiment. A release requires a new CI build, attestation verification, a separate new guard deployment, updated trusted configuration and another full trial. Follow the [publication gates](README.md#publication-gates). Preserve both V1 manifests and the historical experiment record.
