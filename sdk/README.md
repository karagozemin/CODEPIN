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
