# The 2-of-3 treasury run

This is a real testnet run ([test log](test-log.md) D2.31, account [`CBGN…TFOX`](https://stellar.expert/explorer/testnet/contract/CBGNQKLC6SYA7H56UJTJ5SHEHILPAAY42553PUO7YNMIH77E4KPHTFOX)). A treasury is a smart account that needs 2 of its 3 signers to approve anything. The swap: "take 100 IN from the treasury, and give back at least 190 OUT" (the honest router pays 200). To compare, the same swap is proposed twice: once as a normal authorization and once through CODEPIN. All amounts here are base units of test tokens made for this run, so 100 IN is 0.0000100 IN. The run shows how the two authorizations behave, not an economic loss.

The two proposals have the same signers and equivalent swap parameters, but they are signed separately, with their own nonces, authorization trees and signature bytes.

1. Signer 1 signs both proposals at 17:59:16 UTC (client time), while the router still runs the honest code. One signature isn't enough, so nothing happens yet.
2. The router's code is replaced, in the ledger that closed at 17:59:18 UTC, by a malicious version with the same functions that skips the "at least 190" check and keeps the input ([tx `2da7edff…`](https://stellar.expert/explorer/testnet/tx/2da7edff60f17d0ca9ce3b4c545a5a6da8064937f1840d4d1dbfe44521e640d1)).
3. Signer 2 signs both proposals at 18:29:22 UTC (client time), **30 minutes after signer 1** by the script's clock. For each proposal they sign exactly what signer 1 signed. A normal signature doesn't cover the code, so nothing in it shows the change.

Then each proposal is submitted with its two signatures:

- **Normal authorization:** the swap goes through on the new code. 100 base units of IN leave the treasury and nothing comes back ([tx `921d740b…`](https://stellar.expert/explorer/testnet/tx/921d740b9e1f947cf3567790afd1d2800d9222c9a38ca03394c1c76436038670), ledger closed 18:29:38 UTC).
- **CODEPIN authorization:** the account accepts both signatures, then the CODEPIN check sees that the router's code isn't the code named in the signed proposal. The relayer's simulation already refuses it. Sent to the network anyway, the transaction fails: no tokens move, though the sender still pays the network fee ([tx `84080dd2…`](https://stellar.expert/explorer/testnet/tx/84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b), ledger closed 18:29:28 UTC).

Signing happens off-chain, so the chain proves only when the transactions ran and what they contained. The signing times, and so the 30-minute gap, are client times from the script's own clock. Explorers show 100 base units as 0.0000100.

Signatures for a multisig can be collected over hours or days, and the longer the gap, the longer the window for a change like this.

The [recorded walkthrough](https://karagozemin.github.io/CODEPIN/#walkthrough) steps through the same run, with each step linked to its transaction. The full list of its transactions is in [`verification.md`](verification.md#key-transactions).

## The same problem with one signer

The same thing happens with one signer whose signed transaction waits with a relayer or sponsor (D2.20, account [`CC2K…5ECH`](https://stellar.expert/explorer/testnet/contract/CC2KFRNXR6UG6BIEBU6EEJRBN4SRJ2R3UMEMZOIJMYKKUEGZPOIH5ECH)): after the router was replaced ([`af474df4…`](https://stellar.expert/explorer/testnet/tx/af474df4ddaac11519fb647d311fa39a269907e393e0dcce4c81a4d60227b4ab)), with the normal authorization, the waiting transaction [failed on its footprint](https://stellar.expert/explorer/testnet/tx/3b4473f86a2d5edb0d9c48e423602dcdf0f55b6c6b89c399bff627fe4ca9ad75), not its signature, but the same signed entry then ran after a fresh simulation and the new code [took 100 base units of IN](https://stellar.expert/explorer/testnet/tx/e1e13fe233328617fe5b14debb355a3ea39a30feee9351dc98528d2a165bccb4) and the CODEPIN one [failed with no tokens moved](https://stellar.expert/explorer/testnet/tx/8954f0670618a019163601ee349fd415f06fd8505a6259af9d83ba3d0138a28f).
