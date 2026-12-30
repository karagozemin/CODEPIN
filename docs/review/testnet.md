# Same router, different pool code

**Recorded Stellar Testnet trial · No login, wallet, passkey or transaction required.** Read the linked receipts or inspect the [sanitized JSON](v2.json). Open the [recorded walkthrough](https://karagozemin.github.io/CODEPIN/v2/) or [app replay](https://codepin-app.vercel.app/#/review). Its local examples use different accounts.

| Approval and ledger | Signed pool | Wallet IN / OUT | Pool IN / OUT | Return value |
|---|---|---|---|---|
| [Original · 6490048](https://stellar.expert/explorer/testnet/tx/4661a95d7b553a39d292fe94aa626a4ee4d65cfd99c1eb732961a71eea79ae18) | Original | −100 / +200 | +100 / −200 | 200 |
| [Held · 6490058](https://stellar.expert/explorer/testnet/tx/32b51594ad0861357c3da653a8593db857f240be6fc9a2fefcd3b81132a85f0f) | Original | 0 / 0 | 0 / 0 | Failed |
| [Fresh · 6490061](https://stellar.expert/explorer/testnet/tx/77894674b5ae8d0bd1ead65fb717a03ea7df20936d7958c2a922b72d74e1cf80) | Replacement | −100 / +201 | +100 / −201 | 201 |

The [upgrade at 6490057](https://stellar.expert/explorer/testnet/tx/17697b0f9a629523a69e09592d47a8c454972876c36f062fbe53f69855ce90cc) changed the pool's executable. Even a better quote required a new authorization. The recipient, 100 IN cap and 200 OUT floor stayed fixed. Only selected dependencies are checked. Amounts are base units. The fee payer paid XLM even on failure.

| Selection | Signed value |
|---|---|
| Router address | `CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK` |
| Router SHA-256 on all three | `c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615` |
| Pool address | `CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE` |
| Original pool SHA-256 | `bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e` |
| Replacement pool SHA-256 | `79fc04c8c4949fb99047071ae3ce07adfd010a1f948bf3354e12a198476f69f3` |

The requested, AI-operated [Invoice 201](invoice-relay.md#invoice-201) and [Invoice 202](invoice-relay.md#invoice-202) Testnet exercises each withheld a stale swap after #4204 in enforcing simulation. Each has its own set of 17 submitted transactions, separate from the 16 records below. Invoice 202 used the attested guard.

### What to verify

Horizon reports inclusion, success and fees. The [archived RPC diagnostics](../test-log.md#v2-disposable-testnet-receipts) identify the first contract error and emitter. Operation metadata supplies persisted token changes and return values. [#4204](https://stellar.expert/explorer/testnet/tx/32b51594ad0861357c3da653a8593db857f240be6fc9a2fefcd3b81132a85f0f) stopped before dispatch. [#4205](https://stellar.expert/explorer/testnet/tx/473da51ccc0ff3b6d3895fe5aa300a4aba2a05c79a31b948031c42f69b6ad68b) caught a mid-call change. [#4206](https://stellar.expert/explorer/testnet/tx/1e44db7bd5b16b364669bdec658a2181cb808a1d0acbbc787ee05c26b05b0c53) rejected a debit of 100 above a cap of 99. [#4207](https://stellar.expert/explorer/testnet/tx/e2422e2a6ea1c9f12e04d2a36210f3d8a6cf4463f8f44cd7ca1a44a8ee2fbbd2) rejected a credit of 199 below 200. The failed operations left both wallets and pools unchanged in these assets.

The [2-of-3 swap](https://stellar.expert/explorer/testnet/tx/c4e8380ecc3869fb3005d7796a6f57265e57d564ce0874bfab4b270d7ab31c34) and [limited session](https://stellar.expert/explorer/testnet/tx/67ce938214f9de161e10450598a1468608e8dbbe9e2ac1d206d99fe1d62c7222) used a separate OZ account. The session allowed calls to the guard, router and IN token until ledger 6490314. Its recipient and spending policies applied to the token. The session could choose V2 voluntarily. Chrome used a virtual WebAuthn authenticator for the two separate browser runs. The [original deployment](https://stellar.expert/explorer/testnet/tx/87df037b2d3a6b2b9b4ac10988e7a84c478426f71716c242a79fc8ba8453ec83) used local Wasm. See the [XDR sizes, fees and source boundaries](../test-log.md#read-only-testnet-recheck--28-december).

## Optional live trial · sends transactions

Use a clean browser profile on the [hosted app](https://codepin-app.vercel.app/#/live) or serve it locally with Node 22.12 or newer. The live trial now uses the [attested guard](../../deployments/testnet-v2-attested.json) and has [separate receipts](attested.json). The earlier [experiment manifest](../../deployments/testnet-experiment.json) points to a temporary Testnet deployment. Its Wasm came from two matching local builds. Later matching CI builds cannot change that origin. Never fund the fixtures with anything valuable. Anyone can change the original pool or call its payout function.

### Try the wallet

1. For local use, run `make review` and open **Try V2 swap** at `/#/live`. The recorded route at `/#/review` remains available without a passkey or ledger access.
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

Install dependencies once with `npm ci --prefix sdk` before disconnecting. Both commands verify the same 16 distinct trial IDs against the [committed summary](v2.json). Offline mode reads five JSON blocks in the [test log](../test-log.md#v2-disposable-testnet-receipts). It checks signed CLI trees, sizes, receipt diagnostics, setup records, operation changes and browser invocation trees. The two failed browser entries have signatures and call arguments in diagnostic events removed. Their original IDs require the live check. The archive alone cannot establish ledger inclusion.

Live mode compares the originals with Horizon and RPC, reproduces those redactions, and checks the current executables. It fails closed on missing records. RPC retention, Testnet resets, contract expiry and fixture changes can end live verification. Browser counters and timings are local observations. The commands perform no ledger writes.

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

To compare the experiment without deploying, extract two fresh archives of the same contract source. For the original sources use [c18c6f9](https://github.com/karagozemin/CODEPIN/tree/c18c6f964778a304e6080cd2d037a024a88fb824). Use a clone containing that commit. Replace the CLI path below with your installed binary. Use Rust 1.95.0 with wasm32v1-none and stellar-cli 30.0.1.

```sh
set -eu
work=$(mktemp -d)
for label in a b; do
  mkdir "$work/$label"
  git archive c18c6f964778a304e6080cd2d037a024a88fb824 | tar -x -C "$work/$label"
  (cd "$work/$label" && STELLAR=/absolute/path/to/stellar ./scripts/build-fixtures.sh --meta source_repo=github:karagozemin/CODEPIN &&
    shasum -a 256 target/wasm32v1-none/release/*.wasm > "../$label.sha")
done
cmp "$work/a.sha" "$work/b.sha"
grep codepin_swap "$work/a.sha"
```

Compare the digest with the experiment manifest. The optional `sdk/validation/deploy.ts` takes the two absolute release directories and `--disposable-testnet`. It is scoped to this temporary experiment. A release requires a new CI build, attestation verification, a separate new guard deployment, updated trusted configuration and another full trial. Follow the [publication gates](README.md#publication-gates). Preserve both V1 manifests and the historical experiment record.
