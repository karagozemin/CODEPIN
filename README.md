# <a id="codepin"></a><img src="app/public/logo.png" width="40" alt=""> CODEPIN

**CODEPIN lets Stellar wallets and treasuries bind a signed approval to the contract code they reviewed.**

[![CI status on main](https://img.shields.io/github/actions/workflow/status/karagozemin/CODEPIN/ci.yml?branch=main&label=CI)](https://github.com/karagozemin/CODEPIN/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/codepin-sdk?color=14171a)](https://www.npmjs.com/package/codepin-sdk)
[![MIT License](https://img.shields.io/badge/License-MIT-2563eb)](LICENSE)
[![Stellar Testnet](https://img.shields.io/badge/Stellar-Testnet-f6bd1b)](deployments/testnet.json)

## [Would you approve this swap?](https://codepin-app.vercel.app/#/demo)

You signed for at least 200 OUT. The same pool now offers 201 OUT. One more detail changed. **Choose Approve or Reject**, then inspect the actual Stellar Testnet transaction. No wallet or signature required.

Explore six submissions to the [attested SwapGuard](deployments/testnet-v2-attested.json). Compare a normal swap with a code change before or during the call, excess spending, a short payout and a new approval. [Verify the demo](#verify-it-yourself) with `make verify-demo`. Fleet, Soroswap and [Invoice Relay](docs/review/invoice-relay.md#invoice-202) are separate experiments.

**[Verify a Soroswap trade](https://codepin-app.vercel.app/#/soroswap)** · Compare signed Testnet swaps, inspect both sides of the pool transfer and check the receipts against Horizon. [Reproduce the experiment](examples/soroswap/README.md).

## One update. Five unchanged addresses.

**[Replay the five pools](https://codepin-app.vercel.app/#/fleet)** · [No JavaScript](https://karagozemin.github.io/CODEPIN/fleet/) · [Verify the evidence](docs/fleet.md)

Which approval still works? Follow one signed swap through a shared executable change. Compare the direct control, the [held receipt](https://stellar.expert/explorer/testnet/tx/3a54fa47c0016a3e704bea631de17a610e047f007e24686e54e61e45a201bfda) and the [replacement](https://stellar.expert/explorer/testnet/tx/b95194b04288c2ef234fd73d9afd1a5e614825f5b9c3fe7c948e252c50a37be9). Recorded Testnet, no wallet. The [Fleet sequence starts at 1:49](https://youtu.be/2Q-qiPggq9M?t=109).

**[Which orders need review?](https://codepin-app.vercel.app/#/fleet/treasury)** Apply one update to six synthetic orders based on the Fleet snapshots. Five share the changed code. The direct control keeps its pins. Only pool 1 was selected in the recorded shared-pool approval.

Then try claiming a single credit for two invoices. The browser illustrates a reservation in memory. The [local database example](examples/invoice-allocation/README.md) checks the signed funding and separate payment against Invoice 202 and tests concurrent claims.

**[Watch the full demo · 2:55](https://youtu.be/2Q-qiPggq9M)** · [Open the app](https://codepin-app.vercel.app/) · [Replay without a wallet](https://codepin-app.vercel.app/#/review) · [Integrate](#use-it-in-your-app) · [Receipts](#follow-the-receipts)

A treasury signs a swap. Before the second signer or relayer acts, someone upgrades the router at the same address. The ordinary Soroban approval names the address, function and arguments. The new code can still use that approval, even if it ignores the minimum payout.

CODEPIN adds executable checks to an **existing OpenZeppelin smart account**. The wallet can route a call through a guard or install a session policy without replacing its account contract.

<a id="how-it-works"></a>

| Choose | What CODEPIN checks |
|---|---|
| [V1 Route Guard](ARCHITECTURE.md#route-guard) | The direct target matches the signed executable immediately before the call. |
| [V1 Session Pin](ARCHITECTURE.md#session-pin) | A delegated key’s target, function and Wasm hash match the account rule during authorization. |
| [V2 SwapGuard](ARCHITECTURE.md#swapguard) | Selected versions match before and after the swap. The owner’s net debit stays within the cap and the receiver’s net credit meets the floor. |

**Stellar Testnet only · Unaudited** · Built during [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail). The [app](https://codepin-app.vercel.app/) and [codepin-sdk 0.2.0](https://www.npmjs.com/package/codepin-sdk/v/0.2.0) support V1 and V2.

<a id="try-it"></a>
<a id="the-swap-in-the-demo"></a>

## Follow the receipts

**[Replay V2](https://karagozemin.github.io/CODEPIN/v2/)** · The router stayed the same. The [upgraded pool](https://stellar.expert/explorer/testnet/tx/17697b0f9a629523a69e09592d47a8c454972876c36f062fbe53f69855ce90cc) offered a better quote, but the pending approval still named the previous pool code.

| Approval | What happened to the wallet |
|---|---|
| [Original pool · 6490048](https://stellar.expert/explorer/testnet/tx/4661a95d7b553a39d292fe94aa626a4ee4d65cfd99c1eb732961a71eea79ae18) | Spent 100 IN and received 200 OUT |
| [Old approval · 6490058](https://stellar.expert/explorer/testnet/tx/32b51594ad0861357c3da653a8593db857f240be6fc9a2fefcd3b81132a85f0f) | Guard refused with #4204. Neither token moved |
| [New approval · 6490061](https://stellar.expert/explorer/testnet/tx/77894674b5ae8d0bd1ead65fb717a03ea7df20936d7958c2a922b72d74e1cf80) | Spent 100 IN and received 201 OUT |

Amounts are token base units. The fee payer paid XLM on all three attempts. A new approval does **not** revoke an earlier one. [Transaction details](docs/review/testnet.md) · [JSON](docs/review/v2.json) · [Guard diagnostics](docs/test-log.md#v2-disposable-testnet-receipts)

**[Replay V1](https://karagozemin.github.io/CODEPIN/)** · In the [passkey run](docs/test-log.md#testnet-and-diagnostic-sources), the [ordinary approval](https://stellar.expert/explorer/testnet/tx/28a261da00d82006f51186f158606f853fa181b307eb33a4a6c28fafd78fd710) spent 100 whole TUSD and received zero TBND. The [guarded call](https://stellar.expert/explorer/testnet/tx/8a2ac64db10affa5607b1f5b4a8f6ce3a317d3b08de78e1ed646b8146af87381) stopped before the replacement router ran. The [2-of-3 treasury walkthrough](https://karagozemin.github.io/CODEPIN/#walkthrough) is a separate run.

<p align="center">
  <a href="https://youtu.be/2Q-qiPggq9M"><img src="docs/evidence/app/live/32-play-end.png" width="640" alt="Full demo covering V1, V2, Fleet, MCP and Invoice 201. V1 comparison shown. The ordinary swap lost 100 TUSD. The pinned swap moved no tokens."></a>
</p>

<a id="who-its-for"></a>

### Who benefits

Treasuries collecting [multiple signatures](docs/treasury-run.md), wallets delegating calls to [session keys](examples/smart-account-kit) and relayers holding payment approvals all face an upgrade window. A pin is most useful when [someone else controls upgrades](ARCHITECTURE.md#when-it-matters-who-controls-the-upgrade).

<a id="an-invoice-waiting-for-a-relayer"></a>

### Invoice Relay

[Invoice Relay](docs/review/invoice-relay.md#invoice-202) used CODEPIN’s source adapter for a queued funding order on Testnet. When the pool changed, simulation flagged the order for owner review before submission. After a fresh approval, [V2 funding](https://stellar.expert/explorer/testnet/tx/4f7f7b1820e8edd2109893791a513204bdb4709f887e241a5c3c617ad17ba2fd) exchanged 100 IN for 201 BILL. A separately approved [V1 payment](https://stellar.expert/explorer/testnet/tx/711953bc77b4ceda04b0ba7bcf37bccea6d8ee1fb15fba8945393359f2be4218) sent 200 BILL to the vendor and left 1 BILL in the treasury. Amounts are token base units.

An AI agent ran this requested trial before the npm release. The [published adapter](sdk/README.md#invoice-funding) now explains why an order needs review or stays on hold. [Integration assessment](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/README.md#integration-assessment-after-inv-202) · [Earlier V1 trial](docs/review/invoice-relay.md#invoice-102) · [Experimental V2 trial](docs/review/invoice-relay.md#invoice-201)

## Try CODEPIN with an AI client

[Open the read-only examples](https://codepin-mcp.niftyhome64.chatgpt.site/) or connect an MCP client to the [public Streamable HTTP endpoint](https://codepin-mcp.niftyhome64.chatgpt.site/api/mcp) without credentials.

> Call `explain_record` with `{"id":"fleet"}`. Why did SwapGuard stop the swap even though the pool quoted 201 OUT against a 200 OUT minimum? How did the control and fresh swaps change the wallet balances?

For the earlier single-pool trial, use `explain_record` to compare `testnet_before` with `testnet_fresh`. Which contract changed and how much did the wallet spend and receive?

[MCP tools](docs/review/README.md#local-mcp-client) read archives and compare public samples. They cannot read live balances, sign or submit. Keep secrets and private approvals out of requests.

## How to run

With Git, Make, Node.js 22.12+ and npm, run the following commands.

```bash
git clone --depth 1 https://github.com/karagozemin/CODEPIN.git
cd CODEPIN
make app
```

Open the [interactive demo](http://localhost:5175/#/demo) for the six Testnet decisions or [local review](http://localhost:5175/#/review) for recorded receipts and separate local host examples. [V1 play](https://codepin-app.vercel.app/#/play) and [V2 live](https://codepin-app.vercel.app/#/live) use passkeys and send public Testnet transactions when you start setup. Use disposable assets. [Developer guide](docs/development.md)

<a id="sdk-quickstart"></a>

## Use it in your app

With Node.js 22.12+ and npm, try the Fleet example in an empty project. After installation it runs offline without a wallet. Review the [Axios dependency note](sdk/README.md#consumer-dependency-check) before integrating.

```sh
npm install codepin-sdk@0.2.0
node node_modules/codepin-sdk/quickstart.mjs
```

- **V1** · The [Testnet quickstart](sdk/README.md#v1-testnet-quickstart) and [Smart Account Kit example](examples/smart-account-kit) send Testnet transactions.
- **V2** · [Review a swap](sdk/README.md#review-a-swap) and verify the [direct guard](deployments/testnet-v2-attested.json) before signing.
- **Invoice funding** · [Try the same Fleet receipt with both deployments](docs/review/invoice-relay.md#try-the-published-adapter). Only the configured guard can trigger a version review.

### Sign a V1 swap

Use the [typed example](examples/guarded-call/guarded-call.ts) with the [verified guard address](deployments/testnet.json), the reviewed **router** hash and your account’s actual rules. The fixture uses default rule 0 for all three contexts.

```ts
const addr = (id: string) => nativeToScVal(id, { type: "address" });
const call = guardedCall({
  guard, account, target: router, expectedWasm, // the Wasm hash you reviewed
  fn: "swap", args: [addr(account), addr(tokenIn), addr(tokenOut), i128(100), i128(190)],
  transfers: [{ token: tokenIn, to: router, amount: 100 }], // the transfer the swap makes
});
const ruleIds = Array(call.contexts).fill(0); // the account's default rule
const entry = await signOzAuthEntry({
  account, invocation: call.invocation, ruleIds, signers,
  nonce: randomNonce(), expirationLedger, networkPassphrase,
});
```

Pass `invokeOp(call.contract, call.fn, call.args, [entry])` to the fee payer. [Signing and sponsorship](ARCHITECTURE.md#sdk-and-integration) · [Snippet tests](sdk/test/readme-snippet.test.ts)

## Verify it yourself

| Command | Scope |
|---|---|
| `make verify-demo` | Check the [six recorded results](docs/review/attested.json), Fleet evidence and [synthetic queue](docs/fleet.md#which-orders-need-review), Soroswap signatures and balances, and [Invoice 202](examples/invoice-allocation/README.md) funding and payment transfers. Offline after npm setup. |
| `make verify-demo LIVE=1` | Also read Horizon for the six submitted authorization trees, Fleet, Soroswap and Invoice 202 funding and payment. Guard codes come from archived RPC diagnostics. |
| `make benchmark-v2` | Compare the same swap directly, with Route Guard and with SwapGuard on fresh local hosts. [Method and measurements](docs/test-log.md#matched-swap-benchmark). |
| `make fleet` · `make verify-fleet` · `make verify-fleet-live` | Open the replay, check the archive or compare it with read-only RPC. [Opt-in runner](docs/fleet.md#run-another-public-experiment). |
| `make verify-attested` · `make verify-attested-checks` | Verify [SwapGuard provenance](docs/fleet.md#verify-swapguard-provenance) and recheck the separate wallet trials. |
| `make review-json` · `make review-mcp` | Check recorded examples and run the local MCP client. |
| `make verify-v2` · `make verify-v2-live` | Check the archive offline after installation, then compare it with Testnet using read-only requests. |
| `make verify-onchain` | Recheck the [V1 evidence set](docs/verification.md#what-verify-onchaints-checks). |
| `make test` | Run local Rust, SDK and app tests, type checks and both guard import checks. [Prerequisites](docs/development.md#prerequisites). |

[V1 deployments](docs/verification.md#verify-the-deployed-contracts) use CI-built, attested Wasm. The [live V2 trial](https://codepin-app.vercel.app/#/live) uses a [separate attested deployment](deployments/testnet-v2-attested.json). The earlier V2 replay retains its [local-build record](deployments/testnet-experiment.json). [Build provenance](ARCHITECTURE.md#8-build-provenance) · [Review guide](docs/review/README.md) · [Related work](docs/related-work.md)

<a id="why-codepin"></a>
<a id="what-is-codepin"></a>
<a id="why-its-new"></a>
<a id="why-not-just-a-short-expiry"></a>
<a id="what-codepin-contributes"></a>
<a id="built-on-stellar"></a>
<a id="built-on-what-stellar-shipped"></a>

## What CODEPIN does not protect

[CAP-68 and CAP-85](ARCHITECTURE.md#when-it-matters-who-controls-the-upgrade) let the host report the resolved executable. A short expiry narrows the upgrade window. [Re-simulation](docs/verification.md#one-signed-entry-two-transactions) can still reuse an unexpired entry.

- **Code quality, state or custody.** Matching code can behave differently with new state. V1 checks the direct target. V2 checks only the selected contracts. Neither protects assets left on deposit.
- **Account configuration.** Both guards are opt-in. The account sets signer thresholds. Never give either guard funds, allowances or roles.
- **Every use of a session key.** The key can choose a zero minimum output. Review conflicting rules and later policies. Revoke token rules along with the session rule.

[Failure handling](ARCHITECTURE.md#failure-semantics) · [Invariants and tests](ARCHITECTURE.md#6-invariants) · [Security boundaries](ARCHITECTURE.md#7-known-limitations) · [Axios dependency review](docs/test-log.md#production-dependency-review) · [Tracking issue](https://github.com/karagozemin/CODEPIN/issues/1)

## Fleet questions

**Did one signature protect five pools?** The approval selected one pool, the router and two SACs. The five members illustrate the reach of one tag publication. The sixth, direct pool has a separate approval.

**Why refuse a better quote?** Minimum credit and reviewed code are independent conditions. The signer accepted specific executable bytes. An unexpired signature can remain usable if those bytes return.

**Can I verify it after a reset?** [Archived XDR](docs/review/fleet.json) supports offline signature and consistency checks. Historical inclusion requires independent ledger evidence. The inspector reports current observations only.

**What does the npm example verify?** It compares approved code and balances with sample observations. Use [the archive verifier](docs/fleet.md#reproduce) to check signed entries and receipts.

## Shaped by ecosystem feedback

[Design notes](docs/design-input.md) document the engineering feedback and its limits. Participation implies no endorsement, adoption or audit.

- Jacob Lindahl, formerly at Templar Protocol, put upgrade control at the center of the threat model. Alex Mootz (mootz12), SDF, co-author of CAP-85, questioned the governance use case. We focused on pending wallet approvals.
- Dmytro (dmytro_stellar), SDF, distinguished swaps from deposits and helped frame the account's `execute` path.
- Tyler van der Hoeven (kalepail), SDF, shared the self-update probe and reviewed the Kit integration on Testnet. We corrected the signing explanation and opened [Smart Account Kit #51](https://github.com/stellar/smart-account-kit/issues/51).
- Özgün Özerk, OpenZeppelin, suggested taking the policy design upstream. [Stellar Contracts #1028](https://github.com/OpenZeppelin/stellar-contracts/issues/1028) asks where that pattern belongs.

## Repository layout

| Start here | Follow the implementation |
|---|---|
| [Architecture](ARCHITECTURE.md) · [Decision record](docs/ab-decision.md) · [Glossary](docs/glossary.md) | [Contracts](contracts) · [SDK](sdk) · [Examples](examples) · [App](app) |
| [Test log](docs/test-log.md) · [Verification](docs/verification.md) | [Rust tests](tests/tests) · [Browser tests](e2e) · [Scripts](scripts) · [Evidence](docs/evidence) |
| [Development](docs/development.md) · [Contributor rules](AGENTS.md) | [Test fixtures](fixtures) include deliberately unsafe contracts. Keep them out of applications. |

<a id="status"></a>
<a id="timeline"></a>
<a id="whats-next"></a>

The [Stellar Hacks: Full Orbit timeline](docs/timeline.md) separates implementation from earlier research. [Open design questions](ARCHITECTURE.md#protocol-level-routes) are separate from shipped functionality.

## License

[MIT](LICENSE). To contribute, reproduce the behavior, include a focused test and run `make test`. [Report issues](https://github.com/karagozemin/CODEPIN/issues) with the network, versions, expected result and public transaction hash. Keep secrets and personal data out of reports.
