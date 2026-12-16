<img src="codepin.png" width="140" alt="CODEPIN logo: a black bird holding a yellow key in its beak">

# CODEPIN

[![ci](https://github.com/karagozemin/CODEPIN/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/karagozemin/CODEPIN/actions/workflows/ci.yml)

**CODEPIN lets Stellar signers approve a specific version of an upgradeable contract and reject a changed executable of the called contract at execution time.**

**[Open the app](https://codepin-nu.vercel.app/)** (testnet, in your browser, with a passkey): pin a contract's code, sign the same swap two ways, replace the code yourself, and see which signature still works. No server; testnet-only keys stay in your browser. Source in [`app/`](app), screenshots in [`docs/evidence/app/`](docs/evidence/app).

|   | Guard (one-off signatures) | Session pin (session keys) |
|---|---|---|
| Expected code hash is in what the signer signs | **Yes** | **No.** The account owner sets it in the account's rule; the session key's signature doesn't contain it |
| Hash checked on-chain before the target is called | **Yes** (R4, R5) | **Yes** (D4) |
| No other policy's code can run between the check and the call | **Yes.** The account's authorization finishes first; then only host code runs (G5) | **No.** A policy that runs later in the same authorization can still change the target (D7) |
| Arguments constrained | **Yes.** The exact arguments are signed (G4) | **No.** Only target, function and code hash. The session key picks the arguments; a spending limit, if installed, caps the loss (D8) |
| Contracts the target calls in turn | **Not checked** | **Not checked** |
| Funds left deposited in the target | **Not protected** | **Not protected** |
| Can the signer go around it? | **Yes.** It's opt-in: a normal signature skips it (G6b) | Only if the account's rules allow it. `codepin check` looks for such rules (D2) |

The codes in brackets are tests in [`docs/test-log.md`](docs/test-log.md). Testnet only, not audited.

**The problem, in one signature.** Two testnet transactions carry the same signed authorization entry, byte for byte (700 bytes, SHA-256 `b4f8503f4a9d17c7…`). It was signed while a router ran its honest code, and both were submitted after that code was replaced:

| Transaction | Authorization entry | Prepared to load | Result |
|---|---|---|---|
| [`3b4473f8…`](https://stellar.expert/explorer/testnet/tx/3b4473f86a2d5edb0d9c48e423602dcdf0f55b6c6b89c399bff627fe4ca9ad75) | `b4f8503f…` | old code `17946cea…` | Failed: the network refused to load the new code, which wasn't in the transaction's footprint |
| [`e1e13fe2…`](https://stellar.expert/explorer/testnet/tx/e1e13fe233328617fe5b14debb355a3ea39a30feee9351dc98528d2a165bccb4) | `b4f8503f…` (identical) | new code `7350268a…` | **Succeeded on the new code: 100 IN taken, nothing paid** |

The footprint is added by whoever submits the transaction. The account's signature doesn't cover it, so anyone holding the entry can prepare it again for the new code. `verify-onchain.ts` fetches both transactions and compares the entries (test log D2.34).

**See it without running anything:** [the walkthrough](https://karagozemin.github.io/CODEPIN/#walkthrough), a 90-second read, steps through the treasury run below, each step linked to a testnet transaction. The run itself took about 30 minutes: signer 2 signed about 30 minutes after signer 1. The same page shows the recorded testnet runs, each transaction linked to stellar.expert, plus the deployed guard and pin with their build attestations. It is a static page: no keys, no server.

## New here? The problem in plain words

When you sign a Stellar smart-contract transaction, your signature covers *which contract* you call, *which function* and *which arguments*, but not the contract's *code*. If the code is replaced between the moment you sign and the moment the transaction runs, your signature still works, now on code you never saw.

**The main story: a 2-of-3 treasury, from a real testnet run** ([D2.31](docs/test-log.md), account [`CBGN…TFOX`](https://stellar.expert/explorer/testnet/contract/CBGNQKLC6SYA7H56UJTJ5SHEHILPAAY42553PUO7YNMIH77E4KPHTFOX)). A treasury is a smart account that needs 2 of its 3 signers to approve anything. The swap: "take 100 IN from the treasury, and give back at least 190 OUT" (the honest router pays 200). To compare, the same swap is proposed twice: once as a normal authorization and once through CODEPIN. The two proposals have the same signers and equivalent swap parameters, but they are signed separately, with their own nonces, authorization trees and signature bytes.
1. Signer 1 signs both proposals at 17:59:16 UTC (client time), while the router still runs the honest code. One signature isn't enough, so nothing happens yet.
2. The router's code is replaced, in the ledger that closed at 17:59:18 UTC, by a malicious version with the same functions that skips the "at least 190" check and keeps the input ([tx `2da7edff…`](https://stellar.expert/explorer/testnet/tx/2da7edff60f17d0ca9ce3b4c545a5a6da8064937f1840d4d1dbfe44521e640d1)).
3. Signer 2 signs both proposals at 18:29:22 UTC (client time), **30 minutes after signer 1**. For each proposal they sign exactly what signer 1 signed. A normal signature doesn't cover the code, so nothing in it shows the change.

Then each proposal is submitted with its two signatures:
- **Normal authorization:** the swap goes through on the new code. The treasury loses 100 IN and gets nothing ([tx `921d740b…`](https://stellar.expert/explorer/testnet/tx/921d740b9e1f947cf3567790afd1d2800d9222c9a38ca03394c1c76436038670), ledger closed 18:29:38 UTC).
- **CODEPIN authorization:** the account accepts both signatures, then the CODEPIN check sees that the router's code isn't the code named in the signed proposal. The relayer's simulation already refuses it. Sent to the network anyway, the transaction fails: no tokens move, though the sender still pays the network fee ([tx `84080dd2…`](https://stellar.expert/explorer/testnet/tx/84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b), ledger closed 18:29:28 UTC).

Signing happens off-chain, so the chain proves only the ledger close times; the signing times are client times, from the script's own clock. Amounts are in the tokens' smallest units, so explorers show 100 as 0.0000100.

Signatures for a multisig can be collected over hours or days, and the longer the gap, the longer the window for a change like this. The same thing happens with one signer whose signed transaction waits with a relayer or sponsor (D2.20, account [`CC2K…5ECH`](https://stellar.expert/explorer/testnet/contract/CC2KFRNXR6UG6BIEBU6EEJRBN4SRJ2R3UMEMZOIJMYKKUEGZPOIH5ECH)): after the router was replaced ([`af474df4…`](https://stellar.expert/explorer/testnet/tx/af474df4ddaac11519fb647d311fa39a269907e393e0dcce4c81a4d60227b4ab)), the normal authorization [lost 100 IN](https://stellar.expert/explorer/testnet/tx/e1e13fe233328617fe5b14debb355a3ea39a30feee9351dc98528d2a165bccb4) and the CODEPIN one [failed with no tokens moved](https://stellar.expert/explorer/testnet/tx/8954f0670618a019163601ee349fd415f06fd8505a6259af9d83ba3d0138a28f).

**What CODEPIN is.** A check of the code's fingerprint, its Wasm hash, made on-chain before the call. If the target runs any other code, the call is refused. It comes in two forms:
- the **guard**, for one-off signatures: you sign the call through the guard, and the approved fingerprint is part of what you sign;
- the **pin** policy, for session keys: the account's owner lists the approved fingerprints in the account's rules, and the key can call only contracts that match. The key's own signature doesn't contain the fingerprint.

**What it does not protect.** Funds you leave in a contract's custody, such as a deposit or a vault balance. A later upgrade can still take those. The check covers the call you signed, while that call runs.

**Glossary**
- **Wasm hash**: the fingerprint of a contract's code (SHA-256 of its compiled WebAssembly). Different code has a different hash.
- **Guard**: a small CODEPIN contract. It checks the target's Wasm hash against the one you signed, then makes the call. It has no admin and stores nothing. CI checks one part of that: that its Wasm imports no function that can change its own code.
- **Pin**: a CODEPIN policy for OpenZeppelin smart accounts. It lets a session key call only listed contracts, functions and Wasm hashes.
- **Session key**: an extra key on a smart account with limited, standing permissions (for example "may swap up to 300 IN"), so the owner doesn't have to sign every action.
- **Attestation**: a signed record from GitHub Actions saying which workflow and source commit built a given Wasm hash. It lets you check that the deployed code is the code in this repo.

## Status

- **Submission for Stellar Hacks: Full Orbit, deployed on testnet only.** Not audited; don't use it on mainnet.
- **Architecture: B + D** ([`docs/ab-decision.md`](docs/ab-decision.md)). **B**, the Route Guard, handles one-off authorizations. **D**, a pin policy on an unmodified OZ account's own `execute` rule, handles standing session keys. D is only as good as the account's configuration; what the SDK's installer and checker cover is listed under "What CODEPIN does not claim".
- **[`docs/test-log.md`](docs/test-log.md) is the source of all results.** Every claim in this README links back to it, with commands, contract IDs and transaction hashes. Anything not in the test log is not a result.

## Results

[`docs/verification.md`](docs/verification.md) lists every measured claim with its testnet transactions and local-host tests. In short:

- **Guard:** rejects a replaced target and a masquerading one before the target runs (error #1; testnet and local).
- **Session pin:** does the same for a session key (error #4106; testnet and local). It doesn't constrain arguments; a spending limit, if installed, bounds the loss (D8, local).
- **2-of-3 treasury:** after the router was replaced, the normal proposal lost its input and the guarded one was refused (testnet only).
- **Checking the code from the account's own policy during `require_auth`:** not safe, because malicious code can swap itself to the approved hash first (R2, local only). This is why the guard checks before the call.

## Verify on chain

The guard and the pin are built by CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) with stellar-cli 30.0.1 and Rust 1.95.0, following [SEP-0055](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0055.md). Each Wasm carries `source_repo=github:karagozemin/CODEPIN` in its contract meta, and GitHub publishes a signed build-provenance attestation for each one. The testnet contracts below were deployed from those exact Wasm files (test log D2.20).

**First: rebuild the code yourself and compare it with the chain.** This needs no trust in GitHub.

```bash
make verify-build STELLAR=/path/to/stellar   # stellar-cli 30.0.1 exactly
```

It builds the guard and the pin as CI does (stellar-cli 30.0.1, Rust 1.95.0, `--meta source_repo=github:karagozemin/CODEPIN`), reads each deployed contract's Wasm hash from testnet with `stellar contract info hash`, and prints MATCH or MISMATCH. Expected output: `docs/evidence/verify-build.txt`. The same hashes came out of a fresh clone on macOS (arm64) and of CI on Linux (x86_64). Any other CLI version builds different hashes, because the CLI writes its version into each Wasm; the script refuses to run with one.

**Then, or instead: check the build attestation.**

1. One command, with stellar-cli 30 or newer: `stellar contract info build --contract-id <C…> --network testnet`. It reads the contract's Wasm hash and `source_repo` from chain, then fetches the GitHub attestation and prints the workflow, commit and run. Output for both contracts: `docs/evidence/cli-info-build.txt`.
2. Or by hand: take the Wasm hash from stellar.expert (or `stellar contract info hash --contract-id <C…> --network testnet`) and open `https://api.github.com/repos/karagozemin/CODEPIN/attestations/sha256:<hash>`. It returns the signed SLSA provenance.
3. Optional, full signature check: download the `wasm` artifact of that CI run and run `gh attestation verify codepin_pin.wasm --repo karagozemin/CODEPIN`.

**Then check the transactions.** `cd sdk && npx tsx scripts/verify-onchain.ts` compares contract hashes, attestations and transaction outcomes with what this repo says. For 12 key transactions it also checks token movements, which contract raised the first error, and whether the target started. [`docs/verification.md`](docs/verification.md) lists all the transactions, exactly what the script covers and what it doesn't. Last run, 2026-12-16: everything matched.

| Contract | ID | Wasm hash (sha256) | Attestation |
|---|---|---|---|
| CODEPIN guard (CI-built) | [`CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS`](https://stellar.expert/explorer/testnet/contract/CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS) | `634d6cff545cdd6411365994b17bc586f6272f109ce0a385b256020100d44363` | [API](https://api.github.com/repos/karagozemin/CODEPIN/attestations/sha256:634d6cff545cdd6411365994b17bc586f6272f109ce0a385b256020100d44363) · [CI run](https://github.com/karagozemin/CODEPIN/actions/runs/49558804489) · commit `8e435cc` |
| CODEPIN pin (CI-built) | [`CAGQ2SONO3NWPKMQ2XJRWRZNHI224FMDNRKLHMCV7LFLCUGYLI2VUV3S`](https://stellar.expert/explorer/testnet/contract/CAGQ2SONO3NWPKMQ2XJRWRZNHI224FMDNRKLHMCV7LFLCUGYLI2VUV3S) | `6e1f4a48485f84b46369d85f875dd5ef660f69cdb0c0e2ccf49cbf338144e62a` | [API](https://api.github.com/repos/karagozemin/CODEPIN/attestations/sha256:6e1f4a48485f84b46369d85f875dd5ef660f69cdb0c0e2ccf49cbf338144e62a) · [CI run](https://github.com/karagozemin/CODEPIN/actions/runs/49558804489) · commit `8e435cc` |

## Timeline

The submission period is Dec 14, 2026 19:00 to Dec 29, 2026 23:00 (UTC+3). Git commit dates are set by the committer, so the independent record is the chain and GitHub. All times are UTC+3.

| When | What | How to check |
|---|---|---|
| Dec 14, 20:37:53 | First testnet transaction of this work: deploying the `fx-compat` fixture for check C1 (ledger 6249244) | [`934c538635ec…`](https://stellar.expert/explorer/testnet/tx/934c538635ec0bedd2c10a4ba75a66ef264d067d86c409ff73df5a6d029ceb09), test log "Day 1" |
| Dec 15, 02:34 | First commit (Day 1), then Day 2 commits from 02:40 | `git log` |
| Dec 15, 02:49:58 | R1 premise on testnet (ledger 6253709) | [`58919352c69c…`](https://stellar.expert/explorer/testnet/tx/58919352c69cd91edf9a5078f47e96975a995ff3839930a1e79cb0c66ff5f740) |
| Dec 15, 03:18:53 | GitHub repository created | `gh api repos/karagozemin/CODEPIN --jq .created_at` |
| Dec 15, 17:07:00 | First CI run (commit `8e435cc`); every later run is listed under [Actions](https://github.com/karagozemin/CODEPIN/actions) | GitHub Actions |
| Dec 15, 17:11:08 | Guard deployed from the CI-built, attested Wasm (ledger 6264043) | [`df47900a0d15…`](https://stellar.expert/explorer/testnet/tx/df47900a0d15fa316fd83434a406f4fa2fd05c43d2f67adbe26225cf8de4177d) |

- **"Day 1", "Day 2".** These name the work blocks of the plan, not calendar days. Day 1 ran from the evening of Dec 14 (first transaction 20:37) into the night. Its work was committed once, after review, at 02:34 on Dec 15. Day 2's work was committed in blocks from 02:40. The test log's heading "Day 1: 2026-12-14" is the date that block started.
- **History rewrite.** Before the first push, the history was rewritten once: to replace a personal email address with the GitHub noreply address, and to remove the names of people whose feedback came from private conversations. Author and committer dates were preserved. Pushed history has not been rewritten since.
- **Earlier research.** Design research (a competitive audit and an architecture review) was done before the submission period. It isn't in this repo, and no code, test or deployment was made before the period started.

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
- **D pins target, function and executable, not arguments (D8).** A session key chooses every argument of a pinned call. It can set `min_out` to 0, and on a router with a recipient argument it can pay the output to any address. The token rule's recipient guard doesn't stop that, because it only sees the input transfer to the router. The loss is bounded by the token rule's spending limit. `codepin check` warns for every pinned function that takes address arguments.
- **D depends on the account's configuration, which no contract enforces.** The SDK helps in two limited ways; an owner who adds rules by other means, or changes them later, gets no protection from either.
  - **The installer** (`installSession`) creates the token rules first and the pin rule last, and stops at the first failed call. It refuses a plan in which a token rule has no `recipient_guard`, a token rule has no spending limit (unless the caller writes `unlimitedSpending: true`), or a token is also a pinned target. It sets each recipient guard's list to the pinned targets. It does not look at rules already on the account.
  - **The checker** (`codepin check`) reads the account's rules at the moment it runs. It fails if a session key also has a default rule, a direct rule for a pinned target, or a self-call rule without the pin; if one of its token rules has no recognised `recipient_guard` or allows a recipient that isn't a pinned target; or if the pin isn't the last policy on its rule or has no readable configuration. It reports each token rule's spending limit and period, and ends with a verdict: **PASS**, **WARN** (nothing unsafe found, but something to review, such as a pinned function that takes an address or a missing spending limit), **INCOMPLETE** (something couldn't be read, or no known pin was found, so nothing is confirmed) or **FAIL**. It recognises policies by Wasm hash, and it doesn't judge whether the pinned code is safe.
  - **Revocation** must remove the key's token rules as well. `planSessionRevoke` plans both removals (run on testnet, test log D2.17) and `orphanTokenRules` finds leftovers.

## Layout

```
contracts/codepin-guard   Route Guard (Architecture B): stateless, no admin, no upgrade
contracts/codepin-pin     Pin policy (Architecture D): configuration-bound, on the account's own execute rule
app/                      Web app (testnet): guided walkthrough, approvals, contracts and session keys with a passkey wallet
sdk/                      TypeScript SDK (JS SDK 17.4.0): OZ auth entries; D session installer, revoke plan and
                          `codepin check`; B/D call builders
examples/smart-account-kit A wallet on smart-account-kit 0.11.1 using CODEPIN: guarded swap, session key, codepin check
sdk/playground/           Testnet playground: stock vs guarded signature on the fx-router demo, plus a D session key
tests/                    Rust tests: real Ed25519 signatures, explicit auth trees, no mock_all_auths
fixtures/                 Test-only contracts (see warning below)
scripts/                  build, testnet and Wasm-import checks
docs/                     test log, evidence tables, raw evidence, architecture decision
```

## Pinned versions and why

- **OpenZeppelin `stellar-contracts` at `1f88887`** (v0.9.0-rc.1). Its `smart_account` module is the account model CODEPIN works with.
- **`soroban-sdk = 28.0.0`, not 30.** OZ `1f88887` depends on soroban-sdk 28, and mixing SDK majors in one contract build isn't supported. SDK-28 contracts deploy and run on the Protocol 30 testnet (checks C1–C3 in the test log), including CAP-85 executable references.
- **stellar-cli.** CI builds the published Wasm with **30.0.1**, a checksum-pinned release binary. 30.0.1 or newer is also needed to send CAP-85 operations on P30. The Day 1–2 records were built with 27.0.0, and their hashes reproduce only with that CLI, because the CLI version is written into each Wasm.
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
| stellar-cli | any recent (25.2.0 or newer; CI uses 30.0.1) | builds the Wasm (soroban-sdk 28 refuses plain `cargo build`) |
| python3 | any 3.x | guard import check |

The tests don't depend on Wasm hashes, so any recent CLI works. The CLI writes its own version into each Wasm, so a local build matches the deployed contracts only with stellar-cli 30.0.1 and the CI's `--meta` flag: `make verify-build` does exactly that (see "Verify on chain").

**One path from a fresh clone**

```bash
git clone https://github.com/karagozemin/CODEPIN.git && cd CODEPIN
make prereqs   # checks the tools above
make setup     # npm ci in sdk/ and app/
make build     # builds all 18 Wasm files with your stellar-cli
make test      # Rust suite (real Ed25519 signatures, local host), SDK and app tests + typecheck, guard import check
make app       # the web app on http://localhost:5175 (testnet)
make demo      # web playground on http://127.0.0.1:5173 (testnet; a fresh world per visitor)
make verify-build STELLAR=/path/to/stellar-30.0.1   # optional: deployed guard and pin == this source
```

`make demo` needs testnet access and friendbot. If friendbot is rate-limited, the page says so and creates nothing; open `http://127.0.0.1:5173/#recorded` to see the recorded testnet runs instead. `make demo-cli` runs the same scenario as a script and prints JSON. To use a specific CLI: `make build STELLAR=/path/to/stellar`.

A full fresh-clone transcript is in `docs/evidence/fresh-clone-transcript.txt`. It was recorded with stellar-cli 27.0.0, before CI builds, and also checked the historical hashes.

**With a wallet kit.** [`examples/smart-account-kit`](examples/smart-account-kit) creates an account with `smart-account-kit` 0.11.1, signs a guarded swap with its passkey, installs a session key through it and runs `codepin check`, then replaces the router and shows the pin rejecting the session key's swap (#4106) on the kit's v0.8.0 account (testnet; test log D2.30, D2.32). Its README lists each place the kit needed a workaround.

**Testnet evidence scripts** (from `sdk/`)

```bash
CODEPIN_ADMIN_SECRET=S... npx tsx scripts/testnet-day2.ts > out.json   # R1, R4(B), R5(B)
CODEPIN_ADMIN_SECRET=S... npx tsx scripts/testnet-d.ts > out.json      # D: install, check, flow, D4
npx tsx scripts/testnet-revoke.ts > out.json                           # planSessionRevoke end to end
npx tsx scripts/verify-onchain.ts > out.json                           # re-checks docs/verification.md
npx tsx scripts/deploy-ci.ts <ci-wasm-dir> <run-id> > out.json         # deploys CI-built guard and pin (refuses unattested Wasm)
npx tsx src/cli.ts check <C...account> --source <G...funded account>   # codepin check
```

## Future work

- **Protocol level (ecosystem feedback).** Bind an authorization to the target's Wasm hash *as of transaction start*. A host-level check of the executable at `require_auth` time is not safe today, for the same reason as R2: the target can swap its own instance before asking for authorization.

## License

MIT
