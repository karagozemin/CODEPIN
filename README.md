# CODEPIN

**CODEPIN binds a Soroban authorization to the exact code that will run.**

A Soroban authorization signature covers the contract address, the function and the arguments, but not the contract's code. If the code changes between signing and submission, the same signature is still accepted. This repo shows that on the Protocol 30 testnet (R1), and evaluates contracts that put the expected executable hash into what the signer signs.

## Status

- **Work in progress** for Stellar Hacks: Full Orbit. Nothing here is audited.
- **Architecture decided: B + D** ([`docs/ab-decision.md`](docs/ab-decision.md)). **B**, the Route Guard, handles one-off authorizations. **D**, a pin policy on an unmodified OZ account's own `execute` rule, handles standing session keys. D ships only because its configuration is made safe by the SDK installer and the `codepin check` checker.
- **[`docs/test-log.md`](docs/test-log.md) is the source of all results.** Every claim in this README links back to it, with commands, contract IDs and transaction hashes. Anything not in the test log is not a result.

## What is measured so far

All results, commands, contract IDs and transaction hashes are in [`docs/test-log.md`](docs/test-log.md).

| Claim | Evidence |
|---|---|
| A signature made for code H is accepted after an upgrade to H2, if the holder re-simulates | R1: local host, and P30 testnet tx `58919352…f740` |
| A check made by the callee's account policy during `require_auth` can be passed by malicious code that swaps itself to the pinned hash first | R2 (local host); consistent with an independent host-level test |
| The Route Guard spike rejects a changed target, and a masquerading target, **before the target runs** | R4(B), R5(B): local host, and testnet txs `5648b6e1…66dc`, `36df5b05…1429` (contract error #1) |
| Demo: a stock swap signature loses its input after a malicious router upgrade; the guarded signature fails and nothing moves | D2.10 (local host) |
| D: a session key's pinned swap is rejected after the router is replaced, and a masquerading target is rejected before it runs | D2.11 (local host); testnet txs `88c49745…cd22c108`, `afb9f1c0…9b38c3735` (pin error #4106), D2.13 |
| D: the pin never weakens a rule's signer requirement | D5 (local host), D2.11 |

## Verify on chain

Everything below is on the Stellar **testnet** (Protocol 30). Each contract's current executable and each transaction's outcome were re-checked on 2026-12-15 with `sdk/scripts/verify-onchain.ts`: 4 of 4 contracts and 13 of 13 transactions match (`docs/evidence/verify-onchain.json`). Testnet is reset from time to time; after a reset, stellar.expert's archive and `docs/evidence/` remain the record.

**Contracts.** Wasm hashes are reproducible with `make build` (stellar-cli 27.0.0).

| Contract | ID | Wasm hash (sha256) |
|---|---|---|
| CODEPIN guard (Day 2: R4(B), R5(B)) | [`CAAOC2PBKLFLKWLRHYADJWSGXQFBOTEQJCMUXWBVUEAO4OID7TT6MDXV`](https://stellar.expert/explorer/testnet/contract/CAAOC2PBKLFLKWLRHYADJWSGXQFBOTEQJCMUXWBVUEAO4OID7TT6MDXV) | `08f2526656c61da89a4c48722a8bec272f3f0afb4faf65f6d615634fa1146364` |
| CODEPIN guard (playground run, D2.14) | [`CBPSHTOQQLRXYAPQH3ZCR7TARK3HPKAX7EIXTXUTLQKJIY5QIQAKZSLS`](https://stellar.expert/explorer/testnet/contract/CBPSHTOQQLRXYAPQH3ZCR7TARK3HPKAX7EIXTXUTLQKJIY5QIQAKZSLS) | `08f2526656c61da89a4c48722a8bec272f3f0afb4faf65f6d615634fa1146364` |
| CODEPIN pin (D on testnet, D2.13) | [`CBR5N6KERHYUKFAYPOCCBAWPOZAJZAPL7L2KAR55NHXOHPQDYQPA6IY6`](https://stellar.expert/explorer/testnet/contract/CBR5N6KERHYUKFAYPOCCBAWPOZAJZAPL7L2KAR55NHXOHPQDYQPA6IY6) | `5d5f144d20c0d6963d30501ae765f0030726db1095cdcd371556255f67bb40ef` |
| CODEPIN pin (playground run, D2.14) | [`CACV3JCV6B6TJTDWSDKUAJBQMAVGJAGNYHS23LPIPOORS6KVNLLQHBKF`](https://stellar.expert/explorer/testnet/contract/CACV3JCV6B6TJTDWSDKUAJBQMAVGJAGNYHS23LPIPOORS6KVNLLQHBKF) | `5d5f144d20c0d6963d30501ae765f0030726db1095cdcd371556255f67bb40ef` |

**Key transactions.** "Failed" is the intended outcome where CODEPIN rejects.

| What | Tx | On-chain result | Test log |
|---|---|---|---|
| R1 premise: signature made for H, re-simulated after the upgrade to H2, honored | [`58919352c69c…`](https://stellar.expert/explorer/testnet/tx/58919352c69cd91edf9a5078f47e96975a995ff3839930a1e79cb0c66ff5f740) | SUCCESS (ledger 6253709) | D2.6 |
| fx-router: router replaced with malicious R2 | [`80d14533ebb3…`](https://stellar.expert/explorer/testnet/tx/80d14533ebb3af3ee27f3c0ec38ed814aeb495f62699f34883aaace584681efb) | SUCCESS (ledger 6254683) | D2.14 |
| fx-router stock signature: input lost (IN 1000→900, OUT 0) | [`e83e592d2ace…`](https://stellar.expert/explorer/testnet/tx/e83e592d2acec22809fadab2ea0f0f9584a994c35e2edf374839ed13143e3ce3) | SUCCESS (ledger 6254685) | D2.14 |
| fx-router guarded signature: rejected by the guard (#1) | [`9f27c56e5d13…`](https://stellar.expert/explorer/testnet/tx/9f27c56e5d134ed513a055801cbd4aa7ed55b8449203cc7f97a59262dbc22559) | FAILED (ledger 6254686) | D2.14 |
| R4(B): guarded tx after the target's upgrade, rejected (#1) | [`5648b6e1be9e…`](https://stellar.expert/explorer/testnet/tx/5648b6e1be9e369ab192eec955b48a697aaec3c2a025febaeaaae82d15d466dc) | FAILED (ledger 6253714) | D2.6 |
| R5(B): guarded call to a masquerading target, rejected (#1) | [`36df5b052d7f…`](https://stellar.expert/explorer/testnet/tx/36df5b052d7f4cfd7408b66ae4aad292f204fa231861f724f40ad4cadc841429) | FAILED (ledger 6253718) | D2.6 |
| D4a: session swap after the router's upgrade, rejected by the pin (#4106) | [`88c49745303c…`](https://stellar.expert/explorer/testnet/tx/88c49745303c11de0f5ad0d08a29b7b3585e8f1a6067e5f362e485cacd22c108) | FAILED (ledger 6254597) | D2.13 |
| D4b: session call to a masquerading target, rejected by the pin (#4106) | [`afb9f1c0e181…`](https://stellar.expert/explorer/testnet/tx/afb9f1c0e181c61e45d9f8b98288a79c12f4d063530276786085c9f9b38c3735) | FAILED (ledger 6254603) | D2.13 |
| Session flow: install token rule (spending_limit + recipient_guard) | [`1c4a21362b8e…`](https://stellar.expert/explorer/testnet/tx/1c4a21362b8ef7b4ae1876e7a0107f6b0cd0dcbc7c0a5cf13e39b93b0f467005) | SUCCESS (ledger 6254588) | D2.13 |
| Session flow: install session rule (pin) | [`6aa5082d30ce…`](https://stellar.expert/explorer/testnet/tx/6aa5082d30ce3b4589837817f6ea48ba2848fc72988eec9e4d521176308f6c1b) | SUCCESS (ledger 6254589) | D2.13 |
| Session flow: session-key swap on the pinned router | [`e2c629527113…`](https://stellar.expert/explorer/testnet/tx/e2c6295271130476aeaca5624f689dd40926ff6276dabb86635917edb5c05426) | SUCCESS (ledger 6254593) | D2.13 |
| Revocation: remove session rule (planSessionRevoke) | [`4960a2ad6441…`](https://stellar.expert/explorer/testnet/tx/4960a2ad6441048b907d148903ccd5648f85a4ff60db9055b525bc5fb0b7a551) | SUCCESS (ledger 6255072) | D2.17 |
| Revocation: remove token rule (planSessionRevoke) | [`b2136411a974…`](https://stellar.expert/explorer/testnet/tx/b2136411a974278a42e75eb8db13c43201dd819f3e8508824fc5e22aca49c568) | SUCCESS (ledger 6255073) | D2.17 |

Re-check it yourself: `cd sdk && npx tsx scripts/verify-onchain.ts`.

## What CODEPIN does not claim

- **It protects immediate operations only, not funds left in custody.** Pinning helps when the whole effect happens inside the signed transaction: a swap with a minimum output, a payment forwarded onward, a batch payout. It does **not** protect funds that stay in a contract after the transaction, such as a deposit into a vault. A later upgrade of that contract can still take them, and no signature is involved then.
- It does not stop a contract from being upgraded, and it does not judge whether new code is safe.
- It does not protect direct-auth flows that skip the guard. Routing through the guard is opt-in, chosen per signature (G6b).
- It does not pin the code of contracts that the target calls in turn. Only the directly called target is pinned.
- It does not protect contract state or configuration.
- Anything given to the guard's address (assets, allowances, roles) can be used by anyone. The guard must hold nothing.
- New code still can't exceed the signed authorization tree. CODEPIN never claims that it can.
- **D is configuration-bound, not signature-bound.** It checks the account's configuration when the authorization runs, not something the signer signed.
- **D does not close the window between its check and the call (D7).** Other policies that run later in the same authorization can change the target before it's invoked. The guard has only host code in that window, so it is the stronger path when that matters.
- **D depends on configuration that the SDK makes safe but can't enforce on-chain.**
  - The session key must have no rule covering a pinned target.
  - Its token rules need a recipient guard limited to the pinned targets.
  - Revoking a key must remove its token rules as well.

  `codepin check` detects the first two. `planSessionRevoke` handles the third (tested on testnet, test log D2.17), and `orphanTokenRules` finds leftovers.

## Layout

```
contracts/codepin-guard   Route Guard spike (Architecture B): stateless, no admin, no upgrade
contracts/codepin-pin     Pin policy (Architecture D): configuration-bound, on the account's own execute rule
sdk/                      TypeScript SDK (JS SDK 17.4.0): OZ auth entries; D session installer, revoke plan and
                          `codepin check`; B/D call builders
sdk/playground/           Testnet playground: stock vs guarded signature on the fx-router demo, plus a D session key
tests/                    Rust tests: real Ed25519 signatures, explicit auth trees, no mock_all_auths
fixtures/                 Test-only contracts (see warning below)
scripts/                  build, testnet and Wasm-import checks
docs/                     test log, evidence, architecture decision
```

## Pinned versions and why

- **OpenZeppelin `stellar-contracts` at `1f88887`** (v0.9.0-rc.1). Its `smart_account` module is the account model CODEPIN works with.
- **`soroban-sdk = 28.0.0`, not 30.** OZ `1f88887` depends on soroban-sdk 28, and mixing SDK majors in one contract build isn't supported. SDK-28 contracts deploy and run on the Protocol 30 testnet (checks C1–C3 in the test log), including CAP-85 executable references.
- **stellar-cli.** 27.0.0 is used to build Wasm, and the fixture hashes in the test log depend on it. **30.0.1 or newer** is needed to send CAP-85 operations on P30, because older CLIs can't decode the P30 XDR.
- **Rust 1.95.0** with target `wasm32v1-none` (`rust-toolchain.toml`).

## ⚠️ Test fixtures are not examples

- `fixtures/fx-target-*`, `fx-masquerade` and `fx-selfupdate-*` expose an **unauthenticated `upgrade()`**. It stands in for the upgrade power a target's admin already has, so the tests can change code on demand. **It is test-only and must never be copied into real contracts.**
- `fx-masquerade` is deliberately malicious.
- `fx-oz-account` and `fx-oz-ed25519-verifier` are verbatim copies of OpenZeppelin's example `contract.rs` files at `1f88887`.

Doc comments (`///`) in contracts become part of the contract spec, so they change the Wasm hash. Use `//` in fixtures whose hashes are recorded.

## Reproduce

**Prerequisites**

| Tool | Version | Why |
|---|---|---|
| Node.js | 22.12 or newer | TypeScript SDK, tests, playground |
| Rust | 1.95.0 with target `wasm32v1-none` | pinned in `rust-toolchain.toml`; rustup installs it on first use |
| stellar-cli | **27.0.0** | builds the Wasm. The CLI writes its own version into every Wasm (`contractmetav0` `cliver`), so only 27.0.0 reproduces the recorded hashes and the contracts deployed on testnet (test log D2.18). |
| python3 | any 3.x | guard import check |
| stellar-cli (optional) | 30.0.1 or newer | only for `scripts/c3-testnet.sh` (CAP-85 CLI operations) |

**One path from a fresh clone**

```bash
git clone https://github.com/karagozemin/CODEPIN.git && cd CODEPIN
make prereqs   # checks the tools above
make setup     # npm ci in sdk/
make build     # builds all 16 Wasm with stellar-cli, then checks them against scripts/wasm-hashes.txt
make test      # Rust suite (real Ed25519 signatures, local host), TS SDK suite + typecheck, guard import check
make demo      # web playground on http://127.0.0.1:5173 (testnet; a fresh world per visitor)
```

`make demo` needs testnet access and friendbot. If friendbot is rate-limited, the page says so and creates nothing; open `http://127.0.0.1:5173/#recorded` to see the recorded testnet runs instead. `make demo-cli` runs the same scenario as a script and prints JSON. If your default `stellar` is another version, use `make build STELLAR=/path/to/stellar-27.0.0`.

A full fresh-clone transcript is in `docs/evidence/fresh-clone-transcript.txt`.

**Testnet evidence scripts** (from `sdk/`)

```bash
CODEPIN_ADMIN_SECRET=S... npx tsx scripts/testnet-day2.ts > out.json   # R1, R4(B), R5(B)
CODEPIN_ADMIN_SECRET=S... npx tsx scripts/testnet-d.ts > out.json      # D: install, check, flow, D4
npx tsx scripts/testnet-revoke.ts > out.json                           # planSessionRevoke end to end
npx tsx scripts/verify-onchain.ts > out.json                           # re-checks "Verify on chain"
npx tsx src/cli.ts check <C...account> --source <G...funded account>   # codepin check
```

## Future work

- **Protocol level (ecosystem feedback).** Bind an authorization to the target's Wasm hash *as of transaction start*. A host-level check of the executable at `require_auth` time is not safe today, for the same reason as R2: the target can swap its own instance before asking for authorization.

## License

MIT
