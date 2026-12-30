# Stellar Invoice Relay

Three requested Testnet exercises used an OpenZeppelin account with a separate fee payer. The [first evaluation](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/docs/review.md) was AI-assisted. An AI agent operated the two funding trials with separate approvals for funding and payment. These records demonstrate integration in a Testnet prototype. Independent human validation and production adoption remain unverified. All token amounts are base units.

## Invoice 102

The [original integration](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/src/approval.ts) used `codepin-sdk@0.1.1` and CODEPIN V1 throughout. The invoice contract itself changed from version 1 to version 2. Invoice 101 paid on the original version. After the upgrade the [held payment for 102](https://stellar.expert/explorer/testnet/tx/cb9da5ed288a66e37ee10cb88977e1a41dc362372adf7cd13a0dccdb70cdc3ba) failed on chain with Route Guard #1. Ordinary control 103 ran on the replacement. A [fresh approval](https://stellar.expert/explorer/testnet/tx/83cd0d67d8ddc69ceabcb65f2997a1fa2d998a9a062cbefd2d7a93eda4a41262) settled 102 for 250 BILL.

[Replay 102](https://codepin-app.vercel.app/#/review/invoice) · [Held and fresh envelopes](invoice.json) · [13 transactions and four tests](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/docs/test-log.md) · [RPC recheck](../test-log.md#invoice-relay-verification)

## Invoice 201

The [pinned report](https://github.com/erdem-kocan/stellar-invoice-relay/blob/cc965d65b6ceddd4a22e4867a72b662b94d2b15a/docs/codepin-v2-review.md) and [machine-readable evidence](https://github.com/erdem-kocan/stellar-invoice-relay/blob/cc965d65b6ceddd4a22e4867a72b662b94d2b15a/docs/codepin-v2-evidence.json) cover **17 submitted Testnet transactions** including setup and controls. This trial used [CODEPIN source at c18c6f9](https://github.com/karagozemin/CODEPIN/tree/c18c6f964778a304e6080cd2d037a024a88fb824) for funding and npm V1 for payment.

| Checkpoint | Treasury IN | Treasury BILL | Vendor BILL |
|---|---:|---:|---:|
| Original approval pending | 100 | 0 | 0 |
| [Pool upgrade](https://stellar.expert/explorer/testnet/tx/8994342dfa5caca2f1ed4572621b1a909a4a087fe1b5bf0d3668e2b3802126e8) and simulation refusal at 6491555 | 100 | 0 | 0 |
| [V2 funding at 6491574](https://stellar.expert/explorer/testnet/tx/f9423b0939b0a04664574139d59f2f04d01824fbf56768b7f1fe7ae4c36dfa86) | 0 | 201 | 0 |
| [V1 payment at 6491585](https://stellar.expert/explorer/testnet/tx/6d4a4d03dfa8499f571e3006cd9b31955f8393bf3bc46397c73c43c43055160d) | 0 | 1 | 200 |

The router stayed fixed. The pool changed while the original approval was pending. **Enforcing simulation** reported SwapGuard #4204. The relay never submitted that swap. There is no failure transaction or fee for it. CODEPIN’s [included failure at 6490058](testnet.md) belongs to a different trial.

The original authorization was valid through ledger 6491565. The relay observed 6491572 before signing with a new nonce and the explicitly approved replacement hash. The cap stayed at 100 IN and the floor at 200 BILL. Signing again would not have revoked the old entry. Consent and simulation order are client observations. The ledger records the submitted operations.

**Funding and payment are separate transactions.** If funding succeeds and payment fails, the treasury still holds BILL. Reconcile the saved transaction hash, vendor balance and invoice receipt before attempting payment again. A receipt value of 1 identifies the invoice implementation version. One observed payment and a local order journal establish no general exactly-once guarantee.

## Invoice 202

Invoice Relay [selected the guard per order](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/funding/deployment.ts) using the [CODEPIN source adapter](https://github.com/karagozemin/CODEPIN/blob/c50e3aef7b5bcdeaa729f78c6eaf231a7ee3e864/sdk/review/invoice.ts). INV-202 used the attested SwapGuard from Fleet with a separate disposable pool. INV-201 retained its original experimental guard.

Following the [pool upgrade](https://stellar.expert/explorer/testnet/tx/5a377239abc881b36de16454e6758d8686c224d2385d1c2f5c06f7d523b90452), [enforcing simulation](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/test-log.md#inv-202-on-stellar-testnet) reported #4204 from the configured guard at ledger 6512250. The adapter returned `owner-review`. The relay never submitted the original swap. After expiry and review, the replacement approval kept the treasury as receiver, capped the debit at 100 IN and required at least 200 BILL.

| Checkpoint | Treasury IN | Treasury BILL | Vendor BILL | Receipt version |
|---|---:|---:|---:|---:|
| Before funding | 100 | 0 | 0 | 0 |
| [V2 funding at 6512442](https://stellar.expert/explorer/testnet/tx/4f7f7b1820e8edd2109893791a513204bdb4709f887e241a5c3c617ad17ba2fd) | 0 | 201 | 0 | 0 |
| [V1 payment at 6512496](https://stellar.expert/explorer/testnet/tx/711953bc77b4ceda04b0ba7bcf37bccea6d8ee1fb15fba8945393359f2be4218) | 0 | 1 | 200 | 1 |

The receipt records the invoice implementation version for the payer and invoice ID. The [transaction metadata](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/test-log.md#inv-202-vendor-payment-and-receipt) shows one vendor transfer in this run. The swap approval names the treasury. The separate payment approval identifies the vendor and invoice. Neither atomic settlement nor a general guarantee against duplicate payments follows from this example.

The [integration assessment](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/README.md#integration-assessment-after-inv-202) calls for clearer reasons for holds, a durable mapping from funding transactions to invoices, and coordination across relay hosts. SDK 0.2.0 exposes the explanation and the adapter through npm. INV-202 used the earlier source implementation. This trial does not establish that Invoice Relay has migrated to the npm release.

**Open integration work.** Store a durable association between each funding hash and its business order so one treasury credit cannot be allocated twice. Coordinate workers with a shared order lock and reconcile the transfer and receipt after a restart. The prototype uses a local journal.

[Evidence JSON](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/inv-202.json) · [Read-only instructions](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/test-log.md#reproduce-without-submitting-transactions) · [Verification log](../test-log.md#invoice-202-verification)

## Choose the guard for each order

The [Invoice Relay review](https://github.com/erdem-kocan/stellar-invoice-relay/blob/45263b1e43a668c91e2918d6edb6504241429c1d/docs/test-log.md#fleet-review) identified a difference between the guard used by Invoice 201 and the guard in Fleet. Both deployments use the same Wasm hash at different addresses.

- Use `createInvoiceAdapter("attested")` for the [direct SwapGuard](../../deployments/testnet-v2-attested.json) used by Fleet.
- Use `createInvoiceAdapter("experimental")` for the [original Invoice 201 deployment](../../deployments/testnet-experiment.json). The standalone functions retain this behavior.

Choose the deployment from trusted application configuration. Save that choice with the order and reuse it for the quote, order check, failure handling and replacement. Never choose a guard based on the diagnostic emitter. A confirmed #4204 from the configured guard requires owner review. An unexpected contract error stays on hold. An unknown submission status requires receipt lookup first. None of these results grants consent to retry.

## Try the published adapter

Use Node.js 22.12+ in an empty directory. Review the [consumer dependency note](../../sdk/README.md#consumer-dependency-check). This example reads Fleet’s **included failure** at ledger 6504724. The rejected INV-202 simulation has no transaction receipt. No wallet, signature or submission is needed.

```sh
npm init -y
npm install codepin-sdk@0.2.0
curl -fsSL https://raw.githubusercontent.com/karagozemin/CODEPIN/7ee4f53b7939fa4d7d08809c1989c7ce259707cb/docs/review/fleet.json -o fleet.json
node --input-type=module <<'JS'
import { readFileSync } from "node:fs";
import { createInvoiceAdapter } from "codepin-sdk";

const events = JSON.parse(readFileSync("fleet.json", "utf8")).stale.receipt.diagnostics;
for (const deployment of ["attested", "experimental"]) {
  const adapter = createInvoiceAdapter(deployment);
  const result = adapter.explainAction("failed", events);
  console.log(deployment, result.kind, result.reason, result.code);
}
JS
```

| Trusted configuration | Expected output | Why |
|---|---|---|
| attested | `owner-review version 4204` | Fleet’s guard reported a code change. |
| experimental | `hold unexpected-emitter 4204` | Fleet’s guard is outside this order’s configuration. |

The two configurations illustrate a difference. In a relay, evaluate only the deployment saved with the order. Use `explainAction` for details or `nextAction` for the compact decision. An empty event list for a known failure gives `hold / missing-diagnostics`. An uncertain submission takes priority and returns `lookup-receipt / pending`. See the [decision table](../../sdk/README.md#invoice-funding).

## Start locally

For repository tests, use Node 22.12+ from the CODEPIN root. Live discovery uses Testnet RPC `https://soroban-testnet.stellar.org` and `Networks.TESTNET`.

```sh
cd sdk
npm ci
npm run build
node --import tsx --test test/validation-review.test.ts test/invoice-review.test.ts
cd ..
make verify-v2 > /tmp/invoice-funding.json
```

The [typed adapter](../../sdk/src/invoice.ts) and [executable example](../../sdk/test/validation-review.test.ts) cover a signed funding order, expiry, a changed receiver and failure handling. The commands above only check CODEPIN examples. They do not verify the external trial. The [live Testnet trial](testnet.md) creates public transactions. Never forward private keys, credential identifiers or unsigned private invoices for support.

```ts
// Integration sketch. Supply independently reviewed order details and account rules.
import { createInvoiceAdapter } from "codepin-sdk";

// For a new order using the Fleet deployment. Keep historical orders on their original guard.
const { invoiceQuote, checkOrder, replacement, explainAction } = createInvoiceAdapter("attested");

const { report, draft } = await invoiceQuote(source, order);
const call = draft(pinsConfirmedByOwner);
// Display report.ledger, call.selected, owner, receiver and both limits.
// Sign call.invocation with the wallet's verified rules for call.contexts.
const checked = checkOrder(signedEntryBase64, accountProfile, order, pinsConfirmedByOwner, currentLedger);
// For a rejected enforcing simulation, encode the decoded diagnostic events.
const events = (simulationError.sim.events ?? []).map(event => event.toXDR("base64"));
const action = explainAction("simulation", events);
if (action.kind === "owner-review" && action.code === 4204) {
  const change = replacement(order, pinsConfirmedByOwner, newlyObservedPins, trustedPoolHash);
  // Show change and ask for fresh consent. Never sign automatically.
}
```

`checkOrder` supports the single external Ed25519 profile only. For passkeys use the [Kit signing path](../../app/src/screens/LiveSwap.tsx). Recheck the actual entry and rules, run enforcing simulation, and store the order ID, nonce, expiry, exact envelope hash and transaction status before submission. Protect the journal with an order-level lock. A replacement cannot revoke an old authorization. Wait for expiry or enforce one settlement per order before allowing another payment.

| Typed result | Expected next step |
|---|---|
| owner-review | Inspect the actual guard emitter, pool change or economic violation. Stop for consent. |
| lookup-receipt | Look up the submitted hash. Block duplicate payment while status is unknown. |
| check-account | Check rules, signer, verifier and expiry. |
| check-footprint | Compare route and versions before any fresh simulation. |
| hold | Record diagnostics and investigate. A bare error number is insufficient. |
