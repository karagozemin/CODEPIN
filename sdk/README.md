# codepin-sdk

Sign a Stellar smart-contract call that only runs on the code you reviewed. A normal signature names the contract, the function and the arguments, but not the contract's code. CODEPIN adds the expected Wasm hash, and an on-chain check refuses the call if the code has changed.

**Testnet only, not audited. Don't use it on mainnet.**

It works with [OpenZeppelin smart accounts](https://github.com/OpenZeppelin/stellar-contracts) and has two parts:

- **Guard**, for one-off signatures. The expected hash is part of what you sign (`guardedCall`).
- **Session pin**, for session keys. The approved hash is in the account's rules (`installSession`, `checkSession`, `sessionExecute`).

## Install

```bash
npm install codepin-sdk
```

It needs Node.js 22.12 or newer. It is an ES module and is tested with `@stellar/stellar-sdk` 17.4.0, which it installs at exactly that version. In a browser, provide a global `Buffer`.

## Quickstart

In the folder where you installed the package:

```bash
curl -O https://raw.githubusercontent.com/karagozemin/CODEPIN/main/examples/quickstart/quickstart.mjs
node quickstart.mjs
```

[The script](https://github.com/karagozemin/CODEPIN/blob/main/examples/quickstart/quickstart.mjs) makes funded testnet accounts and test contracts, sends a guarded swap, replaces the router's code, and shows the guard refusing the swap you had already signed. It takes about a minute and needs no keys.

## Sign a guarded call

This signs a swap of 100 in for at least 190 out. It holds only while the router runs the code you reviewed:

```ts
import { ed25519Signer, guardedCall, i128, invokeOp, loadDeployments, nativeToScVal, randomNonce, signOzAuthEntry } from "codepin-sdk";

const guard = loadDeployments().guard.id; // the published testnet guard
```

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

You provide the addresses, the expected hash, the expiration ledger and the network passphrase. `signers` is a list such as `[ed25519Signer(verifier, keypair)]`, where `verifier` is the account's Ed25519 verifier contract. Anyone can then submit the entry with `invokeOp(call.contract, call.fn, call.args, [entry])`.

For passkeys, see the [smart-account-kit example](https://github.com/karagozemin/CODEPIN/tree/main/examples/smart-account-kit).

## Check an account's session keys

```bash
npx codepin-sdk check <C… account> --source <G… any funded testnet account>
```

This only reads from the network. It reports rules that would let a session key go around the pin.

## What it does not protect

Only the directly called contract is checked, not the contracts it calls in turn. Funds left in a contract after the transaction are not protected. Using the guard is a choice made for each signature. The full list is in the [repository](https://github.com/karagozemin/CODEPIN#what-codepin-does-not-protect), with the [architecture](https://github.com/karagozemin/CODEPIN/blob/main/ARCHITECTURE.md) and the [test log](https://github.com/karagozemin/CODEPIN/blob/main/docs/test-log.md).

## License

MIT

## OZ setup and invoice sponsorship

The deployed examples use [OpenZeppelin stellar-contracts at 1f88887](https://github.com/OpenZeppelin/stellar-contracts/tree/1f88887cacd8b4788226db406dbee32527293858), SDK 28 and the [public Testnet quickstart](../examples/quickstart/quickstart.mjs). Its CODE object lists exact account and verifier Wasm references. Verify the network, live code and remaining TTL before use. After archival, restore the required entries or start with newly verified deployments. After a Testnet reset, replace the deployment configuration and discard stale proposals. A missing lookup is never permission to continue.

For the example, deploy the verifier with no constructor arguments, then deploy the account with a string rule name, a vector of external signers and an empty policy map. See [the constructor](../examples/quickstart/quickstart.mjs#L54-L59). On an existing account read its actual rules, signers and policies. Repeating rule 0 works only when the default rule covers every context. Other wallet rules can authorize a path that skips a wrapper.

For a V1 integration using `codepin-sdk@0.1.1` and `@stellar/stellar-sdk@17.4.0`, the [invoice builder](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/src/approval.ts) needs this distinction. The common request already contains the payer, target, pay arguments and transfer to the vendor. Use the result's context count when signing.

```diff
- const call = directCall(request)
+ const call = guardedCall({ ...request, guard, expectedWasm })
```

Confirm that `request.transfers` names the **vendor** as `to` and uses the invoice asset and integer amount. The relayer must decode the operation, compare the root, every child, contract, network, payer, receiver, amount and expiry with its order, and check for an existing receipt before sponsorship. A passkey wallet must also verify the displayed tree and guard provenance. The signature alone cannot authenticate an invoice. [Developer feedback](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/docs/review.md) came from a solicited AI-assisted evaluation by an acquaintance.

## Candidate exports in this checkout

`reviewPoolReplacement`, `relayDecision`, `discoverSwap`, `swapRoute`, `selectSwap`, `swapV2`, `decodeSwap` and `compareSwap` are **local source exports**, absent from the published 0.1.1 API. Run `npm ci && npm run build` here. [Typed proposal example](review/example.ts) and [real signed local entries](../docs/review/swaps.json) use the candidate. A V2 client must know the new trusted guard address independently. Never substitute the V1 address.

1. Build the unsigned route. Display the selected account, receiver, exact terms and network. Simulate using `propose` in the example.
2. Display the observed versions, unresolved addresses and authorization contexts separately. Let the owner select the exact versions they reviewed. Pass those pairs to `draft`. Do not preselect an unresolved dependency, adjust limits to a simulation or retry through a different path.
3. Check the returned network against trusted configuration. Display the complete draft before any new signature. Use `signOzAuthEntry` only with an approved nonce, inclusive ledger expiry, three verified rule IDs and appropriate signers. Recheck the resulting tree with `decodeSwap` for the supported profile. Re-simulate the signed operation in enforce mode before any submission.

For a reviewed pool change, use `reviewPoolReplacement(original, next, terms, expectedPoolHash)` before a second prompt. This helper rebuilds calldata, pins, context counts and the nested authorization tree against independently trusted terms. Check network identity separately. It cannot establish the safety of new code. See [Invoice Relay integration](../docs/review/invoice-relay.md), [typed order checks](review/invoice.ts) and the [Testnet protocol](../docs/review/testnet.md). The adapter covers a swap leg only.

For failures use `relayDecision(stage, diagnostics, guardId, pinId, swapGuardId)` with base64 diagnostic events and trusted IDs. For a SimulationError use its simulation events encoded with `toXDR("base64")`. For a submitted failure use transaction diagnostics. Distinguish an unknown send outcome from a confirmed failure.

| Action | Operator response |
|---|---|
| reconcile | Look up the saved envelope hash, receipt and nonce. Hold the invoice while status is uncertain. Never submit a second payment on timeout. |
| review | Inspect the first emitting contract and exact change. Keep the stricter limits and require fresh owner approval. Old signatures may remain usable until consumed or expired. |
| inspect-auth | Check the selected OZ rules, verifier, signer, nonce, network and credential lifetime. |
| resimulate | Recheck code and terms first. A new footprint can make an old authorization usable on different code. |
| investigate | Preserve the diagnostics and escalate. A bare error number cannot identify a contract. |

A rejected preparation costs no submission fee. A failed ledger transaction can cost its fee payer. [Issue #1](https://github.com/karagozemin/CODEPIN/issues/1) remains open in this build. The Stellar dependency pins Axios 1.20.0. See the [audit record](../docs/test-log.md#clean-checkout-and-reproducibility--28-dec) before integration.
