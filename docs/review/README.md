# Review a pending Stellar approval

[Watch the full demo (2:55)](https://youtu.be/2Q-qiPggq9M) covering V1, V2, Fleet, MCP and Invoice 201. Open the [recorded review](https://codepin-app.vercel.app/#/review) without a wallet. The [V2 Pages walkthrough](https://karagozemin.github.io/CODEPIN/v2/) shows actual receipts and an illustrative limits calculator. Only the [live trial](testnet.md#optional-live-trial--sends-transactions) sends Testnet transactions in this flow.

[Invoice 102, 201 and 202](invoice-relay.md) are separate Testnet exercises. In 201 and 202 the relay stopped the stale swaps during enforcing simulation. CODEPIN’s submitted failure at ledger 6490058 belongs to another trial. [Invoice 202](invoice-relay.md#invoice-202) used the same attested SwapGuard deployment as Fleet with a separate pool.

For local review use Make, Node 22.12+ and npm at the repository root. The first install needs the registry.

```sh
make review
```

Open the review at `/#/review`. Select **Pool upgrade** and click **Review replacement**, inspect the term comparison, check the acknowledgment and replay the fresh approval. The check box controls a replay. No browser signature or transfer occurs. Compare **Low payout** and **Exact match** to see how the minimum credit works. Try Invoice 102 at `/#/review/invoice`, Session Pin at `/#/review/session` and Retry at `/#/review/stock` for separate Testnet records. The original [treasury walkthrough](https://karagozemin.github.io/CODEPIN/#walkthrough) needs no installation.

## Verify independently

```sh
make review-json > review-result.json
make review-mcp
make reproduce-review
make test
```

After installation, the first two commands run with Node and Make alone. For the full regression suite start with `make test` at the repository root. Running `npm test` directly in sdk/ on a fresh extraction skips the Wasm build required by three existing spec tests.

`make review-json` compares two raw entry byte arrays, checks Testnet envelope hashes against transaction IDs, re-derives [the read model](records.json), checks [the host fixture digest](swaps.sha256), verifies signed V2 trees and produces per-case comparisons and costs. It fails on inconsistent or missing inputs. A checksum detects drift. The checkout itself must be trusted. The CLI 27.0.0 reproduction rebuilds from source when needed and compares host-generated JSON including costs. Run `make build` first if artifacts from a different CLI are present. See [prerequisites](../development.md) and [the run log](../test-log.md#clean-checkout-and-reproducibility--28-dec).

| Layer | Source and verification boundary |
|---|---|
| Stock retry | [Two archived envelopes](../evidence/tx-xdr.json) at ledgers 6264066 and 6264067. The second transaction reused the same entry. [Independent links](../verification.md#one-signed-entry-two-transactions). |
| Session | [Kit run](../evidence/testnet-2026-12-28-xdr.json) at 6476687, 6476691 and 6476692. The account's configured rule checks the direct router during authorization. [Owner and session signing](../../examples/smart-account-kit/run.ts). |
| Invoice | [Held and fresh envelopes](invoice.json) with failure diagnostics. [External receipt and balance observations](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/docs/test-log.md#payment-outcomes). The historical invoice has settled. |
| Local swaps | [Host generator](../../tests/tests/swap_review.rs), [signed entries](swaps.json) and [decoder](../../sdk/src/swap.ts). Balance arrays are owner IN, receiver OUT, pool IN, pool OUT in base units. Cases are isolated host worlds. Fresh first rejects the stale entry in its own world. |
| Discovery | [Proposal adapter](../../sdk/review/example.ts) and [controlled RPC test](../../sdk/test/swap-review.test.ts). Host swaps use explicit fixture pins. The [Testnet runner](../../sdk/validation/route.ts) separately compares simulated and selected versions. |

The [V1 browser receipts](../test-log.md#testnet-and-diagnostic-sources), [treasury](../treasury-run.md) and [SDK evidence](../test-log.md#fresh-testnet-transactions) are distinct runs. See [verification coverage](../verification.md) before comparing totals.

## Local MCP client

For hosted examples, open the [browser tools](https://codepin-mcp.niftyhome64.chatgpt.site/) or connect to `https://codepin-mcp.niftyhome64.chatgpt.site/api/mcp` over Streamable HTTP without credentials. Compare `testnet_exact`, `testnet_before` and `testnet_fresh` with `explain_record`. These archived IDs are specific to the hosted service. Never send private data.

**Fleet via hosted MCP or local stdio.** Open [Fleet in the browser](https://codepin-mcp.niftyhome64.chatgpt.site/) or call `explain_record` with `{"id":"fleet"}` on the public endpoint. For the same record locally, run `make review-mcp` from the repository root and inspect `tools/call.fleet`. Compare the H1 approval, observed H2 quote, first diagnostic error, direct control and fresh receipt. Amounts and nonces are decimal strings. This reads the recorded archive without RPC, signing or submission. The hosted `testnet_fresh` ID belongs to the earlier single-pool trial at ledger 6490061. The local `short` case demonstrates #4207 rollback. Invoice 201 is a separate exercise.

For an existing HTTP adapter, generate the self-contained Fleet data module from the pinned archive. From `sdk/` after `npm ci`, use a temporary output directory.

```sh
out=$(mktemp -d)
node --import tsx review/fleet-bundle.ts --write "$out/fleet.mjs"
node --import tsx review/fleet-bundle.ts --check "$out/fleet.mjs"
```

The module exports `explainFleet({id:"fleet"})`. Keep the existing record IDs and add only `fleet` to the strict `explain_record` schema. Check for drift before packaging. The module uses Web Crypto to check its embedded data. Building the module does not update a hosted service.

For local fixtures run `make review-mcp`. The maintained MCP SDK client launches the stdio server, initializes, lists tools, calls each and tests invalid requests. Compare the [machine transcript](client.json). To configure another client, set its working directory to the absolute sdk directory and launch Node there, or use the following configuration with the absolute module paths substituted.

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

## Integration guides

[Wallet and network verification](testnet.md) · [Invoice Relay evaluation](invoice-relay.md)

## Browser checks

```sh
cd app && npm ci && npm run build && npx vite preview --port 4177 --strictPort
# Second terminal from repository root
cd e2e && npm ci && REVIEW_SCREENS=../dist/review/ npm run review
```

Use Chrome. The command above redirects screenshots away from [recorded examples](screens/). Run `npm run offline` in a throwaway clone because that historical test writes to V1 screenshot paths. The live E2E and V1 quickstart send Testnet transactions. The [npm Fleet example](../../sdk/README.md#offline-fleet-example) runs offline after installation.

## Publication gates

V1 and V2 are on `main`. On a push to main, CI builds the app and publishes the V1, V2 and fleet Pages walkthroughs after the quality checks pass. It does not publish npm packages or deploy contracts. The [published SDK](../../sdk/README.md) includes both versions and invoice funding diagnostics as of 0.2.0. [V2 deployment provenance](../../ARCHITECTURE.md#8-build-provenance) remains separate even when CI produces matching bytes.

The [attested deployment](../../deployments/testnet-v2-attested.json) has [fresh wallet checks](attested.json). Use `explain_record` with `{"id":"fleet"}` locally or on the hosted server for the [Fleet replay](../fleet.md). The historical client transcript predates this case. The V1 deployment script writes the V1 manifest. Keep it separate from experiments and preserve the historical records. Review [dependency issue #1](https://github.com/karagozemin/CODEPIN/issues/1) before release.
