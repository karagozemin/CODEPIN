# Review a pending Stellar approval

The recorded walkthrough needs no wallet, public write, key export or live RPC. The separate [V2 Testnet experiment](testnet.md) uses disposable assets and passkeys. [Independent Invoice Relay trial](invoice-relay.md). Use Node 22.12+ and npm in the candidate checkout. The first install needs the registry. The release archive and local branch contain this work. Public main may still be V1.

```sh
make review
```

Open [the review](http://localhost:5175/#/review). Pick **Pool upgrade**, **Low payout**, then **Exact match**. Click **Review replacement**, inspect the term comparison, check the acknowledgment and replay the fresh approval. The check box controls a replay. No browser signature or transfer occurs. Try [Invoice 102](http://localhost:5175/#/review/invoice), [Session Pin](http://localhost:5175/#/review/session) and [Retry](http://localhost:5175/#/review/stock) for separate Testnet records. The original [treasury walkthrough](https://karagozemin.github.io/CODEPIN/#walkthrough) needs no installation.

## Verify independently

```sh
make review-json > review-result.json
make review-mcp
make reproduce-review
make test
```

Only the first two commands need Node alone. For the full regression suite start with `make test` at the repository root. Running `npm test` directly in sdk/ on a fresh extraction skips the Wasm build required by three existing spec tests.

The first command compares two raw entry byte arrays, checks Testnet envelope hashes against transaction IDs, re-derives [the read model](records.json), checks [the host fixture digest](swaps.sha256), verifies signed V2 trees and produces per-case comparisons and costs. It fails on inconsistent or missing inputs. A checksum detects drift. The checkout itself must be trusted. The CLI 27.0.0 reproduction rebuilds from source when needed and compares host-generated JSON including costs. Run `make build` first if artifacts from a different CLI are present. See [prerequisites](../development.md) and [the run log](../test-log.md#clean-checkout-and-reproducibility--28-dec).

| Layer | Source and verification boundary |
|---|---|
| Stock retry | [Two archived envelopes](../evidence/tx-xdr.json) at ledgers 6264066 and 6264067. The second transaction reused the same entry. [Independent links](../verification.md#one-signed-entry-two-transactions). |
| Session | [Kit run](../evidence/testnet-2026-12-28-xdr.json) at 6476687, 6476691 and 6476692. The account's configured rule checks the direct router during authorization. [Owner and session signing](../../examples/smart-account-kit/run.ts). |
| Invoice | [Held and fresh envelopes](invoice.json) with failure diagnostics. [External receipt and balance observations](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/docs/test-log.md#payment-outcomes). The historical invoice has settled. |
| Local swaps | [Host generator](../../tests/tests/swap_review.rs), [signed entries](swaps.json) and [decoder](../../sdk/src/swap.ts). Balance arrays are owner IN, receiver OUT, pool IN, pool OUT in base units. Cases are isolated host worlds. Fresh first rejects the stale entry in its own world. |
| Discovery | [Proposal adapter](../../sdk/review/example.ts) and [controlled RPC test](../../sdk/test/swap-review.test.ts). Host swaps use explicit fixture pins. The [Testnet runner](../../sdk/validation/route.ts) separately compares simulated and selected versions. |

The [video](https://youtu.be/P-vSbpMqh3o) uses ledgers 6476958, 6476962, 6476966 and 6476993. Separate evidence covers the treasury's 100 base units of IN, the final browser run beginning at 6477659, SDK trials and the invoice. Testnet archives are historical observations. Check current availability using `make verify-onchain` and [verify the build](../verification.md) separately.

## Local MCP client

Run `cd sdk && npm ci && node --import tsx review/client.ts`. The maintained MCP SDK client launches the stdio server, initializes, lists tools, calls each and tests invalid requests. Compare the [machine transcript](client.json). To configure another client, set its working directory to the absolute sdk directory and launch Node there, or use the following configuration with the absolute module paths substituted.

```json
{
  "mcpServers": {
    "codepin-review": {
      "command": "node",
      "args": ["--import", "file:///absolute/CODEPIN/sdk/node_modules/tsx/dist/loader.mjs", "/absolute/CODEPIN/sdk/review/mcp.ts"]
    }
  }
}
```

- `explain_record` accepts id before, short, exact, over, post, fresh, session, stock or invoice. Use its approval and observation to inspect holders and changes.
- `compare_swap` compares a named local approval with supplied ledger, before and optional after address maps plus optional start and end holder pairs. An absent completed observation cannot yield consistent. The [example request](client.json) is hypothetical.
- `inspect_approval` validates a public local sample's entry against the fixed test profile. It never consumes keys or retrieves account state.

No signing, broadcasting, URL fetching or file access tools. Use only the supplied public fixture data. The stdio buffer is limited to 64 KiB and XDR input to 16,384 characters. These are read-only support tools. A comparison cannot prove settlement or authorize a retry.

## Candidate materials

[Wallet and network verification](testnet.md) · [Invoice Relay evaluation](invoice-relay.md)

## Browser checks

```sh
cd app && npm ci && npm run build && npx vite preview --port 4177 --strictPort
# Second terminal from repository root
cd e2e && npm ci && npm run review
```

Use Chrome. The test writes [candidate screenshots](screens/). Run `npm run offline` in a throwaway clone because that historical test writes to V1 screenshot paths. Avoid the live E2E and quickstart commands for an offline review. They perform Testnet writes.

## Publication gates

Only after separate approval, push the reviewed branch and have CI build the exact revision. A main push also publishes Pages. Preserve the V1 deployment manifests. Keep V2 out of the npm version and public claims until the new artifact and wallet workflow have been validated. Run the following **only after Testnet write approval**, on the approved checkout with CLI 30.0.1. Use a successful attested CI run for the reviewed commit. PR builds alone have no attestation. The existing deploy-ci.ts targets V1 and overwrites its manifest. For the standalone swap artifact use the isolated path below.

```sh
set -eu
repo=karagozemin/CODEPIN
run=${APPROVED_RUN_ID:?set the approved CI run ID}
out=$(mktemp -d)
gh run download "$run" --repo "$repo" -n wasm -D "$out"
wasm="$out/codepin_swap.wasm"
gh attestation verify "$wasm" --repo "$repo" --source-digest "$(git rev-parse HEAD)" --signer-workflow "$repo/.github/workflows/ci.yml"
identity="codepin-swap-$run"
stellar keys generate "$identity" --network testnet --fund
hash=$(shasum -a 256 "$wasm" | cut -d' ' -f1)
stellar contract upload --wasm "$wasm" --optimize=false --source-account "$identity" --network testnet
id=$(stellar contract deploy --wasm-hash "$hash" --source-account "$identity" --network testnet)
test "$(stellar contract info hash --contract-id "$id" --network testnet)" = "$hash"
printf '%s %s\n' "$id" "$hash"
```

This procedure is pending. Never upload local unsafe fixture contracts as product contracts. Repeat the [disposable Testnet protocol](testnet.md) against the newly attested artifact and retain a distinct manifest with CI provenance. The current experiment cannot satisfy that gate. Do not infer V2 coverage from V1. Recheck [dependency issue #1](https://github.com/karagozemin/CODEPIN/issues/1), independent review and the official countdown before any release.
