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
npx tsx src/cli.ts check <C...account> --source <G...funded account>   # codepin check
```

## Future work

- **Protocol level (ecosystem feedback).** Bind an authorization to the target's Wasm hash *as of transaction start*. A host-level check of the executable at `require_auth` time is not safe today, for the same reason as R2: the target can swap its own instance before asking for authorization.

## License

MIT
