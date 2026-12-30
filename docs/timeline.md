# Timeline notes

The submission period is Dec 14, 2026 19:00 to Dec 29, 2026 23:00 (UTC+3). Git commit dates are set by the committer, so the independent record is the chain and GitHub. All times are UTC+3.

| When | What | How to check |
|---|---|---|
| Dec 14, 20:37:53 | First testnet transaction of this work: deploying the `fx-compat` fixture for check C1 (ledger 6249244) | [`934c538635ec…`](https://stellar.expert/explorer/testnet/tx/934c538635ec0bedd2c10a4ba75a66ef264d067d86c409ff73df5a6d029ceb09), test log "Day 1" |
| Dec 15, 02:34 | First commit (Day 1), then Day 2 commits from 02:40 | `git log` |
| Dec 15, 02:49:58 | R1 premise on testnet (ledger 6253709) | [`58919352c69c…`](https://stellar.expert/explorer/testnet/tx/58919352c69cd91edf9a5078f47e96975a995ff3839930a1e79cb0c66ff5f740) |
| Dec 15, 03:18:53 | GitHub repository created | `gh api repos/karagozemin/CODEPIN --jq .created_at` |
| Dec 15, 17:07:00 | First CI run (commit `8e435cc`); every later run is listed under [Actions](https://github.com/karagozemin/CODEPIN/actions) | GitHub Actions |
| Dec 15, 17:11:08 | Guard deployed from the CI-built, attested Wasm (ledger 6264043) | [`df47900a0d15…`](https://stellar.expert/explorer/testnet/tx/df47900a0d15fa316fd83434a406f4fa2fd05c43d2f67adbe26225cf8de4177d) |

## December 28–29 · SwapGuard and integration

On December 28 the V2 work added SwapGuard, a local review interface, MCP tools, CLI and browser trials, and an archive verifier. The [external Invoice 201 report](review/invoice-relay.md#invoice-201) dates the requested, AI-operated Testnet trial to December 28 UTC.

On December 29 at 01:54 UTC+3, [27f27fd](https://github.com/karagozemin/CODEPIN/commit/27f27fd1fd9cb2df7fcd7f9f8e491d20cd57e659) merged V2 into `main` alongside V1 and both Pages walkthroughs. At the time, npm 0.1.1 covered V1. Some local commit IDs in the lab notes predate removal of private drafting material from the public history. See the [Testnet chronology and ledgers](test-log.md#v2-disposable-testnet-receipts). The experiment deployed a local build. [Later CI builds](../ARCHITECTURE.md#8-build-provenance) do not change its provenance.

Later on December 29, a [separate direct SwapGuard deployment](../deployments/testnet-v2-attested.json) used [CI source 45eb75c](https://github.com/karagozemin/CODEPIN/commit/45eb75c38b2459144ec5ed8ef67a443024f08290). The [fleet runner](https://github.com/karagozemin/CODEPIN/commit/db7401ced955748e2553afa735bde0c310283b52) introduced one tag publication, five members and a direct control. See the [release log](test-log.md#full-orbit-release-checks--29-december-2026). The original Invoice 102 and 201 exercises predate Fleet.

[Guard selection](https://github.com/karagozemin/CODEPIN/commit/c50e3aef7b5bcdeaa729f78c6eaf231a7ee3e864) let the relay use the attested deployment for [Invoice 202](review/invoice-relay.md#invoice-202) while retaining the experimental deployment for 201. The requested Testnet exercise used source code.

On December 30 at 02:54 UTC+3, [codepin-sdk 0.2.0](https://www.npmjs.com/package/codepin-sdk/v/0.2.0) brought V2 swap helpers, `createInvoiceAdapter` and `explainAction` to npm. [Release source](https://github.com/karagozemin/CODEPIN/tree/7ee4f53b7939fa4d7d08809c1989c7ce259707cb/sdk) · [CI](https://github.com/karagozemin/CODEPIN/actions/runs/52639695700) · [Consumer checks](test-log.md#npm-020-consumer-check).

## Reading the history

- **"Day 1", "Day 2".** These name the work blocks of the plan, not calendar days. Day 1 ran from the evening of Dec 14 (first transaction 20:37) into the night. Its work was committed once, after review, at 02:34 on Dec 15. Day 2's work was committed in blocks from 02:40. The test log's heading "Day 1: 2026-12-14" is the date that block started.
- **History rewrite.** Before the first push, the history was rewritten once: to replace a personal email address with the GitHub noreply address, and to remove the names of people whose feedback came from private conversations. Author and committer dates were preserved. Some of those people have since agreed to be named, in [`design-input.md`](design-input.md). Pushed history has not been rewritten since.
- **Earlier research.** Design research (a competitive audit and an architecture review) was done before the submission period. It isn't in this repo, and no code, test or deployment was made before the period started.
