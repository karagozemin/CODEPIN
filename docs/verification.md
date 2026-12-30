# Evidence tables

**Stellar Testnet only · Unaudited.** Use the [test log](test-log.md) for original commands and observations. The tables use token base units unless specified otherwise. For seven-decimal assets, 100 base units display as 0.0000100. These trials use disposable assets.

## V2 and external evidence

| Evidence | How to check it |
|---|---|
| [Fleet](fleet.md) | `make verify-fleet` checks the [bundle](review/fleet.json). `make verify-fleet-live` compares setup and four transactions with Testnet. |
| [Direct SwapGuard](../deployments/testnet-v2-attested.json) | `make verify-attested` checks CI and the deployment. `make verify-attested-checks` reads [new boundary and wallet projections](review/attested.json). |
| [Earlier V2 Testnet trial](review/testnet.md) | `make verify-v2` decodes 16 archived records. `make verify-v2-live` compares with Horizon and RPC while history is available. [Ledger 6490058](https://stellar.expert/explorer/testnet/tx/32b51594ad0861357c3da653a8593db857f240be6fc9a2fefcd3b81132a85f0f) is a submitted failure. Use [diagnostic events](test-log.md#v2-disposable-testnet-receipts) to identify SwapGuard #4204. |
| [Local examples](review/README.md) | `make review-json` checks archived examples including local host swaps. `make review-mcp` exercises read-only tools. Neither proves current ledger state. |
| [Invoice Relay](review/invoice-relay.md) | Check [102](test-log.md#invoice-relay-verification), [201](review/invoice-relay.md#invoice-201) and [202](test-log.md#invoice-202-verification) separately. Compare the [INV-202 JSON](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/inv-202.json) with the funding and payment receipts. The original funding attempt stopped in simulation. |
| [npm 0.2.0](https://www.npmjs.com/package/codepin-sdk/v/0.2.0) | [Replay Fleet diagnostics](review/invoice-relay.md#try-the-published-adapter) with both deployment settings. Compare the [consumer check](test-log.md#npm-020-consumer-check) with your own dependency tree. |

The [experimental SwapGuard](../deployments/testnet-experiment.json) was deployed from matching local builds. [Later CI provenance](../ARCHITECTURE.md#8-build-provenance) covers matching bytes. The deployment and attestation instructions below apply to V1.

## Treasury verification

Run `make verify-demo` after dependency setup. Add `LIVE=1` for read-only Horizon comparisons. The [six demo swaps](review/attested.json) and the [Fleet archive](review/fleet.json) are separate Testnet experiments. Guard codes and emitters come from archived RPC diagnostics. Horizon checks submission data.

| Question | Check | Limit |
|---|---|---|
| Which pending orders changed? | [Apply the update](https://codepin-app.vercel.app/#/fleet/treasury) and compare the six rows with the two snapshots by pool ID. Inspect the linked refusal, control and fresh receipts. | The six orders are synthetic. The actual held approval selected one shared pool. |
| What reached the treasury and vendor? | The [verifier](../sdk/review/allocation.ts) checks pinned INV-202 data, signed trees and operation result digests covering return values and transfer events. Live mode compares the two transaction hashes, successful status, ledgers and guard calls with Horizon. | The historical Testnet trial used separate funding and payment approvals. An offline file digest alone cannot prove ledger inclusion. |
| Can a worker reuse the same credit? | Run the [database exercises](../examples/invoice-allocation/README.md#try-it) and compare the [test log](test-log.md#treasury-queue-and-invoice-allocation). | The pre-registered relationship is local to the example. A single allocation is no guarantee of a single on-chain payment. |

## Verify the deployed contracts

The guard and the pin are built by CI ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) with stellar-cli 30.0.1 and Rust 1.95.0, following [SEP-55 (Draft)](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0055.md). Each Wasm carries `source_repo=github:karagozemin/CODEPIN` in its contract meta, and GitHub publishes a signed build-provenance attestation for each one. The testnet contracts below were deployed from those exact Wasm files (test log D2.20).

| Contract | ID | Wasm hash (sha256) | Attestation |
|---|---|---|---|
| CODEPIN guard (CI-built) | [`CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS`](https://stellar.expert/explorer/testnet/contract/CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS) | `634d6cff545cdd6411365994b17bc586f6272f109ce0a385b256020100d44363` | [API](https://api.github.com/repos/karagozemin/CODEPIN/attestations/sha256:634d6cff545cdd6411365994b17bc586f6272f109ce0a385b256020100d44363) · [CI run](https://github.com/karagozemin/CODEPIN/actions/runs/49558804489) · commit `8e435cc` |
| CODEPIN pin (CI-built) | [`CAGQ2SONO3NWPKMQ2XJRWRZNHI224FMDNRKLHMCV7LFLCUGYLI2VUV3S`](https://stellar.expert/explorer/testnet/contract/CAGQ2SONO3NWPKMQ2XJRWRZNHI224FMDNRKLHMCV7LFLCUGYLI2VUV3S) | `6e1f4a48485f84b46369d85f875dd5ef660f69cdb0c0e2ccf49cbf338144e62a` | [API](https://api.github.com/repos/karagozemin/CODEPIN/attestations/sha256:6e1f4a48485f84b46369d85f875dd5ef660f69cdb0c0e2ccf49cbf338144e62a) · [CI run](https://github.com/karagozemin/CODEPIN/actions/runs/49558804489) · commit `8e435cc` |

### Rebuild the code and compare it with the chain

This needs no trust in GitHub.

```bash
make verify-build STELLAR=/path/to/stellar   # stellar-cli 30.0.1 exactly
```

It builds the guard and the pin as CI does (stellar-cli 30.0.1, Rust 1.95.0, `--meta source_repo=github:karagozemin/CODEPIN`), reads each deployed contract's Wasm hash from testnet with `stellar contract info hash`, and prints MATCH or MISMATCH. Expected output: `docs/evidence/verify-build.txt`. The same hashes came out of a fresh clone on macOS (arm64) and of CI on Linux (x86_64). Any other CLI version builds different hashes, because the CLI writes its version into each Wasm; the script refuses to run with one.

### Check the build attestation

This relies on GitHub.

1. One command, with stellar-cli 30 or newer: `stellar contract info build --contract-id <C…> --network testnet`. It reads the contract's Wasm hash and `source_repo` from chain, then fetches the GitHub attestation and prints the workflow, commit and run. Output for both contracts: `docs/evidence/cli-info-build.txt`.
2. Or by hand: take the Wasm hash from stellar.expert (or `stellar contract info hash --contract-id <C…> --network testnet`) and open `https://api.github.com/repos/karagozemin/CODEPIN/attestations/sha256:<hash>`. It returns the signed SLSA provenance. Every CI run that builds the same bytes adds an attestation, newest first and 30 per page, so look for commit `8e435cc`, which the contracts were deployed from (`?per_page=100` shows more).
3. To verify the attestation signatures, run these commands from the repository root after the rebuild above. Use an authenticated GitHub CLI.

```bash
gh attestation verify target/wasm32v1-none/release/codepin_guard.wasm --repo karagozemin/CODEPIN
gh attestation verify target/wasm32v1-none/release/codepin_pin.wasm --repo karagozemin/CODEPIN
```

The commands verify repository provenance. Multiple runs can build identical bytes. If the original run falls outside the default 30 results, page through the API, select the bundle for run `49558804489` and save its `bundle` object as JSON. Verify that file with the same command plus `--bundle <file> --source-digest 8e435cc9d83956f61454326c259765424672c5f7`. For the original deployment, compare the workflow and commit against [the deployment record](../deployments/testnet.json) and the [original-run verification](test-log.md#submission-regression-checks). The app and `make verify-onchain` read the statements without verifying signatures. Neither reproducibility nor provenance establishes code safety.

## One signed entry, two transactions

Two testnet transactions carry the same signed authorization entry, byte for byte (700 bytes, SHA-256 `b4f8503f4a9d17c7…`). It was signed while a router ran its honest code, and both were submitted after that code was replaced:

| Transaction | Authorization entry | Prepared to load | Result |
|---|---|---|---|
| [`3b4473f8…`](https://stellar.expert/explorer/testnet/tx/3b4473f86a2d5edb0d9c48e423602dcdf0f55b6c6b89c399bff627fe4ca9ad75) | `b4f8503f…` | old code `17946cea…` | Failed on its footprint, not its signature: the new code wasn't in the footprint, so the network refused to load it |
| [`e1e13fe2…`](https://stellar.expert/explorer/testnet/tx/e1e13fe233328617fe5b14debb355a3ea39a30feee9351dc98528d2a165bccb4) | `b4f8503f…` (identical) | new code `7350268a…` | **Succeeded on the new code, after a fresh simulation: 100 base units of IN taken, nothing paid** |

The footprint is added by whoever submits the transaction. The separately signed authorization entry excludes the footprint. Its holder can simulate again and sign a new transaction while the entry remains usable. `verify-onchain.ts` fetches both transactions and compares the entries (test log D2.34).

## What is measured

Testnet evidence is against the current CI-built, attested deployments (test log D2.20 and later) unless marked otherwise. The last column names the local-host tests (real signatures, `make test`) behind each row. Not every row has both: the treasury run is testnet only, and R2 and D5 are local only.

| Claim | Testnet evidence | Local host, and notes |
|---|---|---|
| A still-valid ordinary authorization can run on replacement code after fresh simulation | router replaced [`af474df4…`](https://stellar.expert/explorer/testnet/tx/af474df4ddaac11519fb647d311fa39a269907e393e0dcce4c81a4d60227b4ab), then the stock swap signature lost 100 IN [`e1e13fe2…`](https://stellar.expert/explorer/testnet/tx/e1e13fe233328617fe5b14debb355a3ea39a30feee9351dc98528d2a165bccb4) (D2.20) | R1, router demo. First shown on testnet in D2.6 ([`58919352…`](https://stellar.expert/explorer/testnet/tx/58919352c69cd91edf9a5078f47e96975a995ff3839930a1e79cb0c66ff5f740), before CI builds; uses no CODEPIN contract) |
| A 2-of-3 treasury (account `CBGN…TFOX`): signer 1 signs, the router is replaced, signer 2 signs 30 min later (recorded by the client, not provable on chain). Stock proposal loses the input; guarded proposal fails with #1 after both signatures and the threshold pass | upgrade [`2da7edff…`](https://stellar.expert/explorer/testnet/tx/2da7edff60f17d0ca9ce3b4c545a5a6da8064937f1840d4d1dbfe44521e640d1), stock [`921d740b…`](https://stellar.expert/explorer/testnet/tx/921d740b9e1f947cf3567790afd1d2800d9222c9a38ca03394c1c76436038670), guarded [`84080dd2…`](https://stellar.expert/explorer/testnet/tx/84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b) (D2.31) | testnet only; uses OZ's threshold policy example |
| A check made by the callee's account policy during `require_auth` can be passed by malicious code that swaps itself to the pinned hash first | none (host-level behaviour) | R2; consistent with an independent host-level test |
| The guard rejects a changed target, and a masquerading target, **before the target runs** (error #1) | guarded swap [`8954f067…`](https://stellar.expert/explorer/testnet/tx/8954f0670618a019163601ee349fd415f06fd8505a6259af9d83ba3d0138a28f), R4(B) [`c9df80e2…`](https://stellar.expert/explorer/testnet/tx/c9df80e21a9e7d42492f5d2b383affe7347d4c62161611224e88ee41a23b940d), R5(B) [`7e9d3dd7…`](https://stellar.expert/explorer/testnet/tx/7e9d3dd78ae12b44e5901e636c897f9323677127f039ca64ca96ed135888d5d3) (D2.20) | R4(B), R5(B), G5, G8 (CAP-85) |
| D: a session key's swap is rejected after the router is replaced, and a masquerading target is rejected before it runs (error #4106) | D4a [`5d9d353f…`](https://stellar.expert/explorer/testnet/tx/5d9d353ffea909b5b5538e2420a24dc7a85a879143a31b75f3ee26fbb1b9dd0d), D4b [`c91a668f…`](https://stellar.expert/explorer/testnet/tx/c91a668fcb9696723717ce67786ebbda80456d91f8afbb60f04d6af1972f4233) (D2.20) | D4 |
| D: the session flow works with a spending limit and a router-only recipient guard. In a separate run, after revocation, no rule names the key and all 6 attempts it then made were rejected | account `CBKP…GDC3`: install [`32786446…`](https://stellar.expert/explorer/testnet/tx/327864462c7edff9e25eaf2482c21074e351e3cbae0e07ae44e642f1620975ee) [`ead3ae59…`](https://stellar.expert/explorer/testnet/tx/ead3ae59d08fa989a4d604828a873ce7782fd92b912494c14ff6692f3bad2d08), swap [`b37cdb6f…`](https://stellar.expert/explorer/testnet/tx/b37cdb6f78439229ed482ff9b6d461b5c4560a18f9fbc4ce6f48c5c1969c9be2); account `CBKJ…G3KA`: revoke [`2467d042…`](https://stellar.expert/explorer/testnet/tx/2467d042b6c35af7e2aa89d4c54692f1e6e8f5a5fd05873e0c1c40a35c83a278) [`b9392e97…`](https://stellar.expert/explorer/testnet/tx/b9392e975f840ce4537fd799c6a0b922350a56fb075c6b7b53e20afa356e993e) (D2.20) | D flow, D6 |
| D: adding the pin didn't weaken the signer requirement in any of the 9 tested configurations | none | D5 |
| D: the pin leaves arguments free. A configured spending policy can limit the input transfer | `codepin check` warning on a testnet account (D2.25, read-only) | D8 |

## What verify-onchain.ts checks

`cd sdk && npx tsx scripts/verify-onchain.ts` checks:
- each contract's on-chain Wasm hash, and the GitHub provenance statements for it (all of them are listed, and one must be for the commit it was deployed from; their signatures are not verified);
- the outcomes of the fixed V1 transaction set in [the verifier](../sdk/scripts/verify-onchain.ts);
- that the same signed entry is in `3b4473f8…` and `e1e13fe2…`;
- for the 12 key transactions ([`tx-effects.ts`](../sdk/scripts/tx-effects.ts)): which tokens moved and how much, which contract raised the first error and with what code, and whether the target's function started.

The [16 December snapshot](evidence/verify-onchain.json) and [28 December recheck](test-log.md#readme-and-architecture-checks) cover the historical set. RPC retains diagnostics for a limited time. The verifier reports whether each trace came from RPC or [saved XDR](evidence/tx-xdr.json). A Testnet reset may also make live deployment and transaction checks unavailable.

For other runs use the [V1 browser transaction table](test-log.md#testnet-and-diagnostic-sources), [hosted app, npm and Kit records](test-log.md#fresh-testnet-transactions) or [invoice verification](test-log.md#invoice-relay-verification). These are outside the historical verifier.

## Key transactions

Against the CI-built guard and pin. "FAILED" is the intended outcome where CODEPIN rejects.

| What | Account | Tx | On-chain result | Test log |
|---|---|---|---|---|
| Deploy CODEPIN guard from the CI-built Wasm | n/a | [`df47900a0d15…`](https://stellar.expert/explorer/testnet/tx/df47900a0d15fa316fd83434a406f4fa2fd05c43d2f67adbe26225cf8de4177d) | SUCCESS (ledger 6264043) | D2.20 |
| Deploy CODEPIN pin from the CI-built Wasm | n/a | [`82d7a919144e…`](https://stellar.expert/explorer/testnet/tx/82d7a919144ee502750b4ae82330171160f84ad582b9ceffe13dafb30d544f9a) | SUCCESS (ledger 6264045) | D2.20 |
| 2-of-3 treasury: deploy the account (3 signers, threshold 2) | [`CBGN…TFOX`](https://stellar.expert/explorer/testnet/contract/CBGNQKLC6SYA7H56UJTJ5SHEHILPAAY42553PUO7YNMIH77E4KPHTFOX) | [`38eec58e7319…`](https://stellar.expert/explorer/testnet/tx/38eec58e7319e278b033e4ef7bdc3d92493adf84706cf681258cf8128a86025d) | SUCCESS (ledger 6266775) | D2.31 |
| 2-of-3 treasury, control: guarded swap on the honest router (signers 1 and 3) | [`CBGN…TFOX`](https://stellar.expert/explorer/testnet/contract/CBGNQKLC6SYA7H56UJTJ5SHEHILPAAY42553PUO7YNMIH77E4KPHTFOX) | [`ecd5ebdcea6f…`](https://stellar.expert/explorer/testnet/tx/ecd5ebdcea6f80685f11d8e0acdd7790880b0f8ee0172e69812b9479834c2e46) | SUCCESS (ledger 6266780) | D2.31 |
| 2-of-3 treasury: router replaced with malicious R2 after signer 1 signed | [`CBGN…TFOX`](https://stellar.expert/explorer/testnet/contract/CBGNQKLC6SYA7H56UJTJ5SHEHILPAAY42553PUO7YNMIH77E4KPHTFOX) | [`2da7edff60f1…`](https://stellar.expert/explorer/testnet/tx/2da7edff60f17d0ca9ce3b4c545a5a6da8064937f1840d4d1dbfe44521e640d1) | SUCCESS (ledger 6266781) | D2.31 |
| 2-of-3 treasury, guarded proposal (signer 2 signed 30 min later by the client's clock): rejected by the guard (#1) | [`CBGN…TFOX`](https://stellar.expert/explorer/testnet/contract/CBGNQKLC6SYA7H56UJTJ5SHEHILPAAY42553PUO7YNMIH77E4KPHTFOX) | [`84080dd223ee…`](https://stellar.expert/explorer/testnet/tx/84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b) | FAILED (ledger 6267143) | D2.31 |
| 2-of-3 treasury, stock proposal (same signers, equivalent swap, separately signed): input lost (IN 900→800, OUT +0) | [`CBGN…TFOX`](https://stellar.expert/explorer/testnet/contract/CBGNQKLC6SYA7H56UJTJ5SHEHILPAAY42553PUO7YNMIH77E4KPHTFOX) | [`921d740b9e1f…`](https://stellar.expert/explorer/testnet/tx/921d740b9e1f947cf3567790afd1d2800d9222c9a38ca03394c1c76436038670) | SUCCESS (ledger 6267145) | D2.31 |
| fx-router: router replaced with malicious R2 | [`CC2K…5ECH`](https://stellar.expert/explorer/testnet/contract/CC2KFRNXR6UG6BIEBU6EEJRBN4SRJ2R3UMEMZOIJMYKKUEGZPOIH5ECH) | [`af474df4ddaa…`](https://stellar.expert/explorer/testnet/tx/af474df4ddaac11519fb647d311fa39a269907e393e0dcce4c81a4d60227b4ab) | SUCCESS (ledger 6264065) | D2.20 |
| fx-router stock signature: held tx prepared on R1, rejected for its footprint | [`CC2K…5ECH`](https://stellar.expert/explorer/testnet/contract/CC2KFRNXR6UG6BIEBU6EEJRBN4SRJ2R3UMEMZOIJMYKKUEGZPOIH5ECH) | [`3b4473f86a2d…`](https://stellar.expert/explorer/testnet/tx/3b4473f86a2d5edb0d9c48e423602dcdf0f55b6c6b89c399bff627fe4ca9ad75) | FAILED (ledger 6264066) | D2.20 |
| fx-router stock signature: same signed entry, re-prepared on R2: input lost (IN 1000→900, OUT 0) | [`CC2K…5ECH`](https://stellar.expert/explorer/testnet/contract/CC2KFRNXR6UG6BIEBU6EEJRBN4SRJ2R3UMEMZOIJMYKKUEGZPOIH5ECH) | [`e1e13fe23332…`](https://stellar.expert/explorer/testnet/tx/e1e13fe233328617fe5b14debb355a3ea39a30feee9351dc98528d2a165bccb4) | SUCCESS (ledger 6264067) | D2.20 |
| fx-router guarded signature: rejected by the guard (#1) | [`CC2K…5ECH`](https://stellar.expert/explorer/testnet/contract/CC2KFRNXR6UG6BIEBU6EEJRBN4SRJ2R3UMEMZOIJMYKKUEGZPOIH5ECH) | [`8954f0670618…`](https://stellar.expert/explorer/testnet/tx/8954f0670618a019163601ee349fd415f06fd8505a6259af9d83ba3d0138a28f) | FAILED (ledger 6264068) | D2.20 |
| R4(B): guarded tx after the target's upgrade, rejected (#1) | [`CBA7…X6FA`](https://stellar.expert/explorer/testnet/contract/CBA7ZG46D4J6NEDGLNB6EK2JUZCRVYYFXWWBKU2OEIZVUCKNLDXPX6FA) | [`c9df80e21a9e…`](https://stellar.expert/explorer/testnet/tx/c9df80e21a9e7d42492f5d2b383affe7347d4c62161611224e88ee41a23b940d) | FAILED (ledger 6264198) | D2.20 |
| R5(B): guarded call to a masquerading target, rejected (#1) | [`CBA7…X6FA`](https://stellar.expert/explorer/testnet/contract/CBA7ZG46D4J6NEDGLNB6EK2JUZCRVYYFXWWBKU2OEIZVUCKNLDXPX6FA) | [`7e9d3dd78ae1…`](https://stellar.expert/explorer/testnet/tx/7e9d3dd78ae12b44e5901e636c897f9323677127f039ca64ca96ed135888d5d3) | FAILED (ledger 6264202) | D2.20 |
| D4a: session swap after the router's upgrade, rejected by the pin (#4106) | [`CBKP…GDC3`](https://stellar.expert/explorer/testnet/contract/CBKPGPGGL4C4HYUSIARTIGH4AZV32BXD2H3YJ3V7WE3GRR2PNNEQGDC3) | [`5d9d353ffea9…`](https://stellar.expert/explorer/testnet/tx/5d9d353ffea909b5b5538e2420a24dc7a85a879143a31b75f3ee26fbb1b9dd0d) | FAILED (ledger 6264104) | D2.20 |
| D4b: session call to a masquerading target, rejected by the pin (#4106) | [`CBKP…GDC3`](https://stellar.expert/explorer/testnet/contract/CBKPGPGGL4C4HYUSIARTIGH4AZV32BXD2H3YJ3V7WE3GRR2PNNEQGDC3) | [`c91a668fcb96…`](https://stellar.expert/explorer/testnet/tx/c91a668fcb9696723717ce67786ebbda80456d91f8afbb60f04d6af1972f4233) | FAILED (ledger 6264110) | D2.20 |
| D4 on a smart-account-kit account (v0.8.0): session swap after the upgrade, rejected by the pin (#4106) | [`CDRM…WA2P`](https://stellar.expert/explorer/testnet/contract/CDRMJHE6IRHQYSSWQN7D7TEMXIWL3VDMWRQFBYDYAJAZSMFPCDGSWA2P) | [`97d73fdb8a97…`](https://stellar.expert/explorer/testnet/tx/97d73fdb8a97f632a331554a45c7b0e78bd8a258086a20eb83c3d140c3407757) | FAILED (ledger 6267323) | D2.32 |
| Session flow: install token rule (spending_limit + recipient_guard) | [`CBKP…GDC3`](https://stellar.expert/explorer/testnet/contract/CBKPGPGGL4C4HYUSIARTIGH4AZV32BXD2H3YJ3V7WE3GRR2PNNEQGDC3) | [`327864462c7e…`](https://stellar.expert/explorer/testnet/tx/327864462c7edff9e25eaf2482c21074e351e3cbae0e07ae44e642f1620975ee) | SUCCESS (ledger 6264094) | D2.20 |
| Session flow: install session rule (pin) | [`CBKP…GDC3`](https://stellar.expert/explorer/testnet/contract/CBKPGPGGL4C4HYUSIARTIGH4AZV32BXD2H3YJ3V7WE3GRR2PNNEQGDC3) | [`ead3ae59d08f…`](https://stellar.expert/explorer/testnet/tx/ead3ae59d08fa989a4d604828a873ce7782fd92b912494c14ff6692f3bad2d08) | SUCCESS (ledger 6264095) | D2.20 |
| Session flow: session-key swap on the pinned router | [`CBKP…GDC3`](https://stellar.expert/explorer/testnet/contract/CBKPGPGGL4C4HYUSIARTIGH4AZV32BXD2H3YJ3V7WE3GRR2PNNEQGDC3) | [`b37cdb6f7843…`](https://stellar.expert/explorer/testnet/tx/b37cdb6f78439229ed482ff9b6d461b5c4560a18f9fbc4ce6f48c5c1969c9be2) | SUCCESS (ledger 6264100) | D2.20 |
| Revocation: remove session rule (planSessionRevoke) | [`CBKJ…G3KA`](https://stellar.expert/explorer/testnet/contract/CBKJMOLOINUW55RGQ2BCSIMLWZQSDH7Q4SV2WHU6MURZEP3VDLKIG3KA) | [`2467d042b6c3…`](https://stellar.expert/explorer/testnet/tx/2467d042b6c35af7e2aa89d4c54692f1e6e8f5a5fd05873e0c1c40a35c83a278) | SUCCESS (ledger 6264173) | D2.20 |
| Revocation: remove token rule (planSessionRevoke) | [`CBKJ…G3KA`](https://stellar.expert/explorer/testnet/contract/CBKJMOLOINUW55RGQ2BCSIMLWZQSDH7Q4SV2WHU6MURZEP3VDLKIG3KA) | [`b9392e975f84…`](https://stellar.expert/explorer/testnet/tx/b9392e975f840ce4537fd799c6a0b922350a56fb075c6b7b53e20afa356e993e) | SUCCESS (ledger 6264174) | D2.20 |

## Historical: Day 1–2 deployments built locally with stellar-cli 27.0.0

These came before CI builds. They are not attested, and their hashes reproduce only with stellar-cli 27.0.0 (`make check-hashes-cli27` after building with that CLI; transcript in `evidence/fresh-clone-transcript.txt`, test log D2.18). They are still re-checked by `verify-onchain.ts`.

| Contract | ID | Wasm hash |
|---|---|---|
| CODEPIN guard (CLI 27.0.0, Day 2) | [`CAAOC2PBKLFLKWLRHYADJWSGXQFBOTEQJCMUXWBVUEAO4OID7TT6MDXV`](https://stellar.expert/explorer/testnet/contract/CAAOC2PBKLFLKWLRHYADJWSGXQFBOTEQJCMUXWBVUEAO4OID7TT6MDXV) | `08f2526656c61da89a4c48722a8bec272f3f0afb4faf65f6d615634fa1146364` |
| CODEPIN guard (CLI 27.0.0, D2.14) | [`CBPSHTOQQLRXYAPQH3ZCR7TARK3HPKAX7EIXTXUTLQKJIY5QIQAKZSLS`](https://stellar.expert/explorer/testnet/contract/CBPSHTOQQLRXYAPQH3ZCR7TARK3HPKAX7EIXTXUTLQKJIY5QIQAKZSLS) | `08f2526656c61da89a4c48722a8bec272f3f0afb4faf65f6d615634fa1146364` |
| CODEPIN pin (CLI 27.0.0, D2.13) | [`CBR5N6KERHYUKFAYPOCCBAWPOZAJZAPL7L2KAR55NHXOHPQDYQPA6IY6`](https://stellar.expert/explorer/testnet/contract/CBR5N6KERHYUKFAYPOCCBAWPOZAJZAPL7L2KAR55NHXOHPQDYQPA6IY6) | `5d5f144d20c0d6963d30501ae765f0030726db1095cdcd371556255f67bb40ef` |
| CODEPIN pin (CLI 27.0.0, D2.14) | [`CACV3JCV6B6TJTDWSDKUAJBQMAVGJAGNYHS23LPIPOORS6KVNLLQHBKF`](https://stellar.expert/explorer/testnet/contract/CACV3JCV6B6TJTDWSDKUAJBQMAVGJAGNYHS23LPIPOORS6KVNLLQHBKF) | `5d5f144d20c0d6963d30501ae765f0030726db1095cdcd371556255f67bb40ef` |

| What | Tx | Result | Test log |
|---|---|---|---|
| R1 premise: signature made for H, re-simulated after the upgrade to H2, honored | [`58919352c69c…`](https://stellar.expert/explorer/testnet/tx/58919352c69cd91edf9a5078f47e96975a995ff3839930a1e79cb0c66ff5f740) | SUCCESS | D2.6 |
| fx-router stock signature: input lost | [`e83e592d2ace…`](https://stellar.expert/explorer/testnet/tx/e83e592d2acec22809fadab2ea0f0f9584a994c35e2edf374839ed13143e3ce3) | SUCCESS | D2.14 |
| fx-router guarded signature: rejected (#1) | [`9f27c56e5d13…`](https://stellar.expert/explorer/testnet/tx/9f27c56e5d134ed513a055801cbd4aa7ed55b8449203cc7f97a59262dbc22559) | FAILED | D2.14 |
| R4(B): rejected (#1) | [`5648b6e1be9e…`](https://stellar.expert/explorer/testnet/tx/5648b6e1be9e369ab192eec955b48a697aaec3c2a025febaeaaae82d15d466dc) | FAILED | D2.6 |
| R5(B): rejected (#1) | [`36df5b052d7f…`](https://stellar.expert/explorer/testnet/tx/36df5b052d7f4cfd7408b66ae4aad292f204fa231861f724f40ad4cadc841429) | FAILED | D2.6 |
| D4a: rejected by the pin (#4106) | [`88c49745303c…`](https://stellar.expert/explorer/testnet/tx/88c49745303c11de0f5ad0d08a29b7b3585e8f1a6067e5f362e485cacd22c108) | FAILED | D2.13 |
| D4b: rejected by the pin (#4106) | [`afb9f1c0e181…`](https://stellar.expert/explorer/testnet/tx/afb9f1c0e181c61e45d9f8b98288a79c12f4d063530276786085c9f9b38c3735) | FAILED | D2.13 |
| Revocation: remove session rule | [`4960a2ad6441…`](https://stellar.expert/explorer/testnet/tx/4960a2ad6441048b907d148903ccd5648f85a4ff60db9055b525bc5fb0b7a551) | SUCCESS | D2.17 |
| Revocation: remove token rule | [`b2136411a974…`](https://stellar.expert/explorer/testnet/tx/b2136411a974278a42e75eb8db13c43201dd819f3e8508824fc5e22aca49c568) | SUCCESS | D2.17 |
