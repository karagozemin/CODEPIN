# CODEPIN with smart-account-kit (testnet)

A small example of CODEPIN used from a wallet built on [`smart-account-kit`](https://github.com/stellar/smart-account-kit) (npm `smart-account-kit`, pinned to **0.11.1**). One script, [`run.ts`](run.ts):

1. **The kit creates the smart account.** `kit.createWallet()` deploys the kit's canonical OZ account build (stellar-accounts v0.8.0, `c514d35e…`) with a passkey as its signer.
2. **Guarded swap.** The CODEPIN SDK builds the authorization tree (`guardedCall`: guard → router.swap → token.transfer, with the router's Wasm hash in what is signed). The kit's passkey signs it (`kit.signAuthEntry`), and the swap is submitted.
3. **Session key.** CODEPIN's `installSession` plans the token rule (recipient guard + spending limit) and the session rule (pin). Each rule is created with `kit.rules.add` and signed with the passkey through `kit.signAndSubmitAdmin`.
4. **The session key swaps through the pin**, then **`codepin check`** runs on the account.

## Run

From the repository root, once: `make setup build` (the CODEPIN SDK's dependencies and the fixture Wasm). Then:

```bash
cd examples/smart-account-kit && npm ci && npm start > out.json
```

It needs testnet access and friendbot. A recorded run is in [`docs/evidence/smart-account-kit-testnet.json`](../../docs/evidence/smart-account-kit-testnet.json) (test log D2.30).

## Where the kit needed a workaround

| Place | What happened | What this example does |
|---|---|---|
| Creating the account outside a browser | `createWallet()` always creates a WebAuthn passkey; Node has no WebAuthn. | Passes a **software passkey** through the kit's documented `webAuthn` option: a P-256 key in memory that returns standard registration and assertion responses. The on-chain WebAuthn verifier checks its signatures like any authenticator's. Testnet only; a real app uses the browser's passkey. The kit reads only `response.publicKey` at registration, so the example sends no attestation object. |
| Paying for deployment without a relayer | The kit's default deployer is shared and sign-only. | Uses the kit's documented option: `deployerSecret` set to a funded key of our own, with `forceMethod: "rpc"`. |
| Two copies of `@stellar/stellar-sdk` | The CODEPIN SDK and the kit each load their own copy (both 17.4.0). | XDR crosses between them as base64, which the kit documents and accepts. `sdk/src/stellar.ts` gives the example the CODEPIN SDK's own classes. |
| Signing a guarded call | The kit's high-level `sign()` / `signAndSubmit()` take an `AssembledTransaction` from a generated contract client. CODEPIN builds a raw authorization tree. | Uses the kit's lower-level `kit.signAuthEntry(entry, { contextRuleIds })` on an unsigned entry for CODEPIN's tree, then submits with the CODEPIN SDK (which re-simulates with the larger WebAuthn signature). |
| Creating CODEPIN's rules | `installSession` produces raw `add_context_rule` calls; the kit's admin signer needs a transaction built by the kit. | Converts each planned call into `kit.rules.add(type, name, signers, policies)` (`toKitRule` in `run.ts`) and signs with `kit.signAndSubmitAdmin`. The new rule id is read from the simulated result. |
| Session-key `execute` | The kit's headless signer `signAuthEntryWithSigners` refuses smart-account `execute` (it treats it as a wallet mutation). | Signs the session key's `execute` entry with the CODEPIN SDK (`signOzAuthEntry`). The kit's multi-signer admin path (`kit.multiSigners.adminOperation`) might also work; this example didn't try it. |

**No workaround was needed for:**
- **Nested entries.** A recording simulation of the guarded swap returned the same authorization tree that CODEPIN builds, including the nested token transfer (`recordingSimulation.sameTreeAsCodepin: true`).
- **Mutation checks.** The kit's mutation check doesn't block the guarded call: its root is `guard.call`, not a call on the account.

## Versions

The kit's account runs stellar-accounts **v0.8.0**, while CODEPIN's tests and the pin target OZ `1f88887` (v0.9.0-rc.1). Their interfaces differ only in the account constructor, which v0.8.0 calls without a `name`; the `ContextRule` type and the rule functions are identical. In the recorded run, the pin, recipient_guard and spending_limit policies (built from `1f88887`) installed and enforced on the v0.8.0 account. That run covers the success path only: the pin's rejections were tested on the `1f88887` account, not on v0.8.0.
