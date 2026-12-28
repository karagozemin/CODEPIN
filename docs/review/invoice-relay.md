# Invoice Relay developer trial

**Question for the integrating developer** — Can your relayer distinguish a stale swap approval from an invoice that may already have settled?

Keep the existing V1 `guardedCall` for the invoice contract's `pay` method. Its vendor transfer and unique invoice ID must remain bound to the order. The invoice contract versions called V1 and V2 in the earlier Invoice 102 example are distinct from the CODEPIN guard versions. That invoice has already settled. Do not replay it.

The candidate's `swap_v2` accepts only a fixed swap route. Try it as a separate, optional funding leg in a disposable Testnet copy. Keep funding and payment receipts separate. A swap does not settle an invoice, and this sample cannot make the two steps atomic. If the invoice needs no exchange, keep V1 and use the typed diagnostic handling. No changes in the external project are required to evaluate this package.

## Start locally

Use the source archive, Node 22.12+, Stellar SDK 17.4.0, Testnet RPC `https://soroban-testnet.stellar.org`, and `Networks.TESTNET`. Obtain the guard ID and hash from the [experiment configuration](../../deployments/testnet-experiment.json). Do not import an unpublished API from npm 0.1.1.

```sh
cd sdk
npm ci
npm run build
node --import tsx --test test/validation-review.test.ts
cd ..
make verify-v2 > /tmp/invoice-funding.json
```

The [typed adapter](../../sdk/review/invoice.ts) and [executable example](../../sdk/test/validation-review.test.ts) cover a signed funding order, expiry, a changed receiver and failure handling. Use the [Testnet trial](testnet.md) to create your own wallet and route. Never forward private keys, credential identifiers or unsigned private invoices for support.

```ts
// In sdk/review/. Supply independently reviewed order details and account rules.
import { invoiceQuote, checkOrder, replacement, nextAction } from "./invoice.js";

const { report, draft } = await invoiceQuote(source, order);
const call = draft(pinsConfirmedByOwner);
// Display report.ledger, call.selected, owner, receiver and both limits.
// Sign call.invocation with the wallet's verified rules for call.contexts.
const checked = checkOrder(signedEntryBase64, accountProfile, order, pinsConfirmedByOwner, currentLedger);
const action = nextAction("failed", diagnosticEventsBase64);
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

## Independent feedback

Please record your checkout, Node and wallet versions and whether you used the archive or fresh Testnet assets. Share public transaction IDs only if comfortable.

1. Where did integration first require a change to the existing relay?
2. Could you tell which contract changed and which terms remained signed?
3. What did the relayer do after an unknown result or stale approval?
4. Would a separate funding leg fit your invoice model? Which invariant would require an atomic adapter?
5. Which error or example was least useful? How long did the integration take?
6. May any feedback be quoted publicly, and under what attribution? Default to private.

This is a trial invitation. No V2 adoption, independent validation or endorsement is implied.
