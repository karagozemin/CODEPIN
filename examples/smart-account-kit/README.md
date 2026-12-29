# CODEPIN V1 with Smart Account Kit

**Stellar Testnet only · Unaudited.** The Node example below sends transactions. For V2, see the [browser passkey flow](../../app/src/screens/LiveSwap.tsx) and [recorded Testnet trials](../../docs/review/testnet.md). Those use SwapGuard with selected dependencies and net limits. The V1 Session Pin policy remains separate.

A small example of CODEPIN used from a wallet built on [`smart-account-kit`](https://github.com/stellar/smart-account-kit) (npm `smart-account-kit`, pinned to **0.11.1**). One script, [`run.ts`](run.ts):

1. **The kit creates the smart account.** `kit.createWallet()` deploys the kit's canonical OZ account build (stellar-accounts v0.8.0, `c514d35e…`) with a passkey as its signer.
2. **Guarded swap.** The CODEPIN SDK builds the authorization tree (`guardedCall`: guard → router.swap → token.transfer, with the router's Wasm hash in what is signed). The kit's passkey signs it (`kit.signAuthEntry`), and the swap is submitted.
3. **Session key.** CODEPIN's `installSession` plans the token rule (recipient guard + spending limit) and the session rule (pin). Each rule is created with `kit.rules.add` and signed with the passkey through `kit.signAndSubmitAdmin`.
4. **The session key swaps through the pin**, then **`codepin check`** runs on the account.
5. **The router is replaced (D4).** A session-key swap signed and prepared while the router ran R1 is held by a relayer, then submitted after `router.upgrade(R2)`; a second swap is signed after the upgrade. The pin must reject both (#4106) before the router's new code runs.

## Run

From the repository root, once: `make setup build` (the CODEPIN SDK's dependencies and the fixture Wasm). Then:

```bash
cd examples/smart-account-kit && npm ci && npm start > out.json
```

It needs testnet access and friendbot. Recorded runs: [`docs/evidence/smart-account-kit-testnet-d4.json`](../../docs/evidence/smart-account-kit-testnet-d4.json) (all five steps, test log D2.32) and [`docs/evidence/smart-account-kit-testnet.json`](../../docs/evidence/smart-account-kit-testnet.json) (steps 1–4, D2.30).

## Where the kit needed a workaround

| Place | What happened | What this example does |
|---|---|---|
| Creating the account outside a browser | `createWallet()` always creates a WebAuthn passkey; Node has no WebAuthn. | Passes a **software passkey** through the kit's documented `webAuthn` option: a P-256 key in memory that returns standard registration and assertion responses. The on-chain WebAuthn verifier checks its signatures like any authenticator's. Testnet only; a real app uses the browser's passkey. The kit reads only `response.publicKey` at registration, so the example sends no attestation object. |
| Paying for deployment without a relayer | The kit's default deployer is shared and sign-only. | Uses the kit's documented option: `deployerSecret` set to a funded key of our own, with `forceMethod: "rpc"`. |
| Two copies of `@stellar/stellar-sdk` | The CODEPIN SDK and the kit each load their own copy (both 17.4.0). | XDR crosses between them as base64, which the kit documents and accepts. `sdk/src/stellar.ts` gives the example the CODEPIN SDK's own classes. |
| Signing a guarded call | The kit's high-level `sign()` / `signAndSubmit()` take an `AssembledTransaction` from a generated contract client. CODEPIN builds a raw authorization tree. | Uses the kit's lower-level `kit.signAuthEntry(entry, { contextRuleIds })` on an unsigned entry for CODEPIN's tree, then submits with the CODEPIN SDK (which re-simulates with the larger WebAuthn signature). |
| Creating CODEPIN's rules | `installSession` produces raw `add_context_rule` calls; the kit's admin signer needs a transaction built by the kit. | Converts each planned call into `kit.rules.add(type, name, signers, policies)` (`toKitRule` in `run.ts`) and signs with `kit.signAndSubmitAdmin`. The new rule id is read from the simulated result. |
| Session-key `execute` | The kit's headless signer `signAuthEntryWithSigners` refuses smart-account `execute`. This is documented: it treats `execute` as a wallet mutation. | Signs the session key's `execute` entry with the CODEPIN SDK (`signOzAuthEntry`). The kit's README points to `kit.multiSigners.adminOperation()` instead, which signs and submits in one call; this example didn't try it. |

**No workaround was needed for:**
- **Nested entries.** A recording simulation of the guarded swap returned the same authorization tree that CODEPIN builds, including the nested token transfer (`recordingSimulation.sameTreeAsCodepin: true`).
- **The kit's mutation check.** `kit.signAuthEntry` signs the guarded call, because nothing in its tree calls an account admin function. The check is [`assertWalletMutationIntent`](https://github.com/stellar/smart-account-kit/blob/v0.11.1/src/kit/auth-payload.ts#L88) in 0.11.1:
  - It visits every call in the authorization tree, at any depth, not only the root.
  - It looks for calls whose contract is the signing account itself and whose function is in a fixed list: `execute`, `upgrade`, and the calls that change signers, policies or context rules. If there are none, it returns and signing goes on.
  - If it finds one, the generic signing methods refuse. The admin methods accept exactly one, and only as the root of the tree and identical to the call the transaction makes.

  The guarded tree calls the guard, the router and the token, so it has none. A tree with `guard.call` as its root and `account.execute` below it is refused. `npm run mutation-check` signs or refuses these trees without a network ([recorded output](../../docs/evidence/smart-account-kit-mutation-check.txt)).

## The kit already pins its own account code

Before it signs, the kit reads the smart account's current Wasm hash and refuses to sign if that hash isn't in its `acceptedWasmHashes` list (`WalletCodeNotAcceptedError`) or has no known authorization digest scheme (`AuthDigestSchemeError`); see `resolveAuthDigestScheme` in the package's `dist/kit/auth-digest-scheme.js`, 0.11.1. So a wallet built on the kit won't sign for account code it can't map.

The Kit and CODEPIN check different contracts.
- the kit checks the wallet's own code, off-chain, when it signs;
- Route Guard checks the signed target hash immediately before dispatch. Session Pin reads an allowlist during authorization of `execute`. A later policy can still change the target. The session key chooses arguments and may have other permissions, including a direct token transfer.

## Versions

The kit's account runs stellar-accounts **v0.8.0**, while CODEPIN's tests and the pin target OZ `1f88887` (v0.9.0-rc.1). Their interfaces differ only in the account constructor, which v0.8.0 calls without a `name`; the `ContextRule` type and the rule functions are identical. In the recorded runs, the pin, recipient_guard and spending_limit policies (built from `1f88887`) installed and enforced on the v0.8.0 account.

**Rejection path on v0.8.0 (D2.32).** After the router was replaced ([`d9475c3d…`](https://stellar.expert/explorer/testnet/tx/d9475c3da2e5c0647c6a526f8baa31e736860f7c68360eef2f1c3542d2c35134)):
- the held session-key swap failed on chain with the pin's **#4106** ([`97d73fdb…`](https://stellar.expert/explorer/testnet/tx/97d73fdb8a97f632a331554a45c7b0e78bd8a258086a20eb83c3d140c3407757)). The error comes from the pin's `enforce` inside the account's `__check_auth`, and the router's `swap` was never called ([`docs/evidence/smart-account-kit-d4-diag.txt`](../../docs/evidence/smart-account-kit-d4-diag.txt));
- a swap signed after the upgrade was rejected in simulation with #4106;
- balances were unchanged (IN 800, OUT 400).

The masquerade case (D4b) and the other pin rejections (D1–D3, D5) were tested on the `1f88887` account only.
