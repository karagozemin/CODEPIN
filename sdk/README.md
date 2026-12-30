# codepin-sdk

Build Soroban authorization trees for existing OpenZeppelin smart accounts. **Stellar Testnet only · Unaudited.**

| Distribution | Available checks |
|---|---|
| [npm 0.1.1](https://www.npmjs.com/package/codepin-sdk/v/0.1.1) | V1 Route Guard compares the direct target with the executable the wallet signed. Session Pin checks configured targets, functions and Wasm hashes during authorization of `execute`. |
| [npm 0.2.0](https://www.npmjs.com/package/codepin-sdk/v/0.2.0) | V1 plus [V2 swap review](#v2-swap-review), selected code pins, spend and credit limits, replacement review and the [invoice funding adapter](#invoice-funding). |

## Install from npm

Read the [consumer dependency check](#consumer-dependency-check) before integrating. The optional second command runs a local comparison using public Fleet inputs. It needs no wallet or RPC.

```bash
npm install codepin-sdk@0.2.0
node node_modules/codepin-sdk/quickstart.mjs
```

It needs Node.js 22.12 or newer. It is an ES module and is tested with `@stellar/stellar-sdk` 17.4.0, which it installs at exactly that version. In a browser, provide a global `Buffer`.

<a id="quickstart"></a>

## V1 Testnet quickstart

**This V1 example sends Testnet transactions.** Run it from the package installation directory with Friendbot and RPC access.

```bash
curl -fLO https://raw.githubusercontent.com/karagozemin/CODEPIN/af533d1d4959b795c4b9fcca2f6829a84135fedc/examples/quickstart/quickstart.mjs
node quickstart.mjs
```

[The script](https://github.com/karagozemin/CODEPIN/blob/main/examples/quickstart/quickstart.mjs) makes funded testnet accounts and test contracts, sends a guarded swap, replaces the router's code, and shows the guard refusing the swap you had already signed. It creates disposable keys and depends on the test Wasm remaining available.

## Sign a guarded call

This V1 example requests a swap of 100 IN for at least 190 OUT in base units. The reviewed router enforces the minimum. Supply the wallet inputs shown in the [typed example](https://github.com/karagozemin/CODEPIN/blob/main/examples/guarded-call/guarded-call.ts).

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

You provide the addresses, the expected hash, the expiration ledger and the network passphrase. `signers` is a list such as `[ed25519Signer(verifier, keypair)]`, where `verifier` is the account's Ed25519 verifier contract. The fee payer can build an operation with `invokeOp(call.contract, call.fn, call.args, [entry])`.

For passkeys, see the [smart-account-kit example](https://github.com/karagozemin/CODEPIN/tree/main/examples/smart-account-kit).

## Check an account's session keys

```bash
npx codepin check "$ACCOUNT" --source "$SOURCE" --json
```

Set `ACCOUNT` to the smart account contract ID and `SOURCE` to an existing public Testnet G address. This V1 check uses read-only simulation. It reports recognized rule conflicts and gaps. Inspect warnings even on exit 0. It cannot rule out changes by later policies or verify a V2 swap.

## What it does not protect

V1 covers the direct target. V2 checks only selected versions at specific points and two net balance changes. Funds left in a contract after the transaction are not protected. Using the guard is a choice made for each signature. The full list is in the [repository](https://github.com/karagozemin/CODEPIN#what-codepin-does-not-protect), with the [architecture](https://github.com/karagozemin/CODEPIN/blob/main/ARCHITECTURE.md) and the [test log](https://github.com/karagozemin/CODEPIN/blob/main/docs/test-log.md).

## OZ setup and invoice sponsorship

The [public Testnet quickstart](../examples/quickstart/quickstart.mjs) uses [OpenZeppelin stellar-contracts at 1f88887](https://github.com/OpenZeppelin/stellar-contracts/tree/1f88887cacd8b4788226db406dbee32527293858) and Soroban SDK 28. Its `CODE` object lists exact account and verifier Wasm references. Verify the network, live code and remaining TTL before use. After archival, restore the required entries or start with newly verified deployments. After a Testnet reset, replace the deployment configuration and discard stale proposals. A missing lookup is never permission to continue.

For the example, deploy the verifier with no constructor arguments, then deploy the account with a string rule name, a vector of external signers and an empty policy map. See [the constructor](../examples/quickstart/quickstart.mjs#L54-L59). On an existing account read its actual rules, signers and policies. Repeating rule 0 works only when the default rule covers every context. Other wallet rules can authorize a path that skips a wrapper.

For a V1 integration using `codepin-sdk@0.1.1` and `@stellar/stellar-sdk@17.4.0`, the [invoice builder](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/src/approval.ts) needs this distinction. The common request already contains the payer, target, pay arguments and transfer to the vendor. Use the result's context count when signing.

```diff
- const call = directCall(request)
+ const call = guardedCall({ ...request, guard, expectedWasm })
```

Confirm that `request.transfers` names the **vendor** as `to` and uses the invoice asset and integer amount. The relayer must decode the operation, compare the root, every child, contract, network, payer, receiver, amount and expiry with its order, and check for an existing receipt before sponsorship. A passkey wallet must also verify the displayed tree and guard provenance. The signature alone cannot authenticate an invoice. [Integration feedback](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/docs/review.md) came from a requested, AI-assisted Testnet exercise.

<a id="v2-from-source"></a>

## V2 swap review

The V1 imports, CLI and authorization format still work. Keep existing V1 approvals on their original route. V2 uses a separate guard and requires fresh owner review and a new signature. Never translate a signed V1 approval into a V2 order.

Import the V2 helpers from `codepin-sdk` starting with 0.2.0. The [source entry point](https://github.com/karagozemin/CODEPIN/blob/main/sdk/src/index.ts) lists the exports. The archive verifiers and the browser replay live in the repository.

### Offline Fleet example

Run `node node_modules/codepin-sdk/quickstart.mjs` after local installation. This example uses [public Fleet inputs](https://github.com/karagozemin/CODEPIN/blob/main/docs/review/fleet.json). A better quote cannot satisfy a changed code pin. The same-code balance comparison is a hypothetical control. No network calls or keys are required.

```js
// Offline Testnet example. Public Fleet inputs, no keys or RPC.
import { compareSwap, swapV2 } from "codepin-sdk";

const owner = "CDBRZDFG2Q3PWJMAFUICMZJJUT46MB275PR7SGN4YII5C7GUH6UDC3VP";
const terms = {
  owner, receiver: owner,
  guard: "CB4K4PBLMA2GE6C3KOBR3KI7MWYNXFLX5ST2PN6YO6723IIAGLTA4VT2",
  router: "CDEZPX5GBI7MDD2IIX5YZMT2LYAC4OA3M7MSQYQTHPGHQYIYEIO5YCY6",
  pool: "CC5TPSVNWAFZBWOL5GZ66TVXJXIZMU3LT56KDGUFPXYR5JUDKG47JYAP",
  input: "CAAAXXKAYCJHKZB63AWHYLGRCCOR37DTVNKIPDD6LFTPJRCWFPTCHJCS",
  output: "CC7IMKUMBSSCQSB73C2AGKDW2QIKSLKBBGLGL3CRNSIHCUORKYEDET2G",
  amount: "100", maxDebit: "100", minCredit: "200",
};
const h1 = "da682bf16b93f40b105f667c773c5e316a0540597ea266514609f1e6a8eced37";
const h2 = "664f936fa8a5245fd5fa44df28e19a620745221698c8651442e7db0203a8ef64";
const router = "c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615";
const draft = swapV2(terms, [
  { address: terms.router, code: router }, { address: terms.pool, code: h1 },
  { address: terms.input, code: "sac" }, { address: terms.output, code: "sac" },
]);
const approval = {
  ...terms, version: 2, pins: draft.selected, network: "Test SDF Network ; September 2015",
  nonce: "7155816276854882593", expiry: 6504752,
};
const before = Object.fromEntries(draft.selected.map(p => [p.address, p.code]));
const changed = compareSwap(approval, { ledger: 6504724, before: { ...before, [terms.pool]: h2 } });
// Hypothetical same-code control. These sample balances are independent of the quote.
const control = compareSwap(approval, {
  ledger: 6504724, before, after: before, start: ["900", "200"], end: ["800", "400"],
});
console.log("Quote 201 OUT, floor 200 OUT:", changed.status, changed.action);
console.log("Unchanged code:", control.status, control.action);
```

### Invoice funding

Choose a deployment once from trusted operator configuration. The factory has no default. The legacy standalone functions under `sdk/review/invoice.ts` still use experimental. Both addresses have the same Testnet Wasm hash (`e5a031e6d130ebdfda7d364059790e6d225a134c0eac96531f054c1856450dde`). Neither address can stand in for the other.

| Selection | Testnet guard | Context |
|---|---|---|
| `experimental` | `CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX` | Historical INV-201, matching local builds |
| `attested` | `CB4K4PBLMA2GE6C3KOBR3KI7MWYNXFLX5ST2PN6YO6723IIAGLTA4VT2` | Direct attested guard used for Fleet and INV-202 |

```ts
import { createInvoiceAdapter } from "codepin-sdk";

const adapter = createInvoiceAdapter("attested");
const { network, guard, guardHash } = adapter.deployment;
const result = adapter.explainAction("failed", []);
console.log(result.kind, result.reason); // hold missing-diagnostics
```

Use `invoiceQuote` to check the network and direct guard executable before discovery. Compare the signed entry with the wallet's profile, terms, pins and current ledger using `checkOrder`. Check the returned nonce and expiry against your authorization record. Use `replacement` with an independently approved pool hash. These operations do not authorize a payment, allocate a credit to an invoice or record settlement.

Pass base64 diagnostic events in order. Use `simulation` for a rejection before submission, `failed` for an included failure and `unknown` when submission status is uncertain. Call `explainAction` alone for the action, stage, reason, expected guard and available emitter and code. It stops at the first error or malformed event. The compact `nextAction` still returns only `kind` plus `code` for owner review.

| Kind | Reason | Meaning |
|---|---|---|
| owner-review | version | 4204 changed before execution, 4205 changed during execution |
| owner-review | terms | 4206 debit above maximum, 4207 credit below minimum |
| hold | missing-diagnostics / malformed-diagnostic / no-error-event | No input, unreadable evidence or no error in valid input, respectively |
| hold | unexpected-emitter / missing-emitter | Different contract or no contract ID. Never select a deployment from the error. |
| hold | unknown-code / unclassified | Unrecognized guard code or other system failure |
| check-account / check-footprint | authorization / footprint | Inspect authentication or transaction footprint respectively |
| lookup-receipt | pending | Unknown submission status takes priority. Reconcile before any further action. |

In the [INV-202 trial](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/inv-202.json), the relay used the source adapter at `c50e3ae`. The published `explainAction` API addresses the [request for clearer hold reasons](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/README.md#integration-assessment-after-inv-202). The trial predates that API.

### Review a swap

Use `swapRoute`, `discoverSwap`, `selectSwap`, `swapV2`, `decodeSwap` and `compareSwap` for explicit review. Check the [attested V2 manifest](https://github.com/karagozemin/CODEPIN/blob/main/deployments/testnet-v2-attested.json) independently.

1. Build the unsigned route. Display the selected account, receiver, exact terms and network. Simulate using the [proposal example](https://github.com/karagozemin/CODEPIN/blob/main/sdk/review/example.ts).
2. Display the observed versions, unresolved addresses and authorization contexts separately. Let the owner select the exact versions they reviewed. Pass those pairs to `draft`. Do not preselect an unresolved dependency, adjust limits to a simulation or retry through a different path.
3. Check the returned network against trusted configuration. Display the complete draft before any new signature. Use `signOzAuthEntry` only with an approved nonce, inclusive ledger expiry, three verified rule IDs and appropriate signers. Recheck the resulting tree with `decodeSwap` for the supported profile. Re-simulate the signed operation in enforce mode before any submission.

For a reviewed pool change, use `reviewPoolReplacement(original, next, terms, expectedPoolHash)` before a second prompt. This helper rebuilds calldata, pins, context counts and the nested authorization tree against independently trusted terms. Check network identity separately. It cannot establish the safety of new code. See [Invoice Relay integration](https://github.com/karagozemin/CODEPIN/blob/main/docs/review/invoice-relay.md), [typed order checks](https://github.com/karagozemin/CODEPIN/blob/main/sdk/src/invoice.ts) and the [Testnet protocol](https://github.com/karagozemin/CODEPIN/blob/main/docs/review/testnet.md). The adapter covers the funding swap only. In the requested, AI-operated [Invoice 201 trial](https://github.com/karagozemin/CODEPIN/blob/main/docs/review/invoice-relay.md#invoice-201), the relay waited for expiry, obtained explicit replacement approval, then used a separate V1 authorization for payment.

For failures use `relayDecision(stage, diagnostics, guardId, pinId, swapGuardId)` with base64 diagnostic events and trusted IDs. For a SimulationError use its simulation events encoded with `toXDR("base64")`. For a submitted failure use transaction diagnostics. The following helper preserves the simulation ledger and checks the first error against the configured emitter. Use `"failed"` only for an included failure and `"unknown"` for uncertain settlement.

```ts
import { SimulationError, relayDecision } from "codepin-sdk";

function inspectSimulation(error: SimulationError, guard: string, pin: string, swapGuard: string) {
  const events = (error.sim.events ?? []).map(event => event.toXDR("base64"));
  const decision = relayDecision("simulation", events, guard, pin, swapGuard);
  return { ledger: error.sim.latestLedger, ...decision };
}
```

| Action | Operator response |
|---|---|
| reconcile | Look up the saved envelope hash, receipt and nonce. Hold the invoice while status is uncertain. Never submit a second payment on timeout. |
| review | Inspect the first emitting contract and exact change. Keep the stricter limits and require fresh owner approval. Old signatures may remain usable until consumed or expired. |
| inspect-auth | Check the selected OZ rules, verifier, signer, nonce, network and credential lifetime. |
| resimulate | Recheck code and terms first. A new footprint can make an old authorization usable on different code. |
| investigate | Preserve the diagnostics and escalate. A bare error number cannot identify a contract. |

A rejected preparation costs no submission fee. A failed ledger transaction can cost its fee payer. [Issue #1](https://github.com/karagozemin/CODEPIN/issues/1) remains open in this build. The Stellar dependency pins Axios 1.20.0. See the [audit record](https://github.com/karagozemin/CODEPIN/blob/main/docs/test-log.md#clean-checkout-and-reproducibility--28-dec) before integration.

## License

MIT

## Consumer dependency check

Published versions 0.1.1 and 0.2.0 both depend on Stellar SDK 17.4.0. A clean [0.2.0 consumer check](https://github.com/karagozemin/CODEPIN/blob/main/docs/test-log.md#npm-020-consumer-check) reported three high-severity entries in the dependency tree. Its exact Axios 1.20.0 dependency is covered by [issue #1](https://github.com/karagozemin/CODEPIN/issues/1). [npm overrides](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#overrides) apply only at the installation root. The repository uses this scoped option. Evaluate it in the consuming application and regenerate its lock with npm.

```json
{
  "overrides": {
    "@stellar/stellar-sdk": { "axios": "1.23.0" }
  }
}
```

Run `npm install --package-lock-only`, `npm ci`, `npm ls axios --all`, `npm explain axios` and `npm audit --omit=dev --json`. Retest transport and signing paths. [Consumer comparison](https://github.com/karagozemin/CODEPIN/blob/main/docs/test-log.md#production-trees-after-the-scoped-override). Removing this workaround requires a compatible upstream dependency, a tested SDK release and a clean downstream install.

## Shared code lookup

`observeCodes(server, ids)` returns a ledger and identities in request order. Narrow on `kind` before reading `hash`. Shared instances also carry `owner` and `tag`. Treat unsupported, missing, unstable or unresolved reads as unavailable. For guard deployment trust require `executableOf(net, id) === "wasm:" + expected`. A shared reference with matching bytes cannot satisfy this direct check. See the [fleet guide](https://github.com/karagozemin/CODEPIN/blob/main/docs/fleet.md).
