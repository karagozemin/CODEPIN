<img src="codepin.png" width="120" alt="CODEPIN logo: a black bird holding a yellow key in its beak">

# CODEPIN

**A signed Stellar authorization can still be used after the target contract is upgraded. CODEPIN's guard binds the approval to the Wasm you reviewed and refuses the call if the code has changed.**

[![ci](https://github.com/karagozemin/CODEPIN/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/karagozemin/CODEPIN/actions/workflows/ci.yml)
[![build: attested](https://img.shields.io/badge/build-attested-14171a)](https://github.com/karagozemin/CODEPIN/attestations)
[![network: testnet](https://img.shields.io/badge/network-testnet-14171a)](#status)
[![npm: codepin-sdk](https://img.shields.io/npm/v/codepin-sdk?color=14171a)](https://www.npmjs.com/package/codepin-sdk)

[Live app](https://codepin-app.vercel.app/) · [Demo video (2:12)](https://youtu.be/P-vSbpMqh3o) · [Recorded evidence](https://karagozemin.github.io/CODEPIN/) · [Architecture](ARCHITECTURE.md) · [Test log](docs/test-log.md) · [Judge fact sheet](docs/test-log.md#submission-fact-sheet)

> **For judges**
> - **Live app:** [codepin-app.vercel.app](https://codepin-app.vercel.app/) (testnet, passkey). Without a passkey: [recorded walkthrough](https://karagozemin.github.io/CODEPIN/#walkthrough).
> - **One-command demo:** `make app` in a clone. It needs only Node.js and `make`. See [How to run](#how-to-run).
> - **Check the evidence:** `make verify-onchain`. The treasury pair: [normal signature, input taken by the replaced code](https://stellar.expert/explorer/testnet/tx/921d740b9e1f947cf3567790afd1d2800d9222c9a38ca03394c1c76436038670) and [CODEPIN signature, refused](https://stellar.expert/explorer/testnet/tx/84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b).
> - **Working product:** [Try it](#try-it), [end-to-end runs](docs/evidence/app). **Innovation:** [What CODEPIN contributes](#what-codepin-contributes). **Market fit:** [Who it's for](#who-its-for), [feedback](#shaped-by-ecosystem-feedback).
> - **Code quality:** [CI](https://github.com/karagozemin/CODEPIN/actions/workflows/ci.yml), [tests](tests/tests), [invariants with their tests](ARCHITECTURE.md#6-invariants), [known limitations](ARCHITECTURE.md#7-known-limitations).

## What is CODEPIN

When you sign a Soroban authorization entry separately from the transaction that will carry it, you approve a contract address, a function and arguments. The entry usually says nothing about the code behind that address. If the contract is upgraded while a multisig collects signatures or a relayer holds the entry, the approval can still be used on the replacement code (R1). A session key can face a similar problem when its permission names only the contract address.

After a router's code was replaced, the same signed authorization entry (700 bytes, identical) was sent in two transactions. The [first failed](https://stellar.expert/explorer/testnet/tx/3b4473f86a2d5edb0d9c48e423602dcdf0f55b6c6b89c399bff627fe4ca9ad75) on its footprint, not on its signature: it had been prepared before the replacement, so it didn't list the new code among what it may load. The [second succeeded](https://stellar.expert/explorer/testnet/tx/e1e13fe233328617fe5b14debb355a3ea39a30feee9351dc98528d2a165bccb4) on the new code, with the same signed entry and a fresh simulation ([how to check this](docs/verification.md#one-signed-entry-two-transactions)).

**The guard** adds the missing check for one-off signatures. You sign the call together with **the exact version of the contract's code**, its Wasm hash. On chain, before the call, the guard compares the contract's code with the hash you signed. If it differs, the call is refused and that code never runs (R4, R5).

**The session pin** is a separate capability, for session keys on OpenZeppelin smart accounts, and its guarantees are weaker. The approved hash is in the account's rules, not in what the key signs. The key chooses the arguments (D8), and another policy on the account can still change the contract after the check (D7). [How it works](#how-it-works) compares the two.

Both are deployed on testnet from an attested CI build. The guard was tested with a 2-of-3 test treasury ([below](#the-treasury-run)); the session pin separately (D4). What CODEPIN does not cover is listed [below](#what-codepin-does-not-protect).

## The treasury run

A real testnet run with a treasury that needs 2 of 3 signers: signer 1 approved a swap of 100 IN for at least 190 OUT, the router's code was replaced with a malicious version, and signer 2 signed 30 minutes later by the script's clock. The same swap was proposed twice, once each way, and each proposal was signed separately.

|   | Normal signature | CODEPIN signature |
|---|---|---|
| **Result** | The swap ran on the replaced code | Refused: the code was not the code they signed |
| **Tokens** | 100 base units of IN left the treasury, nothing came back | No tokens moved (only the network fee was paid) |
| **Transaction** | [`921d740b…`](https://stellar.expert/explorer/testnet/tx/921d740b9e1f947cf3567790afd1d2800d9222c9a38ca03394c1c76436038670) | [`84080dd2…`](https://stellar.expert/explorer/testnet/tx/84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b) |

IN and OUT are test tokens made for this run, and all amounts are base units: 100 is 0.0000100 IN. The run shows how the two signatures behave, not an economic loss. The chain proves when the transactions ran and what they contained. It doesn't prove the 30-minute gap, which the script recorded.

Every step, with times and what the chain does and doesn't prove: [`docs/treasury-run.md`](docs/treasury-run.md).

## Who it's for

Signers who don't control the upgrades of the contract they call, such as a third-party router. If the same people sign and control the upgrades, the risk is small ([why](ARCHITECTURE.md#when-it-matters-who-controls-the-upgrade)). In particular:

- **Multisig treasuries**, where signatures are collected over hours or days.
- **Session keys** for agents and dApps, which act without their owner present.
- **Smart wallets** that want to sign for one version of a contract. See the [smart-account-kit example](examples/smart-account-kit).
- **Apps whose signed entries are held** by a relayer or sponsor before they are submitted.

## Try it

- **[Watch the demo (2:12)](https://youtu.be/P-vSbpMqh3o)**. In the single-wallet playground, the ordinary swap spends 100 TUSD for zero TBND. The separate treasury walkthrough below uses 100 base units of IN (0.0000100 IN).
- **[Open the app](https://codepin-app.vercel.app/)** (testnet, in your browser, with a passkey). Pin a contract's code, sign the same swap two ways, replace the code yourself, and see which signature still works.
- **[Read the recorded walkthrough](https://karagozemin.github.io/CODEPIN/#walkthrough)** if you don't want to create a passkey. It steps through the treasury run above, with each step linked to its transaction.

## How it works

CODEPIN compares the fingerprint of the contract's code, its Wasm hash, with an approved one, on chain and before the call runs. The **guard** does this for one-off signatures:

```mermaid
flowchart TB
  S["Signer"] -->|"signs call + code hash"| G["Guard"]
  G --> Q["Does the target still have that hash?"]
  Q -->|yes| T["Target runs"]
  Q -->|"no, code changed"| X["Refused"]
  style Q stroke:#cf2a14,stroke-width:3px
  style X stroke:#cf2a14,stroke-width:3px
```

*The guard checks the target's code before calling it. The highlighted boxes are the check and the refusal.*

In words: the signer signs the call together with the hash of the code they approve. The guard reads the target's current hash. If it matches, the guard calls the target; if the code has changed, the transaction fails and the target never starts.

The **session pin** does a similar check for session keys, which act without their owner present. It is a policy on an OpenZeppelin smart account, and the approved hashes are in the account's rules, not in the key's signature. The two give different guarantees:

|   | Guard (one-off signatures) | Session pin (session keys) |
|---|---|---|
| Expected code hash is in what the signer signs | **Yes** | **No.** The account owner sets it in the account's rule; the session key's signature doesn't contain it |
| Hash checked on-chain before the target is called | **Yes** (R4, R5) | **Yes** (D4) |
| No other policy's code can run between the check and the call | **Yes.** The account's authorization finishes first; then only host code runs (G5) | **No.** A policy that runs later in the same authorization can still change the target (D7) |
| Arguments constrained | **Yes.** The exact arguments are signed (G4) | **No.** Only target, function and code hash. The session key picks the arguments; a spending limit, if installed, caps the loss (D8) |
| Contracts the target calls in turn | **Not checked** | **Not checked** |
| Funds left deposited in the target | **Not protected** | **Not protected** |
| Can the signer go around it? | **Yes.** It's opt-in: a normal signature skips it (G6b) | Only if the account's rules allow it. `codepin check` looks for such rules (D2) |

The codes in brackets are tests in the [test log](docs/test-log.md). A code with a dot, such as D2.31, is a section of that log, not the test D2. Terms are explained in the [glossary](docs/glossary.md).

Full design: [ARCHITECTURE.md](ARCHITECTURE.md).

<a id="why-its-new"></a>

## What CODEPIN contributes

**A wallet can add a code check to an existing OpenZeppelin account without replacing the account contract.** CODEPIN gives the wallet two ways to do that, depending on who approves the call.

- **For a pending multisig approval**, the wallet puts the target's Wasm hash in the root call each owner signs. A relayer can submit the signed operation using the standard Stellar SDK. See the [treasury run](#the-treasury-run) and the [separate relayer test](docs/evidence/wallet-relay-check.mjs).
- **For a session key**, the owner installs a policy on the account's own `execute` rule. The SDK plans the rules and `codepin check` flags conflicting permissions. The key still chooses the arguments, and later policies can affect execution ([limits](#what-codepin-does-not-protect)).

The [R2](tests/tests/r2_masquerade.rs) and [R3](tests/tests/r3_frame.rs) experiments explain [why the check runs before the target starts](ARCHITECTURE.md#2-why-the-check-runs-on-the-caller-side). They distinguish the code already running from the hash reported during a call.

Stellar developers proposed pinning in [discussion #1595](https://github.com/orgs/stellar/discussions/1595), and [CAP-68](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0068.md) supplied the lookup. Linchpin and Void If Altered also put code commitments in guard calls. Ancla supports pins in account rules. [Compare the four approaches](ARCHITECTURE.md#comparing-stellar-implementations).

## Why not just a short expiry?

For a signature that is used right away, a short expiry is probably enough, and it is the baseline CODEPIN [complements](ARCHITECTURE.md#what-an-authorization-covers). A multisig approval is different: its expiry must outlast the collection of signatures, and an upgrade can land in that window. In the [treasury run](#the-treasury-run), the code was replaced after the first signature and before the second, and the normal authorization still ran. Session keys are standing permissions, so signature expiry doesn't bound them: the key can sign a fresh call after the code has changed. An end date on the account's rule limits how long the key works, not which code it calls. In D4, the pin refused a session key's call because the router's code had been replaced ([transaction](https://stellar.expert/explorer/testnet/tx/5d9d353ffea909b5b5538e2420a24dc7a85a879143a31b75f3ee26fbb1b9dd0d)).

## Use it in your app

```bash
npm install codepin-sdk
```

This signs a swap of 100 in for at least 190 out, for an OpenZeppelin smart account. It holds only while the router runs the code you reviewed:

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

Anyone can then submit the entry: `invokeOp(call.contract, call.fn, call.args, [entry])`. The imports are in the [package README](sdk/README.md). CI compiles and tests this code ([`examples/guarded-call`](examples/guarded-call/guarded-call.ts)), and it ran on testnet with the package installed from npm (D2.46). For passkeys, see the [smart-account-kit example](examples/smart-account-kit).

**To see it run**, start in an empty folder. The [quickstart](examples/quickstart/quickstart.mjs) makes funded testnet accounts and test contracts, sends a guarded swap, replaces the router's code, and shows the guard refusing the swap you had already signed. It takes about a minute and needs no keys (D2.48, D2.50):

```bash
npm install codepin-sdk
curl -O https://raw.githubusercontent.com/karagozemin/CODEPIN/main/examples/quickstart/quickstart.mjs
node quickstart.mjs
```

**What it costs.** The same swap with and without the guard, five times each on testnet, with the same result every time (D2.49):

| One swap, testnet | Direct | Guarded | Added by the guard |
|---|---|---|---|
| Fee | 15,726 stroops | 17,374 stroops | +1,648 stroops (+10.5%) |
| CPU instructions | 3,401,978 | 4,163,148 | +761,170 (+22.4%) |
| Bytes read from disk | 0 | 0 | 0 |
| Signed authorization entry | 700 bytes | 1,092 bytes | +392 bytes (+56.0%) |

The added fee is 0.0001648 XLM at testnet's current rates. The difference depends on the call: the guarded entry carries the arguments twice. More in [ARCHITECTURE.md](ARCHITECTURE.md#what-the-guard-costs).

## Built on what Stellar shipped

- **[OpenZeppelin smart accounts](https://github.com/OpenZeppelin/stellar-contracts/tree/1f88887cacd8b4788226db406dbee32527293858/packages/accounts)** at revision `1f88887` (v0.9.0-rc.1), unmodified, in the tests and the treasury run. Accounts made with `smart-account-kit` run v0.8.0; what was tested on them is in the test log (D2.30, D2.32, D2.39).
- **Passkeys** through `smart-account-kit` 0.11.1, in the web app and the example.
- **[CAP-68](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0068.md)** (Final, created in January 2025, protocol 23), the host function that returns the code behind an address. Both checks use it, through `Address::executable()` in `soroban-sdk`.
- **[CAP-85](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0085.md)** (Final, created in June 2026, protocol 28). One owner contract can now change the code of many contracts at once. CODEPIN compares the code a reference points to, so such a change is detected (G8).
- **[SEP-55 (Draft)](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0055.md)**, for build attestations of the deployed contracts.

## Verify it yourself

| Check | Command | What it proves | What it doesn't |
|---|---|---|---|
| 1. Rebuild | `make verify-build STELLAR=/path/to/stellar` (stellar-cli 30.0.1 exactly) | The deployed guard and pin are built from this source, without trusting GitHub | That the source is safe |
| 2. Attestation | `stellar contract info build --contract-id <C…> --network testnet` (stellar-cli 30 or newer) | A CI run and commit that produced the deployed bytes, according to GitHub | Anything if you don't trust GitHub |
| 3. Transactions | `make verify-onchain` (needs only Node.js and `make`) | The listed transactions ended as this repo says. For 12 key ones, token movements from Horizon and call traces from RPC or the saved XDR | Anything else about a transaction |

| Contract (testnet) | ID |
|---|---|
| Guard | [`CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS`](https://stellar.expert/explorer/testnet/contract/CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS) |
| Session pin | [`CAGQ2SONO3NWPKMQ2XJRWRZNHI224FMDNRKLHMCV7LFLCUGYLI2VUV3S`](https://stellar.expert/explorer/testnet/contract/CAGQ2SONO3NWPKMQ2XJRWRZNHI224FMDNRKLHMCV7LFLCUGYLI2VUV3S) |

Wasm hashes, attestations, the measured claims with their transactions, and the two transactions that carry the same signed entry (the first failed on its footprint, the second succeeded after a fresh simulation): [`docs/verification.md`](docs/verification.md).

## How to run

```bash
git clone --depth 1 https://github.com/karagozemin/CODEPIN.git && cd CODEPIN && make app
```

This installs the packages and serves the web app on http://localhost:5175, against testnet. It needs only Node.js (22.12 or newer) and `make`, and a browser with passkeys to use the app. No environment variables are needed.

Measured once on a Mac with an empty npm cache, the page was up 37 seconds after the command started: 18 for the clone, 19 for the install and start. The clone time depends on your connection. The [end-to-end test](e2e/app.e2e.ts) then passed on that clone, 39 of 39 checks (test log D2.45). `--depth 1` leaves out the git history; `git fetch --unshallow` adds it.

The other commands also need Rust (rustup installs the pinned 1.95.0), stellar-cli 25.2.0 or newer and python3. Each one installs or builds what it needs first:

```bash
make demo             # playground without passkeys, on http://127.0.0.1:5173 (testnet)
make test             # Rust tests with real Ed25519 signatures, SDK and app tests, guard import check
make verify-onchain   # re-check the testnet evidence (needs only Node.js and make)
```

Optional variables: `STELLAR` (path to the stellar-cli to build with) and `PORT` (the playground's port). Only two scripts that record new testnet evidence need a secret key; they are in [`docs/development.md`](docs/development.md), with the pinned versions and the [smart-account-kit example](examples/smart-account-kit). The contracts in `fixtures/` are test code, and some are deliberately unsafe; don't copy them.

## What CODEPIN does not protect

- **Funds left in custody.** It protects operations that finish inside the signed transaction, such as a swap with a minimum output. Funds that stay in a contract, such as a vault deposit, can still be taken by a later upgrade, and no signature is involved then.
- **Contracts the target calls in turn.** Only the directly called contract is checked.
- **Contract state and configuration.** It doesn't stop upgrades, and it doesn't judge whether code is safe.
- **Signatures that skip it.** Using the guard is a choice made for each signature (G6b).
- **Anything given to the guard's address.** Assets, allowances or roles granted to the guard can be used by anyone. It must hold nothing (G9).
- **The arguments a session key chooses.** The pin checks target, function and code, not arguments. A key can set a minimum output of 0, or pay the output to any address on a router that allows it. The spending limit bounds the loss (D8).
- **A change made after the pin's check.** A policy that runs later in the same authorization can still change the target (D7). The guard doesn't have this gap.
- **A badly configured account.** The pin depends on the account's rules, which no contract enforces. `installSession` and `codepin check` help, within limits, and revoking a key must remove its token rules too.

New code never gets more authority than the signed call tree contains, with or without CODEPIN. Details and test references: [known limitations](ARCHITECTURE.md#7-known-limitations).

## Shaped by ecosystem feedback

Feedback, not endorsement: nobody here has audited or approved CODEPIN. Who said what, and what changed: [`docs/design-input.md`](docs/design-input.md).

- **Tyler van der Hoeven** (kalepail), SDF: his probe showed a callee-side check can be fooled, so the check moved to the caller's side. He also reviewed the smart-account-kit example, and at his request [smart-account-kit#51](https://github.com/stellar/smart-account-kit/issues/51) was opened.
- **Alex Mootz** (mootz12), SDF, co-author of CAP-85: he didn't see a real DAO risk today, so the focus moved from governance to pending smart-account authorizations.
- **Dmytro** (dmytro_stellar), SDF: he separated swaps from deposits, so the guarantee covers only operations that finish inside one transaction.
- **Jacob Lindahl**, formerly at Templar Protocol: the threat model starts from who controls the upgrades.
- **Özgün Özerk**, OpenZeppelin: suggested an issue on their repository, opened as [stellar-contracts#1028](https://github.com/OpenZeppelin/stellar-contracts/issues/1028).

## Status

- A submission for Stellar Hacks: Full Orbit. Deployed on testnet only and not audited; don't use it on mainnet.
- Both parts are built: the guard (design B) and the session pin (design D). Why these two: [`docs/ab-decision.md`](docs/ab-decision.md).
- [`docs/test-log.md`](docs/test-log.md) is the source of all results, with commands, contract IDs and transaction hashes. Anything not in the test log is not a result.

## What's next

Plans only; none of this is built.

- **Session keys in smart-account-kit:** sign `execute` through the kit, if [#51](https://github.com/stellar/smart-account-kit/issues/51) leads to a way to do it.
- **OpenZeppelin:** [#1028](https://github.com/OpenZeppelin/stellar-contracts/issues/1028) asks whether a pin on the `execute` context fits their library as a documented pattern or an example policy. What we do next depends on the answer.
- **Clear signing:** explore whether clear-signing descriptors, which a [draft proposal](https://github.com/orgs/stellar/discussions/2026) binds to a contract's Wasm hash, could use the same pin.
- **Mainnet:** only after an audit.

## Timeline

The submission period is Dec 14, 2026 19:00 to Dec 29, 2026 23:00 (UTC+3). Git commit dates are set by the committer, so the independent record is the chain and GitHub. All times are UTC+3.

| When | What | How to check |
|---|---|---|
| Dec 14, 20:37:53 | First testnet transaction of this work: deploying the `fx-compat` fixture for check C1 (ledger 6249244) | [`934c538635ec…`](https://stellar.expert/explorer/testnet/tx/934c538635ec0bedd2c10a4ba75a66ef264d067d86c409ff73df5a6d029ceb09), test log "Day 1" |
| Dec 15, 02:34 | First commit (Day 1), then Day 2 commits from 02:40 | `git log` |
| Dec 15, 02:49:58 | R1 premise on testnet (ledger 6253709) | [`58919352c69c…`](https://stellar.expert/explorer/testnet/tx/58919352c69cd91edf9a5078f47e96975a995ff3839930a1e79cb0c66ff5f740) |
| Dec 15, 03:18:53 | GitHub repository created | `gh api repos/karagozemin/CODEPIN --jq .created_at` |
| Dec 15, 17:07:00 | First CI run (commit `8e435cc`); every later run is listed under [Actions](https://github.com/karagozemin/CODEPIN/actions) | GitHub Actions |
| Dec 15, 17:11:08 | Guard deployed from the CI-built, attested Wasm (ledger 6264043) | [`df47900a0d15…`](https://stellar.expert/explorer/testnet/tx/df47900a0d15fa316fd83434a406f4fa2fd05c43d2f67adbe26225cf8de4177d) |

- **"Day 1" and "Day 2"** name work blocks, not calendar days. Day 1 ran from the evening of Dec 14 into the night and was committed at 02:34 on Dec 15.
- **History rewrite.** The history was rewritten once, before the first push, to replace a personal email address and remove private names. Dates were preserved, and pushed history has not been rewritten since.
- **Earlier research.** Design research was done before the submission period. No code, test or deployment was made before it started.

More detail: [`docs/timeline.md`](docs/timeline.md).

## Repository layout

```
contracts/    codepin-guard and codepin-pin, the two on-chain parts
sdk/          TypeScript SDK, the codepin check CLI, testnet scripts and the playground
app/          web app (testnet)
examples/     a quickstart, a guarded call with the SDK, and a smart-account-kit wallet
tests/        Rust tests with real signatures and explicit authorization trees
e2e/          end-to-end test of the web app in Chrome
fixtures/     test-only contracts, some deliberately unsafe
scripts/      build, verification and Wasm-import checks
deployments/  addresses of the deployed contracts
docs/         the documents below, and raw evidence
```

| Document | Contents |
|---|---|
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Threat model, design, invariants, limitations |
| [`docs/test-log.md`](docs/test-log.md) | Every result, as it was measured |
| [`docs/verification.md`](docs/verification.md) | How to verify, and the transactions behind each claim |
| [`docs/treasury-run.md`](docs/treasury-run.md) | The 2-of-3 treasury run, step by step |
| [`docs/development.md`](docs/development.md) | Building, testing, pinned versions, fixtures |
| [`docs/design-input.md`](docs/design-input.md) | Feedback received, and what changed because of it |
| [`docs/ab-decision.md`](docs/ab-decision.md) | Why the guard and the session pin were chosen |
| [`docs/timeline.md`](docs/timeline.md) | Notes on the timeline |
| [`docs/glossary.md`](docs/glossary.md) | Terms |
| [`AGENTS.md`](AGENTS.md) | Rules for contributors and coding agents |

## License

[MIT](LICENSE)
