# <a id="codepin"></a><img src="app/public/logo.png" width="40" alt=""> CODEPIN

**Protect a Stellar approval between signing and execution.**

[![CI status on main](https://img.shields.io/github/actions/workflow/status/karagozemin/CODEPIN/ci.yml?branch=main&label=CI)](https://github.com/karagozemin/CODEPIN/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/codepin-sdk?color=14171a)](https://www.npmjs.com/package/codepin-sdk)
[![MIT License](https://img.shields.io/badge/License-MIT-2563eb)](LICENSE)
[![Stellar Testnet](https://img.shields.io/badge/Stellar-Testnet-f6bd1b)](deployments/testnet.json)

**[Explore CODEPIN V2 →](https://karagozemin.github.io/CODEPIN/v2/)** · [Compare approvals with MCP](https://codepin-mcp.niftyhome64.chatgpt.site/)

**Same router. Same spending limits.** The upgraded pool offered 201 OUT instead of 200 for 100 IN. CODEPIN stopped the old approval because it named the previous pool code. Neither token moved. A fresh signature accepted the new version and the wallet received 201 OUT.

[Compare the two pool hashes](https://karagozemin.github.io/CODEPIN/v2/#compare) and replay the recorded Stellar Testnet receipts without a wallet. The [limits calculator](https://karagozemin.github.io/CODEPIN/v2/#limits) runs locally. A fresh signature does not revoke the old one.

A treasury may wait for a second signer, or a wallet may hand an approval to a relayer. While they wait, someone can replace a contract’s code at the same address. **Your approval can still work.** The new code can take the input tokens and pay nothing back.

In V1, Stellar wallets can include the router's Wasm hash in a signed approval. **Route Guard** refuses the swap if that fingerprint no longer matches the code about to run. **Session Pin** checks an allowlist of hashes for recurring permissions.

A wallet can add either check **without replacing its OpenZeppelin account contract.** The V2 trial adds checks for selected dependencies and net token changes.

**30 seconds, no wallet** · [Replay the recorded V1 treasury swap](https://karagozemin.github.io/CODEPIN/#walkthrough) or [try V1 on Testnet](https://codepin-app.vercel.app/). The [2:12 video](https://youtu.be/P-vSbpMqh3o) shows V1.

### V2 candidate · What if the router stays exactly the same, but the pool it calls changes?

[Read the three Testnet receipts](docs/review/testnet.md) · [Downloadable JSON](docs/review/v2.json) · [Guard diagnostics and balances](docs/test-log.md#v2-disposable-testnet-receipts)

| Approval | What happened to the wallet |
|---|---|
| [Original pool · 6490048](https://stellar.expert/explorer/testnet/tx/4661a95d7b553a39d292fe94aa626a4ee4d65cfd99c1eb732961a71eea79ae18) | Spent 100 IN and received 200 OUT |
| [Old approval · 6490058](https://stellar.expert/explorer/testnet/tx/32b51594ad0861357c3da653a8593db857f240be6fc9a2fefcd3b81132a85f0f) | Guard refused with #4204. Neither token moved |
| [New approval · 6490061](https://stellar.expert/explorer/testnet/tx/77894674b5ae8d0bd1ead65fb717a03ea7df20936d7958c2a922b72d74e1cf80) | Spent 100 IN and received 201 OUT |

The [pool upgrade](https://stellar.expert/explorer/testnet/tx/17697b0f9a629523a69e09592d47a8c454972876c36f062fbe53f69855ce90cc) offered a better return. The old approval still named the original pool code. A new signature accepted the replacement under the same limits. Amounts are token base units. The relayer paid separate XLM fees.

**Review without a wallet.** Read the linked records directly or run `make review` with Node 22.12+ and open `/#/review` on the printed origin. The interactive local examples are labeled separately. After dependency installation, `make verify-v2` checks the archive offline. Use `make verify-v2-live` for read-only Horizon and RPC checks while history remains available.

**Optional Testnet writes.** Starting the trial on `/#/live` creates disposable assets and sends public transactions. This [temporary guard](deployments/testnet-experiment.json) was deployed from two matching local builds. The [V2 check](ARCHITECTURE.md#11-swap-guard-v2) covers selected versions and two net balance limits. The app includes both versions. The published SDK and video cover V1. [Review guide](docs/review/README.md) · [Invoice Relay exercise](docs/review/invoice-relay.md) · [Related work](docs/related-work.md)

*Built during [Stellar Hacks: Full Orbit 2026](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail)* · **Testnet only · Unaudited**

<p align="center">
  <a href="https://youtu.be/P-vSbpMqh3o"><img src="docs/evidence/app/live/32-play-end.png" width="640" alt="Watch the CODEPIN V1 demo on YouTube. The ordinary swap lost 100 TUSD. The pinned swap moved no tokens."></a>
</p>

[**Try the V1 Testnet app**](https://codepin-app.vercel.app/) · [Watch the V1 demo](https://youtu.be/P-vSbpMqh3o) · [Walkthrough](https://karagozemin.github.io/CODEPIN/#walkthrough) · [Evidence](https://karagozemin.github.io/CODEPIN/) · [Run locally](#how-to-run) · [V1 SDK quickstart](#sdk-quickstart) · [Architecture](ARCHITECTURE.md) · [Verify](#verify-it-yourself)

<a id="try-it"></a>

## The swap in the demo

One wallet signed the same swap two ways on **Stellar Testnet**. The replacement router ignored the minimum output. The amounts below are whole test tokens.

| Ledger | Testnet action | Wallet change |
|---|---|---|
| [6476958](https://stellar.expert/explorer/testnet/tx/4701eed899c0ac7066b128f2acf40e85346dd2590b14ef1a028c3651249e60f4) | Router upgraded | No token transfer |
| [6476962](https://stellar.expert/explorer/testnet/tx/28a261da00d82006f51186f158606f853fa181b307eb33a4a6c28fafd78fd710) | Ordinary approval succeeded | **−100 TUSD, +0 TBND** |
| [6476966](https://stellar.expert/explorer/testnet/tx/8a2ac64db10affa5607b1f5b4a8f6ce3a317d3b08de78e1ed646b8146af87381) | Stale guarded swap refused | **No tokens moved** |
| [6476993](https://stellar.expert/explorer/testnet/tx/bca85a54a7453b1bcf139ad7c679dbfd41e5aae8fad46699a022c763fa7f65e4) | Fresh guarded swap | −1 TUSD, +2 TBND |

The [diagnostics](docs/test-log.md#testnet-and-diagnostic-sources) identify the deployed guard as the source of `ExecutableMismatch` (#1). The router's `swap` never started on that path. The submitter still paid a network fee. The last row uses a new approval after the original code was restored.

<a id="what-is-codepin"></a>
<a id="why-its-new"></a>
<a id="why-not-just-a-short-expiry"></a>
<a id="what-codepin-contributes"></a>

## Why CODEPIN?

A wallet can sign a [Soroban authorization entry](ARCHITECTURE.md#what-an-authorization-covers) separately from the transaction a relayer builds around it. The entry specifies the address, function and arguments. All three can stay the same across an upgrade.

| Approach | What happens if the router changes while approval is pending? |
|---|---|
| Short expiry | The approval can still work if the upgrade happens before it expires. |
| Wallet simulation | The wallet previews the swap against the old code. The router can change before execution. |
| Route Guard | Checks the signed hash on chain immediately before calling the router. A mismatch stops the swap. |

**Why check before the call?** In the local [R2 and R3 experiments](ARCHITECTURE.md#2-why-the-check-runs-on-the-caller-side), code already running could change the hash an account saw during authorization. Route Guard asks the host for the [resolved Wasm hash under CAP-68 and CAP-85](#built-on-stellar) before the router can act.

The [SDK](#use-it-in-your-app) builds the guard call and its authorization tree. [Stellar Invoice Relay](#an-invoice-waiting-for-a-relayer) used it with a separate invoice contract in a controlled, AI-assisted evaluation.

<details>
<summary>How a relayer reused the same signed entry in two transactions</summary>

A transaction prepared earlier may fail because its *footprint*, the ledger entries it may access, omits the new code. A relayer can simulate again and build another transaction around the same valid entry.

In a [separate control](docs/verification.md#one-signed-entry-two-transactions), the [failed transaction](https://stellar.expert/explorer/testnet/tx/3b4473f86a2d5edb0d9c48e423602dcdf0f55b6c6b89c399bff627fe4ca9ad75) and the [successful retry](https://stellar.expert/explorer/testnet/tx/e1e13fe233328617fe5b14debb355a3ea39a30feee9351dc98528d2a165bccb4) carried the same 700 signed bytes. The signature over each complete transaction still covers its footprint.

</details>

## Try CODEPIN with an AI client

[Try the three recorded examples](https://codepin-mcp.niftyhome64.chatgpt.site/) in your browser without installing anything. To use an MCP client, add this public Streamable HTTP endpoint without credentials.

```text
https://codepin-mcp.niftyhome64.chatgpt.site/api/mcp
```

> Use explain_record to compare testnet_before and testnet_fresh. Which contract changed, why did the old approval fail, and how much did the wallet spend and receive each time?

Expect the old approval to fail with #4204 after the pool code changes (0 IN, 0 OUT) and the new one to swap 100 IN for 201 OUT, with the relayer paying XLM fees on both attempts.

- `explain_record` reads archived evidence. The hosted service adds the `testnet_*` records.
- `compare_swap` checks supplied observations against a local example.
- Hosted `inspect_approval` accepts only known public V2 samples.

The tools do not query live ledger state, sign or submit transactions. Use public examples only. Keep private keys, signed wallet data and credentials out of requests.

## How to run

Use Git, Make and Node.js 22.12+ with npm.

**One checkout for V1 and V2.** Start the app from the default branch.

```bash
git clone --depth 1 https://github.com/karagozemin/CODEPIN.git
cd CODEPIN
make app
```

**V2 recorded review.** Open `/#/review` on the printed local server. In a second terminal in the same checkout, `make review-mcp` runs the [local stdio client and server](docs/review/README.md#local-mcp-client) against fixtures. Use `make verify-v2` to check the [archived Testnet receipts](docs/review/testnet.md). The [original V2 snapshot](https://github.com/karagozemin/CODEPIN/tree/c18c6f964778a304e6080cd2d037a024a88fb824) remains available for reproduction.

**V1 Testnet app.** Open `/#/play` on the same server.

`make app` installs dependencies and starts the local server on port 5175. You need no environment variables, funded wallet or Rust toolchain. A [fresh clone](docs/test-log.md#readme-and-architecture-checks) took about a minute to serve the page. [Network and cache conditions](docs/test-log.md#local-build-and-browser) affect startup.

Create a passkey, pin the router, sign both swaps and replace the code. The browser uses Testnet and Friendbot. Keep the same browser and host throughout.

Without a passkey, use `make demo` with the [build prerequisites](docs/development.md#prerequisites), follow the [recorded treasury walkthrough](https://karagozemin.github.io/CODEPIN/#walkthrough) or run the SDK example below.

### SDK quickstart

The published SDK covers V1. In an empty directory, run the [Testnet swap example](examples/quickstart/quickstart.mjs) with Node.js 22.12+, npm and curl. It creates disposable keys and its own contracts. It needs access to Friendbot, RPC and the published test Wasm.

```bash
npm install codepin-sdk@0.1.1
ref=af533d1d4959b795c4b9fcca2f6829a84135fedc
curl -fLO "https://raw.githubusercontent.com/karagozemin/CODEPIN/$ref/examples/quickstart/quickstart.mjs"
node quickstart.mjs
```

With [0.1.1](sdk/README.md), the [recorded run](docs/test-log.md#submission-regression-checks) took 59 seconds after download. Look for `SUCCESS` on the first swap and upgrade, then `FAILED` and `Refused by the guard (error #1)` on a second swap signed before the upgrade. The final balances stay at 900 IN and 200 OUT **in base units**.

## How it works

```mermaid
---
config:
  flowchart:
    nodeSpacing: 20
    rankSpacing: 30
    padding: 9
---
flowchart TD
  A["Wallet signs"] --> B["Swap + transfer"]
  A --> C["Guard call + hash H<br/>Swap + transfer"]
  B --> D["Router starts"]
  C --> E["Guard requires auth"]
  E --> F{"Hash = H?"}
  F -->|Yes| G["Call router"]
  F -->|No| H["Refuse"]
  style F stroke:#d59b12,stroke-width:2px
```

On the direct path, the router starts before it asks for authorization. On the guarded path, the guard first requires authorization, then asks the host which code would run.

| | [Route Guard](ARCHITECTURE.md#route-guard) | [Session Pin](ARCHITECTURE.md#session-pin) |
|---|---|---|
| Decision | Sign one exact call | Delegate repeated calls |
| Approved code | Hash in the signed guard arguments | Allowed hashes in policy storage for one account rule |
| Check | After authorization, immediately before invocation | During authorization of the account's `execute` |
| Arguments | Signer commits to exact values | Session key chooses values and can sign again until its permission expires |
| Main constraint | A separate direct approval skips the guard | Other rules may bypass the pin. Later policies may change the target |

For [one measured Testnet swap](ARCHITECTURE.md#what-the-guard-costs), Route Guard increased the fee from 15,726 to 17,374 stroops **(+1,648 stroops, +10.5%)**.

## Use it in your app

### Check the guard deployment

After installing [`codepin-sdk@0.1.1`](https://www.npmjs.com/package/codepin-sdk), save this as `check.mjs` and run `node check.mjs`. It reads Testnet without signing anything. A match prints the guard address and its Wasm hash from the [deployment record](deployments/testnet.json).

```js
import { Net, liveDeployment, loadDeployments } from "codepin-sdk";

const net = new Net("https://soroban-testnet.stellar.org", loadDeployments().network);
const deployment = await liveDeployment(net, "guard");
if (!deployment) throw new Error("Cannot confirm the Testnet guard. Check RPC and deployment.");
console.log(deployment.id, deployment.wasm);
```

### Sign a swap with an existing OpenZeppelin account

Set `guard` to `deployment.id`. Set `expectedWasm` to the 64-digit hex hash of the **router** you reviewed. The guard and router have different hashes.

The [typed function](examples/guarded-call/guarded-call.ts) lists the wallet inputs. Import `guardedCall`, `i128`, `invokeOp`, `nativeToScVal`, `randomNonce` and `signOzAuthEntry` from `codepin-sdk`. Supply the account, router and token addresses, signers, network passphrase and expiration ledger. This fixture pulls 100 base units into the router and requests at least 190 out.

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

Rule 0 works here because the example account uses its default rule for all three contexts. Select the actual rule IDs and transfer recipients for your contract. Pass the result of `invokeOp(call.contract, call.fn, call.args, [entry])` to the fee payer. [Signing and submission](ARCHITECTURE.md#sdk-and-integration) · [Snippet tests](sdk/test/readme-snippet.test.ts) · [Passkeys](examples/smart-account-kit)

## Who it's for

CODEPIN is most useful when the signers [**do not control upgrades**](ARCHITECTURE.md#when-it-matters-who-controls-the-upgrade). A sponsor may hold an approval while waiting to pay the fee. A treasury may need time to collect signatures. An app may want to delegate repeat calls.

### The treasury run

This separate Testnet run used **IN and OUT in base units**. A 2-of-3 treasury signed two proposals for the same swap. The script recorded a 30-minute interval between signers, with an upgrade in between. The [guarded proposal](https://stellar.expert/explorer/testnet/tx/84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b) was submitted first and moved no tokens. The [ordinary proposal](https://stellar.expert/explorer/testnet/tx/921d740b9e1f947cf3567790afd1d2800d9222c9a38ca03394c1c76436038670) spent **100 base units of IN (0.0000100 IN)** for zero OUT. [Treasury records](docs/treasury-run.md) distinguish client times from ledger times.

### An invoice waiting for a relayer

[Stellar Invoice Relay](https://github.com/erdem-kocan/stellar-invoice-relay) used `codepin-sdk@0.1.1` with its own invoice contract. Invoice 101 paid on V1. After the upgrade, the guard [refused invoice 102's V1 approval](https://stellar.expert/explorer/testnet/tx/cb9da5ed288a66e37ee10cb88977e1a41dc362372adf7cd13a0dccdb70cdc3ba). An ordinary approval for 103 ran on V2. The test then [settled 102 with a fresh V2 signature](https://stellar.expert/explorer/testnet/tx/83cd0d67d8ddc69ceabcb65f2997a1fa2d998a9a062cbefd2d7a93eda4a41262).

This was a requested, AI-assisted integration exercise with CODEPIN V1. The V1 and V2 labels in this example refer to the invoice contract. One process used distinct approver, administrator and fee-payer keys. It demonstrates a working integration under controlled conditions. [Developer review](https://github.com/erdem-kocan/stellar-invoice-relay/blob/main/docs/review.md) · [13 Testnet transactions and four local tests](https://github.com/erdem-kocan/stellar-invoice-relay/blob/main/docs/test-log.md) · [Recheck](docs/test-log.md#invoice-relay-verification)

### Wallets and delegated permissions

The [Smart Account Kit example](examples/smart-account-kit) uses a passkey for the owner and a session key for repeated swaps. On Testnet the [session swap succeeded, then the pin refused the changed router with #4106](docs/test-log.md#fresh-testnet-transactions). A delegated agent could use this pattern if the wallet can also restrict spending and recipients.

<a id="built-on-what-stellar-shipped"></a>

## Built on Stellar

[CAP-68](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0068.md) lets a contract ask the Soroban host which executable an address uses. For [CAP-85](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0085.md) shared executables, the host returns the **resolved Wasm hash**. The local [G8 tests](tests/tests/b_guard_g.rs#L691-L784) cover changes to that shared reference.

[Compare Stellar implementations](ARCHITECTURE.md#comparing-stellar-implementations) by who selects the approved code, when the check runs and which dependencies it covers.

## Verify it yourself

[Contract IDs and Wasm hashes](deployments/testnet.json) · [Explorer and attestation links](docs/verification.md#verify-the-deployed-contracts) · [CI](https://github.com/karagozemin/CODEPIN/actions/workflows/ci.yml) · [Attestations](https://github.com/karagozemin/CODEPIN/attestations) · [Submission fact sheet](docs/test-log.md#submission-fact-sheet)

| Command in a clone | What to check |
|---|---|
| `make verify-onchain` | Historical outcomes, token flows, the identical entry, deployments and GitHub provenance metadata. Requires Node.js and Make. |
| `make test` | Local Rust signature tests, SDK and app type checks and tests, guard Wasm imports. |
| `make verify-build STELLAR=/path/to/stellar` | Rebuild with stellar-cli **30.0.1** and compare both hashes with Testnet. Replace the path with your binary. |

[Build prerequisites](docs/development.md#prerequisites) include Rust 1.95.0, `wasm32v1-none`, stellar-cli and Python 3. [Verify a signed attestation](docs/verification.md#check-the-build-attestation) separately. The historical verifier uses [saved diagnostics](docs/evidence/tx-xdr.json) when RPC history expires. The [video](docs/test-log.md#testnet-and-diagnostic-sources), [hosted app and SDK runs](docs/test-log.md#fresh-testnet-transactions) and invoice records are separate from that set.

## What CODEPIN does not protect

- **Code quality, state or custody.** Matching code can behave differently with new state. V1 checks the direct target. V2 checks only the selected contracts. Neither protects assets left on deposit.
- **Account configuration.** Route Guard is opt-in. It cannot impose a signer threshold. Never give its public address funds, allowances or roles.
- **Every use of a session key.** The key can choose a zero minimum output. Review conflicting rules and later policies. Revoke token rules along with the session rule.

[Failure handling](ARCHITECTURE.md#failure-semantics) · [Invariants and tests](ARCHITECTURE.md#6-invariants) · [Security boundaries](ARCHITECTURE.md#7-known-limitations) · [Axios dependency review](docs/test-log.md#production-dependency-review) · [Tracking issue](https://github.com/karagozemin/CODEPIN/issues/1)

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
