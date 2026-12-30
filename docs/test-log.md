# CODEPIN test log

Runtime results only. Plans and expectations are in a separate planning document that is not published with this repo; `§` references point to it. Nothing here is copied from it. A test is marked PASS only if it ran and its assertion held. Raw output is in `docs/evidence/`.

**Codes.** `D2` without a dot is a test (a session key can't call a pinned target directly). `D2.31` with a dot is section 31 of "Day 2". The two are unrelated.

Status words used below:
- **CONFIRMED (local host)**: ran on `soroban-env-host` 28.0.2 through the real auth path with real signatures. Not yet re-run on the P30 testnet (C4).
- **CONFIRMED (testnet)**: ran on the public testnet, with transaction hashes recorded.
- **BLOCKED**: not run to completion, with the cause diagnosed (§8.1).
- **NOT RUN**: not attempted.

## Summary (as of D2.51)

One row per test or group. The sections named in the last column hold the commands, transaction hashes and attribution. "Testnet" means against the current CI-built, attested guard and pin (D2.20) unless noted.

| Test | What it shows | Local host | Testnet | Where |
|---|---|---|---|---|
| C1 | SDK 28 `Address::executable()` works | PASS | PASS | §5 |
| C2 | CAP-85 executable references with SDK 28 | PASS | PASS (CLI 30.0.1) | §5, D2.2 |
| C3 | SDK-28 contracts run on the P30 testnet | n/a | PASS | §5 |
| C4 | host 28.0.2 vs P30 semantics | NOT RUN as a separate check; R1, R4(B), R5(B) behaved the same on testnet | | §5 |
| Harness | real Ed25519 signatures; tampered signature, other arguments, replay and wrong key are each rejected with the expected error | PASS | n/a | §4, §7 |
| R1 | a signature for code H is honoured after an upgrade to H2 (re-simulated) | CONFIRMED | CONFIRMED (D2.6; again as the fx-router stock loss, D2.20) | §7, D2.6, D2.20 |
| R2 | a callee-side pin is bypassed by a self-swap masquerade | CONFIRMED | n/a (host behaviour) | §7, D2.3 |
| R3 | the swapped-out frame keeps running its old code | CONFIRMED | n/a | §7 |
| Reported probe `wasm-pin-probe.patch` | | unavailable; independently unverified | | §6 |
| Independent self-swap probe | | PASS on host v28.0.2 and v30.0.1 | | D2.3 |
| R4(B), R5(B) | the guard rejects a changed or masquerading target before it runs (#1) | CONFIRMED | CONFIRMED | D2.4, D2.6, D2.20 |
| R6(B), R7(B) | the guard grants nothing; nested token auth needs a signed child | CONFIRMED | n/a | D2.4 |
| G1–G3 | spending_limit and recipient_guard still apply under the guard (#3221, #3245) | CONFIRMED | n/a | D2.8 |
| G4 | changing the signed executable, target, function or arguments invalidates the signature | CONFIRMED | n/a | D2.4 |
| G5 | a reset to H earlier in the transaction runs H's code | CONFIRMED | n/a | D2.4 |
| G6a / G6b | a guard-bound entry can't authorize a direct call / a signer can always sign around the guard (limitation) | CONFIRMED / documented | n/a | D2.4 |
| G7a–c | signer sets are enforced by the account, not the guard; zero signatures pass on an open policy (limitation) | CONFIRMED / documented | n/a | D2.8 |
| G8 | CAP-85 repointing is detected | CONFIRMED | n/a | D2.8 |
| G9a–d | guard-address arguments: top-level rejected; nested and admin-of cases get through (limitation) | CONFIRMED / documented | n/a | D2.4, D2.8 |
| Router demo | stock signature loses the input after a malicious upgrade; guarded signature fails | CONFIRMED | CONFIRMED | D2.10, D2.14, D2.20 |
| Same entry, two transactions | the entry rejected for its footprint and the entry accepted on the new code are byte-identical | n/a | CONFIRMED (read-only) | D2.34 |
| D1–D3 | the pin rejects self-calls other than `execute`, direct target calls, unlisted targets and functions | CONFIRMED | n/a | D2.11 |
| D4 | the pin rejects a changed or masquerading target before it runs (#4106) | CONFIRMED | CONFIRMED | D2.11, D2.13, D2.20 |
| D5 | adding the pin didn't weaken the signer requirement in any of the 9 tested configurations | CONFIRMED | n/a | D2.11 |
| D6 | nested token transfer under `execute` needs a token rule; spending_limit applies; recipient_guard needed | CONFIRMED | n/a | D2.11, D2.12 |
| D7, D7b | policies running after the pin can change the target before the call (limitation, also with the pin last) | documented | n/a | D2.11, D2.12 |
| D8 | the pin doesn't constrain arguments; loss bounded by the spending limit | documented | `codepin check` warning (read-only) | D2.25 |
| Session-key flow | install, swap, refusals, revocation | CONFIRMED | CONFIRMED (revocation 19 of 19 checks) | D2.11, D2.13, D2.17, D2.20 |
| smart-account-kit example | kit-created account (v0.8.0), passkey-signed guarded swap, `installSession` through the kit, session swap, `codepin check`; D4 on v0.8.0: after the router's upgrade the session swap is rejected by the pin (#4106) | n/a | CONFIRMED (success path; D4 rejection) | D2.30, D2.32 |
| Treasury (2-of-3, delayed signing) | signer 1 signs, the router is replaced, signer 2 signs 30 min later: the stock proposal loses 100 IN on the new code; the guarded proposal fails with #1 after both signatures and the threshold pass | n/a | CONFIRMED | D2.31 |
| Web app | passkey wallet in headless Chrome (virtual authenticator): after the router's code is replaced, the normal signature loses 100 TUSD and the pinned one fails with #1; session key refused with #4106, then revoked | n/a | CONFIRMED (from localhost and from the hosted app; and once by hand with Touch ID). One later automated run failed at revoking the key; the next three passed | D2.39, D2.40, D2.41, D2.42, D2.45 |
| npm package `codepin-sdk` 0.1.0 | installed from npm in an empty folder, the README's guarded swap runs on the reviewed code and fails with #1 after the router is replaced | n/a | CONFIRMED | D2.46 |
| Quickstart | from an empty folder with only the npm package: a guarded swap succeeds; after another account replaces the router's code, the next one, already signed, fails with #1 | n/a | CONFIRMED (0.1.0, two runs; 0.1.1, one run) | D2.48, D2.50 |
| Guard overhead | the same swap, direct and guarded: +1,648 stroops, +761,170 CPU instructions, no disk reads, a signed entry 392 bytes larger | n/a | measured (five runs each) | D2.49 |
| Deployed code = source | `make verify-build`; CI attestations | MATCH (guard, pin) | n/a | D2.20, D2.27 |
| Architecture A spike | | NOT RUN (not selected) | | D2.7 |

Suites at D2.30: Rust 59 of 59, SDK 30 of 30, typecheck, clippy `-D warnings`, rustfmt, guard import check.

---

## Day 1: 2026-12-14

### 1. Environment and pins

| Item | Value | Source |
|---|---|---|
| OpenZeppelin `stellar-accounts` | git rev `1f88887cacd8b4788226db406dbee32527293858` (v0.9.0-rc.1, crate version string `0.8.0`) | `Cargo.lock` |
| soroban-sdk | `=28.0.0` | `Cargo.lock` |
| soroban-env-host (local tests) | 28.0.2 | `Cargo.lock` |
| stellar-xdr (local tests) | 28.0.0 | `Cargo.lock` |
| ed25519-dalek | 2.2.0 | `Cargo.lock` |
| Rust toolchain | 1.95.0 (59807616e 2026-04-14), target `wasm32v1-none` | `rust-toolchain.toml` |
| stellar-cli | 27.0.0 (5a7c5fe) | `stellar --version` |
| Testnet RPC | 30.0.1 (6b6ec60), stellar-core 30.0.0, `protocolVersion` 30 | RPC `getVersionInfo` / `getLatestLedger` |

Pin notes:
- OZ 1f88887 ships `rust-toolchain.toml` with `channel = "stable"`. CODEPIN pins `1.95.0` explicitly so builds are reproducible.
- soroban-sdk 28 refuses plain `cargo build` for Wasm (`error: soroban-sdk requires stellar-cli v25.2.0+ to build a contract`), so fixtures are built with `stellar contract build`. That was a setup error, fixed before any test ran.
- OZ's `testutils::TestEd25519Verifier` is `pub(crate)` at 1f88887, so it can't be used from outside the crate. The harness instead registers `Ed25519Verifier`, an equivalent built on the public `stellar_accounts::verifiers::ed25519`, the same as OZ's `examples/multisig-smart-account/ed25519-verifier`.

### 2. Repository layout (Day 1)

```
rust-toolchain.toml, Cargo.toml        pins
fixtures/fx-target-v1                  demo target, code H   (act → 1)
fixtures/fx-target-v2                  demo target, code H2  (act → 2)
fixtures/fx-masquerade                 V_m: sets own Wasm to H, then require_auth, then runs (act → 666)
fixtures/fx-selfupdate-a / -b          R3 probe (id 10 / 11)
fixtures/fx-compat                     C1/C2 probe (executable(), Executable arg, CAP-85 ref owner)
tests/src/harness.rs                   real-signature auth-entry builder (no mocks)
tests/src/fixtures.rs                  stock OZ account, Ed25519 verifier, TEST-ONLY pin policy
tests/tests/{c_compat,r1_premise,r2_masquerade,r3_frame}.rs
scripts/build-fixtures.sh, scripts/c3-testnet.sh
```

None of this is product code. `TestPinPolicy` is the smallest possible callee-side pin, used only for R2. It is **not** the Architecture C policy spike (P1–P7).

### 3. Fixture Wasm hashes

From `stellar contract build`, matching `shasum -a 256`, and the local and testnet uploads:

| Fixture | Name in docs | sha256 |
|---|---|---|
| fx_target_v1.wasm | **H** | `2de81e548f87f38fd48b5d36ada10ab4a2b83ffd18cd3eba943b3a9d6b07a7e7` |
| fx_target_v2.wasm | **H2** | `f7875e8337bf1eccdebd289949bea587332f7c26641d2390015f8cbb3ead16c2` |
| fx_masquerade.wasm | **H_m** | `3baed406e3c24de3356c3c7b48e7a25907cd0397ccd1b51b5f02e14a5194e1c8` |
| fx_selfupdate_a.wasm | H_A | `30f9c5ab8a6c5ec40e30c92a7cb70ee05de2e2169309ed6570094aee726e3f37` |
| fx_selfupdate_b.wasm | H_B | `e50e0aef7d519c119a65b449fda6c24a9a1431b67042c8909931b13072f201bd` |
| fx_compat.wasm | — | `1650849cd00e740958def71588d6ac2a20c67ab60e50f1358777ef0aa0ab7bb7` |

The hashes depend on toolchain 1.95.0, `stellar contract build` from CLI 27.0.0 and the release profile in `Cargo.toml`. A different toolchain gives different hashes; the tests don't hard-code them.

### 4. Real-signature harness

`tests/src/harness.rs` follows OZ `packages/accounts/src/smart_account/test/auth_entries.rs` at 1f88887:

1. `signature_payload = sha256(XDR(HashIdPreimage::SorobanAuthorization{network_id, nonce, signature_expiration_ledger, invocation}))`. Nothing in this preimage identifies any contract's executable.
2. `AuthDigestPreimage{account, signature_payload, context_rule_ids}.digest()` is signed with Ed25519 (`ed25519-dalek`).
3. The `AuthPayload{signers: {Signer::External(verifier, pubkey) → sig}, context_rule_ids}` goes into a `SorobanAuthorizationEntry` with `SorobanCredentials::Address`.
4. The entry is submitted with `Env::set_auths`. The host then calls the stock OZ account's `__check_auth` → `do_check_auth` → verifier → policies.

Rules for the harness:
- `mock_all_auths` and `mock_auths` are **not used anywhere**. Checked with `grep -rn "mock_all_auths\|mock_auths" tests/ fixtures/`; the only hit is the doc comment that says they aren't used.
- Setup steps that aren't security assertions do use two shortcuts, both stated here:
  - context rules are added at storage level inside `e.as_contract(account, …)`, the same pattern as OZ's own tests;
  - fixture targets have an unauthenticated `upgrade()` that stands in for the target admin's existing upgrade power.
- **Attribution helper (§8.1 step 2).** Rejections on the real path surface only as `Error(Auth, InvalidAction)`: native contracts emit no VM diagnostics, and failed calls roll back their events. `check_auth_direct` therefore calls the account's real `__check_auth` directly, via `Env::try_invoke_contract_check_auth`, with the same signature and an explicit context, and returns the raw error. It is used only to attribute failures; acceptance results always come from the `set_auths` path.

**Harness validity controls (all PASS):**

| Control | Real-path result | Attribution |
|---|---|---|
| Valid signature, original code | `Ok(1)` | — |
| One bit of the signature flipped | `Err(Error(Auth, InvalidAction))` | direct `__check_auth` → `Error(Crypto, InvalidInput)` (Ed25519 verification) |
| Signed `amount=100`, called with `101` | `Err(Error(Auth, InvalidAction))` | host finds no matching auth entry; the account is never asked |
| Same entry submitted twice | 1st `Ok(1)`, 2nd `Err(Error(Auth, ExistingValue))` (diag event) | host nonce replay protection |
| Key not in the rule | `Err(Error(Auth, InvalidAction))` | direct `__check_auth` → `Error(Contract, #3002)` = OZ `UnvalidatedContext` |

Note: an outsider key fails at rule validation (#3002), before the `UnauthorizedSigner` check (#3xxx), because `get_validated_context_by_id` runs first in `do_check_auth`.

These controls show the harness checks real signatures, arguments and nonces. Without them, a "succeeds after upgrade" result could just mean nothing was being checked.

### 5. Compatibility checks

| Check | Result | Evidence |
|---|---|---|
| **C1**: SDK 28 `Address::executable()` plus a `contracttype` `Executable` as a function argument | **PASS (local host and testnet)** | Compiles. Local `c1_*`: `exec_of(target) = Wasm(H)`, `matches(H)=true`, `matches(H2)=false`. Testnet: `exec_of` → `{"Wasm":"2de81e54…"}`, `matches(H)` → `true`, `matches(H2)` → `false` (txs below). |
| **C2**: SDK 28 `ContractExecutable::ExternalRef` plus `executable_refs()` (CAP-85) | **PASS (local host)**; **BLOCKED (testnet, tooling)** | Compiles. Local `c2_*`: child deployed with `ExternalRef(compat, "fleet")` reports `Wasm(H)`; after the owner republishes `"fleet"`→H2 the child reports `Wasm(H2)`, with its own instance untouched. Testnet: see diagnosis below. |
| **C3**: an SDK-28 contract deploys and runs on the P30 testnet | **PASS (testnet)** | `fx_compat` deployed and `ping` → `7`. Two deploys of the same Wasm are recorded (txs below). |
| **C4**: host 28.0.2 vs P30 semantics for R1/R4/R5 | **NOT RUN** (Day 2) | — |

**C2 testnet diagnosis (§8.1):**
1. **Setup check.** `stellar --very-verbose contract invoke … -- publish --tag fleet --wasm_hash <H> --send=no` shows the RPC simulation **succeeded** (`error: None`). It returned a `Created` state change whose ledger key contains ScVal discriminant 22 (`…AAAAFgAAAAVmbGVldA…`), the CAP-85 executable-tag key type.
2. **Error attribution.** The CLI then fails with `xdr processing error: xdr value invalid` while decoding that response. CLI 27.0.0 bundles stellar-xdr 27.0.0, which predates the P30 type. The failure is in the client, not the network.
3. **Classification.** This is a tooling incompatibility and does not refute C2. The `deploy_ref` failure that follows (`Error(Storage, MissingValue)`) is only a consequence, since the reference was never published.
4. **Unblock.** stellar-cli v30.0.1 (released 2026-11-03) exists. Downloading it into the scratch area was blocked by the session's permission policy, so installing it needs your approval. C2-on-testnet only gates the CAP-85 tests (G8, Day 3); it doesn't block Day 2.

**Testnet transactions** (all `SUCCESS` per RPC `getTransaction`; the source is a throwaway friendbot-funded key, alias `codepin-day1`, `GBUDRVFQOJSFCUGEF77T62AEUU64GEBRDCVDRTZUNYYURE7HWETQ4ED5`):

| Step | Tx hash | Ledger | Result |
|---|---|---|---|
| deploy fx_compat (manual run; contract `CCRESXPLILW2I64F2WWBM2QVGAGT6LCGFCX6PJ5FP24R3SQMMNKMLCLJ`) | `934c538635ec0bedd2c10a4ba75a66ef264d067d86c409ff73df5a6d029ceb09` | — | deployed (CLI output) |
| deploy fx_compat (script) → `CBFY2TLOZFCHVZ7F6E33FOLY4LF3R52ERRMIJFLIGDWXIFD6OJM4D7HD` | `7573b91a9cb0c36f468c67d592650375d27023914ec8b8354c5ef5ec9018e2b6` | 6249249 | SUCCESS |
| `ping` | `c287d1226f4c7512d3cfb81dac2b33e1decfd867bc35f667b5729fd2c8b10210` | 6249250 | `7` |
| upload H | `bbaf6e696fd04efc5ff27074a631226be65cb02e46176f7e548414b30978fa78` | 6249251 | hash = H |
| upload H2 | `dc3cf494450528da523f90e0f2286a6c8daaf2d3b93af639e5210b93b5f79155` | 6249253 | hash = H2 |
| deploy target(H) → `CC5HYHXVHF3UUXRSJPCF4RT452BWJO7Q4JPNB64TIAM53TUABDSNUCUP` | `4aa37861ee36b1862eebc8ae18c8cb4bb1f89fbed9a61129cc61b4628ca17372` | 6249254 | SUCCESS |
| `exec_of(target)` | `8de58422ea529742520782c7bad594b0adfae0b57c076f10d0f1c2dfacdc3da0` | 6249256 | `{"Wasm":"2de81e54…a7e7"}` |
| `matches(target, Wasm(H))` | `22e9ef09d6322bb254d1669c0d1217e4cb90ace157291216abd77a9890e31196` | 6249257 | `true` |
| `matches(target, Wasm(H2))` | `12546c6206b8133a92feb82e816aeabca22067b0801c872124e71c974f5a3fbe` | 6249258 | `false` |
| `publish("fleet", H)` | — | — | BLOCKED (CLI XDR decode; simulation OK) |

### 6. Reported host-level probe (`wasm-pin-probe.patch`)

**Unavailable. Independently unverified.** On 2026-12-14, `gh search code "wasm-pin-probe"` and `gh search repos "wasm-pin-probe"` returned no results, and `gh search code "wasm_pin" --language rust` returned only unrelated code. Neither the patch nor its output has been reproduced. R1 below is our own independent test of the same premise, not a reproduction of it.

### 7. R1–R3

Local host is `soroban-env-host` 28.0.2. All three ran through `set_auths` with real Ed25519 signatures and the stock OZ account at 1f88887.

#### R1: stale direct-auth signature honored after upgrade (premise)

**Result: CONFIRMED (local host). Testnet re-run NOT RUN (Day 2, C4).** Test `r1_premise_stale_signature_honored_after_upgrade`, PASS.

Steps:
1. Account `CAAA…FCT4` has rule 0, `CallContract(target)`, with one Ed25519 external signer.
2. The signer signs `target.act(account, 100)` while the target runs **H**.
3. The target is upgraded to **H2**; `target.executable()` = `Wasm(H2)` is asserted.
4. The same signed entry, unchanged, is submitted.

Outcome:
- `try_act` → `Ok(Ok(2))` and `last()` = 2. The signature made for H was accepted, and H2's code ran.
- Resources: 901,267 instructions, 1,232,449 memory bytes, 8 memory read entries, 2 write entries, 160 write bytes.

Authorization tree the host checked: one root invocation, no sub-invocations.
```
(Contract(CAAA…FCT4) /*account*/,
 AuthorizedInvocation { function: Contract((Contract(CBKM…YK2V) /*target*/, Symbol(act), Vec(Address(account), I128(100)))),
                        sub_invocations: [] })
```
Control: the same flow without the upgrade gives `Ok(1)`.

Scope of the claim:
- This reproduces the premise for a **direct-auth** flow on the **local host**. Locally there is no RPC re-simulation step: the pre-signed entry is submitted as-is, which is the stronger form, because nothing is re-signed.
- It does not yet show that the P30 network behaves the same way. That is C4, on Day 2.
- A Day 2 blocker: submitting a pre-signed OZ smart-account auth entry on testnet needs a small signing and submission tool, because the CLI can't build `AuthPayload` signatures for OZ accounts.

#### R2: callee-side pin vs. `V_m` masquerade

**Result: CONFIRMED (local host).** Hypothesis: the pin passes and `V_m` code runs.

Setup:
- Account rule 0 is `CallContract(target)` with one Ed25519 signer and `TestPinPolicy` installed with pin **H**.
- The policy panics with `#9003` unless `context.contract.executable() == Wasm(pin)`.
- On success it records what it observed in `last_seen`.

| Test | Result | Attribution |
|---|---|---|
| `r2_control_pin_passes_on_pinned_code` (target at H) | `Ok(Ok(1))`; policy `last_seen = Wasm(H)` | the policy ran and passed |
| `r2_control_pin_rejects_honest_upgrade` (target at H2) | `Err(Error(Auth, InvalidAction))` | direct `__check_auth` → `Error(Contract, #9003)`, the pin's `ExecutableMismatch`. The pin is active and is what rejected it. |
| `r2_masquerade_vs_callee_side_pin` (target at H_m, `V_m.set_pin(H)`) | **`Ok(Ok(666))`, `last()` = 666**; policy `last_seen = Wasm(H)`; target's executable afterwards = `Wasm(H)` | V_m reset its instance to H before `require_auth`, the pin saw H and passed, and V_m code ran after authorization. |
| `r2_diag_pre_invocation_state_is_h_m` | before invocation, `executable()` = `Wasm(H_m)`; direct `__check_auth` with the same context → `#9003` | a check evaluated **before** the target runs would have seen H_m and rejected it |

R2 masquerade numbers:
- Resources: 1,027,885 instructions, 1,251,917 memory bytes, 3 write entries.
- The authorization tree has the same shape as R1: a single root `act(account, 100)` on the target, no sub-invocations.

What R2 shows, and what it doesn't:
- **Shows:** in a direct-auth flow, a callee-side check of `target.executable()` inside `__check_auth` runs after the target's code has started. Malicious code can make it pass. Afterwards the contract also reports H, so a later on-chain inspection would see the honest hash.
- **Doesn't show:** anything about a caller-side guard (R4/R5, Day 2). The last row is only a state observation and doesn't test any guard.
- **Doesn't test:** the Architecture C policy spike. It does predict that P6a will see the same behavior, which matches the review's position that a callee-side policy can't prevent malicious upgraded code from starting to run.
- Withdrawing the "callee-side pins are bypassable" claim is not warranted.

See also: Tyler van der Hoeven's independent host-level probe, [`kalepail-self-swap.patch`](evidence/kalepail-self-swap.patch), which shows the hash change that this bypass uses (D2.3).

#### R3: the updating frame keeps its old code

**Result: CONFIRMED (local host).** Test `r3_frame_keeps_old_code_after_self_update`, PASS.

- A contract at H_A calls `go(H_B)`, which runs `update_current_contract_wasm(H_B)` and then reads `current_contract_address().executable()`.
- It returns `(10, Wasm(H_B))`: code A (id 10) kept running in that frame, while the instance already reported H_B.
- The next top-level call `id()` returns 11, so code B runs in new frames.

This is the mechanism behind R2.

See also: Tyler van der Hoeven's independent host-level probe, [`kalepail-self-swap.patch`](evidence/kalepail-self-swap.patch) (D2.3). It shows the reported hash changing inside the frame. It uses a synthetic frame, so that the old Wasm keeps running is shown by R3 only.

### 8. Day 1 summary

| Item | Status |
|---|---|
| Repo initialized; research docs kept unchanged in place | done (`git init`; nothing committed) |
| OZ rev and toolchain pinned | done |
| C1 | PASS (local and testnet) |
| C2 | PASS (local); testnet BLOCKED by CLI 27 XDR (simulation succeeded); needs stellar-cli ≥ 30 |
| C3 | PASS (testnet) |
| Real-signature harness | done; 5 validity controls PASS with attribution |
| Reported host-level probe (`wasm-pin-probe.patch`) | unavailable; independently unverified |
| Fixtures | v1, v2, V_m, self-update A/B, compat, OZ account, verifier, test pin policy |
| R1 | CONFIRMED (local host); testnet NOT RUN |
| R2 | CONFIRMED (local host) |
| R3 | CONFIRMED (local host) |
| R4–R7, G*, P*, S* | NOT RUN |
| Architecture decision | not made (deadline Dec 17) |

### 9. Reproduction

```bash
# prerequisites: rustup with 1.95.0 + wasm32v1-none; stellar-cli >= 25.2.0 (27.0.0 used)
./scripts/build-fixtures.sh                                   # prints hashes (section 3)
cargo test -p codepin-tests -- --nocapture --test-threads=1   # 13 tests: C1, C2, R1 (6: premise + control + 4 negatives), R2 (4), R3
stellar keys generate <alias> --network testnet --fund
./scripts/c3-testnet.sh <alias>                               # C1/C3 on testnet; C2 publish needs stellar-cli >= 30
```
Raw outputs:
- `docs/evidence/day1-local-run1.txt`: first run, before the attribution helpers.
- `docs/evidence/day1-local-run2.txt`: final run, 13 passed, 0 failed.
- `docs/evidence/day1-testnet-c1-c3.txt`.

---

## Day 2: 2026-12-15

### D2.1 Setup changes

- **Initial commit** `0196586`, then one commit per work block (see `git log`). `.gitignore` excludes `target/`, `.stellar/`, `.env*`, key-like files, generated test snapshots and the third-party patch.
- **stellar-cli 30.0.1** (f2a7b74, stellar-xdr 30.0.0). Release tarball sha256 `53e126c7be4ec096809a44cececdc7dee5131f261f3c8b85bdafb98053556d55`, which matches the GitHub release digest.
  - It's used only to send transactions (`STELLAR=… scripts/c3-testnet.sh`).
  - Wasm is still built with CLI 27.0.0, so the recorded fixture hashes stay unchanged. Verified by rebuilding: every Day 1 hash is identical.
- **soroban-sdk stays 28.0.0**, because OZ 1f88887 requires it (README, "Pinned versions").
- **Fixture `upgrade()`** functions are unauthenticated and test-only. This is documented in the README warning and in the fixture sources.
- **Hash-stability gotcha.** Adding a `///` doc comment to `fx-masquerade` changed its hash from `3baed406…` to `ed79f12c…`, because doc comments are part of the contract spec. It was reverted to a `//` comment, and the hash went back to `3baed406…`.
- **New Wasm:**

| Artifact | sha256 |
|---|---|
| contracts/codepin-guard → `codepin_guard.wasm` (**H_guard**) | `08f2526656c61da89a4c48722a8bec272f3f0afb4faf65f6d615634fa1146364` |
| fixtures/fx-vault (test-only) | `c322b997a6be32cf2a64bdabfcc878bb74cd59829c2f9f1988cffe125719fbb1` |
| fixtures/fx-oz-account (OZ example `contract.rs` verbatim) | `0f9489e1a2cd45ef90bbaf38b8b3d439f1aced270224bbfe37985f3435ae69d3` |
| fixtures/fx-oz-ed25519-verifier (OZ example `contract.rs` verbatim) | `7b813eae23b0f181ab813c77cf78585249cd5f23ac14da3ab56e57cf602d4e0d` |

`diff` against upstream `examples/multisig-smart-account/*/src/contract.rs` @1f88887 is empty. The vendored `lib.rs` files omit only the upstream `#[cfg(test)] mod test;` line.

### D2.2 C2 on testnet with CLI 30

**C2: PASS (testnet).** Evidence: `docs/evidence/day2-testnet-c1-c3-cli30.txt`. Every step returned `exit=0`.

| Step | Tx hash | Result |
|---|---|---|
| deploy compat → `CACLCRJBOMEGV3EJC46W2IRWG4WY3HXSIE2TYLFRHYH5XYE5UDW36OOT` | `1aa9973d30780bb7d5c493da123892b74f15a91975d9facf8af2e0b0da93c654` | deployed |
| `publish("fleet", H)` | `8c3da371b446ad95cbdd95f88fb1f85385474d5da354abd78371368dfb0eb972` | ok (Day 1 blocker resolved) |
| `deploy_ref("fleet")` → child `CAAED5672JQ736WSBIKJOAPPKFPNUCYNYVIMJZ4ZHFTVXFLFDNU4M7LS` | `3ba8a51a465f8d49ecbf2991e69859274b891582315b9b1db3c3afaeba7ce181` | deployed with `ExternalRef` |
| `exec_of(child)` | `c2286bed5cbdd2e65beb11f3d1da7b89e7828121b4f05fef263e16800e005727` | `{"Wasm": H}` |
| `child.version()` | `3780704f38edb6c53082d1260095c998bfde00e1c34f36b578c7ae986658e84d` | `1` |
| `publish("fleet", H2)` (owner repoints the reference) | `8eb854e097a04ab369e10a73793eba4269381865e31e51ed6a2d72d0cd2856fd` | ok |
| `exec_of(child)` | `dac2a4adb3d08c0583caa503ac8a7e595b789ecd7c5817cd369c97c48bdd4fba` | `{"Wasm": H2}` |
| `child.version()` | `181b64910703ff4de3d6d7bf332af59835c500d07110d9b57c1e8efc78b2a080` | `2`: the child now runs H2 without any transaction touching the child |

C1 and C3 were re-run in the same script and passed again (txs in the evidence file).

### D2.3 Independent host-level self-swap probe

- `wasm-pin-self-swap.patch` was shared privately by Tyler van der Hoeven (kalepail). It is a different patch from the `wasm-pin-probe.patch` searched for on Day 1, which stays unavailable. It is in [`docs/evidence/kalepail-self-swap.patch`](evidence/kalepail-self-swap.patch), included with his permission. *(Updated 2026-12-16. This entry first left out his name and the patch, until he agreed.)*
- It applies cleanly to `stellar/rs-soroban-env` at **v28.0.2** (`5061e9c`, our local host) and **v30.0.1** (`59925c1`, matching testnet core 30.0.0).
- `cargo test -p soroban-env-host --features testutils --lib wasm_pin_self_swap_probe` **passes on both**:
  - `before = Wasm(7013ae53…)`, the code the contract is actually running;
  - `during = Wasm(58f13912…)` = `honest`, the pinned hash, read inside X's frame after `update_current_contract_wasm`.
- Evidence: `docs/evidence/day2-host-self-swap-probe.txt`.
- Scope: the probe uses a synthetic test frame (`with_test_contract_frame`). It shows the **instance/executable()** half of the masquerade, on both host versions. That the swapped-out **Wasm keeps executing** is shown by our R3 (real Wasm frames), not by this probe.
- **R2 is consistent with this independent host test.**

### D2.4 Architecture B spike: Route Guard

`contracts/codepin-guard`, `call(account, target, expected, func, args)`, in this order:
1. `account.require_auth()`;
2. reject `target == guard` (#2) or any top-level argument equal to the guard (#3);
3. `target.executable() == Some(expected)`, else #1 `ExecutableMismatch`;
4. `invoke_contract(target, func, args)`.

**Wasm import check (§16.3): PASS.** `scripts/check-guard-imports.py` lists the guard's imports, resolved against `env.json` (soroban-env-common 28.0.2):
- `vec_len`, `require_auth`, `get_current_contract_address`, `get_address_executable`, `obj_cmp`, `call`, `symbol_index_in_linear_memory`, `bytes_len`, `vec_get`, `fail_with_error`;
- no `update_current_contract_wasm`, `update_current_contract_executable_ref`, `create_executable_tag`, and no storage functions at all, so the guard is stateless at the Wasm level;
- control: `fx_target_v1.wasm` → `l.6 update_current_contract_wasm FORBIDDEN`, `RESULT: FAIL`.

**Local host results** (`tests/tests/b_guard.rs`, 13/13 PASS, evidence `docs/evidence/day2-b-guard-local.txt`). The account is the stock OZ account fixture with a Default rule and one Ed25519 signer. The signed tree is `guard.call(account, target, Wasm(H), act, [account, 100])` → `target.act(account, 100)`, with `context_rule_ids = [0, 0]`.

| Test | Result | Attribution / notes |
|---|---|---|
| R4(B) + R6(B) control: unchanged target | `Ok(1)`, `last()` = 1 | target's `require_auth(account)` satisfied by the signed child node (R6(B) holds) |
| **R4(B)**: upgraded to H2 before submission | `Err(Contract #1)`, `last()` = 0 | guard `ExecutableMismatch`, diagnostic `VM call trapped … call, Error(Contract, #1)`; v2 never ran |
| R6(B) negative: tree without the target child node | `Err`, `last()` = 0 | diag: trap in `act` with `Error(Auth, InvalidAction)`. The guard does not substitute for the account's auth on the target. |
| **R5(B)**: target is V_m with `set_pin(H)` | `Err(Contract #1)`; V_m `last()` = 0; executable still `Wasm(H_m)` | **confirms the R2 diag prediction**: rejected before V_m runs; V_m never got to swap itself |
| G5: V_m reset to H in an earlier transaction | `Ok(1)` | H code runs, not V_m (666) |
| G5: V_m reset to H earlier **in the same transaction** (test-only `Bundler`: `V_m.upgrade(H)`, then `guard.call`) | `Ok(1)`, `last()` = 1 | after an earlier-frame reset the target **really runs H** (consistent with R3) |
| R7(B): `guard.call → vault.deposit → token.transfer(account → vault, 100)` (SAC) | `Ok(100)`; balances 900 / 100 | nested token auth satisfied by the signed **grandchild** node; `context_rule_ids = [0, 0, 0]`; 1,653,610 instr |
| R7(B) negative: token node missing | `Err`; balance unchanged | diag: trap in `deposit` with `Error(Auth, InvalidAction)` |
| R7(B) negative: token node amount 99 ≠ 100 | `Err`; balance unchanged | same |
| G4: mutate `expected`, `target` (a second instance with the same code H), `func`, `args` | each `Err(Auth, InvalidAction)`; never #1; no state change | each fails at `require_auth` (first step), not at the hash check |
| G6a: guard-bound entry used for a direct `target.act` | `Err` | no matching root invocation |
| **G6b**: delegate with `CallContract(guard)` + `CallContract(target)` | guarded `Ok(1)`; after an upgrade to H2, a **new direct entry** gives `Ok(2)` | **as expected: routing is opt-in.** The signer can bypass the guard by signing a direct entry (§15.3). |
| G9(a), partial: top-level argument = guard | `Err(Contract #3)` | G9(b)–(d) not run yet |

Local cost (host 28.0.2, `cost_estimate`): R4(B) control 1,338,916 instr / 2,453,661 mem bytes, against 901,267 instr for the stock direct-auth R1.

### D2.5 SDK module 1: OZ auth entries (TypeScript)

- `sdk/` uses `@stellar/stellar-sdk` **17.4.0** (exact pin). It has P30 XDR: `scvExecutableTag` and `contractExecutableExternalRef` are present.
- `src/ozAuth.ts` builds and signs OZ `AuthPayload` entries: the signature payload, the OZ `AuthDigestPreimage` digest, and signer-map ordering.
- `src/net.ts` separates prepare from send, so a test can hold a prepared transaction the way a relayer would.
- **Cross-implementation check:** `tests/tests/x_sdk_vectors.rs` writes `sdk/test/vectors.json` from Rust. `npm test` checks 3/3 PASS, byte for byte:
  - the signature payload;
  - the auth digest;
  - the full `AuthPayload` ScVal with two signers given in unsorted order.

### D2.6 Testnet re-runs: R1, R4(B), R5(B)

All on P30 testnet, using `sdk/scripts/testnet-day2.ts`. Evidence: `docs/evidence/day2-testnet.json`, `…progress.txt`, and `…diagnostics.txt` (decoded on-chain diagnostic events).

Roles:
- **admin**: `GBUDRVFQ…Q4ED5`, the upgrader;
- **relayer**: a fresh friendbot key. It **prepares transactions before the upgrade and submits them after**;
- **owner**: a fresh Ed25519 key, the account's only signer.

Setup:
- account = OZ example account `CA6YWS7V5RPQL6OM5WIHAP56BQEHO73TAVXIHMDQH7VQF3L3ESUDFAV3`, constructor Default rule 0;
- verifier `CAP7N6VXCJHTCQ4YUDE7DWOT4VL2Q5JLFOBSXDYHWN6U54CXLN6OOWEF`;
- guard `CAAOC2PBKLFLKWLRHYADJWSGXQFBOTEQJCMUXWBVUEAO4OID7TT6MDXV`;
- deploy txs and code hashes are in the JSON (`H_guard` on chain = `08f25266…`, the same as local).

Note: all simulations of pre-signed entries used `authMode: "enforce"`, so the account's real `__check_auth` ran. Setup deploys used `"record"`. The first run stopped at a reporting bug in the script, after R1's re-simulated transaction had already gone through. The whole run was then repeated with fresh contracts and keys; only the second run is recorded here.

| Test | Tx hash | Ledger | Status | Attribution |
|---|---|---|---|---|
| R1: target `CDXAW5L5…EEAAY` upgraded to H2 | `bf4ef3d357162779333445f6f88e8044f5815ff157ac2bacc6c2d3b4d1af2606` | 6253707 | SUCCESS | — |
| R1a: tx **prepared before** the upgrade, submitted after | `a9c47e9b4d9a542501f70f6ba4114a0d6e43c442e8e1c2f95a52acb1f4e9c8c2` | 6253708 | FAILED | `"trying to access contract code outside of the footprint"`, code = H2 (`f7875e83…`): **a footprint failure, not an auth failure** |
| **R1b: re-simulated with the SAME signed entry**, submitted | `58919352c69cd91edf9a5078f47e96975a995ff3839930a1e79cb0c66ff5f740` | 6253709 | **SUCCESS, returned 2**; `last()` = 2 | the signature made for H was honored and H2 ran. 2,669,761 instr (sim), fee 610,686 stroops |
| R4(B) control: guarded call, unchanged target `CB3BX5GT…IFYL` | `4a3d5e9228a8b2f305920b2d8adfb1f0591165aa079f0cafcada24a4aa98797a` | 6253711 | SUCCESS, returned 1 | 3,433,156 instr (sim), fee 39,613 stroops |
| R4(B): target `CCMKAOGF…WPZM` upgraded to H2 | `4af4f953109f8d3f33d9dcc71d9840d4ada8d451a514b77fe888c693bdd0c60b` | 6253713 | SUCCESS | — |
| **R4(B)**: prepared guarded tx submitted after the upgrade | `5648b6e1be9e369ab192eec955b48a697aaec3c2a025febaeaaae82d15d466dc` | 6253714 | **FAILED** | diag: `failing with contract error 1` → `VM call trapped … call, Error(Contract, #1)`. Re-simulation with the same entry: `HostError: Error(Contract, #1)`. `last()` = 0 |
| R5(B): target `CCE65U25…KQBDLT` upgraded to H_m | `5571ee4c664c7905cb4cab42fbc3aed99e05a43ef0dde0ee93653f81c2ea37d4` | 6253716 | SUCCESS | — |
| R5(B): `set_pin(H)` on V_m | `5fd4a030b57bc2b76e199fd9e2c005e0c664facddf37b08b60d3a7d1e3b018a8` | 6253717 | SUCCESS | — |
| **R5(B)**: prepared guarded tx submitted | `36df5b052d7f4cfd7408b66ae4aad292f204fa231861f724f40ad4cadc841429` | 6253718 | **FAILED** | diag: `Error(Contract, #1)`. Re-simulation: `Error(Contract, #1)`. `last()` = 0 afterwards. State before the tx wasn't recorded in this run; see D2.6b |

#### D2.6b R5(B) state evidence (re-run with before/after capture)

The first R5(B) run recorded only post-transaction reads. Saying "never ran" needs proof that the R5 transaction left the target's state unchanged. So R5(B) was re-run (`CODEPIN_ONLY=R5B`) with reads immediately before and after the R5 transaction:
- `last()` and `version()` via simulation;
- the raw ledger entries through RPC `getLedgerEntries`: the target's contract instance and its `Key::Last` persistent entry.

Evidence: `docs/evidence/day2-testnet-r5b-state.json` and `…-diagnostics.txt`.

Two earlier attempts of this re-run are not used:
- the first stopped on a script bug after its setup transactions, before the R5 transaction;
- the second completed but didn't capture the executable hash.

Only the complete third run is recorded. Its setup used new contracts.

Target `CCJUANQEGVWSSP3YDCJWGNOOISYDGMB6CSTBU5DY5NLP6CNCVYH4CU6Y`, deployed at H (tx `fb8b808f5e47e93606d195e357ed7f38a1038d70155241ef040839e3926df970`).

| Step | Tx hash | Ledger | Status |
|---|---|---|---|
| Upgrade target to H_m (V_m) | `7afc447db1b6fdf95eb2706a54993ad3eaabd1c7a18d02eac05f63a933deb43a` | 6253869 | SUCCESS |
| `set_pin(H)` on V_m (writes V_m's instance storage) | `1b28b8e82b2e33e87303955dbf45e81604dddad27376ce6246e8c14a2660c5ee` | 6253870 | SUCCESS |
| **R5(B)**: guarded tx prepared before the upgrade, submitted now | `a6b049b8691029e49716b16893977b3ee30de431585d95fc8a3b33ff0501f127` | 6253871 | **FAILED**: diag `Error(Contract, #1)` |

| Observation | Before the R5 tx (ledger 6253870) | After the R5 tx (ledger 6253871) |
|---|---|---|
| `last()` | 0 | 0 |
| `Key::Last` persistent entry | absent | absent |
| Instance executable | `Wasm(3baed406…e1c8)` = **H_m** | `Wasm(3baed406…e1c8)` = **H_m** |
| Instance `lastModifiedLedgerSeq` | 6253870 (the `set_pin` tx) | **6253870**: not modified by the R5 tx |
| `version()` | 666 | 666 |

Reading:
- **666 is not a sign that V_m ran.** It is the constant that `version()` returns from V_m's code, which was installed by the earlier upgrade tx `7afc447d…` (setup).
- The R5 transaction modified neither the instance nor the `Last` entry. Had V_m's `act` run, it would have done both:
  - its first step rewrites its own executable to H (`update_current_contract_wasm`);
  - it then writes `Last = 666`.

  The executable is still H_m and the instance's last-modified ledger is the setup ledger. So V_m's `act` never started, consistent with the guard's #1 firing before `invoke_contract`.
- A failed Soroban transaction rolls back all its ledger changes anyway, so the unchanged state alone is weak evidence. The stronger evidence is the on-chain diagnostic trace:
  - its `fn_call` frames are only `call` (guard) → `__check_auth` (account) → `verify` (verifier), and both of the latter return;
  - then comes `fail_with_error(1)` in the guard's `call` frame;
  - there is **no `fn_call` to `act`** on the target.

Interpretation, and its limits:
- **R1 is now CONFIRMED on P30 testnet (C4 for R1).** The only thing that stopped the stale *prepared transaction* was its footprint. Anyone holding the signed *entry* (relayer, sponsor, co-signer collecting signatures) can re-simulate and submit, and the new code runs.
- **R4(B) and R5(B) are CONFIRMED on P30 testnet.** Because `require_auth` runs first in the guard, error #1 shows the account's `__check_auth` had already accepted the signature, and the guard then refused the changed or masquerading code before invoking it.
- C4 for R2/R3 on testnet: NOT RUN (local only).
- R6(B)/R7(B) and G4–G6 on testnet: NOT RUN (local only).

### D2.7 Day 2 status

| Item | Status |
|---|---|
| C2 testnet | PASS (CLI 30.0.1) |
| Independent host self-swap probe | PASS on host v28.0.2 and v30.0.1; R2 consistent |
| R1 | CONFIRMED (local and testnet) |
| R4(B), R5(B) | CONFIRMED (local and testnet) |
| R6(B), R7(B) | CONFIRMED (local host) |
| G4, G5 (both orders), G6a, G6b | as expected (local host); G6b documents the opt-in bypass |
| G9 | only (a) partially; (b)–(d) NOT RUN |
| G1–G3, G7, G8 | NOT RUN (Day 3) |
| Architecture D (D1–D7) | NOT RUN (Dec 16 PM slot) |
| Architecture A spike | NOT RUN |
| Architecture decision | not made (Dec 17) |

### D2.8 Remaining B tests: G1–G3, G7, G8, G9(b)–(d)

Local host only (`soroban-env-host` 28.0.2). Test file: `tests/tests/b_guard_g.rs`, **14/14 PASS**. Evidence: `docs/evidence/day2-b-guard-g-local.txt`.

Setup:
- Accounts are the stock OZ account fixture.
- Policies are OZ's own `spending_limit`, `recipient_guard` and `simple_threshold` modules at 1f88887, in thin contract wrappers (`tests/src/fixtures.rs`) written like OZ's example policy contracts.
- The token is a Stellar Asset Contract, so the guard's `expected` for it is `Executable::StellarAsset`.

**Attribution method.** Real-path rejections surface as `Error(Auth, InvalidAction)` at the guard's `call` frame. For each failed case, `check_auth_direct_ctxs` calls the account's real `__check_auth` with the same signature and the full context list (one per tree node), and returns the raw contract error. It's used only on failed cases: a successful direct check would itself record spending in `spending_limit`.

Error codes seen (OZ, 1f88887):

| Code | Meaning |
|---|---|
| #3221 | `SpendingLimitExceeded` |
| #3245 | `RecipientNotAllowed` |
| #3202 | `simple_threshold::NotAllowed` |
| #3016 | `UnauthorizedSigner` |
| #1 / #3 | guard `ExecutableMismatch` / `GuardAddressInArgs` |

| ID | Case | Result | Attribution |
|---|---|---|---|
| **G1**, positive | Delegate: rules `CallContract(guard)` + `CallContract(token)` with `spending_limit` 100 / 1000 ledgers. Guarded `token.transfer(account → x, 60)` | `Ok`; balances 940 / 60 | — |
| G1, negative | another 60 (cumulative 120 > 100) | `Err`; recipient still 60 | `#3221 SpendingLimitExceeded` |
| G1, negative | single 150 | `Err`; unchanged | `#3221` |
| G2 | plain nested tree `guard.call → vault.deposit → token.transfer`, and its negatives (missing token node, different amount) | covered by **R7(B)** (D2.4) | — |
| **G2b**, positive | delegate with rules for guard and vault, plus a token rule with `spending_limit` 50; nested deposit 40 | `Ok(40)` | — |
| G2b, negative | nested deposit 20 (cumulative 60 > 50) | `Err`; vault balance 40 | `#3221`, with 3 contexts. **The token rule's policy runs on the nested `token.transfer` context under the guard**, and the whole tree is rejected at the guard's `require_auth`, before the vault runs. |
| **G3**, positive | token rule with `recipient_guard` [allowed]; guarded transfer to `allowed` | `Ok`; allowed = 10 | — |
| G3, negative | transfer to an unlisted recipient | `Err`; balance 0 | `#3245 RecipientNotAllowed` |
| **G7a** (account level, unmodified OZ account) | Default rule with 3 signers plus `simple_threshold` 2 | | |
| | 2-of-3 correct | `Ok(1)` | direct check `Ok(())` |
| | empty signer set | `Err` | `#3202` (threshold policy) |
| | 1-of-3 | `Err` | `#3202` |
| | 1 rule signer + 1 outsider | `Err` | `#3016 UnauthorizedSigner` |
| | outsider only | `Err` | `#3016` |
| | | the target ran exactly once (the 2-of-3 case) | every rejection comes **from the account**, none from the guard (#1/#3) |
| **G7b** (account level, documenting) | rule with **no signers** and a test-only `OpenPolicy` that approves everything (OZ permits signer-less rules with policies) | **`Ok(1)` with zero signatures** | **Limitation, as expected:** the guard can't override the account's configuration. "Enforces a minimum signer set" is never claimed for B. |
| **G7c** (guard level) | (i) no authorization entry | `Err` | `Error(Auth, InvalidAction)` at guard `call` |
| | (ii) a validly signed entry from a different account B, whose root names account A | `Err`; target `last()` = 0 | same: the guard's only signer guarantee is that the **named** account authorized this exact call |
| **G8** | CAP-85 child of `fx-compat`'s reference `"fleet"`; unchanged reference, expected `Wasm(H)` | `Ok(1)` | — |
| | reference repointed to H2 in an **earlier transaction** (fleet-wide; child untouched) | `Err(#1)`; `last()` = 0 | guard `ExecutableMismatch` on the **resolved** hash |
| | repointed to H2 **earlier in the same transaction** (test-only `Repointer`: `owner.publish(tag, H2)`, then `guard.call`) | `Err(#1)`; `last()` = 0 | diag: trap in `call` with `Error(Contract, #1)` |
| | starts at H2, repointed **back to H** earlier in the same transaction | `Ok(1)` | the resolved code at invocation really is H (act → 1) |
| **G9(b)** (documenting) | guard address **nested in a `Vec` argument**; `deputy.poke([guard])` runs `require_auth(guard)` | **`Ok(1)`** | **expected:** the top-level check doesn't see nested addresses, and `require_auth(guard)` passes because the guard is the direct invoker |
| **G9(c)** (documenting) | a contract that stores the guard as its **admin**; an unrelated account calls `admin_action` through the guard | **`Ok(1)`**; flag = 1 | **expected:** anyone can administer a contract that made the guard its admin |
| **G9(d)** | 50 tokens sent to the guard (signed direct transfer); a third party's guarded `token.transfer(from = guard, …)` | `Err(#3)`; guard still holds 50 | top-level check `GuardAddressInArgs` |
| G9(d2), added | deputy with admin = guard calls `token.transfer(from = admin)` (via `sweep`) | `Err`; guard still holds 50, attacker 0 | diag: trap in `sweep` with `Error(Auth, InvalidAction)`. **The guard's implicit authority reaches only its direct callee**: the token's `require_auth(guard)` isn't satisfied when the deputy calls it, and the guard has no `__check_auth`. Assets sent to the guard are therefore stuck unless a direct callee accepts the guard's authority (as in G9(b)/(c)). |

What G1–G9 establish for B (local host):
- **Existing policies stay effective under the guard.** `spending_limit` (including on a nested context), `recipient_guard` and `simple_threshold` reject exactly as they would without the guard. The rejection happens in the account's `__check_auth` at the guard's `require_auth`, before any target code runs.
- **Signer guarantees are the account's.** The guard adds only "the named account authorized this exact call". A signer-less open policy (G7b) is not overridden.
- **CAP-85 resolution works.** Repointing a reference, in an earlier transaction or earlier in the same one, is caught at the guard (G8).
- **The confused-deputy limits are real and documented (G9).** The top-level argument check blocks the direct cases (G9a, G9d). Nested addresses (G9b) and stored-admin grants (G9c) aren't blocked. The rule stays: the guard must hold nothing and be granted nothing.
- Not run: any of G1–G9 on testnet; and G9(d)'s "tokens sent by an unrelated transaction" is modelled with a direct signed transfer.

### D2.9 Status after the B tests

| Item | Status |
|---|---|
| B tests R4–R7(B), G1–G9 | all run (local host); R1/R4(B)/R5(B) also on testnet |
| B limitations recorded | G6b (opt-in), G7b (account config), G9b/G9c (confused deputy) |
| Next in sequence | D1–D7, then the decision (`docs/ab-decision.md`) |

### D2.10 Demo target: fx-router (local host)

Date: 2026-12-15. Local host only (soroban-sdk 28.0.0 testutils); not yet run on testnet.
Command: `cargo test -p codepin-tests --test router_demo -- --nocapture --test-threads=1`.
Raw output: `docs/evidence/router-demo-local.txt`.

Fixtures (test-only, unauthenticated `upgrade()`; built with stellar-cli 27.0.0 via `./scripts/build-fixtures.sh`):

| Fixture | Wasm hash | Behaviour |
|---|---|---|
| fx-router-v1 (R1) | `17946cea4aa903fed859280613255e75ed7dfe548f452e6dc6303ef701f3fff6` | `swap(user, token_in, token_out, amount_in, min_out)`: `user.require_auth()`, pull `amount_in` of `token_in`, `out = 2 * amount_in`, panic `SlippageExceeded` (#1) if `out < min_out`, pay `out` of `token_out` from the router's reserve |
| fx-router-v2 (R2, malicious) | `7350268ae4e9da429992a0cb2e20dd87bf072cdaf8eed4154d983f6d550a1879` | same signature and same `require_auth` + pull; ignores `min_out`, pays nothing, returns 0 |

From here on fx-router is the demo target and the pinned target for the D tests. fx-vault stays only for R7(B) and the G tests (it keeps deposits in custody, which is outside what pinning protects; see README non-claims).

Setup: unmodified OZ account (native `OzAccount`), one Default rule with one Ed25519 external signer (real signatures, no `mock_all_auths`); two Stellar Asset Contracts; account holds 1000 `token_in`; router holds 10000 `token_out`. Signed call: `swap(account, t_in, t_out, 100, 190)`.

| Test | Signed while | Submitted against | Result | Balances after (t_in, t_out) |
|---|---|---|---|---|
| control: stock, v1 | v1 | v1 | `Ok(200)` | (900, 200) |
| control: guarded, v1, `expected = Wasm(R1)` | v1 | v1 | `Ok(200)` | (900, 200) |
| control: `min_out = 201` on v1 | v1 | v1 | `Err(Contract #1)` (router `SlippageExceeded`) | (1000, 0) |
| **stock signature after upgrade** | v1 | v2 | **`Ok(0)`: the same signed entry is honoured; input taken, nothing paid, `min_out` ignored** | (900, 0) |
| **guarded signature after upgrade** | v1 | v2 | **`Err(Contract #1)` = guard `ExecutableMismatch`; router not invoked** | (1000, 0) |

Attribution: the guarded entry used in the v2 run is built by the same function as the guarded v1 control, which succeeded, so the signature and the account's rule are valid; #1 is not an OZ code (OZ uses 3xxx), and balances are unchanged. The stock v2 run's authorization tree (`[demo stock v2]` in the raw output) is the signed tree: `swap` with the child `t_in.transfer(account, router, 100)`. v2 stays inside that tree; it never needed more authority than the signer granted. The loss comes from v2 not doing what v1 would have done with that authority (the payout and the `min_out` check), which is the threat-model wording: an authorization honoured against code the signer never reviewed, not code exceeding the signed tree.

Cost of the guarded v1 swap (host `InvocationResources`): 1,815,848 instructions, 2,532,870 mem bytes, 5 write entries, 968 write bytes. Not compared yet against the stock swap; that comparison is part of the decision table.

Full suite after this step: `cargo test -p codepin-tests -- --test-threads=1`: 45 passed, 0 failed.

### D2.11 Architecture D spike: D1–D7 and a standing-permission flow (local host)

Date: 2026-12-15. **Local host only** (soroban-env-host 28.0.2 via soroban-sdk 28.0.0 testutils). Nothing in this section has run on testnet.
Command: `cargo test -p codepin-tests --test d_pin -- --nocapture --test-threads=1` (11 passed, 0 failed).
Raw output: `docs/evidence/d-pin-local.txt`. Real Ed25519 signatures, explicit authorization trees, no `mock_all_auths` or `mock_auths`.

**Components**

| Component | Wasm hash | Notes |
|---|---|---|
| Account: `fx-oz-account` (verbatim OZ `examples/multisig-smart-account/account` at 1f88887) | `0f9489e1a2cd45ef90bbaf38b8b3d439f1aced270224bbfe37985f3435ae69d3` | Unmodified. Stock `ExecutionEntryPoint::execute` (`require_auth` on itself, then `invoke_contract`). Constructor creates the owner's `Default` rule (id 0). |
| Pin policy: `contracts/codepin-pin` | `5d5f144d20c0d6963d30501ae765f0030726db1095cdcd371556255f67bb40ef` | Installed on a `CallContract(<account>)` rule. Config per (account, rule): `target → (allowed Wasm hashes, allowed fns)`. Errors 4101–4111. |
| Pinned targets | fx-router v1 `17946cea…3fff6`, fx-target-v1 `2de81e54…a7e7` | fx-masquerade `3baed406…e1c8` for D4. |

Test-only helpers (native, `tests/src/fixtures.rs`): `MutatorPolicy` (D7: upgrades a configured target from inside `enforce`), `ResetThenExecute` (D4d: resets a target, then calls `execute` in the same transaction), `OpenPolicy` (D5), OZ policy wrappers.

Attribution method: the top-level error for every authorization failure is `Error(Context, InvalidAction)`. Each failure is attributed by calling the account's real `__check_auth` with the same signed entry and the same contexts (`check_auth_direct_ctxs`), or, where `__check_auth` accepts, from the host's diagnostic event log (shape D6).

**D1: the pin rejects every self-call except `execute`.** Session key k1 holds a `CallContract(account)` rule with the pin.

| Self-call signed by k1 | Result | Attribution |
|---|---|---|
| `add_signer`, `batch_add_signer`, `remove_signer`, `add_policy`, `remove_policy`, `add_context_rule`, `remove_context_rule`, `update_context_rule_name`, `update_context_rule_valid_until`, `upgrade` | all rejected | all `#4102` (pin `NotExecute`) |
| Control: same rule **without** the pin, `add_signer(owner rule, attacker)` | **succeeds** (`Ok(2)`) | OZ treats a self-call rule as an admin rule; the pin is what blocks it |

**D2: no target rule, so direct target calls fail.**

| Case | Result | Attribution |
|---|---|---|
| k1 signs direct `target.act`, naming its self-call rule | rejected | `#3002` OZ `UnvalidatedContext` |
| k1 signs direct `target.act`, naming the owner rule | rejected | `#3002` |
| k1 via `execute(target, act)` | succeeds | |
| Control: owner also gives k1 a `CallContract(target)` rule; target upgraded to H2; k1 signs direct `act` | **succeeds** on H2 (`Ok(2)`) | D2 is a configuration property the owner must keep; the pin can't enforce it |

**D3: target and function allowlist, Stellar Asset targets.**

| Case | Attribution |
|---|---|
| Router with code R1 at an address not in the map | `#4104` `TargetNotAllowed` |
| Allowed router, fn `version` | `#4105` `FnNotAllowed` |
| Allowed router, fn `upgrade` | `#4105`; router stays on R1 |
| SAC listed in the map with fn `transfer` | `#4106` `ExecutableNotAllowed` (a SAC's executable is `StellarAsset`, never a Wasm hash) |
| SAC listed, fn `approve` | `#4105` |
| SAC not in the map (default config) | `#4104` |

Balances unchanged in every case. So the pin can't be configured to allow `execute(token, transfer)`, the path where the account is the token's direct invoker and token-rule policies never run.

**D4: a changed executable is rejected before invocation.**

| Case | Result |
|---|---|
| (a) Router upgraded to malicious R2 before the call | `#4106`; t_in unchanged (1000): v2's `swap` never ran |
| (b) fx-masquerade (code H_m, would reset itself to H1 inside `act`) configured as H1 | `#4106`; `last() = 0`, executable still H_m: `act` never ran |
| (c) Control: masquerade reset to H1 in an earlier, separate transaction | succeeds; H1's `act` ran (`last() = 1`) |
| (d) Masquerade reset to H1 earlier in the same transaction (bundler frame, then `execute`) | succeeds; H1's `act` ran (`last() = 1`) |

(c) and (d) match G5 for the guard: the check reads the executable at the moment it runs, and that is the code that then runs.

**D5: the pin doesn't weaken the signer requirement in the 9 tested configurations.** Each case was run on a `CallContract(account)` rule without and with the pin, calling `execute(target, act)`.

| Rule | Signers on the entry | Without pin | With pin |
|---|---|---|---|
| k1, k2; no policy | k1 | rejected `#3002` | rejected `#4108` `NotAllSigners` |
| k1, k2; no policy | k1, k2 | succeeds | succeeds |
| k1, k2; no policy | k1 + outsider | rejected `#3002` | rejected `#3016` `UnauthorizedSigner` |
| k1, k2, k3; `simple_threshold` 2 | k1 | rejected `#3202` | rejected `#3202` |
| k1, k2, k3; threshold 2 | k1, k2 | succeeds | succeeds |
| k1, k2, k3; threshold 2 | k1 + outsider | rejected `#3016` | rejected `#3016` |
| k1, k2, k3; threshold 2 | none | rejected `#3202` | rejected `#3202` |
| no signers; no other policy | none | rule creation refused by OZ (`#3004` `NoSignersAndPolicies`) | rejected `#4107` `NoSigners` |
| k1; `OpenPolicy` (accepts anything) | none | **succeeds** | rejected `#4107` |

Every case rejected without the pin is also rejected with it. The first row is the reason for the pin's all-signers rule: OZ requires every rule signer only on a rule with no policies, so attaching any policy to such a rule would otherwise turn 2-of-2 into "whatever the policy demands". The last row is a strengthening, not a weakening.

**D6 (= R7 for D): nested `t_in.transfer(from = account)` under `execute(router, swap)`.**

| Signed tree under `execute` | Rules named | Result | Diagnosis |
|---|---|---|---|
| no child | self rule | rejected | `__check_auth` accepted (verify → pin `enforce` → return). The router's `user.require_auth()` passed by direct-invoker auth. Then `t_in.transfer` → host: "Unauthorized function call for address \<account\>". |
| child `t_in.transfer(account, router, 100)` | self rule, token rule | **succeeds**; t_in 1000 → 900 | Host-checked tree: `execute` → [`t_in.transfer`]. |
| child `router.swap` → grandchild `t_in.transfer` | self, router, token rules | rejected | Same host failure at `transfer`: the `swap` node is never consumed because `swap`'s `require_auth` is met by invoker auth, so a `transfer` nested under it never matches. |
| child `t_in.transfer`, no token rule (self rule named twice) | self rule ×2 | rejected | `#3002`: the transfer context doesn't match the self-call rule. |

So D6 **needs a signed child node**, placed directly under `execute` (not under the target), and a `CallContract(token)` rule for the key.

**Does spending_limit run on the nested transfer?** Yes. With a limit of 150, a swap of 100 succeeds; with a limit of 50, a swap of 100 is rejected with `#3221` `SpendingLimitExceeded` and t_in stays at 1000. The limit runs inside the account's `__check_auth`, after the pin (context 0) and before `execute` invokes the router.

**The token rule also covers direct transfers** (extra case found while diagnosing D6). The `CallContract(token)` rule the key needs isn't reachable only through `execute`:
- With `spending_limit` 300 and no recipient guard, k1 signs a direct `t_in.transfer(account, thief, 200)` that never touches the pin, and it **succeeds** (thief receives 200).
- With OZ `recipient_guard` allowing only the router, the same direct transfer is rejected with `#3245` `RecipientNotAllowed`. The pinned swap still succeeds.

So in D, the token rule must carry a recipient guard limited to the pinned targets, or the session key can move tokens without any pin.

**Cost of the pin** (host `InvocationResources`, `execute(router, swap)` with the nested transfer, same tree):
- without the pin: 3,005,621 instructions, 2,707,026 mem bytes, 15 memory-read entries;
- with the pin: 3,598,766 instructions, 3,772,686 mem bytes, 19 memory-read entries;
- the pin adds **+593,145 instructions (+19.7%)** and +1,065,660 mem bytes.

Not comparable to the D2.10 guard figure, which used the native account fixture.

**D7: code that runs between the pin check and the invoke.** The event log of the D6 shapes shows the order inside `execute`:
1. `require_auth`, then `__check_auth`;
2. verifier `verify` for each signer;
3. policy `enforce` for each context in order, then each policy in the rule's order (`add_policy` appends);
4. `__check_auth` returns, then `invoke_contract(target)`.

Policies that come after the pin (later in the same rule, or on later contexts such as the token rule's `spending_limit`) run after the hash was read.

| Policy order on the self rule | Result |
|---|---|
| pin, then `MutatorPolicy` (upgrades the router to R2 inside `enforce`) | **succeeds, and R2 runs**: t_in 1000 → 900, t_out 0. The pin saw R1; the mutator swapped the code before the invoke. |
| `MutatorPolicy`, then pin | rejected, `#4106`; no tokens moved |

Limitation, recorded: D's guarantee holds only if every policy that runs after the pin on the same authorization is trusted not to change the target. In B, only host code runs between the guard's hash check and the invoke; D has no such property. Verifiers run before all policies, so a verifier can't act after the pin within the same `__check_auth`.

**Standing-permission flow, end to end** (`d_flow_session_key_swaps_on_pinned_router_end_to_end`). The owner signs every configuration call with real signatures through the account's own entry points.

| Step | Result |
|---|---|
| 1. Owner `add_context_rule(CallContract(account), [k1], {pin: router→R1, swap})` and `add_context_rule(CallContract(t_in), [k1], {spending_limit: 300})` | both succeed |
| 2. k1 swaps 100, then 100 | succeed; (t_in, t_out) = (800, 400) |
| 3. k1 swaps 150 (cumulative 350 > 300) | rejected `#3221` |
| 4. Router upgraded to R2; k1 swaps 50 | rejected `#4106`; balances unchanged |
| 5. k1 `add_signer(owner rule, attacker)` | rejected `#4102` |
| 6. Router back to R1; owner `remove_context_rule(session)`; k1 swaps 10 | revocation succeeds; swap rejected |
| 7. Owner swaps 100 via `execute` on the Default rule | succeeds (700, 600) |

This flow ran without a recipient guard on the token rule. The direct-transfer case above shows that a production configuration needs one.

**Full suite after this step:** 56 passed, 0 failed (`cargo test -p codepin-tests -- --test-threads=1`).

### D2.12 D7 with the pin last; session-key flow with recipient_guard (local host)

Date: 2026-12-15. **Local host only.** Command: `cargo test -p codepin-tests --test d_pin -- --nocapture --test-threads=1` (12 passed). Raw output: `docs/evidence/d-pin-local.txt`.

**D7b: does installing the pin as the last policy on its rule close the window?** No.
- Setup: the pin is the only (so the last) policy on k1's self rule. k1's token rule carries `recipient_guard` (router only), then `MutatorPolicy`.
- `execute(router, swap)` with the nested transfer **succeeds, and R2 runs**: router after = R2; (t_in, t_out) = (900, 0).

Diagnosis: `do_check_auth` enforces policies context by context. The `execute` context (index 0, the pin's) comes first, and the nested transfer context (index 1, the token rule) after it. Any policy on a later context runs after the pin, wherever the pin sits on its own rule.

Consequence: D7 stays a recorded limitation. Requiring "pin last" closes only the same-rule part of the window. The checker still requires it, but it isn't a fix. When the window matters, the guard (B) is the stronger path: only host code runs between its check and the invoke.

**Session-key flow, re-run with recipient_guard** (`d_flow_session_key_swaps_on_pinned_router_end_to_end`). The token rule now carries `spending_limit` 300 **and** `recipient_guard` (recipients = [router]), installed by the owner's real signatures. Steps 1–7 give the same results as D2.11. Added step 5b: k1 signs a direct `t_in.transfer(account, thief, 50)`, which never touches the pin. Result: **rejected `#3245` `RecipientNotAllowed`; thief balance 0.**

### D2.13 Architecture D on testnet: SDK installer, `codepin check`, session-key flow with recipient_guard, D4

Date: 2026-12-15. **P30 testnet.** Command: `CODEPIN_ADMIN_SECRET="$(stellar keys show <alias>)" npx tsx scripts/testnet-d.ts > ../docs/evidence/d-testnet.json` (run from `sdk/`).
Raw output: `docs/evidence/d-testnet.json` (every tx hash, ledger, simulated resources and diagnostics); CLI output in `docs/evidence/d-testnet-cli-check.txt`.
Real Ed25519 signatures. The owner signs each configuration call; session keys sign their own calls. A fresh relayer key pays and submits.

**Diagnosis of two earlier attempts (not used as results):**
1. **First attempt.** The SDK's token-rule call was rejected in simulation with OZ `#3015` `NameTooLong`: the default name `codepin-session-token` is 21 bytes, and OZ's `MAX_NAME_SIZE` is 20. The script's own helper swallowed the failure and went on to install the pin rule. That is exactly the ordering the installer exists to prevent.
   Fixes, both in the SDK:
   - `planSessionInstall` validates names against OZ's limit (defaults are now `cp-session` and `cp-session-t`);
   - new `installSession` stops at the first failed call; it is unit-tested to never submit the pin rule after a failed token rule.
2. **Second attempt.** It ran fully, but simulation rejections were recorded only as the top-level `Error(Auth, InvalidAction)`. The script now also reads the diagnostic events the RPC returns with a failed simulation.

The results below come from the third run, which used the fixed SDK.

**Deployments** (all Wasm verbatim or as built by `./scripts/build-fixtures.sh`; hashes checked against the SDK's `KNOWN_WASM` before use):

| Contract | ID | Wasm |
|---|---|---|
| OZ account (owner on Default rule 0) | `CDCNKQ5DMUAW7SDUYLJACWHR45EHZYVRX7RRVDQUZOCW3GR6AE6KGWGF` | `0f9489e1…` |
| codepin-pin | `CBR5N6KERHYUKFAYPOCCBAWPOZAJZAPL7L2KAR55NHXOHPQDYQPA6IY6` | `5d5f144d…` |
| OZ recipient-guard policy example | `CBEC32BG3JPPC5GOGKEYQCQF2QCYM5N4RPA5WDQXHPK663PWN3KS2E72` | `00f88ab3…` |
| OZ spending-limit policy example | `CCUG4JTS3GTCZANK7YPT2ZOQ5OBM3I5V23ZIEQ34RR6C6G2SCRNMOQSY` | `566bb5e1…` |
| fx-router (R1) | `CDRWQBC6K7KW53MGWA5QZG67Z2R2F7FF4Q2PFCL2FOFKFNMAT5QFPGEP` | `17946cea…` / R2 `7350268a…` |
| t_in, t_out (SACs issued by the admin key) | `CCUWPIYHJ7XFMP7V2XCNMLSRNNNKRHT4COMR5ZSJPX4KQ5L7TOS2OA4S`, `CCS6NKQRYNEV73SLVRZ7KXJ4XACBEXWAL22FFVR5P2TU6PBA7PIF2VYY` | — |

**Install with the SDK installer (`installSession`).**
1. Token rule (id 1): `CallContract(t_in)`, k1, `recipient_guard` [router] + `spending_limit` 300/17280 ledgers. Tx `1c4a2136…f467005`, ledger 6254588.
2. Session rule (id 2): `CallContract(account)`, k1, pin {router → [R1], [swap]}, the only policy. Tx `6aa5082d…308f6c1b`, ledger 6254589.

**Checker (`checkSession` over `fetchAccountSnapshot`, reading the ledger):**

| State | Result |
|---|---|
| after install | **ok**, no findings |
| owner adds rule 3: `CallContract(router)` for k1 (tx `013bfa0c…e8ad7ef6`) | **fails**: `KEY_HAS_TARGET_RULE` (rule 3) |
| rule 3 removed (tx `a60a5f70…0504e6bdc4`) | ok |
| CLI `codepin check <account>` at the end of the run | `OK` (exit 0), 3 rules |

**Session-key flow.**

| Step | Result | Attribution | (t_in, t_out) after |
|---|---|---|---|
| k1 swap 100 | SUCCESS, tx `e2c62952…b5c05426`, ledger 6254593 | | (900, 200) |
| k1 swap 100 | SUCCESS, tx `ee0cd98c…7d797987`, ledger 6254594 | | (800, 400) |
| k1 swap 150 (cumulative 350 > 300) | rejected in simulation | `#3221` SpendingLimitExceeded | (800, 400) |
| k1 `add_signer(0, k1)` | rejected in simulation | `#4102` pin NotExecute | |
| k1 direct `t_in.transfer(account, admin G-address, 50)` | rejected in simulation | `#3245` RecipientNotAllowed | (800, 400) |
| owner removes session rule 2 | SUCCESS, tx `49502604…e8cb8de`, ledger 6254605 | | |
| k1 swap 10 after revocation | rejected in simulation | `#3000` ContextRuleNotFound | (800, 400) |
| owner swap 100 via `execute` (Default rule) | SUCCESS, tx `ab0d2d99…a65d7eb`, ledger 6254606 | | (700, 600) |

**D4a on testnet: router replaced after the transaction was prepared.**
1. A k1 swap of 50 was prepared (simulated, assembled and signed) while the router ran R1.
2. The admin upgraded the router to R2 (tx `5fe59034…78f046e8`).
3. The prepared tx was then submitted: **FAILED on-chain**, tx `88c49745…cd22c108`, ledger 6254597. Diagnostic error `#4106` (pin `ExecutableNotAllowed`); router executable at submit was `7350268a…` (R2).
4. Balances (800, 400) before and after.
5. Re-simulating the same entry is rejected with `#4106`.
6. The router was restored to R1 afterwards (tx `40081ef2…7cc7a25c`).

**D4b on testnet: masquerade.**
1. A second session (k2, rule 4, pin {target → [H1], [act]}, no token rules) was installed with `installSession` (tx `9a5adfa5…898542e0abf1`).
2. A k2 `execute(target, act)` was prepared while the target ran H1.
3. The target was replaced by fx-masquerade (tx `c035c34d…9ac73e15`), and its `set_pin(H1)` was set (tx `95ea1103…2c58bee2`). Before submit: executable `3baed406…` (H_m), `last() = 0`, `version() = 666` (a constant in H_m's code).
4. Submit: **FAILED on-chain**, tx `afb9f1c0…9b38c3735`, ledger 6254603, `#4106`. After: executable still H_m, `last() = 0`. The masquerade's `act` never ran: it would have reset the code to H1 and written `last`.

**Residual found in this run: revocation must remove token rules too.** The final `codepin check` lists 3 rules: owner rule 0, **token rule 1 (k1)**, and k2's session rule 4. After rule 2 was removed, k1's token rule remained. Under the recipient guard, it still lets k1 transfer t_in to the router (an allowed recipient) up to the spending limit, with no session rule involved.
- This was not exercised on-chain; it is a configuration observation from the snapshot.
- SDK fix: `planSessionRevoke` removes the session rule, then the key's token rules, and `orphanTokenRules` detects leftovers. Both are unit-tested only, **not run on testnet**.

### D2.14 Playground scenario on testnet: fx-router demo (B) and a session key (D)

Date: 2026-12-15. **P30 testnet.** Command (from `sdk/`): `npx tsx playground/run-scenario.ts > ../docs/evidence/playground-testnet.json`. This is the same engine (`sdk/playground/engine.ts`) that the web playground drives step by step. Each run creates a fresh world: payer, relayer keys, OZ account, router, tokens.

**Setup diagnosis (first run, not used as a result).** Both held transactions came back `ERROR(send)`. The payer that had prepared them then submitted the router upgrade, so their sequence numbers were stale. This is a setup error, not a security result. The engine now prepares each held transaction with its own relayer key, as in Day 2's R1/R4(B) runs.

**Scenario B, result of the second run.** The owner signs `swap(100 IN, min_out 190)` on the router twice while it runs R1:
- a stock entry: `router.swap` → [`t_in.transfer`];
- a guarded entry: `guard.call(…, Wasm(R1), swap, …)` → `router.swap` → [`t_in.transfer`].

Two relayer keys each prepare and hold one transaction. The router is then replaced by malicious R2 (tx `80d14533…b495f62699f34883aaace584681efb`). Each relayer submits its held tx; if that fails, it re-simulates with the same signed entry and submits.

| Signature | Held tx (prepared on R1) | After re-simulation with the same entry | IN, OUT of the account |
|---|---|---|---|
| Stock | FAILED on-chain, tx `856ac91e…e009deb7`, no contract error code (as in R1: footprint) | **SUCCESS**, tx `e83e592d…13143e3ce3`: R2 took the input and paid nothing | 1000 → **900**, 0 → **0** |
| Guarded | FAILED on-chain, tx `9f27c56e…dbc22559`, guard `#1` | rejected in simulation, `#1` | 900 → 900, 0 → 0 |

So on testnet, a stock signature held by a relayer loses its input after a malicious upgrade, while the guarded signature fails and no tokens move (network fees are still charged). This confirms the local D2.10 result.

**Scenario D, same world, router restored to R1 (tx `cf69171c…85833a6bf`):**

| Step | Result |
|---|---|
| Install a session key with the SDK `installSession` (token rule: spending_limit 300 + recipient_guard [router]; session rule: pin {router → R1, swap}) | ok |
| `codepin check` (ledger snapshot) | OK, no findings |
| Session swap 100 | SUCCESS, tx `627c2449…2bdee1d7`; IN 900 → 800, OUT 0 → 200 |
| Session key's direct IN transfer to another address | rejected, `#3245` |
| Router replaced by R2 (tx `1f728fa3…6b4ef9c`); session swap 50 | rejected, `#4106`; balances unchanged |

Contract IDs and every event are in the raw output.

### D2.15 Playground in a headless browser (testnet)

Date: 2026-12-15. **P30 testnet**, driven through the web page. This is a UI check: it does not add a new security result to D2.14.

Command (from `e2e/`): `npm ci && npm run playground`. The script:
- starts `sdk/playground/server.ts` on port 5188;
- opens the page in headless Chrome (Playwright 1.66.0, `channel: "chrome"`);
- clicks every step and waits until each step's event appears;
- saves a full-page screenshot per step, plus a 420 px-wide capture, to `docs/evidence/playground-screenshots/`;
- writes every step's stellar.expert links to `run.json` in the same folder.

Result: all 12 steps completed in the browser, and the outcomes matched D2.14:
- stock re-simulated SUCCESS, with IN 1000 → 900 and OUT 0 → 0;
- guarded held tx FAILED with `#1`;
- session swap on R1 SUCCESS;
- the steal was rejected with `#3245`;
- the session swap on R2 was rejected with `#4106`.

Each step that sends transactions shows them on the page, each with its status and a `https://stellar.expert/explorer/testnet/tx/<hash>` link:

| Step | Transactions shown |
|---|---|
| setup | 11 |
| router to R2 | 1 |
| submit stock | 2 (held FAILED, re-simulated SUCCESS) |
| submit guarded | 1 (held FAILED) |
| router to R1 | 1 |
| install session | 2 |
| session swap | 1 |
| router to R2 again | 1 |

The three steps that send nothing say so on the page:
- signing: "Signed offline";
- `codepin check`: "Read-only ledger query";
- simulation rejections (the steal, the swap on R2): "No transaction sent: the network's simulation rejected it".

Rendering issues found and fixed in this pass:
- **Timeline colours.** Dots were coloured by transaction status, so "stock signature accepted" was green. They are now coloured by outcome for the user: the attack succeeding is red, a protection rejecting is green, and restoring the router is grey.
- **Narrow viewport.** At 420 px, a long token address in the install-session line overflowed its card. Transaction lines now wrap.

The screenshots were inspected after the fixes.

### D2.16 Playground: friendbot failures and the recorded-run view

Date: 2026-12-15. **Local host plus headless browser.** No testnet writes: the friendbot failure is simulated.

Changes:
- **Funding retries.** `friendbot()` in `sdk/src/net.ts` retries HTTP 429 and 5xx with backoff (3 attempts), then throws `FriendbotError`. That error names the cause: rate limit, HTTP status, or unreachable.
- **Funding failure in the playground.** Setup funds its keys one at a time. If funding fails, the playground records a `funding` event and returns before deploying anything.
- **What the page shows.** A red alert says nothing was created and offers to retry or open the recorded run, and "Create testnet world" stays enabled.
- **Recorded run.** "View a recorded run" loads `sdk/playground/recorded.json`, served as a static file. It lists the D2.13 and D2.14 contract IDs and transactions with stellar.expert links, and creates nothing.
- **No world on page load.** The page no longer allocates a server-side world when it loads; it does so on the first action.

Results:

| Check | Command | Result |
|---|---|---|
| Every tx hash and contract ID in `recorded.json` appears in `docs/evidence/` | `cd sdk && npm test` (`test/recorded.test.ts`) | PASS (18 txs) |
| `friendbot`: 429 retried 3× then `FriendbotError(429)`; 429→200 recovers; 400 = funded; 403 not retried | same | PASS |
| SDK suite | `npm test`; `npx tsc --noEmit -p .` | 23 of 23 pass; tsc clean |
| Recorded view in the browser: 2 runs, 18 tx links, **0 non-GET requests** while viewing | `cd e2e && npm run offline` | PASS |
| Simulated friendbot 429 (local endpoint via `FRIENDBOT_URL`): alert names the rate limit, 3 friendbot hits, world not ready, 0 contracts, Create enabled again, alert link opens the recorded view | same | PASS |
| Live testnet browser flow still works after the change (all 12 steps, same outcomes as D2.15) | `cd e2e && npm run playground` | PASS |

Screenshots: `docs/evidence/playground-screenshots/offline-1-recorded-run.png` and `offline-2-funding-failed.png`; results in `offline-run.json`.

Fixed during this pass: hovering the "Create testnet world" button turned its label the same blue as the button, so the label disappeared. It now stays white.

### D2.17 Session-key revocation on testnet with `planSessionRevoke`

Date: 2026-12-15. **P30 testnet.** Command (from `sdk/`): `npx tsx scripts/testnet-revoke.ts > ../docs/evidence/revoke-testnet.json`. No admin secret: the script uses a fresh playground world (`Playground.setup`, friendbot keys).

World:
- account `CCHFBWEDYFPCAJMM7QQA2P6M7DG6HE6CNULTK65T4J5KLAQYGHEVWIM4`;
- router `CAYJMEPRBHXSNTHMUISCJEDD4QGPG4RFOIBAOQOVG6YYU4V6R4JQ7EKF` (R1);
- pin `CCQLSZ4XRFOPJYNIVMPCWKFFESVNE2U4IZPUMTYZZKBDES7UUWB3GDFF`.

The session key was installed with `installSession`: token rule 1 (spending_limit 300 + recipient_guard [router]) and session rule 2 (pin {router → R1, swap}).

**Part 1: full revocation.** `planSessionRevoke(account, 2, [1])` gives two owner-signed calls, the session rule first:
- `remove session rule 2`: SUCCESS `4960a2ad6441048b907d148903ccd5648f85a4ff60db9055b525bc5fb0b7a551`;
- `remove token rule 1`: SUCCESS `b2136411a974278a42e75eb8db13c43201dd819f3e8508824fc5e22aca49c568`.

| # | Check | Expected | Observed |
|---|---|---|---|
| P1.0 | installed, `codepin check` | 1 session rule; OK | session rules [2]; OK |
| P1.1 | control: session swap 100 before revoke | SUCCESS | SUCCESS `009caccb…6989a9cc59` |
| P1.2 | control: direct IN transfer to the router through token rule 1, before revoke | SUCCESS (the token rule is live authority) | SUCCESS `07a1cf3d…b5e464e1a8` |
| P1.3 | ledger snapshot after revoke: session rules | [] | [] |
| P1.4 | `orphanTokenRules(snapshot, [key])` | [] | [] |
| P1.5 | rules naming the key as a signer | [] | [] |
| P1.6 | rules left on the account | [0] (Default, owner only) | [0] |
| P1.7 | key: `execute(router, swap)` naming the old rules 2, 1 | rejected | rejected in simulation, `#3000` ContextRuleNotFound |
| P1.8 | key: `execute(router, swap)` naming Default 0 | rejected | `#3002` UnvalidatedContext |
| P1.9 | key: `IN.transfer` to the router naming old token rule 1 | rejected | `#3000` |
| P1.10 | key: `IN.transfer` to the router naming Default 0 | rejected | `#3002` |
| P1.11 | key: `IN.transfer` to another address naming Default 0 | rejected | `#3002` |
| P1.12 | key: `account.remove_context_rule(0)` naming Default 0 | rejected | `#3002` |
| P1.13 | balances across P1.7–P1.12 | unchanged | IN 890, OUT 200, unchanged |

Attribution of `#3002`:
- It is the same rejection as D2.11. A key that is not a signer of the named rule fails `get_validated_context_by_id`, before any signer or policy check.
- Positive control: the owner's calls naming rule 0 succeeded in this same run (both removals).

**Part 2: control, a partial revocation leaves an orphan.** The key was installed again: token rule 3, session rule 4.

| # | Check | Expected | Observed |
|---|---|---|---|
| P2.1 | owner removes only session rule 4 | SUCCESS | SUCCESS `ff65ed2d28c311dcd9c7b156a4073bdf59502f87fbffacd7de200df2b7168f4c` |
| P2.2 | `orphanTokenRules` | [3] | [3] |
| P2.3 | key: `IN.transfer` to the router through orphan rule 3 | SUCCESS (why revocation must remove token rules) | SUCCESS `038787bb3899768e0bb45fe98126c6cf774cbfc030d38fbade63c2414ae156e6` |
| P2.4 | owner removes orphan rule 3; `orphanTokenRules` | [] | removed (`1a5897eb72acafa7cf823a5d7cdade07ca8757aac8d9821d291d337dbfd3fb26`); [] |
| P2.5 | the same transfer again | rejected | `#3000` |

**Result: 19 of 19 checks as expected.** After `planSessionRevoke`:
- the key has no session rule and no orphan token rule;
- no rule names it;
- every attempt tried here was rejected.

The control shows the risk `planSessionRevoke` closes: removing only the session rule leaves token authority, which the key used.

**Scope of this result.** These are the attempts listed above, not a proof that no other call exists. What the result does rest on is the snapshot (P1.5): after the revoke, the account has no rule that names the key, so OZ has no rule under which the key's signature counts.

Raw output: `docs/evidence/revoke-testnet.json`, with every transaction, check and event.

### D2.18 Fresh-clone reproduction (judge path)

Date: 2026-12-15. **Local host (macOS arm64) plus P30 testnet** for the demo step.

The repo now has one documented path: `make prereqs`, `make setup`, `make build`, `make test`, `make demo` (root `Makefile`, README "Reproduce").
- `make build` checks all 16 Wasm against `scripts/wasm-hashes.txt`, using `scripts/check-hashes.sh`.
- `make prereqs` checks the tools with `scripts/check-prereqs.sh`.

Setup: `git clone https://github.com/karagozemin/CODEPIN.git` into an empty temporary directory, then `make` with a fresh `target/` and `node_modules/`. The cargo registry cache (`~/.cargo`) was shared with this machine, so crate downloads were not exercised.

**Attempt 1: stellar-cli 30.0.1 as the build CLI. FAILED at `make build`.** All 16 hashes differed from the recorded ones.

Diagnosis:
- **Cause.** stellar-cli writes its own version into each Wasm's `contractmetav0` section as `cliver`. Here that was `30.0.1#f2a7b741…`, where the 27.0.0 build carries `27.0.0#5a7c5fe7…`. The Wasm bytes, and so the hash, therefore depend on the build CLI.
- **Consequence.** The recorded hashes, and the guard and pin deployed on testnet, come from 27.0.0 (AGENTS.md pin). A judge must build with **stellar-cli 27.0.0** to reproduce them.
- **What 30.0.1 is still for.** Only the optional CAP-85 CLI script; the demo uses the JS SDK.

`make prereqs` now requires 27.0.0 for the build. Transcript: `docs/evidence/fresh-clone-cli30-attempt.txt`.

**Attempt 2: stellar-cli 27.0.0. PASS, from a new empty directory, clone at `b3a7cd9`.**

| Step | Result |
|---|---|
| `make prereqs` | node 24.22.2, rustc 1.95.0 + wasm32v1-none, stellar-cli 27.0.0, python3: all present |
| `make setup` | `npm ci` ok |
| `make build` | 16 Wasm built; **all 16 hashes match** the recorded values |
| `make test` | Rust 58 passed, 0 failed; SDK 23 of 23, tsc clean; guard import check PASS |
| `make demo` (server) | `GET /` HTTP 200; `/recorded.json` serves D2.14 (7 txs) and D2.13 (11 txs) |
| `make demo-cli` (testnet scenario) | scenario completed with the same outcomes as D2.14: stock accepted (IN 1000→900, OUT 0), guarded `#1`, session swap ok, steal `#3245`, swap on R2 `#4106` |

**Bug found by this run.** `make demo-cli > file` also captured make's echo of the command, so the file wasn't valid JSON. The fix (`1c01a96`, silenced echo) was pulled into the same clone and the step re-run: valid JSON, same outcomes. The transcript shows both runs.

Full transcript, with local paths redacted: `docs/evidence/fresh-clone-transcript.txt`.

### D2.19 On-chain re-check of the README "Verify on chain" table

Date: 2026-12-15. **P30 testnet, read-only.** Command (from `sdk/`): `npx tsx scripts/verify-onchain.ts > ../docs/evidence/verify-onchain.json`.

How the script checks each entry:
- **Contracts.** It reads the current executable of each listed contract through RPC `getLedgerEntries` and compares it with the listed Wasm hash.
- **Transactions.** It fetches each listed transaction from Horizon (`/transactions/<hash>`) and compares `successful` with the listed outcome.

Result: **4 of 4 contracts and 13 of 13 transactions match.**
- Both guards (`CAAOC2PB…`, `CBPSHTOQ…`) run `08f25266…6364`.
- Both pins (`CBR5N6KE…`, `CACV3JCV…`) run `5d5f144d…40ef`.

Those are the hashes `make build` reproduces (D2.18), so the deployed code is the code in this repo.

### D2.20 CI-built, attested guard and pin (SEP-0055); redeploy and re-run on testnet

Date: 2026-12-15. **CI (GitHub Actions) plus P30 testnet.**

**Why.** stellar-cli writes its own version into each Wasm (D2.18). The published contracts are therefore built in one known place, CI, and verified by attestation instead of by a local rebuild. Judges can build and test locally with any recent CLI; the tests don't depend on hashes.

**CI build.** Workflow `.github/workflows/ci.yml`, job "Build Wasm":
- ubuntu-24.04, Rust 1.95.0 (`rust-toolchain.toml`);
- stellar-cli 30.0.1 from the release binary, with its sha256 checked against the GitHub release asset digest `48c70074…658f`;
- `./scripts/build-fixtures.sh --meta source_repo=github:karagozemin/CODEPIN`;
- `actions/attest-build-provenance@v4` over all 16 Wasm.

Run `49558804489`, commit `8e435cc`: SUCCESS.

| Wasm | sha256 (CI) | contract meta |
|---|---|---|
| `codepin_guard.wasm` | `634d6cff545cdd6411365994b17bc586f6272f109ce0a385b256020100d44363` | `cliver 30.0.1#f2a7b741…`, `source_repo github:karagozemin/CODEPIN` |
| `codepin_pin.wasm` | `6e1f4a48485f84b46369d85f875dd5ef660f69cdb0c0e2ccf49cbf338144e62a` | same |

Attestation checks, both PASS:
- **Full signature verification.** `gh attestation verify <file> --repo karagozemin/CODEPIN` on the downloaded artifact.
- **Statement contents.** Issuer `token.actions.githubusercontent.com`, predicate SLSA provenance v1, workflow `.github/workflows/ci.yml@refs/heads/main`, source commit `8e435cc`.

**Deploy.** `sdk/scripts/deploy-ci.ts <artifact dir> 49558804489` (evidence `docs/evidence/deploy-ci.json`).
- **Attestation gate.** Before deploying, the script looks each hash up in GitHub's attestation API and refuses unless an SLSA provenance from this repo's CI, for that run, names that exact digest.
- **Payer.** A fresh friendbot key. Neither contract has an admin or a constructor.
- **guard** `CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS`, tx `df47900a…de4177d`.
- **pin** `CAGQ2SONO3NWPKMQ2XJRWRZNHI224FMDNRKLHMCV7LFLCUGYLI2VUV3S`, tx `82d7a919…d544f9a`.

These are recorded in `deployments/testnet.json`.
- **Who uses them.** The playground and the testnet scripts use them when they are live with the listed hash; otherwise they deploy a local build.
- **Checker.** It trusts policies by Wasm hash. It is now given the hashes actually in use, and `KNOWN_WASM.codepinPin` / `KNOWN_PIN_WASM` name the CI-built pin, with the CLI 27.0.0 pin kept for older accounts. `codepin check` gained `--pin-wasm`/`--rg-wasm`.

`stellar contract info build --contract-id <id> --network testnet` (stellar-cli 30.0.1) finds the attestation for both contracts from chain data alone: run `49558804489`, commit `8e435cc`. Evidence: `docs/evidence/cli-info-build.txt`.

**Re-runs against the CI-built deployments.** All but the router, tokens and OZ policies (local builds, as before) use the published guard or pin.

| Run | Command | Result |
|---|---|---|
| B + D scenario | `npx tsx playground/run-scenario.ts` → `playground-testnet-ci.json` | upgrade to R2 `af474df4…`; stock held tx FAILED (footprint) `3b4473f8…`, re-simulated **SUCCESS** `e1e13fe2…` (IN 1000→900, OUT 0); guarded held tx **FAILED `#1`** `8954f067…`; session swap SUCCESS `52d72d1a…`; steal `#3245`; swap on R2 `#4106` |
| R4(B), R5(B) | `CODEPIN_ONLY=R4B,R5B npx tsx scripts/testnet-day2.ts` → `day2-testnet-ci.json` | control SUCCESS `61b08ac7…`; R4(B) **FAILED `#1`** `c9df80e2…`; R5(B) **FAILED `#1`** `7e9d3dd7…`, `last` = 0 afterwards |
| D4, session flow, checker | `npx tsx scripts/testnet-d.ts` → `d-testnet-ci.json` | install `32786446…`, `ead3ae59…`; checker OK, then KEY_HAS_TARGET_RULE with a bad rule; swaps `b37cdb6f…`, `3aabd1d9…`; over limit `#3221`; add_signer `#4102`; direct transfer `#3245`; after revoke `#3000`; owner swap `ed474738…`; **D4a FAILED `#4106`** `5d9d353f…` (balances 800/400 unchanged); **D4b FAILED `#4106`** `c91a668f…` (target still H_m, `last` = 0) |
| Revocation | `npx tsx scripts/testnet-revoke.ts` → `revoke-testnet-ci.json` | 19 of 19 checks as expected (as D2.17); revoke txs `2467d042…`, `b9392e97…` |

The first R4(B)/R5(B) attempt stopped in setup on a network error ("fetch failed" in `simulateTransaction` during an upload), before any test transaction. That was a setup failure, so it was re-run; the result above is from the re-run.

`npx tsx scripts/verify-onchain.ts` gave **all match** (`docs/evidence/verify-onchain.json`):
- current: 2 of 2 contracts, each with the listed hash and a CI attestation, and 14 of 14 transactions;
- historical CLI 27.0.0: 4 of 4 contracts and 9 of 9 transactions.

### D2.21 CI quality gate

Date: 2026-12-15. **CI (GitHub Actions).** Workflow `.github/workflows/ci.yml`, job "Quality gate". It runs after "Build Wasm" and uses that job's Wasm artifact, so the tests run against the attested CI build.

Steps:
1. `scripts/fmt.sh --check`: rustfmt over every package except the verbatim OZ copies `fx-oz-*`.
2. `cargo clippy --workspace --all-targets` (same exclusions) `-- -D warnings`.
3. `cargo test -p codepin-tests -- --test-threads=1`.
4. `git diff --exit-code` on the SDK vectors that the Rust tests write.
5. The guard import check.
6. `npm ci`, `tsc --noEmit` and `npm test` in `sdk/`.

**Changes needed to pass**, all formatting or lint-only:
- rustfmt on our own crates;
- `std::slice::from_ref(&x)` instead of `&[x.clone()]` in tests;
- a needless borrow removed in `fx-vault` and `fx-router-v2`;
- `#![allow(deprecated)]` in the self-upgrading fixtures, with a comment. They call SDK 28's `update_current_contract_wasm` on purpose; the replacement takes an `Executable` and would change the fixture.

The `fx-oz-*` copies are unchanged. Local re-check after these edits:
- rebuilt with stellar-cli 27.0.0, all 16 Wasm still match the Day 1–2 hashes;
- Rust suite 58 of 58.

**Result, run `49563592823` (commit `8e4b13e`): both jobs SUCCESS.**
- Rust 58 passed, 0 failed; SDK 23 of 23; guard import check PASS.
- **CI build reproducibility.** The 16 Wasm from runs `49558804489` (`8e435cc`), `49562986381` (`b829128`) and `49563592823` (`8e4b13e`) are byte-identical. So the deployed guard and pin (D2.20) are also what CI builds from the current source.

### D2.22 Static recorded-run page on GitHub Pages

Date: 2026-12-15. **CI plus a headless browser.**

**What it is.** https://karagozemin.github.io/CODEPIN/ shows the same view as the playground's "recorded run": both pages load the shared `sdk/playground/recorded-view.js` and `style.css`. It also lists the deployed guard and pin from `deployments/testnet.json`, with attestation, CI-run and deploy-tx links. It has no keys, no server and no API calls.

**How it's published.** CI job "pages" runs after "Build Wasm" and "Quality gate", on pushes to `main` only. It copies those static files and publishes them with `actions/upload-pages-artifact@v5` and `actions/deploy-pages@v5`. Pages was enabled with source "GitHub Actions".

**Runs.**
- Run `49564942219` (commit `6376038`): build and quality SUCCESS. The first pages attempt FAILED in `deploy-pages` with "Fetching artifact metadata failed … re-run the deployment at a later time", although the upload step had succeeded (51,630 bytes). Diagnosis: a transient Actions API error. `gh run rerun --failed`: SUCCESS.
- Local check before the push (`cd e2e && npm run offline`, `/recorded.html` from the local server): 3 runs, 33 tx links, 2 attestation links, 0 POST, 0 `/api` calls. Screenshot `offline-3-static-recorded-page.png`.
- Live check (headless Chrome on https://karagozemin.github.io/CODEPIN/): all 5 files HTTP 200; runs D2.20, D2.14, D2.13; 33 stellar.expert tx links; 2 attestation links; 0 non-GET requests. Screenshot `playground-screenshots/pages-live.png`.

### D2.23 Pages site pre-rendered (readable without JavaScript)

Date: 2026-12-15. **CI plus a non-JS fetch of the live site.**

**Problem.** The D2.22 page filled its runs and deployments with JavaScript. A reader that doesn't run JS, such as `curl` or an AI-assisted reader, saw only "Loading…".

**Change.**
- `sdk/playground/build-site.ts` fills the template `recorded.html` at build time, using the same renderer as the playground (`recorded-view.js`, now pure functions returning HTML that run in Node and the browser).
- The published page has no `<script>`. It shows every tx hash in full as link text.
- `build-site.ts --check` fails if the HTML contains "Loading", an unfilled marker or a `<script>`, or lacks any run heading, any visible tx hash or its stellar.expert link, any contract link, the guard or pin ID, Wasm hash, attestation link or deploy-tx link.
- The CI "pages" job builds with `--check`. A unit test (`sdk/test/recorded.test.ts`) shows the check passes on the real site and fails on injected "Loading", a removed hash and an injected script. The SDK suite is now 24 of 24.

**Runs.**
- Run `49570016462` (commit `5c05dd2`): build, quality and the site check passed in CI ("check OK … all 33 tx hashes visible and linked"). `deploy-pages` failed on the first attempt with the same "Fetching artifact metadata failed" as in D2.22, and the re-run succeeded.
- This happened on both first attempts, so it is a pattern: the deploy can't yet see a just-uploaded artifact. The workflow now retries the deploy once after 30 s.
- **Live check without JavaScript** (`curl https://karagozemin.github.io/CODEPIN/`): no "Loading", no `<script>`, 33 of 33 tx hashes visible as `<a>` text, 2 attestation links.
- Local: `cd e2e && npm run offline`, static page 3 runs, 33 tx links, 2 attestation links, 0 POST, 0 `/api` calls.

### D2.24 Plain-words intro on the README and the Pages site

Date: 2026-12-15. Documentation only; no new security result.

**What was added.** At the top of both the README and the Pages site:
- the problem in two sentences;
- the swap story with the real D2.20 testnet transactions (router replaced `af474df4…`, stock signature honoured `e1e13fe2…`, CODEPIN signature failed `8954f067…`);
- what CODEPIN is (guard for one-off signatures, pin for session keys);
- what it does not protect (funds left in a contract's custody);
- a glossary (Wasm hash, guard, pin, session key, attestation).

**Numbers.** The story uses the demo's real figures, "give 100 IN, get at least 190 OUT" (the honest router pays 2×), so it matches the linked transactions.

**Run `49571916382`.** All jobs SUCCESS. The first `deploy-pages` attempt again failed with "Fetching artifact metadata failed", and the automatic retry from D2.23 deployed without manual action.

**Live check without JavaScript** (`curl`): the intro, the glossary and both transactions of the pair are present; no "Loading" and no `<script>`.

### D2.25 D does not constrain arguments (D8); `codepin check` warns

Date: 2026-12-15. Local host (D8) and one read-only testnet check.

**Question.** The pin checks target, function and executable. A session key chooses every argument of the pinned call. What can it do with them?

**Fixture.** `fixtures/fx-router-to`: an honest router whose `swap(user, token_in, token_out, amount_in, min_out, to)` pays the output to a separate `to` address, as many real routers do. No upgrade entry point.

**D8** (`tests/tests/d_pin.rs::d8_pin_does_not_constrain_arguments`, local host, real signatures). Session rule: pin on `fx-router-to`, `swap` only. Token rule: `spending_limit` 300 and `recipient_guard` allowing only the router, as the installer sets it up.

| Step | Result | Balances (account IN, account OUT, attacker OUT) |
|---|---|---|
| Session key swaps 100 IN with `min_out = 0` and `to = attacker` | accepted | 900, 0, 200 |
| Control: swaps 50 IN with `to = account` | accepted | 850, 100, 200 |
| Swaps 200 IN to the attacker (cumulative 350 > 300) | rejected; attribution `Error(Contract, #3221)` SpendingLimitExceeded | unchanged |

- **Finding.** The pin does not constrain arguments. On a pinned router with a recipient argument, a session key can pay the output to any address and set `min_out` to 0. The recipient guard doesn't help: it sees only the input transfer (account → router), which is allowed; the router's payout needs no authorization from the account.
- **Bound.** The loss is bounded by the token rule's spending limit.
- **Not affected:** the demo router `fx-router-v1` always pays `user`, so the D2.11/D2.13/D2.20 flows didn't show this.

**Checker.** `codepin check` now reads each pinned target's on-chain spec (`contractspecv0`, via `getContractWasmByContractId`) and prints a warning, `PINNED_FN_TAKES_ADDRESS`, for each pinned function with address-typed arguments, including inside `Option`, `Vec`, `Map`, tuples and structs. Warnings don't change `ok` or the exit code. The checker can't tell statically which argument will be the account itself, so it lists every address-typed argument. Unit tests: `sdk/test/spec.test.ts` (on the built `fx_router_to`, `fx_router_v1` and `codepin_pin` Wasm).

**Testnet, read-only.** `npx tsx src/cli.ts check CBUR7LSE…NHXF` (a playground session account): exit 0, `OK`, one `PINNED_FN_TAKES_ADDRESS` warning for `swap (user, token_in, token_out)`. Output: `docs/evidence/check-arg-warning-testnet.txt`.

**Bug found and fixed in the same run.** The first attempt reported `TOKEN_RULE_WITHOUT_RECIPIENT_GUARD` on that account although its token rule has a recipient guard. Cause: the CLI's default trusted only the stellar-cli 27.0.0 build of OZ's recipient_guard (`00f88ab3…`), not the CI-built, attested one (`c1f4e846…`) that the playground deploys. The playground's own check passed because it supplies its actual hashes. The default now recognises both (`KNOWN_RG_WASM`); a unit test covers it.

**Suites.** Rust 59 of 59 (D8 added), SDK 30 of 30, typecheck clean, clippy `-D warnings` and rustfmt clean.

### D2.26 Wording: "spike" removed from the contracts and README

Date: 2026-12-15. Documentation only; no new security result.

- Removed "spike" and "not yet a release candidate" from the guard's and the pin's source comments and Cargo descriptions, and from the README. The README status now reads "submission, testnet only, not audited", and the "What is measured" table cites the current D2.20+ testnet transactions, with local-host tests and earlier runs in a separate column.
- **Hashes unchanged.** Rebuilt both contracts with stellar-cli 30.0.1 and `--meta source_repo=github:karagozemin/CODEPIN`: guard `634d6cff…4363`, pin `6e1f4a48…e62a`, identical to the deployed, attested Wasm (comments and Cargo descriptions don't enter the Wasm).
- Earlier test-log entries keep their original wording ("spike"), because they record what was true when they ran.

### D2.27 `make verify-build`: the deployed guard and pin rebuilt from source

Date: 2026-12-15. Local build plus a read-only testnet query.

**What it does.** `scripts/verify-build.sh` (`make verify-build`) refuses any stellar-cli other than 30.0.1, builds `codepin-guard` and `codepin-pin` with `--meta source_repo=github:karagozemin/CODEPIN` (as CI does), reads the deployed contracts' Wasm hashes with `stellar contract info hash --network testnet`, and prints MATCH or MISMATCH (exit 1 on a mismatch).

**Runs.**
- With the system CLI 27.0.0: refused, exit 2, with the reason and the download link.
- With stellar-cli 30.0.1 (macOS arm64): guard `634d6cff…4363` MATCH, pin `6e1f4a48…e62a` MATCH, exit 0. Output: `docs/evidence/verify-build.txt`.
- The same two hashes came out of the from-scratch fresh-clone build in the self-review earlier on 2026-12-15 (macOS arm64, clean `target/`), and of every CI run (Linux x86_64). So the check doesn't depend on GitHub's attestation service.

### D2.28 Timeline checked against the chain and GitHub

Date: 2026-12-15. Read-only.

- Horizon `created_at` (UTC; +3 h for UTC+3): `934c5386…` 2026-12-14T17:37:53Z, ledger 6249244 (earliest transaction in this log, Day 1 C1 deploy); `58919352…` 2026-12-14T23:49:58Z (R1); `5648b6e1…` 2026-12-14T23:50:23Z (R4(B), D2.6); `88c49745…` 2026-12-15T01:03:58Z (D4a, D2.13); `df47900a…` 2026-12-15T14:11:08Z (CI-built guard deploy, D2.20).
- GitHub: repository `created_at` 2026-12-15T00:18:53Z; first Actions run 2026-12-15T14:07:00Z on `8e435cc`.
- All are after the period's start (2026-12-14T16:00:00Z). The README "Timeline" section lists them.

### D2.29 Negative tests assert the exact error

Date: 2026-12-15. Local host. Test-code change only; no contract changed.

**Before.** 21 negative checks asserted only `is_err()` (the self-review counted 37 uses of `is_err()`, which include branches and checks already paired with an exact code). The error was printed and recorded here, but not asserted, so a test would still pass if the call failed for an unrelated reason.

**Now.** Every negative check asserts its deterministic error:
- **Contract errors at the call site** are compared exactly: guard #1, router `SlippageExceeded` #1.
- **Rejections inside the account's authorization** surface at the call site as `Error(Context, InvalidAction)`. The test asserts that, plus the root cause:
  - **No matching signed entry** (G4 mutations, G6a, R6b, R7b, G7c, G9d2, R1 different arguments): the host's diagnostic events carry `Error(Auth, InvalidAction)` (`assert_rejected_with` in `tests/src/harness.rs`).
  - **Replay** (R1): `Error(Auth, ExistingValue)`.
  - **Rejected by the account's `__check_auth`**: the host reports only `Error(Auth, InvalidAction)`, so the account's own error is asserted through the direct attribution call (`check_auth_direct`). Tampered signature `Error(Crypto, InvalidInput)`; wrong key #3002; G1/G2b #3221; G3 #3245; G7a #3202 (threshold) and #3016 (key not on the rule); D2 #3002; session swap after revocation #3000 (ContextRuleNotFound, new in this change).
- The D tests already asserted their pin and OZ codes (D1, D3–D8, the session flow). The checks above complete the rest.

**Diagnosis notes.**
- Diagnostic events are replaced by the next invocation in the test environment. Two first attempts failed because a balance read (G9d2) or the attribution call (R1) ran before the diagnostics were read. They are now read first.
- One `d5` line in the output says "panicked". It is an expected panic: the test catches it on purpose (`host_reason`) to read the host's reason, and it was already present before this change.

**Suite.** Rust 59 of 59, rustfmt and clippy `-D warnings` clean.

### D2.30 smart-account-kit integration example (testnet)

Date: 2026-12-15. Testnet. `examples/smart-account-kit/run.ts` with npm `smart-account-kit` 0.11.1 (exact pin) and `@stellar/stellar-sdk` 17.4.0.

| Step | Result | Tx |
|---|---|---|
| `kit.createWallet()` (software passkey, kit's stellar-accounts v0.8.0 build `c514d35e…`) | SUCCESS; account `CDL5XAOG5QZFW7UXBMHZODNBA7JESKPGWUM3XYGMWOKGGGPHI6V7TLZH`, executable `wasm:c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1` | `bd204cda2350…` |
| Recording simulation of the guarded swap | 1 entry; same tree as CODEPIN's `guardedCall`, nested `token.transfer` included | n/a |
| Guarded swap, signed by the kit's passkey (`kit.signAuthEntry`, rule ids [0, 0, 0]) | SUCCESS; IN 1000 → 900, OUT 0 → 200 | `999b9ac38355…` |
| `installSession` → `kit.rules.add` + `kit.signAndSubmitAdmin`: token rule (recipient_guard + spending_limit 300) | SUCCESS, rule 1 | `06913a3152fc…` |
| same: session rule (pin on fx-router R1, `swap`) | SUCCESS, rule 2 | `a0ecdda2ca6e…` |
| Session-key swap through the pin (signed with the CODEPIN SDK; rule ids [2, 1]) | SUCCESS; IN 900 → 800, OUT 200 → 400 | `eb2ab2436464…` |
| `codepin check` (CLI, this world's pin and recipient_guard hashes) | OK; 1 warning `PINNED_FN_TAKES_ADDRESS` (D8) | n/a |

Full transcript (all hashes, contract IDs, resources): `docs/evidence/smart-account-kit-testnet.json`.

**Workarounds** (detailed in `examples/smart-account-kit/README.md`):
- a software passkey through the kit's `webAuthn` option, because Node has no WebAuthn;
- a funded `deployerSecret` with RPC submission;
- base64 XDR between the two copies of `@stellar/stellar-sdk`;
- `kit.signAuthEntry` for the guarded tree, because the high-level signers take `AssembledTransaction`s;
- CODEPIN's planned `add_context_rule` calls converted to `kit.rules.add`;
- the session key's `execute` signed with the CODEPIN SDK, because the kit's headless signer refuses `execute`.

**Version note.** The kit's account is stellar-accounts v0.8.0; CODEPIN targets OZ `1f88887`. The two account interfaces (`stellar contract info interface`) differ only in the constructor's `name` argument. In this run the pin and the OZ example policies built from `1f88887` installed and enforced on v0.8.0, on the success path only. The pin's rejections on a v0.8.0 account were **not** tested.

**First attempt.** The first run stopped after `createWallet` (account `CCNAFZU7…6H5B`) on an XDR accessor error in the script itself (SDK 17 exposes `rootInvocation` as a property). It was fixed, and the run above is the second, complete run.

### D2.31 Delayed multisig signing: a 2-of-3 treasury (testnet)

Date: 2026-12-15. Testnet. `sdk/scripts/testnet-treasury.ts` with `GAP_SECONDS=1800`, run under `caffeinate -i`. Fresh friendbot keys. The guard is the published CI-built, attested deployment `CCOONP6Z…YKNS` (D2.20).

**Amounts and times** *(note added 2026-12-16)*. IN and OUT are test tokens issued for this run, and every amount is in base units: 100 is 0.0000100 IN. The run shows behaviour, not an economic loss. The 1806 s gap is recorded by the client; the chain proves only the transactions' times and contents.

**World.**
- Treasury: an OZ smart account (`fx-oz-account`, OZ `1f88887`) at `CBGNQKLC6SYA7H56UJTJ5SHEHILPAAY42553PUO7YNMIH77E4KPHTFOX`. Its default rule has three Ed25519 signers and OZ's `simple_threshold` policy with threshold 2.
- The policy is the new fixture `fx-oz-threshold-policy`, a verbatim copy of OZ's `examples/multisig-smart-account/threshold-policy` at `1f88887` (`contract.rs` byte-identical). Deployed at `CCAK2JQMOMKBP52CDIXFVDC4JOTPUYYNEEXQJH5XMKL3MJAINOPLRY2L`; `get_threshold(0, treasury)` returned 2.
- Router `CCHJ3VBNZELCTIMUH56HFNKV4R2QMPCBFMHCNTBAR6JMI4XCIEUVEMFQ` on R1 (fx-router v1); 1000 IN minted to the treasury.

**Run.** Every signature is a real Ed25519 signature over the OZ auth digest. Within one proposal, both signers sign the same digest at different times. The stock and guarded proposals have the same signers and equivalent swap parameters, but are separately signed: different nonces, authorization trees and signature bytes.

**Times.** For steps that are transactions, the time is the ledger close time (Horizon `created_at`). Signing is off-chain, so its times are the script's own clock and can't be verified on chain. An earlier version of this table gave the upgrade as 17:59:20, which was the script's clock after confirmation; the ledger closed at 17:59:18.

| Step | Time (UTC) | Result | Tx |
|---|---|---|---|
| 0. Control: guarded 2-of-3 swap on R1 (signers 1 and 3) | 17:59:13 (ledger) | SUCCESS; IN 1000 → 900, OUT 0 → 200 | `ecd5ebdcea6f…` |
| 1. Proposal: `swap(100 IN, min_out 190)`, once stock (`directCall`) and once guarded (`guardedCall`, pinned to R1 `17946cea…`). Each has its own nonce and expiry ledger +5000. Signer 1 signs both | 17:59:16.447 (client) | signed off-chain | n/a |
| 1c. Control: the stock proposal with only signer 1's signature | 17:59 | rejected in simulation, `#3202` (OZ `simple_threshold`: threshold not met) | none sent |
| 2. `router.upgrade(R2)` (test fixture: unauthenticated upgrade) | 17:59:18 (ledger) | SUCCESS; router runs R2 | `2da7edff60f1…` |
| 3. Wait 1800 s; signer 2 signs both proposals | 18:29:22.620 (client) | signed off-chain; **gap 1806.2 s** after signer 1; the router still ran R2 | n/a |
| 4a. Guarded proposal (signers 1 + 2), relayer simulates | 18:29 | rejected in simulation, `#1` (guard) | none sent |
| 4b. The same guarded entry sent without simulation | 18:29:28 (ledger) | **FAILED, `#1`**; no tokens moved (IN 900, OUT 200); the relayer paid the fee | `84080dd223ee…` |
| 5. Stock proposal (signers 1 + 2), relayer simulates and submits | 18:29:38 (ledger) | **SUCCESS on R2**; `swap` returned 0; IN 900 → 800, OUT 200 → 200 | `921d740b9e1f…` |

**Attribution** (`docs/evidence/treasury-testnet-diag.txt`, decoded from `getTransaction`):
- 4b: `guard.call` → the treasury's `__check_auth` with `context_rule_ids [0,0,0]`. The verifier's `verify` ran twice, returning `true` both times (signers 1 and 2). `simple_threshold.enforce` emitted `simple_enforced` with `signer_ids [0,1]` for all three contexts: `guard.call`, `router.swap` and `IN.transfer`. `__check_auth` returned. The guard then failed with `Error(Contract, #1)`, and no `swap` call appears. So the account accepted the two signatures, and the guard refused R2 before it ran.
- 5: the same `__check_auth` path (two `verify`, threshold enforced for `router.swap` and `IN.transfer`), then `IN.transfer(treasury → router, 100)`, then `swap` returned `0`.

**How 4b was sent.** The relayer's simulation refuses the guarded entry, so no relayer would send it. To show that the network refuses it too, and not only simulation, the script sent it without simulating. It reused the footprint of step 0's control (same contracts and balance entries), with the control's nonce key swapped for this proposal's and twice the control's resource fee. This is a script choice for evidence, not part of the product.

**Raw output.**
- `docs/evidence/treasury-testnet.json`: every check, contract ID, digest, signing time and tx. The script compared the check count with 8, but it runs 7 checks, so it printed `all_pass: false` although all 7 passed. The JSON keeps the original output with `all_pass` recomputed and a note saying so; the count is fixed in the script.

**First attempt.** `docs/evidence/treasury-testnet-attempt1.json`. Steps 0–2 passed (control `00db7f03…`, upgrade `eca027d1…`). The run then stopped on `fetch failed` at the first RPC read after the 1800 s wait, most likely the machine sleeping or losing the network. Signer 2 never signed and neither proposal was submitted. Fix: retries on read-only RPC calls (never on sends), and `caffeinate -i` for the run. The run above is the second, complete run.

**Reproduce:** `./scripts/build-fixtures.sh`, then from `sdk/`: `GAP_SECONDS=1800 npx tsx scripts/testnet-treasury.ts > ../docs/evidence/treasury-testnet.json`. The gap defaults to 600 s; any gap shows the same outcomes, which depend only on the order of the steps.


**On-chain re-check.** `npx tsx scripts/verify-onchain.ts` (with the three D2.31 rows added to its list and to the README "Verify on chain" table): all match, 2 of 2 contracts and every listed transaction (`docs/evidence/verify-onchain.json`).

### D2.32 Pin rejection (D4) on the kit-created v0.8.0 account (testnet)

Date: 2026-12-15. Testnet. `examples/smart-account-kit/run.ts`, now with a step 5 (`npm start`). It is a full new run of the example (new account), so steps 1–4 ran again.

| Step | Result | Tx |
|---|---|---|
| `kit.createWallet()` | SUCCESS; account `CDRMJHE6IRHQYSSWQN7D7TEMXIWL3VDMWRQFBYDYAJAZSMFPCDGSWA2P`, executable `wasm:c514d35e…` (stellar-accounts v0.8.0) | `6408487c08d2…` |
| Guarded swap, passkey via `kit.signAuthEntry` | SUCCESS; IN 1000 → 900, OUT 0 → 200 | `bad6b7e17fc9…` |
| `installSession` through `kit.rules.add` + `kit.signAndSubmitAdmin` | SUCCESS; token rule 1, session rule 2 | `f07e9e5836fa…`, `a90239e5c5eb…` |
| Session-key swap through the pin | SUCCESS; IN 900 → 800, OUT 200 → 400 | `208ba19a35ec…` |
| `codepin check` (CLI) | OK; 1 warning `PINNED_FN_TAKES_ADDRESS` (D8) | n/a |
| 5a. A session-key swap is signed and prepared on R1 by a separate relayer key, then `router.upgrade(R2)` | upgrade SUCCESS; router runs R2 | `d9475c3da2e5…` |
| 5b. The held swap is submitted after the upgrade | **FAILED, #4106** | `97d73fdb8a97…` |
| 5c. A swap signed after the upgrade | rejected in simulation, **#4106** | none sent |
| Balances across 5b–5c | unchanged: IN 800, OUT 400 | |

**Attribution of 5b** (`docs/evidence/smart-account-kit-d4-diag.txt`). `account.execute` → `__check_auth` with `context_rule_ids [2, 1]`. The session key's `verify` returned `true`. The pin's `enforce` then failed with `Error(Contract, #4106)`, which the account escalated to `Error(Auth, InvalidAction)` at `require_auth`. No call to the router appears.

**Result.** D4 holds on the kit's v0.8.0 account: the pin rejects a changed target before it runs. Not run on v0.8.0: D4b (masquerade) and D1–D3, D5.

Raw output: `docs/evidence/smart-account-kit-testnet-d4.json` (`d4.pass: true`). The earlier D2.30 run stays in `docs/evidence/smart-account-kit-testnet.json`.


### D2.33 Corrections to how earlier results were described

Date: 2026-12-16. No result changed; these are wording and labelling errors found in review and checked against Horizon.

- **D2.31 proposals.** Described in places as having the "same signatures". They have the same signers and equivalent swap parameters, but were signed separately: different nonces, trees and bytes.
- **D2.31 upgrade time.** Given as 17:59:20 UTC, which was the script's clock after confirmation. The ledger closed at 17:59:18. All published times now say which clock they come from.
- **"Nothing moves".** Now "no tokens move": a failed transaction still costs its sender the network fee (for example 18,244 stroops for `84080dd2…`).
- **Accounts.** D2.20 combines four runs on four accounts. They are now labelled: held signature `CC2KFRNX…5ECH`, R4/R5 `CBA7ZG46…X6FA`, session key and D4 `CBKPGPGG…GDC3`, revocation `CBKJMOLO…G3KA`.
- **Units.** Swap amounts are in the tokens' smallest units. Explorers show 100 as 0.0000100.
- **Wasm count.** The build produces 18 Wasm files, not 17, since `fx-oz-threshold-policy` was added.

### D2.34 One signed entry in two transactions (testnet, read-only)

Date: 2026-12-16. `sdk/scripts/verify-onchain.ts` now fetches the envelopes of two D2.20 transactions from Horizon and compares their authorization entries.

| | `3b4473f8…` | `e1e13fe2…` |
|---|---|---|
| Ledger close time (UTC) | 2026-12-15 14:13:03 (6264066) | 14:13:08 (6264067) |
| Authorization entries | 1, 700 bytes | 1, 700 bytes |
| SHA-256 of the entry's XDR | `b4f8503f4a9d17c708b8cf2f08e3e86563851309c1923bad8a32d4cb363d7657` | identical |
| Router code in the footprint | R1 `17946cea…`, not R2 | R2 `7350268a…`, not R1 |
| Result | FAILED: `Error(Storage, ExceededLimit)`, "trying to access contract code outside of the footprint", for R2's code | SUCCESS: `swap` returned 0; 100 IN taken |

The router was replaced at 14:12:58 (ledger 6264065, `af474df4…`), so both ran after the upgrade. The first one's footprint names R1's code and not R2's, which is the on-chain trace of its having been prepared before the upgrade. The footprint is part of the transaction, not of the account's authorization entry.

Raw envelopes and diagnostic events of the key transactions are saved in `docs/evidence/tx-xdr.json` (`sdk/scripts/save-tx-xdr.ts`), because RPC keeps diagnostics for only about 7 days. `sdk/test/tx-evidence.test.ts` repeats the comparison offline and checks that it catches a different entry. SDK suite: 32 of 32.

### D2.35 Checker verdicts, snapshot completeness and a stricter installer

Date: 2026-12-16. SDK only; the contracts are unchanged.

**What was wrong.** `codepin check` printed `OK` in cases where it had not seen everything:
- if the account's rule counter couldn't be read (for example, a contract that isn't an OZ account), it saw zero rules and passed;
- any simulation error while reading a rule was taken to mean "rule removed";
- a token rule with no spending limit was not mentioned, and neither was an unknown policy;
- argument types were read from the code the target runs now, not from the pinned code.

**Now.**
- The last line is a verdict: PASS, WARN, INCOMPLETE or FAIL (exit codes 0, 0, 3, 1). FAIL wins over INCOMPLETE, and INCOMPLETE over WARN.
- A rule id is skipped only on the account's own `#3000` `ContextRuleNotFound`. The number of rules read must equal `get_context_rules_count`. Anything unreadable is listed as a gap and makes the verdict INCOMPLETE. So does finding no recognised pin.
- Each token rule's spending limit, period and recipients are reported. A missing limit and an unrecognised policy are warnings.
- Pinned functions' arguments are read from each pinned Wasm, by hash.
- The installer refuses a token rule without a spending limit unless the plan says `unlimitedSpending: true`. It also refuses limits or periods that aren't positive.

**Testnet, read-only** (`docs/evidence/check-verdicts-testnet.txt`):

| Account | Options | Verdict | Why |
|---|---|---|---|
| `CDRMJHE6…WA2P` (D2.32) | default | WARN, exit 0 | limit 300 per 17,280 ledgers; `swap` takes address arguments |
| `CC2KFRNX…5ECH` (D2.20) | default | WARN, exit 0 | same |
| the guard contract, not an account | default | INCOMPLETE, exit 3 | rule count unreadable; no pin |
| `CDRMJHE6…WA2P` | spending-limit hash set to an unknown value | WARN, exit 0 | unrecognised policy; no recognised limit |
| `CDRMJHE6…WA2P` | recipient-guard hash set to an unknown value | FAIL, exit 1 | token rule without a recognised recipient guard |

PASS is covered only by unit tests: every testnet session pins `swap`, which takes addresses, so it gets WARN. A full playground run on a fresh testnet account (`CBLOD5NU…XGCI`) gave verdict WARN and the same swap outcomes as before.

**Limits.** The reads are not atomic: the checker prints the ledger range it read, and a rule could change during or after it. Earlier log entries that say "checker OK" used the old output.

SDK suite: 40 of 40 (`sdk/test/session.test.ts`, `spec.test.ts`, `chain.test.ts`).

### D2.36 verify-onchain checks token movements and error sources (testnet, read-only)

Date: 2026-12-16. Until now the script checked only hashes and whether a transaction succeeded. For 12 key transactions it now compares what happened with a written expectation (`sdk/scripts/tx-effects.ts`; contract IDs come from the recorded runs, not from the transactions being checked):
- **Token movements:** asset, sender, recipient and amount, from Horizon's `asset_balance_changes`.
- **Error source:** the contract that raised the first contract error, and its code, from the host's diagnostic events.
- **Target:** whether `<target>.<function>` started, from the `fn_call` events.

| Tx | Tokens moved | First error | Target's function |
|---|---|---|---|
| `ecd5ebdc…` treasury control on R1 | 100 IN out, 200 OUT in | none | started |
| `84080dd2…` treasury, guarded | none | #1, guard | not started |
| `921d740b…` treasury, stock | 100 IN out | none | started |
| `3b4473f8…` held stock entry, old footprint | none | host: code outside the footprint | not reached: the router's code didn't load |
| `e1e13fe2…` same entry, re-prepared | 100 IN out | none | started |
| `8954f067…` held guarded entry | none | #1, guard | not started |
| `c9df80e2…` R4(B), `7e9d3dd7…` R5(B) | none | #1, guard | not started |
| `b37cdb6f…` session swap on R1 | 100 IN out, 200 OUT in | none | started |
| `5d9d353f…` D4a, `c91a668f…` D4b, `97d73fdb…` D4 on v0.8.0 | none | #4106, pin | not started |

All match (`docs/evidence/verify-onchain.json`). A failed transaction can't move tokens, so for the rejected rows the informative part is the error source and the target not starting.

**Saved copies.** RPC keeps diagnostics for about 7 days. The script falls back to `docs/evidence/tx-xdr.json` after that, and while RPC still has them it checks that the two agree. The first run reported 8 differences. Three passes over all 21 saved transactions showed that the only event that ever differs is `core_metrics.invoke_time_nsecs`, which each RPC node measures itself. The comparison skips that one metric.

`sdk/test/tx-evidence.test.ts` repeats the error and call checks offline, and checks that a wrong code, wrong raiser, started target or missing movement is caught. SDK suite: 42 of 42.

### D2.37 Treasury walkthrough on Pages, and a shorter README

Date: 2026-12-16. No new testnet transactions; the walkthrough shows the D2.31 run.

**Walkthrough** (`sdk/playground/walkthrough.ts`, https://karagozemin.github.io/CODEPIN/#walkthrough). Five steps: pending proposal, approved code hash, router upgrade, the two outcomes, balances. Each links its testnet transaction.
- It has no script, no keys and no server: radio inputs and CSS switch the steps, so the rule that the site must not contain a `<script>` still holds. Without CSS, all five steps are shown.
- Amounts, hashes, outcomes and times are read from `docs/evidence/treasury-testnet.json` and `recorded.json` at build time. The build stops if the run's outcomes don't match the text.
- Steps 1 and 2 describe off-chain signing, which has no transaction. They link the treasury's deployment and the earlier guarded control swap, and step 1 says why.
- Reading time is an estimate: 330 words without the small notes, about 86 seconds at 230 words a minute. It wasn't timed with readers.

**Checks run** (local, 2026-12-16):
- `npm run offline` in `e2e/`, in Chrome with JavaScript switched off for the walkthrough: one step visible at a time, 1 to 5 by clicking Next, then back to 4 with the arrow key. Screenshots: `docs/evidence/playground-screenshots/walkthrough-2.png` to `walkthrough-5.png`. The step layout was also looked at by eye at 390 px wide.
- SDK suite: 44 of 44. New tests: a missing walkthrough link is caught, a run with other outcomes is refused, and `docs/verification.md` lists every transaction that `verify-onchain.ts` checks.
- `verify-onchain.ts` with the treasury's deployment added to its list: all match.

**README.** The table of measured claims and the transaction tables (current and historical) moved to `docs/verification.md`, with four rows added that the script already checked or now checks: the treasury's deployment and control swap, `3b4473f8…`, and D4 on the kit's v0.8.0 account. The README went from about 42 KB to 25 KB. The Timeline section is unchanged.

**Wording follow-up (2026-12-16).** "About 90 seconds" could be read as the length of the run. The walkthrough is now called a 90-second read, and the page and README say that the run took about 30 minutes, with signer 2 signing about 30 minutes after signer 1. Each signing time is marked "(client time)" where it appears. The headline now says "a changed executable of the called contract", because contracts that the target calls in turn aren't checked. No result changed. With the added times the walkthrough is 340 words, about 89 seconds by the same estimate. SDK suite 44 of 44, site check and the offline browser run pass.

### D2.38 Longer testnet lifetimes, and shared policies for the app (testnet)

Date: 2026-12-16.

- `sdk/scripts/extend-ttl.ts` extended the guard, the pin, the fixtures and their Wasm: 14 ledger entries in one transaction, `6f873593d76379daf61427d394d552b8c18e3176ef0613e2c608095040979e04` (ledger 6273363). They now live until about June 2027 at the current ledger rate. Evidence: `docs/evidence/extend-ttl-testnet.json`.
- `sdk/scripts/deploy-app-policies.ts` deployed the two OpenZeppelin policies that the app's session keys use: recipient_guard `CALOASHIS6YLPDSCMUZHLEAD6O6HTKQL7Q5U337USGJCI3NKCJMMVFVQ` and spending_limit `CDFKFG3CT5KFSGWZV72DW2ZHBBFXUSPHYUVPHWYTAMCYF7RD45YKV247` (`deployments/testnet-app.json`).

### D2.39 Web app, end to end (testnet, app served from localhost)

Date: 2026-12-16. `npm run app` in `e2e/`: the production build of `app/`, served on localhost, in headless Chrome 159 with a virtual WebAuthn authenticator. The transactions are real testnet transactions.

**Result:** 38 of 38 checks passed, in 209 s. Evidence: `docs/evidence/app/local/` at commit `07ca7d0` (`run.json` and 57 screenshots). The D2.40 run replaced those files.

| Step | Result | Tx |
|---|---|---|
| Create the wallet with a passkey, deploy the router and two tokens | one click, 30 s | account `e09eb9c3b63a3560cb46c7e3a36565aee2005b2c127c99a5a47c6b8934d12102` |
| Sign the same swap twice, normal and pinned; nothing sent | two signed approvals | none |
| Replace the router's code | `17946cea…` to `7350268a…`; the app shows both hashes before sending | `84e4f137643714cf070eb0de5680ff5391a9037fd02eaa4cd5860c1d556fd322` |
| Send the normal signature | executed on the new code: 100 TUSD paid, nothing received | `fe810fde66f9553be68c0dbcd958c2710547fc7c07626c52b45ba3ca3be99d29` |
| Send the pinned signature | failed on chain with #1, balances unchanged | `c819cb6730fdefd2f7c896724a252c70e4489c91b38f72031fc0c07b76a95516` |
| Session key | installed, `codepin check` verdict WARN; refused with #4106 after a replacement; revoked | see `run.json` |
| Connection lost after sending a pinned swap | stays open with its hash; after a reload the result is read from the network | `680afdb7870343e4c682f0c5952f1177b0a286360f76de24052ebe76ada5bb95` |

**Errors provoked by the test:** friendbot rate limit (HTTP 429), passkey prompt cancelled while creating and while signing, RPC unreachable, invalid contract ID. The browser's responses were intercepted for the rate limit and the RPC failure; the testnet services didn't fail. Each shows its own message, and the same step can be tried again.

**Also checked:** the browser contacted only the app, the testnet RPC, friendbot and the GitHub API; no script errors; no sideways scrolling at 1024 and 390 px. App unit tests: 11 of 11 (in a clone without built Wasm, 10 pass and the Wasm metadata test is skipped). Typecheck and production build pass.

**Earlier failures.** An earlier run was reported as exit 0 because its output went through `tail`; the script had crashed while removing a request interception. The exit code is now read from the script itself. The runs also found two app bugs, both fixed: "Check the result" looked before the ledger had closed, and a later approval moved the walkthrough back a step.

**Not tested:** a passkey on a physical device, Safari, Firefox, and any hosted copy of the app. A passkey belongs to the domain where it was made, so a wallet made on localhost can't sign on a hosted copy.

### D2.40 Hosted app and the transaction list (testnet)

Date: 2026-12-16. The app is hosted on Vercel, now at https://codepin-app.vercel.app/ *(this run used its earlier address, see D2.42)*. The walkthrough now shows each transaction as it lands and ends with a list of all of them, each linked to the explorer. The same end-to-end test as in D2.39 ran on this version twice, again in headless Chrome 159 with a virtual WebAuthn authenticator. It has one new check: the list links the run's 9 transactions, in order.

| | From localhost | From the hosted app |
|---|---|---|
| Checks | 39 of 39, 204 s | 39 of 39, 229 s |
| Passkey's relying party | `localhost` | `codepin-nu.vercel.app` |
| One click to a ready wallet | 31 s | 33 s |
| Router's code replaced | `597c3058e9cfc1b7c87ec3200bcd39adcb79e2dbec495ab6ee204c9220766c51` | `948a3dbf4c130023e8f4f0c14073f6a7a62a0f54bd884b02d36552900eaa7c39` |
| Normal signature: 100 TUSD paid, nothing received | `afbe80f7a33f49ce07c52e94e926f34d0d4e0411cdfaadb31cd641d7a41b6df8` | `d70d02af5860dc2a9d0b9e2bead5ff9f710640069a5f38cfca86b0d40f83f0f0` |
| Pinned signature: failed on chain with #1, balances unchanged | `a0b6043030d3235a17afb5d5fa7c683355316d8ecefdb7cae1a39bf28d75004f` | `88e3cd5320b2d596f6ca2d8cb09f52cdee3967c74f7487d9ed4bfb82059eff8d` |
| Evidence (`run.json`, 59 screenshots) | `docs/evidence/app/local/` | `docs/evidence/app/live/` |

Before the hosted run, the test waited until the site served the same entry file as the local build. App unit tests: 12 of 12. SDK suite: 44 of 44.

**Not tested:** a passkey on a physical device, Safari and Firefox.

### D2.41 Walkthrough by hand with Touch ID, on the hosted app (testnet)

Date: 2026-12-16. The project owner completed the walkthrough on the hosted app, now at https://codepin-app.vercel.app/ *(this run used its earlier address, see D2.42)*, in Chrome on a Mac and approved the passkey prompts with Touch ID. Two things rest on the owner's report: the use of Touch ID and the final screen ("It doesn't fit.", balance 900.00 TUSD, seen in a screenshot that isn't published). The transactions were then looked up on testnet from the router's address. This was the version before the transaction list (D2.40).

| Closed at (UTC) | What | Result on chain | Tx |
|---|---|---|---|
| 04:23:53 | Passkey wallet `CBOZSSELYKOMHMG7JXDKNHBOPXWGEJTRXEH5GTGRHYZERIKDIMJTMPTU` deployed | success | `165ed72cf9f767ba67c7b301a3f048ae4116532abf2d3bd4ae681f08e7a4ee00` |
| 04:24:48 | Code of router `CAZVFHJ5X6UQBU3M2K4RAHLNGCFYRDIESWJXFKJ7252IGYPFLSVI2IRM` replaced | success | `dc455d30b3fd5d4e7feb1eb2a6c24d3cd67ec442b5df544f94315f82157b1b2c` |
| 04:24:58 | Normal signature sent | success: 100 TUSD to the router, no other token movement | `e3d7de5a3cb9bfa98a90a61b9ea27b0dd74236056d4910133d7e313c666eed88` |
| 04:25:08 | Pinned signature sent | failed: the first contract error is #1 from the guard, and the router's `swap` didn't start | `6c4f5bc1a3994a9bcc5a341386f1b026a163dc55c6ab61217a4749b57d2bbe74` |

From the wallet's deployment to the refusal: 75 seconds.

**Not tested:** other devices and authenticators, Safari and Firefox.

### D2.42 New app address, README restructure and ARCHITECTURE.md (testnet)

Date: 2026-12-16.

**App address.** The app is now at https://codepin-app.vercel.app/. The address used in D2.40 and D2.41, `codepin-nu.vercel.app`, answers with a 307 redirect to it. A passkey belongs to the domain where it was made, so accounts created at the old address can't sign at the new one. The end-to-end test of D2.40 ran again at the new address, in headless Chrome 159 with a virtual WebAuthn authenticator: 39 of 39 checks, 223 s, and the passkey's relying party was `codepin-app.vercel.app`. The outcomes were also looked up on Horizon:

| Closed at (UTC) | What | Result on chain | Tx |
|---|---|---|---|
| 05:10:48 | Router's code replaced | success | `fa5b6a3b884e4cbcf15628d30560a3bef4abf86fec9ac5ed70b49707a0d32b5b` |
| 05:10:58 | Normal signature | success: 100 TUSD paid, nothing received | `5b2107aa4926d922fdbeb96f358c59a6c0c9a81fe095b55d68f87dde37966dc4` |
| 05:11:08 | Pinned signature | failed with #1, balances unchanged | `d247535c08208a0bae2b191d61ac98baad49557051212daaf8ed905e5dc76b3c` |

Horizon gives the success or failure and the close time; the error code and the balances are the app's own readings from the RPC server, in `docs/evidence/app/run-codepin-app.json`. No screenshots were kept from this run; those in `docs/evidence/app/` are from D2.39 and D2.40 and show the app before its logo changed.

**Documents.** `ARCHITECTURE.md` is new, and the README is shorter. Sections that left the README:

| Was in the README | Now in |
|---|---|
| Treasury story with times; the one-signer relayer case | `docs/treasury-run.md` |
| "The problem, in one signature"; rebuild and attestation steps; contract table with hashes | `docs/verification.md` |
| Prerequisites, pinned versions, fixtures warning, testnet scripts, wallet kit | `docs/development.md` |
| Glossary | `docs/glossary.md` |
| What the installer, checker and revocation cover; future work | `ARCHITECTURE.md`, sections 5, 7 and 10 |

The README's Timeline section is unchanged. Earlier entries in this log that name README sections refer to the README of their date.

**Checks on the documents.** A script compared the hashes, contract IDs, error codes, section numbers and Rust test names in the README, `ARCHITECTURE.md` and the moved pages with this log, the test sources and `docs/evidence/`. Nothing was without a source. Besides the app's address, no mismatch was found. All external links returned HTTP 200, and all relative links and anchors resolve. The five Mermaid diagrams (one in the README, four in `ARCHITECTURE.md`) were opened on github.com and render there. SDK suite: 44 of 44.

SEP-55 and SEP-58 both have the status Draft, and CAP-68 and CAP-85 are Final, as read on this date.

### D2.43 README snippet, design input and the credited probe patch

Date: 2026-12-16. No new testnet transactions.

- **README snippet.** The code under "Use it in your app" is in `examples/guarded-call/guarded-call.ts`. `npm test` in `sdk/` now compiles that file, and two new tests check that the README shows the same code, and that the entry it signs has `guard.call` as its root with the expected hash, and the swap and the token transfer as its children. SDK suite: 46 of 46. The snippet itself was not submitted to testnet; the same calls were in D2.20 and D2.31.
- **Probe patch.** `docs/evidence/kalepail-self-swap.patch` is the patch from D2.3 with a header naming its author. `git apply --check` accepts it on `rs-soroban-env` v28.0.2 (`5061e9c`) and v30.0.1 (`59925c1`). The test itself was not run again; its results are in D2.3.
- **Design input.** `docs/design-input.md` records who gave feedback, what changed, and where the evidence is. It replaces the unnamed entries in `docs/ab-decision.md`, section 3.1, as the current record.
- **Old app address.** `codepin-nu.vercel.app` still redirects (307) to `codepin-app.vercel.app`. The places that still name the old address are this log (D2.40 to D2.43) and `docs/evidence/app/live/run.json`, the raw record of D2.40.
- **Sources read for the documents.** CAP-68 is Final, protocol 23, created 2025-01-17. CAP-85 is Final, protocol 28, created 2026-06-30. CAP-90 is a Draft for protocol 31, created 2026-10-21.

### D2.44 Correction after external review: the kit's mutation check

Date: 2026-12-16. Local, no network, no testnet transactions.

**What was wrong.** `examples/smart-account-kit/README.md` said that the kit's mutation check doesn't block the guarded call because "its root is `guard.call`, not a call on the account". Tyler van der Hoeven (kalepail) reviewed the example and pointed out that the reason is wrong. The results of D2.30 and D2.32 don't change.

**What the kit does.** Read in `smart-account-kit` 0.11.1, `assertWalletMutationIntent` in [`src/kit/auth-payload.ts`](https://github.com/stellar/smart-account-kit/blob/v0.11.1/src/kit/auth-payload.ts#L88). It visits every call in the authorization tree and collects those on the signing account whose function is `execute`, `upgrade`, or a signer, policy or context-rule change. With none, it returns. With one or more, the generic signing methods refuse. The admin methods accept exactly one, at the root, if it matches the transaction's own call.

**Measured.** `npm run mutation-check` in `examples/smart-account-kit` gives three trees to the kit's `signAuthEntryWithSigners` (output: `docs/evidence/smart-account-kit-mutation-check.txt`):

| Tree | Result |
|---|---|
| `guard.call` → `router.swap` → `token.transfer` (`guardedCall`) | signed |
| `account.execute` → `token.transfer` (`sessionExecute`) | refused: `ValidationError`, code 7003, "Refusing a smart-account mutation on a generic signing path. Use the dedicated admin signing method." |
| `guard.call` → `account.execute` (made up for this test) | refused with the same error |

So the guarded call is signed because nothing in its tree calls an account admin function. The third tree has the same root and is refused.

The refusal of `execute` is the limitation listed in D2.30. The kit's README documents it and points to `kit.multiSigners.adminOperation()`, which signs and submits in one call. That method was not tested here.

**Issue.** Opened on 2026-12-16 as [stellar/smart-account-kit#51](https://github.com/stellar/smart-account-kit/issues/51), after a search of the repository's open and closed issues for `execute` and `signAuthEntryWithSigners`. The closest, #13 (closed), asked for signing without submitting for token payments. The repro in the issue was run from its final text and gives the error above.

### D2.45 Fresh clones, run times and a cut-off RPC answer (testnet)

Date: 2026-12-16. One Mac, one internet connection. Every time below was measured once, unless noted.

**`make app` from a fresh clone.** An empty npm cache, and only Node.js 24, git and `make` on the `PATH` (no Rust, no stellar-cli):

| Clone | Commit | Clone | Install and start | Page served after |
|---|---|---|---|---|
| full | `acae618` | 204 s | 41 s | 246 s |
| `--depth 1` | `89657ea` | 18 s | 19 s | 37 s |

The clone time depends mostly on the connection: timed on their own, full clones took 188 and 189 s, and another `--depth 1` clone took 62 s. The two rows also differ in install time, so the whole difference isn't due to `--depth 1`.

**End-to-end test** (`e2e/app.e2e.ts`, headless Chrome, virtual WebAuthn authenticator) against those servers and the hosted app:

| Run | Result | Normal signature after the code change | Pinned signature |
|---|---|---|---|
| Full clone, first | **FAILED** after 22 passed checks: timeout waiting for the session key to be revoked | success: `fbe3236ffd3b8eff645fc75398bcb0049c848f7aad55b68681b5e6372f4a222a` | failed, #1: `f1a7e73fbd1048ab3bd4bdfbff7965915d634afb25511875bcec244ca69c835c` |
| Full clone, second, nothing changed | 39 of 39, 321 s | success: `cf3515198f383c4a96a995a13d299c7fdc7b453efb75c90dcc017e171db81137` | failed, #1: `79a84ae1f1306f80ffb127c91abf4d9a18dec4d3a1b71f8dc78d143ab2863002` |
| `--depth 1` clone, with the fix below | 39 of 39, 232 s | success: `adb1a86b0a9abe2420596eeb51912fe628aa9e1c7944ea42483908a74087545c` | failed, #1: `b0982f50a7862f4650903652ac87e1d5adfaa77d9a045543869cfe8c065f03db` |
| https://codepin-app.vercel.app/, after the fix was pushed | 39 of 39, 227 s | success: `dbbabeded341373baf4142ce378f432e946591fdd0cd51653be8b04aeacef9e2` | failed, #1: `05d31ea6d272ba4fcfbade66a8ccba68771bfaa472c73f3eeea19753be1dd21e` |

Success and failure were looked up on Horizon; the error code is the app's own reading from the RPC server. Records: `docs/evidence/app/run-fresh-clone-1-failed.json`, `run-fresh-clone-2.json`, `run-fresh-clone-3-shallow.json`, `run-codepin-app-2.json`.

**The failure.** The app showed "Cannot convert undefined or null to object" when the session key was revoked.
- It did not come back in 10 rounds of installing and revoking a key, nor in 4 rounds of restoring the code and then revoking.
- A local server that cuts an RPC answer off halfway gives exactly this error: the HTTP client in `@stellar/stellar-sdk` 17.4.0 hides the lost connection, and the SDK then reads a missing answer.
- So the failure is consistent with a dropped connection. The original answer was not captured, so this is the likely cause, not a proven one.
- **Fix:** the app now says that the connection dropped and to try again. A new test cuts a real HTTP answer short and checks the message. App suite: 13 of 13.

**Other commands** in the full clone:

| Command | Result | Time |
|---|---|---|
| `make verify-onchain` (Node.js only) | 49 checks ok, none failed | 18 s |
| `make demo` | packages and 18 Wasm files built, page served | 30 s |
| `make demo-cli` | scenario completed on testnet, with the outcomes of D2.14 | 130 s |
| `make test` | Rust 59, SDK 46, app 12 (before the new test), guard import check: all pass | 72 s |

The last three used Rust packages that were already downloaded, and stellar-cli 27.0.0. `make test` ran without debug info and incremental builds, to save disk space. A first build on another machine takes longer.

**Makefile.** `make app`, `demo`, `demo-cli` and `test*` now install packages and build Wasm when they are missing, and `make verify-onchain` is new.

### D2.46 The SDK on npm (testnet)

Date: 2026-12-16.

**Published.** [`codepin-sdk` 0.1.0](https://www.npmjs.com/package/codepin-sdk), from a local machine at commit `a8c3cb2`, by the npm account `kaptan_web3`. It has 27 files: the compiled JavaScript and type declarations, the README, the license and `package.json`. Shasum: `609226b45672c82e54deb385edee97fc04677759`, the same locally and in the registry. It was not built by CI and has no npm provenance attestation, unlike the deployed contracts. For the first minutes npm served a placeholder, `0.0.0-stage`; that version isn't ours.

**Changes for the package.** The SDK read the guard and pin addresses from `deployments/testnet.json`, which an installed package doesn't have. They are now in the code, and a test checks that they equal that file. Another test checks that the package README shows the tested snippet. SDK suite: 48 of 48.

**Run from npm.** `npm install codepin-sdk` in an empty folder with an empty npm cache; it brought `@stellar/stellar-sdk` 17.4.0. `docs/evidence/npm-package-check.mjs` puts the two code blocks of the installed README, unchanged, into a script. The script passes TypeScript's strict check and then ran on testnet. The account, router and tokens were new and were created beforehand with this repository's playground code; the signing, simulation and submission used the installed package. Guard: the published one.

| Step | Result | IN, OUT of the account | Tx |
|---|---|---|---|
| Guarded swap while the router runs the reviewed code | SUCCESS | 1000 → 900, 0 → 200 | `3a809d26ed08f0c431cef96c5e90a4dba8f89dbee0c68263c24ae20ae5f3ee91` |
| Router replaced with the malicious fixture | SUCCESS | | `b2334d557cec5d5c1a43157e4912ff23b95395ffff7261be7930c6472ce67f08` |
| Second guarded swap, signed and prepared before the replacement, sent after it | FAILED; the same entry simulated again gives `Error(Contract, #1)` | 900, 200 (unchanged) | `7a219652725557a337c76035e7f64e10b22660d418e68ba989c39f909b8956c3` |

`npx codepin-sdk check` also ran from the installed package. It reported INCOMPLETE, as it should: this account has no session key.

Output: `docs/evidence/npm-package-testnet.json`. The session-key functions were not run from the npm package.

### D2.47 Fixes after the second independent review

Date: 2026-12-16.

**Attestation lookup.** Every CI run that builds the same bytes adds an attestation, newest first, 30 per page. The lookup read only the first page and reported the first match. By now 49 attestations match each contract, so the first page no longer includes commit `8e435cc`, which the contracts were deployed from.
- The lookup now reads every page, lists all matching commits and requires the deployed one.
- The output and the docs say that it reads the provenance statement, and that `gh attestation verify` is the full check, with the signature.
- The web app shows the deployed commit for the guard and the pin, and how many other builds gave the same code.

**`make verify-onchain` (testnet, read-only).** It now ends with where each result came from. In this run everything matched, and nothing was taken from the saved copies: contract code and transaction errors came from RPC, outcomes and token movements from Horizon, provenance statements from GitHub. Output: `docs/evidence/verify-onchain.json`.

**Makefile.** The Wasm now depends on the sources of the contracts and fixtures. Before, `make test` built it only when it was missing, so after a contract change it would have tested the old Wasm. Dry runs: with nothing changed, `make -n test` schedules no build; `make -n -W contracts/codepin-guard/src/lib.rs test` schedules `./scripts/build-fixtures.sh` before the tests.

### D2.48 Quickstart from an empty folder (testnet)

Date: 2026-12-16.

`examples/quickstart/quickstart.mjs`, run with Node.js 24.22.2 in an empty folder after `npm install codepin-sdk`, which installed version 0.1.0 and `@stellar/stellar-sdk` 17.4.0. It was copied there from this repository; nothing else was. It makes its own keys, funds two with friendbot, and creates the account, verifier, router and tokens, from code already on testnet. It ends with an error unless the guard refuses with #1.

| Step | Run 1 | Run 2 |
|---|---|---|
| Guarded swap while the router runs the signed code | SUCCESS `28dae8a5c9045d39cf2cf1a164293f287b99a7080e33dac13c6913c229df37bd` | SUCCESS `edae5993aa945987435c2a9baaed44efaf99c47696772f6618215336f4ebcc27` |
| Another account replaces the router's code | SUCCESS `8508f32afcd949abd52e83f10b4848eb9f8fad714ef147e8fabb98718ae9def1` | SUCCESS `b8aeff6fbbd53eb256344ce26a1551e8fdfbad02d7ea5ada3a34886e9a8a8bf1` |
| Second guarded swap, signed and prepared before the replacement, sent after it | FAILED, #1 `93c1b9ac7a55a3e809cde5161cd5cd406fd64966bc6c39bfdd5e5e972160e7f1` | FAILED, #1 `7669c7bd8299b88997dd87958afddcb6c780a48253e18f3e006c9c09c3e074b1` |

In both runs the account went from 1000 IN and 0 OUT to 900 and 200 with the first swap, and the failed one moved nothing. Run 1 took 63 seconds without the install; run 2 was not timed. Output of run 2: `docs/evidence/quickstart-testnet.txt`.

The account and verifier code would have been archived in about 5 days, so its lifetime was extended to about 173 days, as in D2.38: `d88aa99652b6045211ea1e90ecd76d4cf0664b0f5dc49d0f5bcdcadd42401045`, `docs/evidence/extend-ttl-quickstart-testnet.json`.

A new test checks that the script imports only names the SDK exports. SDK suite: 52 of 52; app suite: 13 of 13.

### D2.49 What the guard costs (testnet)

Date: 2026-12-16. `sdk/scripts/measure-overhead.ts`; output with full hashes: `docs/evidence/overhead-testnet.json`.

The same swap (100 IN for at least 190 OUT), direct and through the published guard, alternating, five of each. Both used the same OpenZeppelin account with one Ed25519 signer, the same router, tokens and submitter, and signatures valid for 1,000 ledgers. All 12 transactions succeeded, including one warm-up of each kind. The warm-ups are not counted: the first swap creates a token balance entry and cost 1,729,205 stroops.

| One swap, testnet | Direct | Guarded | Added by the guard |
|---|---|---|---|
| Fee | 15,726 stroops | 17,374 stroops | +1,648 stroops (+10.5%) |
| CPU instructions | 3,401,978 | 4,163,148 | +761,170 (+22.4%) |
| Bytes read from disk | 0 | 0 | 0 |
| Signed authorization entry | 700 bytes | 1,092 bytes | +392 bytes (+56.0%) |
| Ledger entries read | 15 | 17 | +2 (+13.3%) |
| Ledger bytes written | 968 | 968 | 0 |
| Memory bytes | 3,739,114 | 3,773,726 | +34,612 (+0.9%) |
| Whole transaction | 2,140 bytes | 2,784 bytes | +644 bytes (+30.1%) |

All five runs of each kind gave the same values, so these are not averages.

- **Fee:** how much the submitter's balance dropped. It equals the fee in the transaction result.
- **CPU, memory, reads and writes:** the host's `core_metrics` events for each transaction, so they are measured, not the limits declared in advance.
- **Sizes:** the XDR of the signed entry and of the signed transaction.

Direct: `7fb36986…`, `e6f5245d…`, `753bbc67…`, `da61f745…`, `ad8b8ad9…`. Guarded: `aa5aa615…`, `41470e2b…`, `824c7db3…`, `38dcd3b9…`, `8b071812…`.

Not measured: other targets, several signers, the session pin, or mainnet fees.

### D2.50 codepin-sdk 0.1.1 on npm (testnet)

Date: 2026-12-16.

**Published.** [`codepin-sdk` 0.1.1](https://www.npmjs.com/package/codepin-sdk/v/0.1.1), from a local machine at commit `b54ed7e`, by the npm account `kaptan_web3`. Shasum: `5742309ffd475ffbd37b6fcacb94104342621915`, the same locally and in the registry. The file list is the same 27 files as 0.1.0. Two things changed: the README has the quickstart, and the attestation lookup reads every page (D2.47). Like 0.1.0, it was not built by CI and has no npm provenance attestation.

**Quickstart with it.** In an empty folder with an empty npm cache and Node.js 24.22.2, `npm install codepin-sdk` installed 0.1.1 and `@stellar/stellar-sdk` 17.4.0. The script was then downloaded from GitHub with the README's `curl` command and run. Outcomes were looked up on Horizon; the error code is from the transaction's diagnostic events, read by the script.

| Step | Result | IN, OUT of the account | Tx |
|---|---|---|---|
| Guarded swap while the router runs the signed code | SUCCESS | 1000 → 900, 0 → 200 | `8d183407434074ccfdbd8782bab93750dc2b1e5f7eb61fb773ac31cd9bc73b85` |
| Another account replaces the router's code | SUCCESS | | `45b34d7184936913eb2acb4ce27c1493929b88cd03fbd678c85b7a585b5024c8` |
| Second guarded swap, signed and prepared before the replacement, sent after it | FAILED, #1 | 900, 200 (unchanged) | `13c46635600f8ab05b90ad8a5bee442adb88cb004cde748e5ffca49572b34a3b` |

Output: `docs/evidence/quickstart-npm-0.1.1-testnet.txt`.

### D2.51 Issue on OpenZeppelin/stellar-contracts

Date: 2026-12-16. No new test.

Opened as [OpenZeppelin/stellar-contracts#1028](https://github.com/OpenZeppelin/stellar-contracts/issues/1028): the scenario (R1, D2.31), why a policy on the target's own rule isn't enough (R2, R3), the guard and the pin with their limits (D7, D7b, D8) and the guard's cost (D2.49), and two questions for the maintainers.

Before that, the repository's open and closed issues and pull requests were searched for `wasm`, `executable`, `upgrade policy`, `wasm hash`, `context rule` and `pin`, among others. None covers pinning a call's target to a Wasm hash. The closest, #1016 (open), proposes a policy that narrows a rule by function and argument, not by code; the new issue links to it. OpenZeppelin's `main` at `a3725b8` was also read: `execute` still authorizes before it calls the target, and a `CallContract` rule still holds only an address.

## 2026-12-27 — Published SDK with a separate Stellar relayer (testnet)

Codex ran this developer integration check at the project author's request. The agent had seen the project and its documentation. Both wallet signers and the relayer were generated for the test. This demonstrates package interoperability only. No outside wallet team or customer participated.

### Published quickstart

In an empty directory with Node 24.22.2 and npm 11.19.1, the following commands installed `codepin-sdk` 0.1.1 and `@stellar/stellar-sdk` 17.4.0. The install took 10.5 s and the script took 59.5 s, each measured once. The downloaded file matched the copy at `b30b2ad` byte for byte by SHA-256.

```sh
npm install codepin-sdk
curl -O https://raw.githubusercontent.com/karagozemin/CODEPIN/main/examples/quickstart/quickstart.mjs
node quickstart.mjs
```

| Testnet step | Ledger | Result and wallet balances in base units | Transaction |
|---|---:|---|---|
| Guarded swap | 6476129 | SUCCESS. IN 1,000 → 900 and OUT 0 → 200 | [92de1db0](https://stellar.expert/explorer/testnet/tx/92de1db0c3f550ebfbb9b81ad9391bff9bcf003ab7dbbb4f68738acfcf27851e) |
| Test router changed | 6476130 | SUCCESS | [43709984](https://stellar.expert/explorer/testnet/tx/43709984cd4f377711b4bd9cb9cb240e1806bb3c7b0d678285f99b27be5afde0) |
| Previously signed swap sent after the change | 6476131 | FAILED as expected. Guard error #1. IN 900 and OUT 200 unchanged | [c7e91dae](https://stellar.expert/explorer/testnet/tx/c7e91daec06456ca6b63c0b83a0f28785d350ad9810f4e9b0b226e29d83d1050) |

The quickstart exited 0. Horizon confirmed the three statuses and token movements. A separate RPC diagnostic check initially failed in the reviewer's decoder when it treated the contract ID as raw bytes. Reading the SDK's decoded event field directly identified error #1 from the published guard. The quickstart itself needed no edits.

### Two signers and a separate fee payer

In another empty directory, the [test script](evidence/wallet-relay-check.mjs) used the published packages and the quickstart's public testnet Wasm hashes. It imported no repository modules. To repeat, copy only the script into an empty directory and run the following commands there.

```sh
npm install --save-exact codepin-sdk@0.1.1 @stellar/stellar-sdk@17.4.0
node wallet-relay-check.mjs
```

The test created an [OpenZeppelin account with two distinct signers](https://stellar.expert/explorer/testnet/tx/f2eabab95b50e79a23a79f201bde14087e278d41e99609e8c952b38ac3ae0a7c) and an empty policy map. Both Ed25519 keys signed in the same process. The requested swap was 37 PAY for at least 73 GET, in test token base units. The wallet passed one serialized operation to a child process through stdin. The child imported only Node built-ins and the Stellar SDK, funded its own fee payer, prepared the transaction, signed it and submitted it.

**PASS on testnet.** The [relayed swap](https://stellar.expert/explorer/testnet/tx/9e331dc70ded22735b35a0c48a8c5b5257f0e5219daa1a24dc243bb783c51b4c) succeeded at ledger 6476148. The on-chain envelope contained the same 1,272-byte authorization entry as the operation the relayer received. The two signer records were present. The fee payer differed from both signers and the setup payer. PAY went from 500 to 463 and GET from 0 to 74. The balance assertions and a separate Horizon check agreed. The script exited 0 after 50.3 s including setup.

The published CLI was also run against that wallet, with the relayer as a read-only simulation source.

```sh
npx codepin-sdk check CBG2V3UUQ45BDQVVRAUORA5FOVWFUZD2WATDRYG5COF45IYKEWHO4S6H --source GAM6QLSKGGHATL4HNN33ECU3EVDZJOA54XUBF3VQVQRK3KJKL6VC5462
```

At ledger 6476150 it reported `INCOMPLETE NO_PINNED_RULE` and exited 3, consistent with an account using only the one-off guard. The separate relayer test covered a successful swap on unchanged code. Only the quickstart exercised refusal in this run.

## Stellar authorization comparison

**2026-12-27, testnet, read-only.** For the [architecture comparison](../ARCHITECTURE.md#comparing-stellar-implementations), Codex fetched the transactions linked in the READMEs of [Ancla](https://github.com/Psybre/Ancla/blob/c2f991bc5bedf5aaa937e7c4b6a8c6cd7c2295a3/README.md), [Linchpin](https://github.com/promise-paula/linchpin/blob/11722d7a25449fa76f7e4e1eef3d2dcd007f939e/README.md) and [Void If Altered](https://github.com/Driedsandwich/void-if-altered/blob/9c949ee4f1630cf527c531d49b3b677b4119832c/README.md). Horizon returned matching hashes for 8, 5 and 3 distinct transactions respectively. No external project was built or executed.

For the examples below, the reviewer decoded Horizon's `envelope_xdr` with `@stellar/stellar-sdk` 17.4.0 and inspected the first operation's authorization root. The credential is the type present in that transaction. Other clients and calls may use different credentials.

| Project and transaction | Ledger | Credential | Root and relevant arguments |
|---|---:|---|---|
| [Linchpin](https://stellar.expert/explorer/testnet/tx/6259b0b0030ef8bf63eba7fd05129a61139e501a0dd75ff17e07883521ea6fd1) | 6391591 | Source account | `call` with a 32-byte reviewed hash |
| [Void If Altered](https://stellar.expert/explorer/testnet/tx/c3c145818791fc43b80d7c62603f748f7ccabfed742034927b331d5b8c697da1) | 6420502 | Address V2 | `call` with two code pins and one token balance limit |
| [Ancla](https://stellar.expert/explorer/testnet/tx/ee44cbd4cfca6f9e01cf682794164669a7bc648535d00786db3560450217d44b) | 6185484 | Address V2 | `withdraw` with one i128 amount |
| [CODEPIN treasury](https://stellar.expert/explorer/testnet/tx/84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b) | 6267143 | Address | `call` with a Wasm executable containing a 32-byte hash |
| [CODEPIN session](https://stellar.expert/explorer/testnet/tx/5d9d353ffea909b5b5538e2420a24dc7a85a879143a31b75f3ee26fbb1b9dd0d) | 6264104 | Address | `execute` with the target address, function and argument vector |

All five transactions above have `successful: false` on Horizon. The comparison concerns the contents of the approvals. Transaction status alone cannot identify the reason for a refusal.

To inspect any row, run this in `sdk/` with its dependencies installed, replacing `<hash>` with the full transaction hash.

```sh
node --input-type=module - '<hash>' <<'JS'
import { xdr, scValToNative } from "@stellar/stellar-sdk";
const response = await fetch("https://horizon-testnet.stellar.org/transactions/" + process.argv[2]);
if (!response.ok) throw new Error("Horizon HTTP " + response.status);
const { ledger, successful, envelope_xdr } = await response.json();
const tx = xdr.TransactionEnvelope.fromXDR(envelope_xdr, "base64").value.tx;
for (const entry of tx.operations[0].body.value.auth) {
  const root = entry.rootInvocation.function.value;
  console.dir({ ledger, successful, credential: entry.credentials.type,
    fn: String(root.functionName), args: root.args.map(scValToNative) }, { depth: 5 });
}
JS
```

The command above was run for all five rows. The ledger, status, credential type and root function matched each row. A local comparison script initially converted the label “Source account” to `Sourceaccount`. Correcting its capitalization to `SourceAccount` resolved the mismatch without changing the decoded data.

**Local documentation checks, 2026-12-27.** In `sdk/`, `node --import tsx --test test/readme-snippet.test.ts test/package.test.ts` passed 5 of 5 checks, including the README signing example. No contract code changed.

## Submission fact sheet

**28 December 2026 (UTC+3) · Stellar testnet · automated verification by Codex.** The [guard](../contracts/codepin-guard/src/lib.rs) checks the signed Wasm hash immediately before calling the target. The [session pin](../contracts/codepin-pin/src/lib.rs) checks a hash from an account rule.

| Five observations for judges | Evidence |
|---|---|
| 1. An ordinary authorization survived a router upgrade. Two transactions carried the identical 700-byte entry. The first failed on its footprint, the second ran on the replacement. | [Envelope comparison](verification.md#one-signed-entry-two-transactions) · historical pair, footprint diagnostic archived |
| 2. In a 2-of-3 test treasury, the ordinary approval spent 100 input base units for zero output. The separately signed guarded swap moved no tokens. | [Treasury records](treasury-run.md) · historical pair, transfers rechecked live |
| 3. In the hosted passkey demo, the wallet paid 100 TUSD and received nothing on the ordinary path. The guard refused the other approval before the router started. | [Hosted run](#fresh-testnet-transactions) · ledgers 6476660 and 6476662 |
| 4. The published SDK completed a guarded swap for 200 OUT. After an upgrade the guard returned #1 on a second, previously signed swap. | [Quickstart](../examples/quickstart/quickstart.mjs) · ledgers 6476639–6476641 |
| 5. A session key on a Smart Account Kit account swapped successfully. After the upgrade the pin returned #4106 on chain. | [Kit example](../examples/smart-account-kit/run.ts) · ledgers 6476687 and 6476692 |

**Limits.** Test tokens, replaceable fixtures and a virtual WebAuthn authenticator. The guard is opt-in and checks only the direct target. State, downstream code and assets left in custody remain exposed. Session keys can choose arguments, and a later policy can change the target after the pin checks it. [Scope and assumptions](../ARCHITECTURE.md#7-known-limitations). No mainnet or audit claim.

### Fresh testnet transactions

Three separate accounts, each with its own router. The tables show wallet balances before and after each swap. The npm and kit examples use base units. The app displays whole tokens (10,000,000 base units each). Dashes mark upgrade transactions. Failed submissions still incurred network fees.

| npm quickstart | Ledger | IN | OUT | Transaction |
|---|---:|---:|---:|---|
| Guarded swap | 6476639 | 1,000 → 900 | 0 → 200 | [`a96bd71121`](https://stellar.expert/explorer/testnet/tx/a96bd7112178ed314c10d69c4d89e6a1f92a51639823a9b57f5ab2518029472d) |
| Router upgrade | 6476640 | — | — | [`e564cc71e7`](https://stellar.expert/explorer/testnet/tx/e564cc71e7aa0b4b020e5be07295a396139a679e3076affafaccc80a4f553bc2) |
| Guard refused · #1 | 6476641 | 900 → 900 | 200 → 200 | [`64276117e5`](https://stellar.expert/explorer/testnet/tx/64276117e50cad6f093812f9cf623678f2dff94476b31358c57de8269721dde2) |

| Hosted app | Ledger | TUSD | TBND | Transaction |
|---|---:|---:|---:|---|
| Router upgrade | 6476658 | — | — | [`e8961a4dc8`](https://stellar.expert/explorer/testnet/tx/e8961a4dc87603aab3a24ff3e9fbeb2fc51d352bf330a3b39c0a507c4b2606f8) |
| Normal swap | 6476660 | 1,000 → 900 | 0 → 0 | [`51668b1338`](https://stellar.expert/explorer/testnet/tx/51668b13383dd541f1edc28660771e8efe09d3e02dd52712f42a1c922bd5882a) |
| Guard refused · #1 | 6476662 | 900 → 900 | 0 → 0 | [`0c4f2a3e52`](https://stellar.expert/explorer/testnet/tx/0c4f2a3e5246450dd96609ee8bbcab5251dfda1458d210c2f9c3887a6cee8656) |

| Smart Account Kit | Ledger | INWP6I | OUTWP6I | Transaction |
|---|---:|---:|---:|---|
| Guarded swap | 6476681 | 1,000 → 900 | 0 → 200 | [`06248d626a`](https://stellar.expert/explorer/testnet/tx/06248d626a5242003f5fce32b12833f4959c49693838daf1115fb5119a65701e) |
| Session swap | 6476687 | 900 → 800 | 200 → 400 | [`3cba73fabc`](https://stellar.expert/explorer/testnet/tx/3cba73fabc234c687278487a5e18bfee960fe80939fbdf8ade6bdc0a95d83f87) |
| Router upgrade | 6476691 | — | — | [`27d9a367bd`](https://stellar.expert/explorer/testnet/tx/27d9a367bd995d745c01ede0f1d573332363cea01f54d60627d5898fad935431) |
| Pin refused · #4106 | 6476692 | 800 → 800 | 400 → 400 | [`5cd2c7968c`](https://stellar.expert/explorer/testnet/tx/5cd2c7968c4db10a73066d81f4f4952c6dfc53529ba8776b405ee6d1640d0a13) |

**Live at capture.** Horizon and Stellar RPC agreed on all ten statuses and ledgers. Horizon operation records confirmed the token movements. RPC diagnostics showed the [deployed guard and pin](../deployments/testnet.json) as the first contracts reporting #1 and #4106 respectively. None of the three failed calls entered the router's `swap`. The hosted wallet signed two separate approvals before the upgrade according to its client clock. The kit also tried a newly signed session call after the upgrade. That attempt stopped in simulation and has no transaction hash.

**Saved for replay.** The [new XDR archive](evidence/testnet-2026-12-28-xdr.json) contains public envelopes and RPC diagnostic events captured for these ten transactions. To inspect the first error and call sequence after RPC retention expires, run this in `sdk/` after `npm ci` with Node 24.

```sh
node --import tsx --input-type=module <<'JS'
import { readFileSync } from 'node:fs'
import { viewDiagnostics } from './scripts/tx-evidence.ts'
const { txs } = JSON.parse(readFileSync('../docs/evidence/testnet-2026-12-28-xdr.json', 'utf8'))
for (const [hash, tx] of Object.entries(txs)) {
  const { firstContractError, calls } = viewDiagnostics(tx.diagnostic_events_xdr)
  console.log(hash, tx.ledger, firstContractError, calls)
}
JS
```

### Submission regression checks

Checked [6fd10e7](https://github.com/karagozemin/CODEPIN/commit/6fd10e7faa6d48a88da5ccd80ecf4213dbda83da) in isolated copies. [CI](https://github.com/karagozemin/CODEPIN/actions/runs/52173939597) completed build and attestation, quality checks and Pages publication.

- **Local host.** `make test` passed 59 Rust, 52 SDK and 13 app tests plus the guard import check. Rust 1.95.0, Node 24.22.2, npm 11.3.0. `make check-hashes-cli27` matched all 16 historical builds. The offline browser check found 38 transaction links across four runs and made no POST or API calls.
- **Build provenance.** `make verify-build` with stellar-cli 30.0.1 matched both on-chain Wasm hashes. `stellar contract info build` found matching builds. Separately, `gh attestation verify` verified both rebuilt files against the signed bundles from the [original CI run](https://github.com/karagozemin/CODEPIN/actions/runs/49558804489), restricted to workflow `ci.yml` and commit `8e435cc`.
- **Historical evidence.** `make verify-onchain` checked the existing set, which excludes the ten new transactions above. Live sources supplied six contract hashes, 30 transaction outcomes, the identical entry, 12 token flow checks and two GitHub provenance statements. All 12 historical error and call traces came from [the original archive](evidence/tx-xdr.json). The GitHub API returned HTTP 502 twice before the unchanged command passed.
- **Browser and testnet.** The README shallow clone and `make app` reached HTTP 200 on port 5175 in about 90 seconds. Chrome 159 with virtual WebAuthn passed 39/39 checks on the local production preview (236 seconds) and 39/39 on [Vercel](https://codepin-app.vercel.app/) (233 seconds). The first hosted attempt timed out waiting for the opening button. A separate Chrome load found it and the unchanged suite passed on retry. `make demo` served the playground and its browser scenario passed. The kit example passed on retry after RPC returned a full preflight queue. Its local mutation checks passed.
- **Published package.** In an empty folder, `npm install codepin-sdk` installed 0.1.1 with Stellar SDK 17.4.0. The registry README matched the installed copy. Its signing example produced the expected guard, swap and transfer tree with supplied test inputs. `node quickstart.mjs` took 59 seconds, excluding installation and download. The CLI reported `INCOMPLETE NO_PINNED_RULE` on the guard-only account (exit 3).
- **Public access and dependencies.** Of 146 distinct external URLs in tracked Markdown, the installed README and the rendered app and evidence links, 144 returned HTTP 200 after redirects. The npm package and version pages returned HTTP 403 to automated checks. The registry and package download worked. `npm audit --omit=dev` flagged two high-severity package entries in the SDK and four in the app, including the shared Axios dependency. These counts overlap. No dependency pins changed.

## 28 December 2026 · Submission presentation checks

Automated checks by Codex, UTC+3. Public source at check time was `5c4c7dfd6599e34a2d28b4ecc0a763c4314510a1`. [CI run 59](https://github.com/karagozemin/CODEPIN/actions/runs/52174983497) succeeded for that hash, including the attestation, quality and Pages jobs. Local presentation source was `0be2121c04a1dd7adcf10aa765a0c17aa845f7e8`. No remote CI result is attributed to the local changes.

### Local build and browser

- Node 24.22.2, npm 11.19.1, Git 2.52.0, Rust 1.95.0, Chrome 159.0.8154.113. The documented `git clone --depth 1 https://github.com/karagozemin/CODEPIN.git && cd CODEPIN && make app` tested the public revision. With an empty npm cache the first attempt stopped in `npm ci` with a network reset (ECONNRESET) after about 97 s. A second fresh clone with the default npm cache served HTTP 200 on localhost:5175 in 60.35 s. Chrome rendered the home page. The public clone and hosted app still showed the original treasury wording.
- The supplied patch passed `git apply --check`. Its first production build took 2.41 s and passed 39/39 browser checks in 226.82 s. A separate 320 × 568 check exposed overlap with the header. After moving the replay link into the Start row and adjusting short-screen spacing, `npm --prefix app run build` took 1.64 s. The final section fit at 320 × 568, 375 × 667, 390 × 844 and 1440 × 900. Chrome followed the link to [the live replay](https://karagozemin.github.io/CODEPIN/#walkthrough), visited all five panels and matched both treasury links.
- `make test` passed 59 Rust, 52 SDK and 13 app tests plus the guard import check in 26.49 s. The documented `cd e2e && npm ci && npm run app` used a separate copy of the unchanged harness and the production build, preserving the historical screenshots. Installation took 1.14 s. The final run passed 39/39 checks in 210.02 s with a disposable virtual WebAuthn authenticator. The suite deliberately exercises network errors and rejected passkeys. It reported no script errors. The session rule check displayed WARN. A session refusal in the UI is a simulation.
- The [2:12 video](https://youtu.be/P-vSbpMqh3o) played signed out. Two automated seeks timed out during still extraction. Normal playback and a timestamped start confirmed the approval, payment, code mismatch and refusal at 31, 50, 61 and 68 s. The English captions and thumbnail agree with the separate wallet and treasury scenarios. No film changes.

### Testnet and diagnostic sources

- `make verify-build STELLAR=/path/to/stellar` with CLI 30.0.1 matched both deployed hashes in 2.66 s. `gh attestation verify target/wasm32v1-none/release/codepin_guard.wasm --repo karagozemin/CODEPIN` and the equivalent command for `codepin_pin.wasm` both exited 0 (11.83 and 10.00 s, gh 2.83.2).
- `make verify-onchain` passed in 22.89 s. Live checks covered six contract hashes, 30 outcomes, 12 token flows, two provenance statements and the identical 700-byte authorization at ledgers 6264066 and 6264067. All 12 historical call traces and errors came from [saved XDR](evidence/tx-xdr.json). The [treasury](treasury-run.md) paid 100 base units of IN (INEKV5, 0.0000100) on the normal path, ledger 6267145. Its separately signed guarded proposal moved no tokens at 6267143.
- Separately compared all ten [fact-sheet transactions](#fresh-testnet-transactions) with live Horizon and RPC. The first raw XDR comparison found a difference in the RPC node's own execution time. Using [withoutNodeTiming](../sdk/scripts/tx-evidence.ts) to omit only `core_metrics.invoke_time_nsecs`, the envelopes, statuses, ledgers and remaining diagnostics matched the [archive](evidence/testnet-2026-12-28-xdr.json). Hosted wallet `CA5WYPU…` and router `CDXUTB7…` are distinct from the video. The kit example's session refusal at ledger 6476692 was submitted on chain.
- In an empty folder, `npm install codepin-sdk@0.1.1`, `curl -fLO https://raw.githubusercontent.com/karagozemin/CODEPIN/5c4c7dfd6599e34a2d28b4ecc0a763c4314510a1/examples/quickstart/quickstart.mjs`, a byte comparison with the local example and `node quickstart.mjs` completed in 72.02 s. The registry and installation worked while the npm website returned 403 to curl. No independent developer participation is implied.

Each group below uses a different account and router. Live Horizon operations supplied token movements. RPC returned the same ledgers and statuses. For the listed refusals, the first contract error came from the deployed guard and the call trace contained no router swap. The sender still paid a fee. The protected successes are separate approvals.

| Run · wallet → router | Upgrade | Ordinary swap | Guard refusal | Guard success |
|---|---|---|---|---|
| Film · `CC7B5Y6…` → `CB4RZGD…` | [6476958](https://stellar.expert/explorer/testnet/tx/4701eed899c0ac7066b128f2acf40e85346dd2590b14ef1a028c3651249e60f4) | [6476962](https://stellar.expert/explorer/testnet/tx/28a261da00d82006f51186f158606f853fa181b307eb33a4a6c28fafd78fd710) | [6476966](https://stellar.expert/explorer/testnet/tx/8a2ac64db10affa5607b1f5b4a8f6ce3a317d3b08de78e1ed646b8146af87381) | [6476993](https://stellar.expert/explorer/testnet/tx/bca85a54a7453b1bcf139ad7c679dbfd41e5aae8fad46699a022c763fa7f65e4) |
| First browser build · `CDQFMSA…` → `CDXTTAI…` | [6477611](https://stellar.expert/explorer/testnet/tx/ae63d7e6ad8392bbf5c1da9efbcd452d69385b57d908502358f3adb523ff0411) | [6477613](https://stellar.expert/explorer/testnet/tx/ed04f849e673e62bb94fa8733bb7de1fad59f04922d24e7a590e6f3bf4719c13) | [6477615](https://stellar.expert/explorer/testnet/tx/874b6fd6cdc4df854e1b3d95e21e0771289bdf3fec51b8f53ed46edc2a77955e) | [6477632](https://stellar.expert/explorer/testnet/tx/61bd68a15b864d899d43e8d88c33f982d1c78d797c2616a883016406a9011c01) |
| Final browser build · `CCGJIHF…` → `CDJSFAR…` | [6477659](https://stellar.expert/explorer/testnet/tx/c1a4873ebe8e5ca36e0aa40f40ec0805c00871221d5cdbe2d5b6c527a34d4419) | [6477661](https://stellar.expert/explorer/testnet/tx/9a05fc44fcfd9c8dc250258af7aa8c4e6fb2194e342f8b4458844258dc18dec5) | [6477663](https://stellar.expert/explorer/testnet/tx/ca49d362e6d3676b894920ede862dca25a605e6ca9d18d4ca73505b5ee9e1309) | [6477678](https://stellar.expert/explorer/testnet/tx/b7291ff2ca98d0fed5fc61a94dc1a35d3d5128a77fed7316cf1491a038f46673) |
| npm quickstart · `CDBNUZI…` → `CATPIY4…` | [6477606](https://stellar.expert/explorer/testnet/tx/1225f77a068a4ba97b176a1c395865c14aed3841796d04206147c5480853f9c4) | — | [6477607](https://stellar.expert/explorer/testnet/tx/a966e27c7f987eda3a5528327269faabc27847bb99bac0f72f4237e7f9d3c481) | [6477605](https://stellar.expert/explorer/testnet/tx/7e1d74cb70e4228bde9d77cff72ea7f3b99e3c915cabbaee75a6b7895cebfd6a) |

In each browser run the ordinary approval paid 100 TUSD for zero TBND, leaving 900 TUSD. The refusal left that balance unchanged. After restoration, a new approval swapped 1 TUSD for 2 TBND. In the npm run the successful swap came **before** the upgrade. The wallet went from 1,000 IN and 0 OUT to 900 IN and 200 OUT in base units, unchanged on refusal.

### Production dependency review

Both lockfiles resolved their packages through the public npm registry. Running `npm audit --omit=dev --json` in `sdk/` and `app/` reported two and four high-severity package entries respectively. They overlap through `@stellar/stellar-sdk@17.4.0` and its exact `axios@1.20.0` dependency. The app report also counted the kit and bindings as dependants.

| Distinct Axios advisory | Affected 1.x versions | Relevance to these builds |
|---|---|---|
| [GHSA-6746-99mh-37fc](https://github.com/advisories/GHSA-6746-99mh-37fc) · high | 1.7.6 through 1.20.0 | Applies to Axios fetch signal cleanup under additional conditions including prior prototype pollution. |
| [GHSA-26pv-57r2-4g6r](https://github.com/advisories/GHSA-26pv-57r2-4g6r) · moderate | 1.0.0 through 1.21.1 | Requires a slash-only base URL and a user-controlled request path in Axios. |

The production Vite module list and Node's resolution trace for importing the published SDK both included Stellar's default fetch client and `feaxios@0.0.23`. Neither loaded the Axios package. Axios is installed transitively and consumers may select a different transport. This check does not cover arbitrary integrations. Both Stellar SDK 17.4.0 and the registry's 17.5.0 pin Axios 1.20.0. No compatible pin change was identified. Recheck when the upstream package allows Axios 1.22.0 or later. No override, downgrade or dependency changes were applied.

## Documentation checks · 28 December 2026

Read-only Testnet checks and local tests by Codex, UTC+3. No new transactions were sent.

### Invoice Relay verification

Checked [Stellar Invoice Relay at 80aa5e3](https://github.com/erdem-kocan/stellar-invoice-relay/tree/80aa5e33f0d42c164d0e369b6ab21ee31520560d), a requested, AI-assisted evaluation. The [review](https://github.com/erdem-kocan/stellar-invoice-relay/blob/main/docs/review.md) describes the scope. Separate approver, administrator and relayer keys run in one process.

- **Local.** In the separate checkout, `npm ci --ignore-scripts --no-audit --no-fund` and `npm test` compiled the client and passed four tests, including the Ed25519 signature check. That project pins `codepin-sdk@0.1.1` and overrides Axios to 1.23.0. See [issue #1](https://github.com/karagozemin/CODEPIN/issues/1) for the default install.
- **Testnet, live RPC.** `npm run verify` checked all 13 [recorded transactions](https://github.com/erdem-kocan/stellar-invoice-relay/blob/main/docs/test-log.md) against their hashes, ledgers, statuses and fees. The [verifier](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/src/verify.ts) also matched four signed entry digests, the payer and upgrade sources, call arguments and successful payment return values. It does not reconstruct signing times or the client's historical balance snapshots.

| Invoice stage | Testnet ledger | RPC observation |
|---|---|---|
| 101, guarded on V1 | [6478205](https://stellar.expert/explorer/testnet/tx/1b6cf41bb37a39db813f7cf6fa8700b9a4ff954f996927f6698a9740e448eba2) | `SUCCESS`, 125 BILL base units requested, returned 1 |
| Upgrade | [6478207](https://stellar.expert/explorer/testnet/tx/41144e91d3ad0196ae3120a39e48ac8bb4676b92d3f0d823e1d5272cad816c4c) | Administrator set V2 |
| 102, held V1 entry | [6478208](https://stellar.expert/explorer/testnet/tx/cb9da5ed288a66e37ee10cb88977e1a41dc362372adf7cd13a0dccdb70cdc3ba) | `FAILED`, account returned from `__check_auth` before deployed guard error #1, no `pay` invocation |
| 103, direct control | [6478209](https://stellar.expert/explorer/testnet/tx/92a73f829e5222f8d19323f38e9be2f0ce09962557881c686bc223290825ff89) | `SUCCESS`, 250 base units requested, returned 2 |
| 102, fresh V2 entry | [6478210](https://stellar.expert/explorer/testnet/tx/83cd0d67d8ddc69ceabcb65f2997a1fa2d998a9a062cbefd2d7a93eda4a41262) | `SUCCESS`, 250 base units requested, returned 2 |

### README and architecture checks

- **Public clone, local server.** The one-command README shallow clone and `make app` at `f41f83cef71e9c038f0f7440294d38a8edd447af` served the CODEPIN HTML at `http://localhost:5175/` in 59.99 s with the default npm cache. The check stopped the server after the first successful response. No browser flow was run on this clone.
- **Local.** `make test` passed 59 Rust, 52 SDK and 13 app tests, both TypeScript checks and the guard import check. In a separate empty directory `npm install codepin-sdk` installed 0.1.1, Stellar SDK 17.4.0 and Axios 1.20.0. The installed README matched `sdk/README.md`. Compiled the README deployment example and the exact signing block in the [typed example](../examples/guarded-call/guarded-call.ts) with the import switched to the installed package. The signed entry matched the expected hash, swap and transfer using test inputs. The downloaded quickstart matched the repository script. Its [earlier Testnet execution](#testnet-and-diagnostic-sources) remains the runtime record.
- **Live Testnet.** `node check.mjs` returned the recorded guard ID and hash. The CLI returned `INCOMPLETE` with `NO_PINNED_RULE` on the invoice account. The [film transactions](#testnet-and-diagnostic-sources) at ledgers 6476958, 6476962, 6476966 and 6476993 matched RPC status and Horizon token movements. At 6476966 RPC diagnostics identified the guard as the first contract reporting #1 and contained no router swap.
- **Historical set.** The verifier behind `make verify-onchain` ran from `sdk/` with output redirected to a temporary file. Six contract hashes, 30 outcomes, the identical entry, 12 token flows and two GitHub provenance lookups matched live. All 12 historical diagnostic comparisons used [archived XDR](evidence/tx-xdr.json).
- **Build.** `make verify-build` with stellar-cli 30.0.1 matched both Testnet hashes. `gh attestation verify` succeeded on each rebuilt file with `--repo karagozemin/CODEPIN`. A repository match can include later builds of the same bytes. See [the earlier check restricted to the original commit](#submission-regression-checks).
- **Documentation.** All four Mermaid diagrams parsed and rendered locally with Mermaid 11.17.2 in Chrome using GitHub-style light and dark CSS at 375 and 1,012 pixels. Wide tables scroll within their containers. No unpublished Markdown was sent to GitHub for rendering. The link check covered 14 tracked Markdown files. Of 140 distinct external HTTP destinations after removing fragments and excluding localhost, 138 returned HTTP 200. The two npm package pages returned 403 to curl. Package installation and registry metadata retrieval succeeded.

## 2026-12-28 · approval review RC baseline

Local host, da2f0a2 (main and origin/main), macOS arm64, Node 24.22.2, CLI 27.0.0. `make test` in 17.12 s passed 59 Rust, 52 SDK, 13 app, no failures or skips, and the guard import check. App production build passed. Initial `make check-hashes-cli27` failed for two cached files matching the CI deployment hashes in deployments/testnet.json. Control `./scripts/build-fixtures.sh && make check-hashes-cli27` rebuilt with 27 and matched all 16. Captured Chrome at 1440×900 and 390×844 before changes.

Testnet read-only baseline, `cd sdk && npx tsx scripts/verify-onchain.ts` failed on the guard provenance lookup (GitHub HTTP 502). Pin lookup succeeded. Historical diagnostics came from the archive. No writes.

### Replay inputs and verifier · 28 Dec

Local `cd sdk && node --import tsx --test test/review-evidence.test.ts` passed 2/2. The initial CJS eval could not load the ESM verifier. With ESM the envelope hash check caught Uint8Array string conversion, fixed with Buffer. Recomputed transaction hashes, compared two 700-byte authorizations, checked the Kit execute/upgrade/refusal sequence and invoice 102's vendor transfer trees. New [invoice subset](review/invoice.json) is from Horizon Testnet /transactions/{hash} plus getTransaction diagnostics for the held failure on 28 Dec. [Browser data](review/records.json) is derived, not a second witness.

Testnet read-only verifier failed again with HTTP 502 on a 100-item GitHub page. Reducing page size to 30 while following pagination returned both deployment statements, and the verifier exited 0 (six contract reads, 30 Horizon outcomes, 12 flows, 12 archived traces, no live traces). Statement contents only, not signature verification.

### Isolated swap guard · local host, 28 Dec

CLI 27 first warned about a type alias in the exported contract spec. Expanded the public type and rebuilt with `./scripts/build-fixtures.sh`. All 16 historical hashes and the new import check matched. Initial expiry assertion looked for the word expired. Host diagnostics showed Auth InvalidInput at 1001. Same signed tree at the inclusive boundary 1000 succeeded. A tampered minimum failed authorization. Control with V1 allowed the pool to finish on its new code. No mocked signatures.

`CODEPIN_LOCAL_RECORD="$PWD/docs/review/swaps.json" cargo test -p codepin-tests --test swap_review -- --test-threads=1` (second output compared byte-for-byte in /tmp) passed 4 tests with 16 cases. [Generated inputs and measurements](review/swaps.json) include a successful 100 → 200 swap, changed pool #4204, mid-call upgrade #4205, payout 199 #4207, debit 101 #4206 and comparable V1 success. Every refusal preserved all four balances. Post-rollback state is distinct from an in-call snapshot. The other cases exercise duplicate, missing, unordered and invalid pins, unsupported token kind, same token, zero minimum, altered root and expiration controls.

One successful local sample per guard, identical router/pool, two Stellar Asset Contracts, one external Ed25519 signer on the native OZ harness. Host model immediately after invoke, before any balance inspection. V1 one pin 2,111,508 instructions / 3,672,372 memory bytes / 1,212 authorization bytes. V2 four pins 2,832,141 / 3,735,340 / 1,668. CLI 27 Wasm 2,108 vs 4,250 bytes. These are neither Testnet fees nor estimates for other routes.

### V2 SDK · local 28 Dec

`cd sdk && node --import tsx --test test/swap-review.test.ts` passed 5/5. Reconstructed the Rust authorization, verified the OZ digest and tested mismatched trust inputs, amounts, selection and snapshots. Discovery used actual XDR ledger key constructors and controlled RPC responses including an external reference. No live V2 simulation. Corrected a mock's TypeScript interface and ran `npx tsc -p tsconfig.review.json` successfully.

### Offline tools · local 28 Dec

`cd sdk && npm run typecheck && npm test` passed 60 SDK tests including a real MCP client/server over stdio. [Client transcript](review/client.json) records the initialize result, tool names and actual call data. Three invalid requests were also asserted. `node --import tsx review/verify.ts` regenerated the read model, compared the archive inputs and checked signed local swaps successfully. The tool's comparison of user-supplied balances is advisory.

### Compatible pool and recovery · local 28 Dec

Added a second local pool Wasm supporting the same pay ABI. The previous run used an unrelated fixture as the changed hash. Its six-record JSON remains in commit 369ed81. Fixed a compile-time include_bytes conversion, reran the same build and swap test command (4/4), then regenerated the checksum and client transcript. The extended seven-record run supersedes the cost sample above for the candidate. V2 exact now measured 2,832,285 instructions / 3,735,340 memory bytes / 1,668 signed bytes. V1 unchanged. A higher observed quote (201) still yielded #4204 on the stale pin. In the same host a fresh entry after refusal with nonce 2 and replacement pin delivered 201, preserving the 100 and 200 bounds. SDK swap review tests 6/6. The quote is a fixture read outside authorization.

### Review screen · local 28 Dec

Chrome production preview (`cd app && npm run build && npx vite preview --port 4177 --strictPort`, separate terminal `cd e2e && npm run review`) passed at 1440, 390, 320 and 1024 px. Checked keyboard entry and confirmation, disabled action before confirmation, invalid replay and recovery, low payout, matching swap, mid-call change, overspend, separate Testnet cases, no non-local or non-GET requests, page exceptions or horizontal overflow. Second run also delayed the lazy chunk to assert loading, checked empty approvals/contracts and invalid contract ID. [Screenshots](review/screens/) include the pre-change home from da2f0a2. Wallet failure classification now checks the error emitter. No passkey or network write was exercised.

### Clean checkout and reproducibility · 28 Dec

Local clone of 670ea53 from the working repository with no node_modules or target. `make review-json` with install took 2.507 s and parsed as JSON. `make test` took 128.22 s (working directory 70.83 s with concurrent builds), passed 63 Rust, 61 SDK and 13 app tests with zero failures and skips, type checks and both import checks. `make reproduce-review` compared the full CLI 27 JSON byte for byte in both directories. Clean app production build and Chrome `make review` route at /#/review worked. Clean clone `cd e2e && npm ci && npm run offline` passed recorded runs, simulated HTTP 429 recovery, static page and no-JavaScript navigation. Original evidence untouched. SDK build and `npx tsx playground/build-site.ts /tmp/cprc/site --check` passed (38 linked transactions). `./scripts/fmt.sh --check` and CI clippy exclusions with -D warnings passed.

Local CI-equivalent Wasm build in the clone, CLI 30.0.1 macOS arm64 archive SHA-256 53e126c7be4ec096809a44cececdc7dee5131f261f3c8b85bdafb98053556d55 matched release metadata. `STELLAR=/tmp/cprc/stellar ./scripts/build-fixtures.sh --meta source_repo=github:karagozemin/CODEPIN` and `cargo test -p codepin-tests -- --test-threads=1` passed 63/63. `gh attestation verify` with --repo karagozemin/CODEPIN exited 0 separately for guard and pin. No V2 attestation claimed.

Testnet read-only `make verify-build STELLAR=/tmp/cprc/stellar` matched both deployed V1 hashes. Rebuilt local fixtures with CLI 27 and rechecked 16 historical hashes. No assets, contracts or keys created on Testnet.

After tightening simulation root matching, used XDR constructors for all executable kinds, a real TransactionBuilder proposal and controlled RPC responses. Added a synthetic V2 diagnostic test for emitter identity. `cd sdk && npm test` passed 62/62. Production `npm audit --omit=dev` still returned 2 high SDK package findings and 4 app findings (Axios and downstream dependents). npm metadata for Stellar SDK 17.4.0 and 17.5.0 both specifies axios 1.20.0. No forced downgrade or override.

### Final candidate verification · 28 Dec 2026

- **Local host** at b888f53. `make test` took 28.963 s with 63 Rust, 62 SDK and 13 app passing. Rebuilt SDK and production app. `make review-json` parsed and `make review-mcp` matched the saved transcript byte for byte. Chrome `npm run review` passed at 1440, 390, 320 and 1024 again. The lazy Review JS compressed to 10.28 kB, its CSS to 1.56 kB. Main JS 80.05 kB gzip against 79.95 kB at baseline. These exclude separately loaded modules. Local Markdown file targets resolved. No browser passkey, live playground or public write run.
- **Read-only Testnet and GitHub.** The clean clone's `make verify-onchain` failed with HTTP 502 on later GitHub pages for both contracts, returning only 30 statements for each. The on-chain hashes still matched. Added two bounded retries for 502/503/504, without relaxing the required deployment commit. Focused `node --import tsx --test test/attestation.test.ts` passed 4/4, including incomplete pagination and transient recovery. The verifier `cd sdk && npx tsx scripts/verify-onchain.ts` then exited 0 with 62 matching statements per deployment including 8e435cc. Six contract hashes, 30 Horizon outcomes, 12 token flows, two provenance lookups and the entry comparison checked. All 12 old traces came from the archive. Separately queried Horizon /transactions/{hash} for the four film and four final browser references in the earlier table. Both sequences matched the recorded IDs and ledgers with success, success, failure, success. These are rechecks of distinct historical runs.
- **Local host after the retry fix.** `make test` took 18.198 s, 63 Rust, 63 SDK and 13 app passed. Zero failed or skipped. Both import checks and type checks passed. `make reproduce-review` repeated the 4 host tests and exact JSON comparison. SDK and production app builds succeeded. The public V1 contracts, SDK vectors, manifests and historical evidence files have no diff against da2f0a2.

### Source archive control · 28 Dec

`git archive --format=zip --prefix=CODEPIN/ 4cca6dc` extracted without errors. From that fresh directory both `make review-json` and `make review-mcp` matched the checkout outputs byte for byte before building Wasm. A direct `cd sdk && npm test` initially passed 60 and failed three spec tests with ENOENT (fx_router_to, fx_router_v1, codepin_pin). The documented root `make test` built the missing Wasm and passed all 63 Rust, 63 SDK and 13 app tests, no failures or skips, in 101.91 s. Separate `node --import tsx --test test/spec.test.ts` control passed 6/6 after build. Extracted app production build and `make reproduce-review` passed as well. The final packaging change adds this record and clarifies the prerequisite.

## 2026-12-28 · Validation branch from a36032b

**Local baseline.** Compared the 12 commits from da2f0a2 through a36032b (78 files including binary screenshots, lockfile and generated records). The diff adds a separate contract and three fixtures. No V1 contract changes. The Review text, scenario map and local snapshots describe fixed examples. No wallet prompt or network read occurs there. The CLI decoder accepts one default-rule external Ed25519 signer only. The discovery loop reads instances serially inside one ledger, the approval builder accepts caller-supplied terms and the replay labels cannot establish settlement. The evidence page and release gates still describe an offline candidate. Keep that dataset intact, share route construction and observation between new clients, and require a separate on-chain receipt. The guard has no generic invoice or settings ABI.

At the starting tree, make test ran 63 Rust, 63 SDK, 13 app tests with zero failures or skips and both import scans clean. All 16 CLI 27 historical hashes matched. The offline browser checks exercised replay, simulated HTTP 429, static links and the five-step no-JS walkthrough. npm audit listed 2 high SDK entries, 4 high app entries and zero E2E. Both stellar-sdk 17.4.0 and latest 17.5.0 pin Axios 1.20.0. The two advisory ranges end at 1.21.0 and 1.22.0 respectively. Registry latest Axios 1.23.0 is outside the ranges. The upstream SDK has no compatible patched pin. Keep issue #1 open. No forced SDK downgrade.

**V1 Testnet.** verify-onchain saw six live executables, 30 Horizon transaction outcomes, 12 Horizon movement records and two GitHub provenance statements. All 12 historical diagnostic sets came from the archive. No new attestation signature verification in this step. The first local Chrome app run timed out at wallet deployment after six assertions. A retry progressed to an RPC preflight queue error (-32004). Neither counts as a completed run.

**Temporary V2 Testnet deployment.** User authorized a local double build specifically for this disposable experiment. Two clean git archives of a36032b9df306e48344aa907c490cbb107505e0b built with CLI 30.0.1 and source_repo=github:karagozemin/CODEPIN yielded identical SHA-256 lists for 22 Wasm files. CLI release archive SHA-256 53e126c7be4ec096809a44cececdc7dee5131f261f3c8b85bdafb98053556d55. First script failed at an import, then a Uint8Array was printed as decimal bytes after the upload step. Fixed the byte conversion and checked the digest, existing code and deployed instance. The early upload hash was not retained. [Disposable manifest](../deployments/testnet-experiment.json) holds the completed deployment. Horizon confirmed [87df037b](https://stellar.expert/explorer/testnet/tx/87df037b2d3a6b2b9b4ac10988e7a84c478426f71716c242a79fc8ba8453ec83) in ledger 6489923, fee 21814 stroops. No CI attestation. No V1 manifest change.


### V2 disposable Testnet receipts

28 December 2026. The first attempt encountered RPC record-mode addressV2 credentials. The next run stopped at the interactive confirmation and is excluded. The table uses a complete independent run with fresh accounts, on the same temporary guard. This is a controlled experiment with real signatures. The operator at the CLI is the automated test operator, with no independent human evaluation implied. The initial local double build described above is the only V2 provenance.

- guard `CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX`
- router `CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK`
- pool `CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE`
- IN SAC `CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW`
- OUT SAC `CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q`
- owner and receiver `CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH`
- verifier `CCOEDPUQB7JRZG6EBO3VBHK5KFGLYYQWG62UE4HQZKBK5DJSVI5AD245`
- V1 control `CDLLALLPT3X3HAIBDCPOD6RU4T5KZROAZB7NGTLR2SOHNR6C4NKRLLDX`
- relayer `GA7WJAOZEQ7W6JJOENKY3G6AIIPHM76BEO4JJYFDFAN6IGVNFW3G2LTL`

The [manifest](../deployments/testnet-experiment.json) supplies each Wasm SHA-256. Both SACs are built-ins. The pool starts at `bc372e10…` and switches to `79fc04c8…` before the stale submission. The router stays at `c933e56c…`. The V1 control is a new instance of the published guard Wasm. No published contract was updated. The accompanying JSON includes all four holder snapshots, setup transactions, authorization entries inside envelopes, results and RPC diagnostics excluding node-specific timing.

| Call | Ledger and transaction | Outcome | Owner IN / OUT | CPU | Memory B | Fee stroops | Prepare ms |
|---|---|---|---|---:|---:|---:|---:|
| warm | [6490046 · 97097ae2c7](https://stellar.expert/explorer/testnet/tx/97097ae2c79999ced5334b4f54aeb75543f601321dbcf9416ecaa5d542f596a1) | SUCCESS | 1000 / 0 → 900 / 200 | 5221787 | 4093794 | 634103 | 1225 |
| v1 | [6490047 · d37397b10b](https://stellar.expert/explorer/testnet/tx/d37397b10bc563f29bc0ea25987a8e011f24dbcd9b4d5d4e1b8f2d6b95bbd2d1) | SUCCESS | 900 / 200 → 800 / 400 | 4500589 | 4020395 | 18896 | 963 |
| exact | [6490048 · 4661a95d7b](https://stellar.expert/explorer/testnet/tx/4661a95d7b553a39d292fe94aa626a4ee4d65cfd99c1eb732961a71eea79ae18) | SUCCESS | 800 / 400 → 700 / 600 | 5234604 | 4090732 | 20228 | 1425 |
| over | [6490049 · 1e44db7bd5](https://stellar.expert/explorer/testnet/tx/1e44db7bd5b16b364669bdec658a2181cb808a1d0acbbc787ee05c26b05b0c53) | #4206 | 700 / 600 → 700 / 600 | 4999083 | 4090732 | 23612 | 1318 |
| short | [6490051 · e2422e2a6e](https://stellar.expert/explorer/testnet/tx/e2422e2a6ea1c9f12e04d2a36210f3d8a6cf4463f8f44cd7ca1a44a8ee2fbbd2) | #4207 | 700 / 600 → 700 / 600 | 4999083 | 4090732 | 23612 | 1075 |
| post | [6490054 · 473da51ccc](https://stellar.expert/explorer/testnet/tx/473da51ccc0ff3b6d3895fe5aa300a4aba2a05c79a31b948031c42f69b6ad68b) | #4205 | 700 / 600 → 700 / 600 | 5002044 | 4099530 | 24941 | 933 |
| before | [6490058 · 32b51594ad](https://stellar.expert/explorer/testnet/tx/32b51594ad0861357c3da653a8593db857f240be6fc9a2fefcd3b81132a85f0f) | #4204 | 700 / 600 → 700 / 600 | 3656494 | 3821405 | 22712 | 901 |
| fresh | [6490061 · 77894674b5](https://stellar.expert/explorer/testnet/tx/77894674b5ae8d0bd1ead65fb717a03ea7df20936d7958c2a922b72d74e1cf80) | SUCCESS | 700 / 600 → 600 / 801 | 5169378 | 4081888 | 21108 | 1320 |

The exact run met 100 in and 200 out. Over used a signed cap of 99 for a 100 debit. An unsent same-nonce cap-100 simulation supplied its footprint. Short lowered the payout to 199 after preparation. Post enabled an update during pay and added the replacement code and writable pool instance to the resource declaration. The 4205 failure rolled the version back too. Before stopped ahead of router dispatch. Fresh followed a comparison of the selected hashes, recipient, quote 201 and unchanged limits, explicit entry of the replacement hash and a new nonce. All four submitted failures emitted the respective guard error and left both participants' token balances unchanged. They still cost fees.

**Single warmed pair.** V1 pins the router (1 version, 0 net constraints), V2 pins the router, pool and two built-ins (4 versions, 2 net constraints). Respectively 1212 and 1668 signed authorization bytes. The V2 operation cost 1332 extra stroops (+7.05%), 734015 extra instructions (+16.31%) and 70337 extra memory bytes (+1.75%). Preparation rose from 963 to 1425 ms. This includes a ledger lookup, Ed25519 signing, V2 decoding where applicable, assembly and enforcing simulation. It excludes discovery, setup, owner review and submission. One pair in consecutive ledgers does not isolate network latency. The warm-up includes new balance entries and is excluded. CPU and memory come from RPC core_metrics. Fees come from feeCharged and were compared with Horizon.

**Wallet controls.** Separate 2-of-3 OZ account. A single real signature failed enforcing simulation (#3202). Two signatures [settled](https://stellar.expert/explorer/testnet/tx/c4e8380ecc3869fb3005d7796a6f57265e57d564ce0874bfab4b270d7ab31c34) at 6490062. Two owners installed three expiring CallContract rules with a pool recipient and a 100-unit spending limit on IN. A session signature [settled](https://stellar.expert/explorer/testnet/tx/67ce938214f9de161e10450598a1468608e8dbbe9e2ac1d206d99fe1d62c7222) at 6490068. Repetition failed simulation (#3221). Neither negative control was sent. This exercises voluntary use of swap_v2. It establishes no compulsory V2 policy, Session Pin coverage or independent sponsor service.

**Local Chrome UI with live Testnet.** Smart Account Kit 0.11.1, Chrome 159.0.8154.113, virtual CTAP2 authenticator on localhost. The signature counter went 1 → 2 → 3. The [pool change](https://stellar.expert/explorer/testnet/tx/0d8ce9dbb787774279acb15051f94569267042a0a3bca3bbdf5f8c7c0bc25b7c) at 6490094 preceded [refusal](https://stellar.expert/explorer/testnet/tx/a5d35a1e1fda798f8ab69d207f0430b730e76e0b784ce73eedae88acb603d754) at 6490096 with guard #4204 and [fresh settlement](https://stellar.expert/explorer/testnet/tx/5cf35e54c242829789cedae8a6dcbb9f216d2948b28b12ff13ba1297b4ecd24a) at 6490098. Both traces include the account and WebAuthn verifier. Wallet IN 1000 → 900 and OUT 0 → 201. The replacement button stayed disabled until review. Width checks at 320, 390, 1024 and 1440. No physical device or production frontend tested for V2.

<details><summary>Machine record · swaps</summary>

<!-- codepin-swaps -->
```json
{
  "network": "Test SDF Network ; September 2015",
  "started": "2026-12-28T16:03:42.012Z",
  "payer": "GBVTTO5QCYSHH4VV2F3U3BD5HM4Z7MISN5JMZ36CXZ3CV5SQAYP5ZHRG",
  "relayer": "GA7WJAOZEQ7W6JJOENKY3G6AIIPHM76BEO4JJYFDFAN6IGVNFW3G2LTL",
  "key": "7cd9119ac8bfb04722622e031e0fd9e151cca282bfc9cd9a71bbb7066e40c113",
  "setup": [
    {
      "label": "deploy 99254075",
      "hash": "0f4eaf3b10068c3aa1317408ce2ffcc44a8f113255b41fac956c8ee2337035be",
      "status": "SUCCESS"
    },
    {
      "label": "deploy a17eabdb",
      "hash": "a0f608f25d7dd2fddd91d053826c201f51313ad65a9175cb2944093a2529c12e",
      "status": "SUCCESS"
    },
    {
      "label": "fresh V1 control",
      "hash": "555a180df2c8f56d0a84193ad659c4ca97f0c5cbb8b15d6d02aa8fd65ddc55ab",
      "status": "SUCCESS"
    },
    {
      "label": "deploy c933e56c",
      "hash": "be4544e1ee9fc8f12805ed5f045dbe06a65f34eec7cc86a765dba600321adc6a",
      "status": "SUCCESS"
    },
    {
      "label": "deploy bc372e10",
      "hash": "10293ede70cf42fd39757e062fc487ba2759c0b0c3ef75a675cadde67eaaac34",
      "status": "SUCCESS"
    },
    {
      "label": "create asset contract INA323CD73",
      "hash": "1c3b4abae9dabe92f6462a3d098ff1de69c1b1feb6f97f58112828b83344a0c6",
      "status": "SUCCESS"
    },
    {
      "label": "create asset contract OUTA323CD73",
      "hash": "83e5f71a0a642dddec12b378f63aba1e80c11719f37f9d2fb109d279a715c4cb",
      "status": "SUCCESS"
    },
    {
      "label": "set",
      "hash": "f3b081b59651f1a45bc073fed5713bd8f72b70449b5044c9623dc22868962fab",
      "status": "SUCCESS"
    },
    {
      "label": "mint",
      "hash": "ab750a07eb2cbcbf91be66fdfdd695c3336df0638b1bc2d8abb8aa4788d5d6b5",
      "status": "SUCCESS"
    },
    {
      "label": "mint",
      "hash": "af7e0fda3bcf9a14acd3df1b33382213e4c890e76c90885affcb8c3d159c7685",
      "status": "SUCCESS"
    },
    {
      "label": "set",
      "hash": "10832cf140d56cae5a0dfd4ca3e41a75f1f8d32f41ec30ffef4971cc00e54322",
      "status": "SUCCESS"
    },
    {
      "label": "set",
      "hash": "2de1ff820c2f9ef80a16b4223da79e3775448c073018e0ead6edf1fee49b295f",
      "status": "SUCCESS"
    },
    {
      "label": "set",
      "hash": "17b8e330565fffabd82c6d4b0583d55333f4b9608169108c54059a118ccc2a6a",
      "status": "SUCCESS"
    },
    {
      "label": "set",
      "hash": "56b43020ffd102476af6d9b099479406b09bdf3172c78b763c6ab3e39995a03b",
      "status": "SUCCESS"
    },
    {
      "label": "upgrade",
      "hash": "17697b0f9a629523a69e09592d47a8c454972876c36f062fbe53f69855ce90cc",
      "status": "SUCCESS"
    }
  ],
  "rows": {
    "warm": {
      "before": {
        "input": "1000",
        "output": "0",
        "poolInput": "0",
        "poolOutput": "10000",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "200"
      },
      "after": {
        "input": "900",
        "output": "200",
        "poolInput": "100",
        "poolOutput": "9800",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "200"
      },
      "approval": {
        "owner": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "guard": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "router": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
        "pool": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
        "receiver": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "input": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
        "output": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
        "amount": "100",
        "maxDebit": "100",
        "minCredit": "200",
        "version": 2,
        "pins": [
          {
            "address": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
            "code": "sac"
          },
          {
            "address": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
            "code": "c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615"
          },
          {
            "address": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
            "code": "bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e"
          },
          {
            "address": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
            "code": "sac"
          }
        ],
        "expiry": 6490544,
        "nonce": "8033024680772249974",
        "network": "Test SDF Network ; September 2015"
      },
      "preparationMs": 1225,
      "receipt": {
        "ledger": 6490046,
        "status": "SUCCESS",
        "hash": "97097ae2c79999ced5334b4f54aeb75543f601321dbcf9416ecaa5d542f596a1",
        "source": "GA7WJAOZEQ7W6JJOENKY3G6AIIPHM76BEO4JJYFDFAN6IGVNFW3G2LTL",
        "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "fn": "swap_v2",
        "authBytes": [
          1668
        ],
        "feeStroops": "634103",
        "metrics": {
          "read_entry": "20",
          "write_entry": "5",
          "ledger_read_byte": "144",
          "ledger_write_byte": "968",
          "read_key_byte": "40",
          "write_key_byte": "0",
          "read_data_byte": "144",
          "write_data_byte": "968",
          "read_code_byte": "0",
          "write_code_byte": "0",
          "emit_event": "2",
          "emit_event_byte": "508",
          "cpu_insn": "5221787",
          "mem_byte": "4093794",
          "max_rw_key_byte": "112",
          "max_rw_data_byte": "224",
          "max_rw_code_byte": "0",
          "max_emit_event_byte": "244"
        },
        "firstContractError": null,
        "firstErrorText": null,
        "calls": [
          "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
          "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH.__check_auth",
          "CCOEDPUQB7JRZG6EBO3VBHK5KFGLYYQWG62UE4HQZKBK5DJSVI5AD245.verify",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance",
          "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK.swap",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.transfer",
          "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE.pay",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.transfer",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance"
        ],
        "envelope": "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",
        "result": "AAAAAAAJrPcAAAAAAAAAAQAAAAAAAAAYAAAAAJhM4E0XFBH3+RJRvBs7vminqZbzK3xxLLGFgz7ovPAPAAAAAA==",
        "diagnostics": [
          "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",
          "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHc3dhcF92MgAAAAAKAAAAAAAAAAAAAAAAAAAAyA==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAFA==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAABQ==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAJA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAPI",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAACg=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAJA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAA8g=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAg==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAfw=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAAT62b",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAPndi",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAHA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAOA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAD0"
        ]
      }
    },
    "v1": {
      "before": {
        "input": "900",
        "output": "200",
        "poolInput": "100",
        "poolOutput": "9800",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "200"
      },
      "after": {
        "input": "800",
        "output": "400",
        "poolInput": "200",
        "poolOutput": "9600",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "200"
      },
      "preparationMs": 963,
      "receipt": {
        "ledger": 6490047,
        "status": "SUCCESS",
        "hash": "d37397b10bc563f29bc0ea25987a8e011f24dbcd9b4d5d4e1b8f2d6b95bbd2d1",
        "source": "GA7WJAOZEQ7W6JJOENKY3G6AIIPHM76BEO4JJYFDFAN6IGVNFW3G2LTL",
        "contract": "CDLLALLPT3X3HAIBDCPOD6RU4T5KZROAZB7NGTLR2SOHNR6C4NKRLLDX",
        "fn": "call",
        "authBytes": [
          1212
        ],
        "feeStroops": "18896",
        "metrics": {
          "read_entry": "19",
          "write_entry": "5",
          "ledger_read_byte": "0",
          "ledger_write_byte": "968",
          "read_key_byte": "0",
          "write_key_byte": "0",
          "read_data_byte": "0",
          "write_data_byte": "968",
          "read_code_byte": "0",
          "write_code_byte": "0",
          "emit_event": "2",
          "emit_event_byte": "508",
          "cpu_insn": "4500589",
          "mem_byte": "4020395",
          "max_rw_key_byte": "112",
          "max_rw_data_byte": "224",
          "max_rw_code_byte": "0",
          "max_emit_event_byte": "244"
        },
        "firstContractError": null,
        "firstErrorText": null,
        "calls": [
          "CDLLALLPT3X3HAIBDCPOD6RU4T5KZROAZB7NGTLR2SOHNR6C4NKRLLDX.call",
          "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH.__check_auth",
          "CCOEDPUQB7JRZG6EBO3VBHK5KFGLYYQWG62UE4HQZKBK5DJSVI5AD245.verify",
          "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK.swap",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.transfer",
          "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE.pay",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.transfer"
        ],
        "envelope": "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",
        "result": "AAAAAAAASdAAAAAAAAAAAQAAAAAAAAAYAAAAAJhM4E0XFBH3+RJRvBs7vminqZbzK3xxLLGFgz7ovPAPAAAAAA==",
        "diagnostics": [
          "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",
          "AAAAAQAAAAAAAAABx1uZsZGnQ7MSfmp7O2PDstHNZ3szJCp/qJlUfxwPxEcAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAADcGF5AAAAAAoAAAAAAAAAAAAAAAAAAADI",
          "AAAAAQAAAAAAAAABvIIowhnEbC4wkfddYjrQAbRWnDdmAdv8VMOtAPVw3rMAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAEc3dhcAAAAAoAAAAAAAAAAAAAAAAAAADI",
          "AAAAAQAAAAAAAAAB1rAtb57vs4EBGJ7h+jTk+qzFwMh+001x1Jx2x8LjVRUAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAEY2FsbAAAAAoAAAAAAAAAAAAAAAAAAADI",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAEw==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAABQ==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAPI",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAA8g=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAg==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAfw=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAARKxt",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAPVir",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAHA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAOA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAD0"
        ]
      }
    },
    "exact": {
      "before": {
        "input": "800",
        "output": "400",
        "poolInput": "200",
        "poolOutput": "9600",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "200"
      },
      "after": {
        "input": "700",
        "output": "600",
        "poolInput": "300",
        "poolOutput": "9400",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "200"
      },
      "approval": {
        "owner": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "guard": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "router": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
        "pool": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
        "receiver": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "input": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
        "output": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
        "amount": "100",
        "maxDebit": "100",
        "minCredit": "200",
        "version": 2,
        "pins": [
          {
            "address": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
            "code": "sac"
          },
          {
            "address": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
            "code": "c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615"
          },
          {
            "address": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
            "code": "bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e"
          },
          {
            "address": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
            "code": "sac"
          }
        ],
        "expiry": 6490547,
        "nonce": "4139767582382948096",
        "network": "Test SDF Network ; September 2015"
      },
      "preparationMs": 1425,
      "receipt": {
        "ledger": 6490048,
        "status": "SUCCESS",
        "hash": "4661a95d7b553a39d292fe94aa626a4ee4d65cfd99c1eb732961a71eea79ae18",
        "source": "GA7WJAOZEQ7W6JJOENKY3G6AIIPHM76BEO4JJYFDFAN6IGVNFW3G2LTL",
        "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "fn": "swap_v2",
        "authBytes": [
          1668
        ],
        "feeStroops": "20228",
        "metrics": {
          "read_entry": "19",
          "write_entry": "5",
          "ledger_read_byte": "0",
          "ledger_write_byte": "968",
          "read_key_byte": "0",
          "write_key_byte": "0",
          "read_data_byte": "0",
          "write_data_byte": "968",
          "read_code_byte": "0",
          "write_code_byte": "0",
          "emit_event": "2",
          "emit_event_byte": "508",
          "cpu_insn": "5234604",
          "mem_byte": "4090732",
          "max_rw_key_byte": "112",
          "max_rw_data_byte": "224",
          "max_rw_code_byte": "0",
          "max_emit_event_byte": "244"
        },
        "firstContractError": null,
        "firstErrorText": null,
        "calls": [
          "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
          "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH.__check_auth",
          "CCOEDPUQB7JRZG6EBO3VBHK5KFGLYYQWG62UE4HQZKBK5DJSVI5AD245.verify",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance",
          "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK.swap",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.transfer",
          "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE.pay",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.transfer",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance"
        ],
        "envelope": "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",
        "result": "AAAAAAAATwQAAAAAAAAAAQAAAAAAAAAYAAAAAJhM4E0XFBH3+RJRvBs7vminqZbzK3xxLLGFgz7ovPAPAAAAAA==",
        "diagnostics": [
          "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",
          "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHc3dhcF92MgAAAAAKAAAAAAAAAAAAAAAAAAAAyA==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAEw==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAABQ==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAPI",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAA8g=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAg==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAfw=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAAT9+s",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAPmts",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAHA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAOA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAD0"
        ]
      }
    },
    "over": {
      "before": {
        "input": "700",
        "output": "600",
        "poolInput": "300",
        "poolOutput": "9400",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "200"
      },
      "after": {
        "input": "700",
        "output": "600",
        "poolInput": "300",
        "poolOutput": "9400",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "200"
      },
      "approval": {
        "owner": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "guard": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "router": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
        "pool": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
        "receiver": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "input": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
        "output": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
        "amount": "100",
        "maxDebit": "99",
        "minCredit": "200",
        "version": 2,
        "pins": [
          {
            "address": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
            "code": "sac"
          },
          {
            "address": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
            "code": "c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615"
          },
          {
            "address": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
            "code": "bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e"
          },
          {
            "address": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
            "code": "sac"
          }
        ],
        "expiry": 6490548,
        "nonce": "7500076558544089714",
        "network": "Test SDF Network ; September 2015"
      },
      "preparationMs": 1318,
      "receipt": {
        "ledger": 6490049,
        "status": "FAILED",
        "hash": "1e44db7bd5b16b364669bdec658a2181cb808a1d0acbbc787ee05c26b05b0c53",
        "source": "GA7WJAOZEQ7W6JJOENKY3G6AIIPHM76BEO4JJYFDFAN6IGVNFW3G2LTL",
        "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "fn": "swap_v2",
        "authBytes": [
          1668
        ],
        "feeStroops": "23612",
        "metrics": {
          "read_entry": "19",
          "write_entry": "0",
          "ledger_read_byte": "0",
          "ledger_write_byte": "0",
          "read_key_byte": "0",
          "write_key_byte": "0",
          "read_data_byte": "0",
          "write_data_byte": "0",
          "read_code_byte": "0",
          "write_code_byte": "0",
          "emit_event": "0",
          "emit_event_byte": "0",
          "cpu_insn": "4999083",
          "mem_byte": "4090732",
          "max_rw_key_byte": "0",
          "max_rw_data_byte": "0",
          "max_rw_code_byte": "0",
          "max_emit_event_byte": "0"
        },
        "firstContractError": {
          "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
          "code": 4206
        },
        "firstErrorText": "[\"failing with contract error\",4206]",
        "calls": [
          "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
          "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH.__check_auth",
          "CCOEDPUQB7JRZG6EBO3VBHK5KFGLYYQWG62UE4HQZKBK5DJSVI5AD245.verify",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance",
          "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK.swap",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.transfer",
          "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE.pay",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.transfer",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance"
        ],
        "envelope": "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",
        "result": "AAAAAAAAXDz/////AAAAAQAAAAAAAAAY/////gAAAAA=",
        "diagnostics": [
          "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",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBuAAAAEAAAAAEAAAACAAAADgAAABtmYWlsaW5nIHdpdGggY29udHJhY3QgZXJyb3IAAAAAAwAAEG4=",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBuAAAADgAAAEtlc2NhbGF0aW5nIGVycm9yIHRvIFZNIHRyYXAgZnJvbSBmYWlsZWQgaG9zdCBmdW5jdGlvbiBjYWxsOiBmYWlsX3dpdGhfZXJyb3IA",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAEAAAAPAAAAA2xvZwAAAAAQAAAAAQAAAAMAAAAOAAAAHlZNIGNhbGwgdHJhcHBlZCB3aXRoIEhvc3RFcnJvcgAAAAAADwAAAAdzd2FwX3YyAAAAAAIAAAAAAAAQbg==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAA5ob3N0X2ZuX2ZhaWxlZAAAAAAAAgAAAAAAABBuAAAAAQ==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAEw==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAAAA==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAAA",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAA==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAATEer",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAPmts",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAAA"
        ]
      }
    },
    "short": {
      "before": {
        "input": "700",
        "output": "600",
        "poolInput": "300",
        "poolOutput": "9400",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "199"
      },
      "after": {
        "input": "700",
        "output": "600",
        "poolInput": "300",
        "poolOutput": "9400",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "199"
      },
      "approval": {
        "owner": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "guard": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "router": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
        "pool": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
        "receiver": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "input": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
        "output": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
        "amount": "100",
        "maxDebit": "100",
        "minCredit": "200",
        "version": 2,
        "pins": [
          {
            "address": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
            "code": "sac"
          },
          {
            "address": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
            "code": "c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615"
          },
          {
            "address": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
            "code": "bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e"
          },
          {
            "address": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
            "code": "sac"
          }
        ],
        "expiry": 6490549,
        "nonce": "307860752563947247",
        "network": "Test SDF Network ; September 2015"
      },
      "preparationMs": 1075,
      "receipt": {
        "ledger": 6490051,
        "status": "FAILED",
        "hash": "e2422e2a6ea1c9f12e04d2a36210f3d8a6cf4463f8f44cd7ca1a44a8ee2fbbd2",
        "source": "GA7WJAOZEQ7W6JJOENKY3G6AIIPHM76BEO4JJYFDFAN6IGVNFW3G2LTL",
        "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "fn": "swap_v2",
        "authBytes": [
          1668
        ],
        "feeStroops": "23612",
        "metrics": {
          "read_entry": "19",
          "write_entry": "0",
          "ledger_read_byte": "0",
          "ledger_write_byte": "0",
          "read_key_byte": "0",
          "write_key_byte": "0",
          "read_data_byte": "0",
          "write_data_byte": "0",
          "read_code_byte": "0",
          "write_code_byte": "0",
          "emit_event": "0",
          "emit_event_byte": "0",
          "cpu_insn": "4999083",
          "mem_byte": "4090732",
          "max_rw_key_byte": "0",
          "max_rw_data_byte": "0",
          "max_rw_code_byte": "0",
          "max_emit_event_byte": "0"
        },
        "firstContractError": {
          "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
          "code": 4207
        },
        "firstErrorText": "[\"failing with contract error\",4207]",
        "calls": [
          "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
          "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH.__check_auth",
          "CCOEDPUQB7JRZG6EBO3VBHK5KFGLYYQWG62UE4HQZKBK5DJSVI5AD245.verify",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance",
          "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK.swap",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.transfer",
          "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE.pay",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.transfer",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance"
        ],
        "envelope": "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",
        "result": "AAAAAAAAXDz/////AAAAAQAAAAAAAAAY/////gAAAAA=",
        "diagnostics": [
          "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",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBvAAAAEAAAAAEAAAACAAAADgAAABtmYWlsaW5nIHdpdGggY29udHJhY3QgZXJyb3IAAAAAAwAAEG8=",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBvAAAADgAAAEtlc2NhbGF0aW5nIGVycm9yIHRvIFZNIHRyYXAgZnJvbSBmYWlsZWQgaG9zdCBmdW5jdGlvbiBjYWxsOiBmYWlsX3dpdGhfZXJyb3IA",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAEAAAAPAAAAA2xvZwAAAAAQAAAAAQAAAAMAAAAOAAAAHlZNIGNhbGwgdHJhcHBlZCB3aXRoIEhvc3RFcnJvcgAAAAAADwAAAAdzd2FwX3YyAAAAAAIAAAAAAAAQbw==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAA5ob3N0X2ZuX2ZhaWxlZAAAAAAAAgAAAAAAABBvAAAAAQ==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAEw==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAAAA==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAAA",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAA==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAATEer",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAPmts",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAAA"
        ]
      }
    },
    "post": {
      "before": {
        "input": "700",
        "output": "600",
        "poolInput": "300",
        "poolOutput": "9400",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "200"
      },
      "after": {
        "input": "700",
        "output": "600",
        "poolInput": "300",
        "poolOutput": "9400",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
        "quote": "200"
      },
      "approval": {
        "owner": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "guard": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "router": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
        "pool": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
        "receiver": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "input": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
        "output": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
        "amount": "100",
        "maxDebit": "100",
        "minCredit": "200",
        "version": 2,
        "pins": [
          {
            "address": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
            "code": "sac"
          },
          {
            "address": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
            "code": "c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615"
          },
          {
            "address": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
            "code": "bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e"
          },
          {
            "address": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
            "code": "sac"
          }
        ],
        "expiry": 6490552,
        "nonce": "5341915638014267466",
        "network": "Test SDF Network ; September 2015"
      },
      "preparationMs": 933,
      "receipt": {
        "ledger": 6490054,
        "status": "FAILED",
        "hash": "473da51ccc0ff3b6d3895fe5aa300a4aba2a05c79a31b948031c42f69b6ad68b",
        "source": "GA7WJAOZEQ7W6JJOENKY3G6AIIPHM76BEO4JJYFDFAN6IGVNFW3G2LTL",
        "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "fn": "swap_v2",
        "authBytes": [
          1668
        ],
        "feeStroops": "24941",
        "metrics": {
          "read_entry": "20",
          "write_entry": "0",
          "ledger_read_byte": "0",
          "ledger_write_byte": "0",
          "read_key_byte": "0",
          "write_key_byte": "0",
          "read_data_byte": "0",
          "write_data_byte": "0",
          "read_code_byte": "0",
          "write_code_byte": "0",
          "emit_event": "0",
          "emit_event_byte": "0",
          "cpu_insn": "5002044",
          "mem_byte": "4099530",
          "max_rw_key_byte": "0",
          "max_rw_data_byte": "0",
          "max_rw_code_byte": "0",
          "max_emit_event_byte": "0"
        },
        "firstContractError": {
          "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
          "code": 4205
        },
        "firstErrorText": "[\"failing with contract error\",4205]",
        "calls": [
          "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
          "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH.__check_auth",
          "CCOEDPUQB7JRZG6EBO3VBHK5KFGLYYQWG62UE4HQZKBK5DJSVI5AD245.verify",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance",
          "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK.swap",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.transfer",
          "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE.pay",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.transfer",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance"
        ],
        "envelope": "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",
        "result": "AAAAAAAAYW3/////AAAAAQAAAAAAAAAY/////gAAAAA=",
        "diagnostics": [
          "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",
          "AAAAAAAAAAAAAAAB9tSLvK9rfGY/P7g4e6B/qg0I9CXZIIrWMn3kOtAnq5oAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHYmFsYW5jZQAAAAAKAAAAAAAAAAAAAAAAAAADIA==",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBtAAAAEAAAAAEAAAACAAAADgAAABtmYWlsaW5nIHdpdGggY29udHJhY3QgZXJyb3IAAAAAAwAAEG0=",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBtAAAADgAAAEtlc2NhbGF0aW5nIGVycm9yIHRvIFZNIHRyYXAgZnJvbSBmYWlsZWQgaG9zdCBmdW5jdGlvbiBjYWxsOiBmYWlsX3dpdGhfZXJyb3IA",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAEAAAAPAAAAA2xvZwAAAAAQAAAAAQAAAAMAAAAOAAAAHlZNIGNhbGwgdHJhcHBlZCB3aXRoIEhvc3RFcnJvcgAAAAAADwAAAAdzd2FwX3YyAAAAAAIAAAAAAAAQbQ==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAA5ob3N0X2ZuX2ZhaWxlZAAAAAAAAgAAAAAAABBtAAAAAQ==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAFA==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAAAA==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAAA",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAA==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAATFM8",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAPo3K",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAAA"
        ]
      }
    },
    "before": {
      "before": {
        "input": "700",
        "output": "600",
        "poolInput": "300",
        "poolOutput": "9400",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:79fc04c8c4949fb99047071ae3ce07adfd010a1f948bf3354e12a198476f69f3",
        "quote": "201"
      },
      "after": {
        "input": "700",
        "output": "600",
        "poolInput": "300",
        "poolOutput": "9400",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:79fc04c8c4949fb99047071ae3ce07adfd010a1f948bf3354e12a198476f69f3",
        "quote": "201"
      },
      "approval": {
        "owner": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "guard": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "router": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
        "pool": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
        "receiver": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "input": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
        "output": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
        "amount": "100",
        "maxDebit": "100",
        "minCredit": "200",
        "version": 2,
        "pins": [
          {
            "address": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
            "code": "sac"
          },
          {
            "address": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
            "code": "c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615"
          },
          {
            "address": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
            "code": "bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e"
          },
          {
            "address": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
            "code": "sac"
          }
        ],
        "expiry": 6490555,
        "nonce": "786522304730797444",
        "network": "Test SDF Network ; September 2015"
      },
      "preparationMs": 901,
      "receipt": {
        "ledger": 6490058,
        "status": "FAILED",
        "hash": "32b51594ad0861357c3da653a8593db857f240be6fc9a2fefcd3b81132a85f0f",
        "source": "GA7WJAOZEQ7W6JJOENKY3G6AIIPHM76BEO4JJYFDFAN6IGVNFW3G2LTL",
        "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "fn": "swap_v2",
        "authBytes": [
          1668
        ],
        "feeStroops": "22712",
        "metrics": {
          "read_entry": "19",
          "write_entry": "0",
          "ledger_read_byte": "0",
          "ledger_write_byte": "0",
          "read_key_byte": "0",
          "write_key_byte": "0",
          "read_data_byte": "0",
          "write_data_byte": "0",
          "read_code_byte": "0",
          "write_code_byte": "0",
          "emit_event": "0",
          "emit_event_byte": "0",
          "cpu_insn": "3656494",
          "mem_byte": "3821405",
          "max_rw_key_byte": "0",
          "max_rw_data_byte": "0",
          "max_rw_code_byte": "0",
          "max_emit_event_byte": "0"
        },
        "firstContractError": {
          "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
          "code": 4204
        },
        "firstErrorText": "[\"failing with contract error\",4204]",
        "calls": [
          "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
          "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH.__check_auth",
          "CCOEDPUQB7JRZG6EBO3VBHK5KFGLYYQWG62UE4HQZKBK5DJSVI5AD245.verify"
        ],
        "envelope": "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",
        "result": "AAAAAAAAWLj/////AAAAAQAAAAAAAAAY/////gAAAAA=",
        "diagnostics": [
          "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VMOtAPVw3rMAAAAPAAAAB2ZuX25hbWUAAAAADwAAAARzd2FwAAAAEAAAAAEAAAACAAAADwAAAAhDb250cmFjdAAAABEAAAABAAAAAwAAAA8AAAAEYXJncwAAABAAAAABAAAAAwAAABIAAAAB/eAmAirxrV/ooDaC3IcxRfynV+hq1YrhKE8b9KZQISMAAAASAAAAAcdbmbGRp0OzEn5qeztjw7LRzWd7MyQqf6iZVH8cD8RHAAAACgAAAAAAAAAAAAAAAAAAAGQAAAAPAAAACGNvbnRyYWN0AAAAEgAAAAEHYV5KjRgkqsJy4I4zAuAG2I6GXmGtAmgHxfuJQXvGVQAAAA8AAAAHZm5fbmFtZQAAAAAPAAAACHRyYW5zZmVy",
          "AAAAAAAAAAAAAAAB/eAmAirxrV/ooDaC3IcxRfynV+hq1YrhKE8b9KZQISMAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACCcQb6QD9Mcm8QLt1CdXVFMvGIWN7VCcPDKgq6NMqo6AQAAAA8AAAAGdmVyaWZ5AAAAAAAQAAAAAQAAAAMAAAANAAAAILrXdEp8JUsqIHzr86qSc37uGs1nmBSNIv6nZRll1aseAAAADQAAACB82RGayL+wRyJiLgMeD9nhUcyigr/JzZpxu7cGbkDBEwAAAA0AAABA5xPfnPU24lNnNq03FUBcTnUgpD/IYgvk0jNfYi/269VRN0wwPp49qVY88zJq0mHGY9+gHRxkOnbAK+zjKdp9AQ==",
          "AAAAAAAAAAAAAAABnEG+kA/THJvEC7dQnV1RTLxiFje1QnDwyoKujTKqOgEAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAGdmVyaWZ5AAAAAAAAAAAAAQ==",
          "AAAAAAAAAAAAAAAB/eAmAirxrV/ooDaC3IcxRfynV+hq1YrhKE8b9KZQISMAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAMX19jaGVja19hdXRoAAAAAQ==",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBsAAAAEAAAAAEAAAACAAAADgAAABtmYWlsaW5nIHdpdGggY29udHJhY3QgZXJyb3IAAAAAAwAAEGw=",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBsAAAADgAAAEtlc2NhbGF0aW5nIGVycm9yIHRvIFZNIHRyYXAgZnJvbSBmYWlsZWQgaG9zdCBmdW5jdGlvbiBjYWxsOiBmYWlsX3dpdGhfZXJyb3IA",
          "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAEAAAAPAAAAA2xvZwAAAAAQAAAAAQAAAAMAAAAOAAAAHlZNIGNhbGwgdHJhcHBlZCB3aXRoIEhvc3RFcnJvcgAAAAAADwAAAAdzd2FwX3YyAAAAAAIAAAAAAAAQbA==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAA5ob3N0X2ZuX2ZhaWxlZAAAAAAAAgAAAAAAABBsAAAAAQ==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAEw==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAAAA==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAAA",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAA==",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAAN8su",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAOk9d",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAAA"
        ]
      }
    },
    "fresh": {
      "before": {
        "input": "700",
        "output": "600",
        "poolInput": "300",
        "poolOutput": "9400",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:79fc04c8c4949fb99047071ae3ce07adfd010a1f948bf3354e12a198476f69f3",
        "quote": "201"
      },
      "after": {
        "input": "600",
        "output": "801",
        "poolInput": "400",
        "poolOutput": "9199",
        "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
        "pool": "wasm:79fc04c8c4949fb99047071ae3ce07adfd010a1f948bf3354e12a198476f69f3",
        "quote": "201"
      },
      "approval": {
        "owner": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "guard": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "router": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
        "pool": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
        "receiver": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
        "input": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
        "output": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
        "amount": "100",
        "maxDebit": "100",
        "minCredit": "200",
        "version": 2,
        "pins": [
          {
            "address": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
            "code": "sac"
          },
          {
            "address": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
            "code": "c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615"
          },
          {
            "address": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
            "code": "79fc04c8c4949fb99047071ae3ce07adfd010a1f948bf3354e12a198476f69f3"
          },
          {
            "address": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
            "code": "sac"
          }
        ],
        "expiry": 6490560,
        "nonce": "5372826290273466329",
        "network": "Test SDF Network ; September 2015"
      },
      "preparationMs": 1320,
      "receipt": {
        "ledger": 6490061,
        "status": "SUCCESS",
        "hash": "77894674b5ae8d0bd1ead65fb717a03ea7df20936d7958c2a922b72d74e1cf80",
        "source": "GA7WJAOZEQ7W6JJOENKY3G6AIIPHM76BEO4JJYFDFAN6IGVNFW3G2LTL",
        "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "fn": "swap_v2",
        "authBytes": [
          1668
        ],
        "feeStroops": "21108",
        "metrics": {
          "read_entry": "19",
          "write_entry": "5",
          "ledger_read_byte": "0",
          "ledger_write_byte": "968",
          "read_key_byte": "0",
          "write_key_byte": "0",
          "read_data_byte": "0",
          "write_data_byte": "968",
          "read_code_byte": "0",
          "write_code_byte": "0",
          "emit_event": "2",
          "emit_event_byte": "508",
          "cpu_insn": "5169378",
          "mem_byte": "4081888",
          "max_rw_key_byte": "112",
          "max_rw_data_byte": "224",
          "max_rw_code_byte": "0",
          "max_emit_event_byte": "244"
        },
        "firstContractError": null,
        "firstErrorText": null,
        "calls": [
          "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
          "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH.__check_auth",
          "CCOEDPUQB7JRZG6EBO3VBHK5KFGLYYQWG62UE4HQZKBK5DJSVI5AD245.verify",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance",
          "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK.swap",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.transfer",
          "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE.pay",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.transfer",
          "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW.balance",
          "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q.balance"
        ],
        "envelope": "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",
        "result": "AAAAAAAAUnQAAAAAAAAAAQAAAAAAAAAYAAAAAG1AhfptoraGI3N/hagR3n6oJhwxkOugoNRHTTgqeF5uAAAAAA==",
        "diagnostics": [
          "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",
          "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHc3dhcF92MgAAAAAKAAAAAAAAAAAAAAAAAAAAyQ==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAEw==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAABQ==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAPI",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAA8g=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAg==",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAfw=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAATuDi",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAPkjg",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAHA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAOA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
          "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAD0"
        ]
      }
    }
  },
  "verifier": "CCOEDPUQB7JRZG6EBO3VBHK5KFGLYYQWG62UE4HQZKBK5DJSVI5AD245",
  "terms": {
    "guard": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
    "owner": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
    "receiver": "CD66AJQCFLY22X7IUA3IFXEHGFC7ZJ2X5BVNLCXBFBHRX5FGKAQSHHCH",
    "router": "CC6IEKGCDHCGYLRQSH3V2YR22AA3IVU4G5TADW74KTB22AHVODPLGUIK",
    "pool": "CDDVXGNRSGTUHMYSPZVHWO3DYOZNDTLHPMZSIKT7VCMVI7Y4B7CEO5AE",
    "input": "CADWCXSKRUMCJKWCOLQI4MYC4ADNRDUGLZQ22ATIA7C7XCKBPPDFLRRW",
    "output": "CD3NJC54V5VXYZR7H64DQ65AP6VA2CHUEXMSBCWWGJ66IOWQE6VZUD6Q",
    "amount": "100",
    "maxDebit": "100",
    "minCredit": "200"
  },
  "baseline": "CDLLALLPT3X3HAIBDCPOD6RU4T5KZROAZB7NGTLR2SOHNR6C4NKRLLDX",
  "baselineWasm": "634d6cff545cdd6411365994b17bc586f6272f109ce0a385b256020100d44363",
  "experiment": {
    "network": "Test SDF Network ; September 2015",
    "build": "local double build, no CI attestation",
    "guard": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
    "wasm": {
      "guard": "e5a031e6d130ebdfda7d364059790e6d225a134c0eac96531f054c1856450dde",
      "router": "c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
      "pool": "bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
      "replacement": "79fc04c8c4949fb99047071ae3ce07adfd010a1f948bf3354e12a198476f69f3",
      "account": "a17eabdb32c3f9409dad7ea3642af0840b7da0261d473b11f1c8ca074628f5be",
      "verifier": "992540751358e0cded60098dba3cb9bf5e6b457f752d1c750d7e754bcbdddca8",
      "threshold": "6c39b2fd4b324081d97d79bb159ba1db33d3853b7e9014053500c078af55cab1",
      "recipient": "c1f4e846fd2ec2528eb8c2bd8b0e16da1dcf2d64bf383f8da8dc2680f0b7de83",
      "limit": "5d581ad3793546a20d505df0a42de86f0c2ea428a13ee9be00a4f099d7d389c2"
    },
    "transactions": [
      {
        "label": "upload Wasm c933e56c",
        "hash": "324b4631f28e84ba6a49d438283b658db128807849caf7395fa7f637bd9966b1",
        "status": "SUCCESS"
      },
      {
        "label": "upload Wasm bc372e10",
        "hash": "96c981ab085f253d31b8d1dd02355a89d9e2ac3076a0abd60ce19b71785c8314",
        "status": "SUCCESS"
      },
      {
        "label": "upload Wasm 79fc04c8",
        "hash": "c46d9d847b78bb59b5802c9d3691d2115409dd141833d97c639544b115c164b1",
        "status": "SUCCESS"
      },
      {
        "label": "upload Wasm 6c39b2fd",
        "hash": "68630e66334af41310d2453adb40cd821ee8523c76a62337cd745a01c2d15b4f",
        "status": "SUCCESS"
      },
      {
        "label": "deploy disposable V2",
        "hash": "87df037b2d3a6b2b9b4ac10988e7a84c478426f71716c242a79fc8ba8453ec83",
        "status": "SUCCESS"
      }
    ]
  },
  "reviewLedgers": [
    6490044,
    6490058
  ],
  "confirmed": "79fc04c8c4949fb99047071ae3ce07adfd010a1f948bf3354e12a198476f69f3"
}
```

</details>

<details><summary>Machine record · wallets</summary>

<!-- codepin-wallets -->
```json
{
  "network": "Test SDF Network ; September 2015",
  "terms": {
    "guard": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
    "owner": "CCKXLYCAA3EAFJ32E3LEFVIB5AJYTDYQDGWZQ6EP7AGGYPMQDXFE3HLO",
    "receiver": "CCKXLYCAA3EAFJ32E3LEFVIB5AJYTDYQDGWZQ6EP7AGGYPMQDXFE3HLO",
    "router": "CAFY47XLLZVAA4S4U2POG6GCWDJ4Z5HAIUQ4JQO2C7VT4AZKVAFCE4DY",
    "pool": "CA4SZFOJBY4C3O6GVHSND3ZOJRNV6GO4G2B7RYKURH52DIEHI5F6H2HE",
    "input": "CC23OSLU7G5MPHAVXR3Y3BDDNGS4P4UDZHFDVHOZNE3DX5ZMBIAVBZQE",
    "output": "CABIGQFYLP4J4UAEI277FHIJOF2A6QY6537VGB4GHIADDSRXO5LHNZQO",
    "amount": "100",
    "maxDebit": "100",
    "minCredit": "200"
  },
  "verifier": "CDAPIX2VMU67PXWMNKO65T5CS3QLCM5Z3PXLWLDVMTVGP6I6NHP3TFMY",
  "threshold": "CDM4HO2ZLUFXZ63PH6X3Q73MH7LLEHMA7YBPKVRI6U5HW2CBIZOQUTDN",
  "transactions": [
    {
      "label": "deploy 99254075",
      "hash": "6f9c32b8db3eacee97c380211dda3af3e900d5448f4c6838a10ae35e428081e7",
      "status": "SUCCESS"
    },
    {
      "label": "deploy 6c39b2fd",
      "hash": "68b8ca4138cb02b311c1675c8140a4a9d82f194898795d08451591749fb57a9b",
      "status": "SUCCESS"
    },
    {
      "label": "deploy a17eabdb",
      "hash": "5acc54be54c35b0e80842b1a2bc8d9687c8765f70a35a5b6e67728367ad4ed92",
      "status": "SUCCESS"
    },
    {
      "label": "deploy c933e56c",
      "hash": "15c82cf6a4f8818c7b2fe3032e4a374f921bfd49540c841afdd82db7a6bdce07",
      "status": "SUCCESS"
    },
    {
      "label": "deploy bc372e10",
      "hash": "9a74c09911f0424f1fce3193d96a09b2d174d1a697ebb708ac970e762b11de49",
      "status": "SUCCESS"
    },
    {
      "label": "create asset contract INA5205CF0",
      "hash": "f3c8203c7ed0648e6869f046e98c5d0bd97891de4d09f7da93ad015e51c028b1",
      "status": "SUCCESS"
    },
    {
      "label": "create asset contract OUTA5205CF0",
      "hash": "674e117e16ecc683f5a34c0373208a7b8c17efdb42ecac77799eaa65c9b2af73",
      "status": "SUCCESS"
    },
    {
      "label": "set",
      "hash": "3bf50e5d6649014c9c4c9a6abe7d8ba2a3623551c854f4c85b82bd59f4e25d6c",
      "status": "SUCCESS"
    },
    {
      "label": "mint",
      "hash": "0b4aa1fe832a51035bc93226d62dea7d4e4d80ca51f19f925344a5a023be4e8f",
      "status": "SUCCESS"
    },
    {
      "label": "mint",
      "hash": "dfa7a7508a826f125671ada26690d08e10b9015a92feb2e71b9e38f7641cdf6e",
      "status": "SUCCESS"
    },
    {
      "label": "swap_v2",
      "hash": "c4e8380ecc3869fb3005d7796a6f57265e57d564ce0874bfab4b270d7ab31c34",
      "status": "SUCCESS"
    },
    {
      "label": "deploy c1f4e846",
      "hash": "151fac0af25535d6a355d088615c7f0b1d418ce20b9892730e04fdcdc09f1fd9",
      "status": "SUCCESS"
    },
    {
      "label": "deploy 5d581ad3",
      "hash": "23f46e18932aef649d0793754cc6b6d5e76f68c6c1b5e735193aa229d501e23e",
      "status": "SUCCESS"
    },
    {
      "label": "add_context_rule",
      "hash": "80bda2b57d7ee8d23218ab7ca9ee928e0587e737879039ec3b845259d5de434f",
      "status": "SUCCESS"
    },
    {
      "label": "add_context_rule",
      "hash": "2cbe27011ce25f13829f388e7efb6b9ac00646a1c7af6ab879c4a6664af0224a",
      "status": "SUCCESS"
    },
    {
      "label": "add_context_rule",
      "hash": "dd79f137ec056c1b0d7301217bebdc9b1f2c241e480e76026bd8495dc6cf2434",
      "status": "SUCCESS"
    },
    {
      "label": "swap_v2",
      "hash": "67ce938214f9de161e10450598a1468608e8dbbe9e2ac1d206d99fe1d62c7222",
      "status": "SUCCESS"
    }
  ],
  "payer": "GDJSP5E7YY7KC5EVCHHL7Y7JPAIY2L2ZFAA3H446AB3WN3AZBICDFIXX",
  "one": {
    "ok": false,
    "stage": "simulation",
    "errorCodes": [
      3202
    ],
    "message": "HostError: Error(Auth, InvalidAction)"
  },
  "quorum": {
    "before": {
      "input": "1000",
      "output": "0",
      "poolInput": "0",
      "poolOutput": "10000",
      "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
      "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
      "quote": "200"
    },
    "after": {
      "input": "900",
      "output": "200",
      "poolInput": "100",
      "poolOutput": "9800",
      "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
      "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
      "quote": "200"
    },
    "receipt": {
      "ledger": 6490062,
      "status": "SUCCESS",
      "hash": "c4e8380ecc3869fb3005d7796a6f57265e57d564ce0874bfab4b270d7ab31c34",
      "source": "GDJSP5E7YY7KC5EVCHHL7Y7JPAIY2L2ZFAA3H446AB3WN3AZBICDFIXX",
      "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
      "fn": "swap_v2",
      "authBytes": [
        1848
      ],
      "feeStroops": "1115649",
      "metrics": {
        "read_entry": "26",
        "write_entry": "5",
        "ledger_read_byte": "144",
        "ledger_write_byte": "968",
        "read_key_byte": "40",
        "write_key_byte": "0",
        "read_data_byte": "144",
        "write_data_byte": "968",
        "read_code_byte": "0",
        "write_code_byte": "0",
        "emit_event": "5",
        "emit_event_byte": "1368",
        "cpu_insn": "8898704",
        "mem_byte": "4620469",
        "max_rw_key_byte": "112",
        "max_rw_data_byte": "224",
        "max_rw_code_byte": "0",
        "max_emit_event_byte": "288"
      },
      "firstContractError": null,
      "firstErrorText": null,
      "calls": [
        "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
        "CCKXLYCAA3EAFJ32E3LEFVIB5AJYTDYQDGWZQ6EP7AGGYPMQDXFE3HLO.__check_auth",
        "CDAPIX2VMU67PXWMNKO65T5CS3QLCM5Z3PXLWLDVMTVGP6I6NHP3TFMY.verify",
        "CDAPIX2VMU67PXWMNKO65T5CS3QLCM5Z3PXLWLDVMTVGP6I6NHP3TFMY.verify",
        "CDM4HO2ZLUFXZ63PH6X3Q73MH7LLEHMA7YBPKVRI6U5HW2CBIZOQUTDN.enforce",
        "CDM4HO2ZLUFXZ63PH6X3Q73MH7LLEHMA7YBPKVRI6U5HW2CBIZOQUTDN.enforce",
        "CDM4HO2ZLUFXZ63PH6X3Q73MH7LLEHMA7YBPKVRI6U5HW2CBIZOQUTDN.enforce",
        "CC23OSLU7G5MPHAVXR3Y3BDDNGS4P4UDZHFDVHOZNE3DX5ZMBIAVBZQE.balance",
        "CABIGQFYLP4J4UAEI277FHIJOF2A6QY6537VGB4GHIADDSRXO5LHNZQO.balance",
        "CAFY47XLLZVAA4S4U2POG6GCWDJ4Z5HAIUQ4JQO2C7VT4AZKVAFCE4DY.swap",
        "CC23OSLU7G5MPHAVXR3Y3BDDNGS4P4UDZHFDVHOZNE3DX5ZMBIAVBZQE.transfer",
        "CA4SZFOJBY4C3O6GVHSND3ZOJRNV6GO4G2B7RYKURH52DIEHI5F6H2HE.pay",
        "CABIGQFYLP4J4UAEI277FHIJOF2A6QY6537VGB4GHIADDSRXO5LHNZQO.transfer",
        "CC23OSLU7G5MPHAVXR3Y3BDDNGS4P4UDZHFDVHOZNE3DX5ZMBIAVBZQE.balance",
        "CABIGQFYLP4J4UAEI277FHIJOF2A6QY6537VGB4GHIADDSRXO5LHNZQO.balance"
      ],
      "envelope": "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",
      "result": "AAAAAAARBgEAAAAAAAAAAQAAAAAAAAAYAAAAABZiYCiltwxexiiQRxWO+AsKZmhtJAkhRMvR2z3KMrUmAAAAAA==",
      "diagnostics": [
        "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",
        "AAAAAQAAAAAAAAABAoNAuFv4nlAERr/ynQlxdA9DHu7/UweGOgAxyjd3VnYAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHYmFsYW5jZQAAAAAKAAAAAAAAAAAAAAAAAAAAyA==",
        "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHc3dhcF92MgAAAAAKAAAAAAAAAAAAAAAAAAAAyA==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAGg==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAABQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAJA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAPI",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAACg=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAJA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAA8g=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAABQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAABVg=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAAh8iQ",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAARoC1",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAHA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAOA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAEg"
      ]
    }
  },
  "rules": [
    1,
    2,
    3
  ],
  "until": 6490314,
  "recipient": "CBAOCROH6RHNMRAKJFHBFHJF5JFQ2FHLAH6OA5R2GZV6AK2VRFOM6QNZ",
  "limit": "CBNSFHZILKLRHHREE4GXZJEKIBDDJJOGSEV4C7QVMZ4VTWKTIUNGYZX5",
  "session": {
    "before": {
      "input": "900",
      "output": "200",
      "poolInput": "100",
      "poolOutput": "9800",
      "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
      "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
      "quote": "200"
    },
    "after": {
      "input": "800",
      "output": "400",
      "poolInput": "200",
      "poolOutput": "9600",
      "router": "wasm:c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
      "pool": "wasm:bc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
      "quote": "200"
    },
    "receipt": {
      "ledger": 6490068,
      "status": "SUCCESS",
      "hash": "67ce938214f9de161e10450598a1468608e8dbbe9e2ac1d206d99fe1d62c7222",
      "source": "GDJSP5E7YY7KC5EVCHHL7Y7JPAIY2L2ZFAA3H446AB3WN3AZBICDFIXX",
      "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
      "fn": "swap_v2",
      "authBytes": [
        1668
      ],
      "feeStroops": "1458049",
      "metrics": {
        "read_entry": "29",
        "write_entry": "6",
        "ledger_read_byte": "0",
        "ledger_write_byte": "1764",
        "read_key_byte": "0",
        "write_key_byte": "0",
        "read_data_byte": "0",
        "write_data_byte": "1764",
        "read_code_byte": "0",
        "write_code_byte": "0",
        "emit_event": "4",
        "emit_event_byte": "1188",
        "cpu_insn": "6967817",
        "mem_byte": "4455598",
        "max_rw_key_byte": "128",
        "max_rw_data_byte": "796",
        "max_rw_code_byte": "0",
        "max_emit_event_byte": "344"
      },
      "firstContractError": null,
      "firstErrorText": null,
      "calls": [
        "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
        "CCKXLYCAA3EAFJ32E3LEFVIB5AJYTDYQDGWZQ6EP7AGGYPMQDXFE3HLO.__check_auth",
        "CDAPIX2VMU67PXWMNKO65T5CS3QLCM5Z3PXLWLDVMTVGP6I6NHP3TFMY.verify",
        "CBAOCROH6RHNMRAKJFHBFHJF5JFQ2FHLAH6OA5R2GZV6AK2VRFOM6QNZ.enforce",
        "CBNSFHZILKLRHHREE4GXZJEKIBDDJJOGSEV4C7QVMZ4VTWKTIUNGYZX5.enforce",
        "CC23OSLU7G5MPHAVXR3Y3BDDNGS4P4UDZHFDVHOZNE3DX5ZMBIAVBZQE.balance",
        "CABIGQFYLP4J4UAEI277FHIJOF2A6QY6537VGB4GHIADDSRXO5LHNZQO.balance",
        "CAFY47XLLZVAA4S4U2POG6GCWDJ4Z5HAIUQ4JQO2C7VT4AZKVAFCE4DY.swap",
        "CC23OSLU7G5MPHAVXR3Y3BDDNGS4P4UDZHFDVHOZNE3DX5ZMBIAVBZQE.transfer",
        "CA4SZFOJBY4C3O6GVHSND3ZOJRNV6GO4G2B7RYKURH52DIEHI5F6H2HE.pay",
        "CABIGQFYLP4J4UAEI277FHIJOF2A6QY6537VGB4GHIADDSRXO5LHNZQO.transfer",
        "CC23OSLU7G5MPHAVXR3Y3BDDNGS4P4UDZHFDVHOZNE3DX5ZMBIAVBZQE.balance",
        "CABIGQFYLP4J4UAEI277FHIJOF2A6QY6537VGB4GHIADDSRXO5LHNZQO.balance"
      ],
      "envelope": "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",
      "result": "AAAAAAAWP4EAAAAAAAAAAQAAAAAAAAAYAAAAAL8FQAlKyUsYiYK+PENaaI+ip7XrmaTM3b2yD8TlukDrAAAAAA==",
      "diagnostics": [
        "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",
        "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHc3dhcF92MgAAAAAKAAAAAAAAAAAAAAAAAAAAyA==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAHQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAABg==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAbk",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAABuQ=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAABA==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAABKQ=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAAalIJ",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAQ/yu",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAIA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAxw=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAFY"
      ]
    }
  },
  "repeat": {
    "ok": false,
    "stage": "simulation",
    "errorCodes": [
      3221
    ],
    "message": "HostError: Error(Auth, InvalidAction)"
  }
}
```

</details>

<details><summary>Machine record · passkey</summary>

<!-- codepin-passkey -->
```json
{
  "terms": "Owner and receiver\nCDQH4QTLQG6NUWVDI7F7ZGQRXHT4I3OQPDPZQ33UKHSXYSUAEO46U3PY\nGuard\nCBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX\ne5a031e6d130ebdfda7d364059790e6d225a134c0eac96531f054c1856450dde\nPool\nCA3LRQYTPGNE7XWUJFNWMTLGPFXXXKNMNVB4CM4G7UMTIISU4RI3FOBV\nbc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e\nOUT\nCCON7RZB22M23QO2AOUQERYUQT7A5PB2BRZ5SQN2CZ3A22CS7QBNTYGJ\nsac\nIN\nCC76YOQLM54U734ASYSVFARG652F23UROGIAYPZW2UV32XV5G27MTOXA\nsac\nRouter\nCD7G3GTOFPC6LTS3MGTF4SOVADHCK2TIGQ53PS4WBNRCMHFWSQU2RGGK\nc933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615",
  "balance": "Wallet · 1000 → 900 IN · 0 → 201 OUT",
  "hashes": [
    "0d8ce9dbb787774279acb15051f94569267042a0a3bca3bbdf5f8c7c0bc25b7c",
    "a5d35a1e1fda798f8ab69d207f0430b730e76e0b784ce73eedae88acb603d754",
    "5cf35e54c242829789cedae8a6dcbb9f216d2948b28b12ff13ba1297b4ecd24a"
  ],
  "registered": 1,
  "held": 2,
  "fresh": 3,
  "browser": "159.0.8154.113",
  "receipts": [
    {
      "ledger": 6490094,
      "status": "SUCCESS",
      "hash": "0d8ce9dbb787774279acb15051f94569267042a0a3bca3bbdf5f8c7c0bc25b7c",
      "source": "GB3KWOUNEWHBKC3SVKJQJ5XWTMAF4STTVJFSUPYXR4WRBKWUE6O2PB4X",
      "contract": "CA3LRQYTPGNE7XWUJFNWMTLGPFXXXKNMNVB4CM4G7UMTIISU4RI3FOBV",
      "fn": "upgrade",
      "authBytes": [],
      "feeStroops": "4502",
      "metrics": {
        "read_entry": "3",
        "write_entry": "1",
        "ledger_read_byte": "0",
        "ledger_write_byte": "148",
        "read_key_byte": "0",
        "write_key_byte": "0",
        "read_data_byte": "0",
        "write_data_byte": "148",
        "read_code_byte": "0",
        "write_code_byte": "0",
        "emit_event": "1",
        "emit_event_byte": "224",
        "cpu_insn": "378815",
        "mem_byte": "1146900",
        "max_rw_key_byte": "48",
        "max_rw_data_byte": "148",
        "max_rw_code_byte": "0",
        "max_emit_event_byte": "220"
      },
      "firstContractError": null,
      "firstErrorText": null,
      "calls": [
        "CA3LRQYTPGNE7XWUJFNWMTLGPFXXXKNMNVB4CM4G7UMTIISU4RI3FOBV.upgrade"
      ],
      "envelope": "AAAAAgAAAAB2qzqNJY4VC3KqkwT29psAXkpzqksqPxePLRCq1CedpwAPYwQAYwfiAAAACQAAAAEAAAAAAAAAAAAAAABrMovqAAAAAAAAAAEAAAAAAAAAGAAAAAAAAAABNrjDE3maT97USVtmTWZ5b3uprG1DwTOG/Rk0IlTkUbIAAAAHdXBncmFkZQAAAAABAAAADQAAACB5/ATIxJSfuZBHBxrjzget/QEKH5SL8zVOEqGYR29p8wAAAAAAAAABAAAAAAAAAAIAAAAHefwEyMSUn7mQRwca484Hrf0BCh+Ui/M1ThKhmEdvafMAAAAHvDcuED/EfSk7mUg/ZC2d5b/QEH59a3H7FnQWT9zz4C4AAAABAAAABgAAAAE2uMMTeZpP3tRJW2ZNZnlve6msbUPBM4b9GTQiVORRsgAAABQAAAABAAaZywAAAAAAAACUAAAAAAAAIMQAAAAB1CedpwAAAEBeHDDwMOzrY91Rc/Dm6qLnsFyjVHTPiwQOqZU+rYyHpHB4LuU+AUh181seJ+YM6J40g+WSE+Tfn9l5w+Jt3XEL",
      "result": "AAAAAAAAEZYAAAAAAAAAAQAAAAAAAAAYAAAAAGnv0fu5UyiSxDrnJnYCf9IhnyVmbbsyimnn+So6xSM/AAAAAA==",
      "diagnostics": [
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAADAAAADwAAAAdmbl9jYWxsAAAAAA0AAAAgNrjDE3maT97USVtmTWZ5b3uprG1DwTOG/Rk0IlTkUbIAAAAPAAAAB3VwZ3JhZGUAAAAADQAAACB5/ATIxJSfuZBHBxrjzget/QEKH5SL8zVOEqGYR29p8w==",
        "AAAAAQAAAAAAAAABNrjDE3maT97USVtmTWZ5b3uprG1DwTOG/Rk0IlTkUbIAAAAAAAAAAAAAAAMAAAAPAAAAEWV4ZWN1dGFibGVfdXBkYXRlAAAAAAAAEAAAAAEAAAACAAAADwAAAARXYXNtAAAADQAAACC8Ny4QP8R9KTuZSD9kLZ3lv9AQfn1rcfsWdBZP3PPgLgAAABAAAAABAAAAAgAAAA8AAAAEV2FzbQAAAA0AAAAgefwEyMSUn7mQRwca484Hrf0BCh+Ui/M1ThKhmEdvafMAAAAQAAAAAQAAAAA=",
        "AAAAAQAAAAAAAAABNrjDE3maT97USVtmTWZ5b3uprG1DwTOG/Rk0IlTkUbIAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHdXBncmFkZQAAAAAB",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAAw==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAAAQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAACU",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAAJQ=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAOA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAABce/",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAEYAU",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAADA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAJQ=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAADc"
      ]
    },
    {
      "ledger": 6490096,
      "status": "FAILED",
      "hash": "a5d35a1e1fda798f8ab69d207f0430b730e76e0b784ce73eedae88acb603d754",
      "source": "GCEGJUJX5YLZUFF4HR2PNTTX235LXHDQ3D7NKQ6U5I4YNN3EMW47SKGW",
      "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
      "fn": "swap_v2",
      "authBytes": [
        1392
      ],
      "feeStroops": "21102",
      "metrics": {
        "read_entry": "20",
        "write_entry": "0",
        "ledger_read_byte": "144",
        "ledger_write_byte": "0",
        "read_key_byte": "40",
        "write_key_byte": "0",
        "read_data_byte": "144",
        "write_data_byte": "0",
        "read_code_byte": "0",
        "write_code_byte": "0",
        "emit_event": "0",
        "emit_event_byte": "0",
        "cpu_insn": "6386297",
        "mem_byte": "3924036",
        "max_rw_key_byte": "40",
        "max_rw_data_byte": "144",
        "max_rw_code_byte": "0",
        "max_emit_event_byte": "0"
      },
      "firstContractError": {
        "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "code": 4204
      },
      "firstErrorText": "[\"failing with contract error\",4204]",
      "calls": [
        "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
        "CDQH4QTLQG6NUWVDI7F7ZGQRXHT4I3OQPDPZQ33UKHSXYSUAEO46U3PY.__check_auth",
        "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F.verify"
      ],
      "envelope": "AAAAAgAAAACIZNE37heaFLw8dPbOd9b6u5xw2P7VQ9TqOYa3ZGW5+QAbGykAYwflAAAAAQAAAAEAAAAAAAAAAAAAAABrMovoAAAAAAAAAAEAAAAAAAAAGAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAAHc3dhcF92MgAAAAAEAAAAEgAAAAHgfkJrgbzaWqNHy/yaEbnnxG3QeN+Yb3RR5XxKgCO56gAAABIAAAAB/m2abivF5c5bYaZeSdUAziVqaDQ7t8uWC2ImHLaUKagAAAARAAAAAQAAAAcAAAAPAAAABmFtb3VudAAAAAAACgAAAAAAAAAAAAAAAAAAAGQAAAAPAAAABWlucHV0AAAAAAAAEgAAAAG/7DoLZ3lP74CWJVKCJvd0XW6RcZAMPzbVK71evTa+yQAAAA8AAAAJbWF4X2RlYml0AAAAAAAACgAAAAAAAAAAAAAAAAAAAGQAAAAPAAAACm1pbl9jcmVkaXQAAAAAAAoAAAAAAAAAAAAAAAAAAADIAAAADwAAAAZvdXRwdXQAAAAAABIAAAABnN/HIdaZrcHaA6kCRxSE/g68Ogxz2UG6FnYNaFL8AtkAAAAPAAAABHBvb2wAAAASAAAAATa4wxN5mk/e1ElbZk1meW97qaxtQ8Ezhv0ZNCJU5FGyAAAADwAAAAhyZWNlaXZlcgAAABIAAAAB4H5Ca4G82lqjR8v8mhG558Rt0HjfmG90UeV8SoAjueoAAAAQAAAAAQAAAAQAAAAQAAAAAQAAAAIAAAASAAAAATa4wxN5mk/e1ElbZk1meW97qaxtQ8Ezhv0ZNCJU5FGyAAAAEAAAAAEAAAACAAAADwAAAARXYXNtAAAADQAAACC8Ny4QP8R9KTuZSD9kLZ3lv9AQfn1rcfsWdBZP3PPgLgAAABAAAAABAAAAAgAAABIAAAABnN/HIdaZrcHaA6kCRxSE/g68Ogxz2UG6FnYNaFL8AtkAAAAQAAAAAQAAAAEAAAAPAAAADFN0ZWxsYXJBc3NldAAAABAAAAABAAAAAgAAABIAAAABv+w6C2d5T++AliVSgib3dF1ukXGQDD821Su9Xr02vskAAAAQAAAAAQAAAAEAAAAPAAAADFN0ZWxsYXJBc3NldAAAABAAAAABAAAAAgAAABIAAAAB/m2abivF5c5bYaZeSdUAziVqaDQ7t8uWC2ImHLaUKagAAAAQAAAAAQAAAAIAAAAPAAAABFdhc20AAAANAAAAIMkz5WxUDk5dsz/0RZBaIjiNBlyoAh2cnhCjdrRxQgYVAAAAAQAAAAEAAAAB4H5Ca4G82lqjR8v8mhG558Rt0HjfmG90UeV8SoAjuepXdtUEpD0ejwBjS20AAAABAAAAAAAAAAFE07XZ4toH0c/p4kVfAhjuJ8N0g6wDKphDJPmu2//6jAAAAAdzd2FwX3YyAAAAAAQAAAASAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nqAAAAEgAAAAH+bZpuK8Xlzlthpl5J1QDOJWpoNDu3y5YLYiYctpQpqAAAABEAAAABAAAABwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAAZAAAAA8AAAAFaW5wdXQAAAAAAAASAAAAAb/sOgtneU/vgJYlUoIm93RdbpFxkAw/NtUrvV69Nr7JAAAADwAAAAltYXhfZGViaXQAAAAAAAAKAAAAAAAAAAAAAAAAAAAAZAAAAA8AAAAKbWluX2NyZWRpdAAAAAAACgAAAAAAAAAAAAAAAAAAAMgAAAAPAAAABm91dHB1dAAAAAAAEgAAAAGc38ch1pmtwdoDqQJHFIT+Drw6DHPZQboWdg1oUvwC2QAAAA8AAAAEcG9vbAAAABIAAAABNrjDE3maT97USVtmTWZ5b3uprG1DwTOG/Rk0IlTkUbIAAAAPAAAACHJlY2VpdmVyAAAAEgAAAAHgfkJrgbzaWqNHy/yaEbnnxG3QeN+Yb3RR5XxKgCO56gAAABAAAAABAAAABAAAABAAAAABAAAAAgAAABIAAAABNrjDE3maT97USVtmTWZ5b3uprG1DwTOG/Rk0IlTkUbIAAAAQAAAAAQAAAAIAAAAPAAAABFdhc20AAAANAAAAILw3LhA/xH0pO5lIP2QtneW/0BB+fWtx+xZ0Fk/c8+AuAAAAEAAAAAEAAAACAAAAEgAAAAGc38ch1pmtwdoDqQJHFIT+Drw6DHPZQboWdg1oUvwC2QAAABAAAAABAAAAAQAAAA8AAAAMU3RlbGxhckFzc2V0AAAAEAAAAAEAAAACAAAAEgAAAAG/7DoLZ3lP74CWJVKCJvd0XW6RcZAMPzbVK71evTa+yQAAABAAAAABAAAAAQAAAA8AAAAMU3RlbGxhckFzc2V0AAAAEAAAAAEAAAACAAAAEgAAAAH+bZpuK8Xlzlthpl5J1QDOJWpoNDu3y5YLYiYctpQpqAAAABAAAAABAAAAAgAAAA8AAAAEV2FzbQAAAA0AAAAgyTPlbFQOTl2zP/RFkFoiOI0GXKgCHZyeEKN2tHFCBhUAAAABAAAAAAAAAAH+bZpuK8Xlzlthpl5J1QDOJWpoNDu3y5YLYiYctpQpqAAAAARzd2FwAAAABgAAABIAAAAB4H5Ca4G82lqjR8v8mhG558Rt0HjfmG90UeV8SoAjueoAAAASAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nqAAAAEgAAAAE2uMMTeZpP3tRJW2ZNZnlve6msbUPBM4b9GTQiVORRsgAAABIAAAABv+w6C2d5T++AliVSgib3dF1ukXGQDD821Su9Xr02vskAAAASAAAAAZzfxyHWma3B2gOpAkcUhP4OvDoMc9lBuhZ2DWhS/ALZAAAACgAAAAAAAAAAAAAAAAAAAGQAAAABAAAAAAAAAAG/7DoLZ3lP74CWJVKCJvd0XW6RcZAMPzbVK71evTa+yQAAAAh0cmFuc2ZlcgAAAAMAAAASAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nqAAAAEgAAAAE2uMMTeZpP3tRJW2ZNZnlve6msbUPBM4b9GTQiVORRsgAAAAoAAAAAAAAAAAAAAAAAAABkAAAAAAAAAAEAAAAAAAAADwAAAAAAAAAAdqs6jSWOFQtyqpME9vabAF5Kc6pLKj8Xjy0QqtQnnacAAAAGAAAAATa4wxN5mk/e1ElbZk1meW97qaxtQ8Ezhv0ZNCJU5FGyAAAAFAAAAAEAAAAGAAAAAUTTtdni2gfRz+niRV8CGO4nw3SDrAMqmEMk+a7b//qMAAAAFAAAAAEAAAAGAAAAAZzfxyHWma3B2gOpAkcUhP4OvDoMc9lBuhZ2DWhS/ALZAAAAFAAAAAEAAAAGAAAAAb5FIPB+5t4IEYDaPwiOxql12sLV+mPMfWrBP4TdM/KHAAAAFAAAAAEAAAAGAAAAAb/sOgtneU/vgJYlUoIm93RdbpFxkAw/NtUrvV69Nr7JAAAAFAAAAAEAAAAGAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nqAAAAEAAAAAEAAAACAAAADwAAAA9Db250ZXh0UnVsZURhdGEAAAAAAwAAAAAAAAABAAAABgAAAAHgfkJrgbzaWqNHy/yaEbnnxG3QeN+Yb3RR5XxKgCO56gAAABAAAAABAAAAAgAAAA8AAAAKU2lnbmVyRGF0YQAAAAAAAwAAAAAAAAABAAAABgAAAAHgfkJrgbzaWqNHy/yaEbnnxG3QeN+Yb3RR5XxKgCO56gAAABQAAAABAAAABgAAAAH+bZpuK8Xlzlthpl5J1QDOJWpoNDu3y5YLYiYctpQpqAAAABQAAAABAAAAB7w3LhA/xH0pO5lIP2QtneW/0BB+fWtx+xZ0Fk/c8+AuAAAAB8UU016mfq6pv8H7MyeFTAwGERvB3evU/iF8UEwQBLnhAAAAB8kz5WxUDk5dsz/0RZBaIjiNBlyoAh2cnhCjdrRxQgYVAAAAB+WgMebRMOvf2n02QFl5Dm0iWhNMDqyWUx8FTBhWRQ3eAAAAB+Y6Aw0PGhSB42BZpIN8QzCDsz5wTB+WJbcxR5W21yt2AAAABQAAAAYAAAABnN/HIdaZrcHaA6kCRxSE/g68Ogxz2UG6FnYNaFL8AtkAAAAQAAAAAQAAAAIAAAAPAAAAB0JhbGFuY2UAAAAAEgAAAAE2uMMTeZpP3tRJW2ZNZnlve6msbUPBM4b9GTQiVORRsgAAAAEAAAAGAAAAAZzfxyHWma3B2gOpAkcUhP4OvDoMc9lBuhZ2DWhS/ALZAAAAEAAAAAEAAAACAAAADwAAAAdCYWxhbmNlAAAAABIAAAAB4H5Ca4G82lqjR8v8mhG558Rt0HjfmG90UeV8SoAjueoAAAABAAAABgAAAAG/7DoLZ3lP74CWJVKCJvd0XW6RcZAMPzbVK71evTa+yQAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAATa4wxN5mk/e1ElbZk1meW97qaxtQ8Ezhv0ZNCJU5FGyAAAAAQAAAAYAAAABv+w6C2d5T++AliVSgib3dF1ukXGQDD821Su9Xr02vskAAAAQAAAAAQAAAAIAAAAPAAAAB0JhbGFuY2UAAAAAEgAAAAHgfkJrgbzaWqNHy/yaEbnnxG3QeN+Yb3RR5XxKgCO56gAAAAEAAAAGAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nqAAAAFVd21QSkPR6PAAAAAACBzskAAACQAAADyAAAAAAAC9jpAAAAAA==",
      "result": "AAAAAAAAUm7/////AAAAAQAAAAAAAAAY/////gAAAAA=",
      "diagnostics": [
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAADAAAADwAAAAdmbl9jYWxsAAAAAA0AAAAgRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAAPAAAAB3N3YXBfdjIAAAAAAQ==",
        "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACDgfkJrgbzaWqNHy/yaEbnnxG3QeN+Yb3RR5XxKgCO56gAAAA8AAAAMX19jaGVja19hdXRoAAAAAQ==",
        "AAAAAAAAAAAAAAAB4H5Ca4G82lqjR8v8mhG558Rt0HjfmG90UeV8SoAjueoAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACC+RSDwfubeCBGA2j8IjsapddrC1fpjzH1qwT+E3TPyhwAAAA8AAAAGdmVyaWZ5AAAAAAAB",
        "AAAAAAAAAAAAAAABvkUg8H7m3ggRgNo/CI7GqXXawtX6Y8x9asE/hN0z8ocAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAGdmVyaWZ5AAAAAAAAAAAAAQ==",
        "AAAAAAAAAAAAAAAB4H5Ca4G82lqjR8v8mhG558Rt0HjfmG90UeV8SoAjueoAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAMX19jaGVja19hdXRoAAAAAQ==",
        "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBsAAAAEAAAAAEAAAACAAAADgAAABtmYWlsaW5nIHdpdGggY29udHJhY3QgZXJyb3IAAAAAAwAAEGw=",
        "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBsAAAADgAAAEtlc2NhbGF0aW5nIGVycm9yIHRvIFZNIHRyYXAgZnJvbSBmYWlsZWQgaG9zdCBmdW5jdGlvbiBjYWxsOiBmYWlsX3dpdGhfZXJyb3IA",
        "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAEAAAAPAAAAA2xvZwAAAAAQAAAAAQAAAAMAAAAOAAAAHlZNIGNhbGwgdHJhcHBlZCB3aXRoIEhvc3RFcnJvcgAAAAAADwAAAAdzd2FwX3YyAAAAAAIAAAAAAAAQbA==",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAA5ob3N0X2ZuX2ZhaWxlZAAAAAAAAgAAAAAAABBsAAAAAQ==",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAFA==",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAAAA==",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAJA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAAA",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAACg=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAJA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAA==",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAAYXJ5",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAO+BE",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAACg=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAJA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAAA"
      ],
      "projectionHash": "7c78f0e2b99d83752f42434a40f197cb59f1d1764e8ffa46fa8a2eeda8649761"
    },
    {
      "ledger": 6490098,
      "status": "SUCCESS",
      "hash": "5cf35e54c242829789cedae8a6dcbb9f216d2948b28b12ff13ba1297b4ecd24a",
      "source": "GCEGJUJX5YLZUFF4HR2PNTTX235LXHDQ3D7NKQ6U5I4YNN3EMW47SKGW",
      "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
      "fn": "swap_v2",
      "authBytes": [
        2016
      ],
      "feeStroops": "674382",
      "metrics": {
        "read_entry": "20",
        "write_entry": "5",
        "ledger_read_byte": "144",
        "ledger_write_byte": "968",
        "read_key_byte": "40",
        "write_key_byte": "0",
        "read_data_byte": "144",
        "write_data_byte": "968",
        "read_code_byte": "0",
        "write_code_byte": "0",
        "emit_event": "2",
        "emit_event_byte": "508",
        "cpu_insn": "7952104",
        "mem_byte": "4116973",
        "max_rw_key_byte": "112",
        "max_rw_data_byte": "224",
        "max_rw_code_byte": "0",
        "max_emit_event_byte": "244"
      },
      "firstContractError": null,
      "firstErrorText": null,
      "calls": [
        "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
        "CDQH4QTLQG6NUWVDI7F7ZGQRXHT4I3OQPDPZQ33UKHSXYSUAEO46U3PY.__check_auth",
        "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F.verify",
        "CC76YOQLM54U734ASYSVFARG652F23UROGIAYPZW2UV32XV5G27MTOXA.balance",
        "CCON7RZB22M23QO2AOUQERYUQT7A5PB2BRZ5SQN2CZ3A22CS7QBNTYGJ.balance",
        "CD7G3GTOFPC6LTS3MGTF4SOVADHCK2TIGQ53PS4WBNRCMHFWSQU2RGGK.swap",
        "CC76YOQLM54U734ASYSVFARG652F23UROGIAYPZW2UV32XV5G27MTOXA.transfer",
        "CA3LRQYTPGNE7XWUJFNWMTLGPFXXXKNMNVB4CM4G7UMTIISU4RI3FOBV.pay",
        "CCON7RZB22M23QO2AOUQERYUQT7A5PB2BRZ5SQN2CZ3A22CS7QBNTYGJ.transfer",
        "CC76YOQLM54U734ASYSVFARG652F23UROGIAYPZW2UV32XV5G27MTOXA.balance",
        "CCON7RZB22M23QO2AOUQERYUQT7A5PB2BRZ5SQN2CZ3A22CS7QBNTYGJ.balance"
      ],
      "envelope": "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",
      "result": "AAAAAAAKSk4AAAAAAAAAAQAAAAAAAAAYAAAAAIPdJ9ZIncVCy1MpGYgDWSOD/O/a5TF3nJNHBVQu1Wq2AAAAAA==",
      "diagnostics": [
        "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",
        "AAAAAQAAAAAAAAABvkUg8H7m3ggRgNo/CI7GqXXawtX6Y8x9asE/hN0z8ocAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAGdmVyaWZ5AAAAAAAAAAAAAQ==",
        "AAAAAQAAAAAAAAAB4H5Ca4G82lqjR8v8mhG558Rt0HjfmG90UeV8SoAjueoAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAMX19jaGVja19hdXRoAAAAAQ==",
        "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACC/7DoLZ3lP74CWJVKCJvd0XW6RcZAMPzbVK71evTa+yQAAAA8AAAAHYmFsYW5jZQAAAAASAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nq",
        "AAAAAQAAAAAAAAABv+w6C2d5T++AliVSgib3dF1ukXGQDD821Su9Xr02vskAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHYmFsYW5jZQAAAAAKAAAAAAAAAAAAAAAAAAAD6A==",
        "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACCc38ch1pmtwdoDqQJHFIT+Drw6DHPZQboWdg1oUvwC2QAAAA8AAAAHYmFsYW5jZQAAAAASAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nq",
        "AAAAAQAAAAAAAAABnN/HIdaZrcHaA6kCRxSE/g68Ogxz2UG6FnYNaFL8AtkAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHYmFsYW5jZQAAAAAKAAAAAAAAAAAAAAAAAAAAAA==",
        "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACD+bZpuK8Xlzlthpl5J1QDOJWpoNDu3y5YLYiYctpQpqAAAAA8AAAAEc3dhcAAAABAAAAABAAAABgAAABIAAAAB4H5Ca4G82lqjR8v8mhG558Rt0HjfmG90UeV8SoAjueoAAAASAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nqAAAAEgAAAAE2uMMTeZpP3tRJW2ZNZnlve6msbUPBM4b9GTQiVORRsgAAABIAAAABv+w6C2d5T++AliVSgib3dF1ukXGQDD821Su9Xr02vskAAAASAAAAAZzfxyHWma3B2gOpAkcUhP4OvDoMc9lBuhZ2DWhS/ALZAAAACgAAAAAAAAAAAAAAAAAAAGQ=",
        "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",
        "AAAAAQAAAAAAAAABnN/HIdaZrcHaA6kCRxSE/g68Ogxz2UG6FnYNaFL8AtkAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHYmFsYW5jZQAAAAAKAAAAAAAAAAAAAAAAAAAAyQ==",
        "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHc3dhcF92MgAAAAAKAAAAAAAAAAAAAAAAAAAAyQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAFA==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAABQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAJA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAPI",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAACg=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAJA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAA8g=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAg==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAfw=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAAeVbo",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAPtHt",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAHA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAOA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAD0"
      ]
    }
  ]
}
```

</details>

**Independent readback.** `make verify-v2` decoded the archive. `make verify-v2-live` separately compared all 13 receipts against Horizon envelopes, result XDR, ledgers, fees, asset movements and RPC traces. Both exited successfully and stdout matched byte for byte. Live checks also resolved 11 executable identities and queried the deployment, setup and wallet transaction lists. Balance snapshots, timing, browser counters and simulation-only controls remain client observations. These checks cannot reproduce elapsed time, prove a human's identity or attest a build.

**Local checks.** The first full `make test` with the validation scripts, browser route and invoice adapter ran 63 Rust, 68 SDK and 13 app tests with zero failures or skips and both import checks passing. The five new SDK tests cover addressV2, busy preflight, bounded replacement and two invoice adapter controls. No V1 contract, published deployment file or historical evidence changed.

### Browser regression and second V2 passkey run · 28 Dec

**Local Chrome and Testnet.** The first automatic preview on 5176 could not start because Vite already had a preview running. Used an explicit localhost URL and isolated screenshot folders. A retry timed out waiting for account deployment, two attempts stopped during session setup and an instrumented control showed Kit reporting a confirmation timeout for `bc2829c17da36064dd4841ec0a7888fb4891bec5a740de6399e296e81c4defa7` after PENDING. RPC returned NOT_FOUND and Horizon 404 at diagnosis. No confirmed contract failure was available. Both shared policy executables matched the V1 configuration. Kit's direct administrative path uses a base inclusion bid of 100 and ten polls. RPC fee statistics then showed a median of 1000. Congestion is a possible explanation, not a proven cause.

Two more browser trials experienced wallet confirmation timeouts. A manual deployment control with record mode failed before submission because the operation already included auth. Enforcing mode submitted successfully but the Kit client refused to connect without verified birth provenance. Discarded both variants and retained Kit's automatic deployment and birth checks. For rule changes only, the candidate now calls signAdmin and re-simulates with the signed entries in enforcing mode using the app's existing Testnet fee payer and poller. No blanket retry of submissions.

**V1 regression on local candidate.** With the production build on localhost:4186, ran `APP_URL=http://localhost:4186/ APP_EVIDENCE_DIR=../dist/validation/kit-test APP_TIMEOUT_MS=180000 npm run app` in e2e. All 39 original checks passed in 242 s, none removed or skipped. This includes the expected injected 429, passkey refusal, RPC failure and lost-response recovery. Session check WARN, changed target rejection #4106 and revocation were observed. The ordinary loss at 6490254, guarded refusal at 6490256 and recovery at 6490276 are separate from V2 transactions in the same ledgers. Earlier attempts count as incomplete. Recorded V1 playback, offline funding error and the static no-JavaScript page ran with a separate output directory. The original playground trace has 12 steps through the second session attempt on the changed router.

**V2 on the same local build.** `PREVIEW_PORT=4186 npm run live` with a new virtual authenticator and wallet verified two prompt counters, a disabled replacement button until consent, three distinct links, no uncaught script errors and the 100 IN / 201 OUT deltas. The [change](https://stellar.expert/explorer/testnet/tx/e004e742aaf8a6ddbc50c6c807a40865a480a53bbf15738d6427cb22376d4f37) reached 6490252, the [held swap](https://stellar.expert/explorer/testnet/tx/4220c65d4228768d4ac26fce41cdcb8aab3bbae442cb160e30b6e95bf5c12185) failed with #4204 at 6490254 and the [replacement](https://stellar.expert/explorer/testnet/tx/9f49837ea3037dbd79c7052fdcea772bce7667530698d9d81fdf0c1c5ccf895d) settled at 6490256. Checked five steps at four widths. Separately ran the offline Review suite for 1440, 390, 320 and 1024. The full CLI 27 historical hash check matched all 16 entries, `make reproduce-review` matched the local host archive and `make review-mcp` matched the stored transcript.

<details><summary>Machine record · final passkey trial</summary>

<!-- codepin-browser -->
```json
{
  "terms": "Owner and receiver\nCDOBQRSKKBHB3RMNULFLYLM6FS7IT4FIWQI5T7RBOBBFQHLDSL3EVTH7\nGuard\nCBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX\ne5a031e6d130ebdfda7d364059790e6d225a134c0eac96531f054c1856450dde\nOUT\nCAVDNXXSORUNKTGFVHXDVDVU5C76UGQTZZ6DF4BUSU2GMYLKS4SVES5N\nsac\nIN\nCBZSNDK6HAOUFGKYL7VWQGVBANMAJTDM3ZSUKOX3V273HAYQJFLKP5GH\nsac\nRouter\nCCU367UH5EVJW47P4AU6PX4JZIOGWQG4VB4GA7YWMDD5CVMGU3QMPZQC\nc933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615\nPool\nCDX4VIU7QXZH6D6IEWPLKMUJSLVRAFBZEJUT3GGIBBF2YDNZ5SPEN7YV\nbc372e103fc47d293b99483f642d9de5bfd0107e7d6b71fb1674164fdcf3e02e",
  "balance": "Wallet · 1000 → 900 IN · 0 → 201 OUT",
  "hashes": [
    "e004e742aaf8a6ddbc50c6c807a40865a480a53bbf15738d6427cb22376d4f37",
    "4220c65d4228768d4ac26fce41cdcb8aab3bbae442cb160e30b6e95bf5c12185",
    "9f49837ea3037dbd79c7052fdcea772bce7667530698d9d81fdf0c1c5ccf895d"
  ],
  "registered": 1,
  "held": 2,
  "fresh": 3,
  "browser": "159.0.8154.113",
  "receipts": [
    {
      "ledger": 6490252,
      "status": "SUCCESS",
      "hash": "e004e742aaf8a6ddbc50c6c807a40865a480a53bbf15738d6427cb22376d4f37",
      "source": "GBSPRIBIR56TQFICLNDJCXCALHSRJHLZAPK4CYKJVI5ZGOZKSMFHXPQS",
      "contract": "CDX4VIU7QXZH6D6IEWPLKMUJSLVRAFBZEJUT3GGIBBF2YDNZ5SPEN7YV",
      "fn": "upgrade",
      "authBytes": [],
      "feeStroops": "3602",
      "metrics": {
        "read_entry": "3",
        "write_entry": "1",
        "ledger_read_byte": "0",
        "ledger_write_byte": "148",
        "read_key_byte": "0",
        "write_key_byte": "0",
        "read_data_byte": "0",
        "write_data_byte": "148",
        "read_code_byte": "0",
        "write_code_byte": "0",
        "emit_event": "1",
        "emit_event_byte": "224",
        "cpu_insn": "378815",
        "mem_byte": "1146900",
        "max_rw_key_byte": "48",
        "max_rw_data_byte": "148",
        "max_rw_code_byte": "0",
        "max_emit_event_byte": "220"
      },
      "firstContractError": null,
      "firstErrorText": null,
      "calls": [
        "CDX4VIU7QXZH6D6IEWPLKMUJSLVRAFBZEJUT3GGIBBF2YDNZ5SPEN7YV.upgrade"
      ],
      "envelope": "AAAAAgAAAABk+KAoj304FQJbRpFcQFnlFJ15A9XBYUmqO5M7KpMKewAPYwQAYwh8AAAACQAAAAEAAAAAAAAAAAAAAABrMo78AAAAAAAAAAEAAAAAAAAAGAAAAAAAAAAB78qin4Xyfw/IJZ61MomS6xAUOSJpPZjICEusDbnsnkYAAAAHdXBncmFkZQAAAAABAAAADQAAACB5/ATIxJSfuZBHBxrjzget/QEKH5SL8zVOEqGYR29p8wAAAAAAAAABAAAAAAAAAAIAAAAHefwEyMSUn7mQRwca484Hrf0BCh+Ui/M1ThKhmEdvafMAAAAHvDcuED/EfSk7mUg/ZC2d5b/QEH59a3H7FnQWT9zz4C4AAAABAAAABgAAAAHvyqKfhfJ/D8glnrUyiZLrEBQ5Imk9mMgIS6wNueyeRgAAABQAAAABAAaZywAAAAAAAACUAAAAAAAAIMQAAAABKpMKewAAAEAkOQ6N5zPY4cNOkI+mRPd4to6I3CGvH2C6+ZW8kPngh6hmJtdZuJU5f4XE5iQOuK2Wb5BtMkF6wo2JkH8cFvoN",
      "result": "AAAAAAAADhIAAAAAAAAAAQAAAAAAAAAYAAAAAPFvB1GZoGL2MFityOEio8GOjYYbrt9fQQ2Ot6N1siX9AAAAAA==",
      "diagnostics": [
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAADAAAADwAAAAdmbl9jYWxsAAAAAA0AAAAg78qin4Xyfw/IJZ61MomS6xAUOSJpPZjICEusDbnsnkYAAAAPAAAAB3VwZ3JhZGUAAAAADQAAACB5/ATIxJSfuZBHBxrjzget/QEKH5SL8zVOEqGYR29p8w==",
        "AAAAAQAAAAAAAAAB78qin4Xyfw/IJZ61MomS6xAUOSJpPZjICEusDbnsnkYAAAAAAAAAAAAAAAMAAAAPAAAAEWV4ZWN1dGFibGVfdXBkYXRlAAAAAAAAEAAAAAEAAAACAAAADwAAAARXYXNtAAAADQAAACC8Ny4QP8R9KTuZSD9kLZ3lv9AQfn1rcfsWdBZP3PPgLgAAABAAAAABAAAAAgAAAA8AAAAEV2FzbQAAAA0AAAAgefwEyMSUn7mQRwca484Hrf0BCh+Ui/M1ThKhmEdvafMAAAAQAAAAAQAAAAA=",
        "AAAAAQAAAAAAAAAB78qin4Xyfw/IJZ61MomS6xAUOSJpPZjICEusDbnsnkYAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHdXBncmFkZQAAAAAB",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAAw==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAAAQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAACU",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAAJQ=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAOA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAABce/",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAEYAU",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAADA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAJQ=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAADc"
      ]
    },
    {
      "ledger": 6490254,
      "status": "FAILED",
      "hash": "4220c65d4228768d4ac26fce41cdcb8aab3bbae442cb160e30b6e95bf5c12185",
      "source": "GCGYWOE5VK3V6OR6INYKNMGOY5PEHROAYJ4IA4O2QPR5YUYRY7HQRXQ6",
      "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
      "fn": "swap_v2",
      "authBytes": [
        1392
      ],
      "feeStroops": "20503",
      "metrics": {
        "read_entry": "20",
        "write_entry": "0",
        "ledger_read_byte": "144",
        "ledger_write_byte": "0",
        "read_key_byte": "40",
        "write_key_byte": "0",
        "read_data_byte": "144",
        "write_data_byte": "0",
        "read_code_byte": "0",
        "write_code_byte": "0",
        "emit_event": "0",
        "emit_event_byte": "0",
        "cpu_insn": "6720341",
        "mem_byte": "3924901",
        "max_rw_key_byte": "40",
        "max_rw_data_byte": "144",
        "max_rw_code_byte": "0",
        "max_emit_event_byte": "0"
      },
      "firstContractError": {
        "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
        "code": 4204
      },
      "firstErrorText": "[\"failing with contract error\",4204]",
      "calls": [
        "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
        "CDOBQRSKKBHB3RMNULFLYLM6FS7IT4FIWQI5T7RBOBBFQHLDSL3EVTH7.__check_auth",
        "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F.verify"
      ],
      "envelope": "AAAAAgAAAACNizidqrdfOj5DcKawzsdeQ8XAwniAcdqD49xTEcfPCAAbK9sAYwiCAAAAAQAAAAEAAAAAAAAAAAAAAABrMo75AAAAAAAAAAEAAAAAAAAAGAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAAHc3dhcF92MgAAAAAEAAAAEgAAAAHcGEZKUE4dxY2iyrwtniy+ifCotBHZ/iFwQlgdY5L2SgAAABIAAAABqb9+h+kqm3Pv4Cnn34nKHGtA3Kh4YH8WYMfRVYam4McAAAARAAAAAQAAAAcAAAAPAAAABmFtb3VudAAAAAAACgAAAAAAAAAAAAAAAAAAAGQAAAAPAAAABWlucHV0AAAAAAAAEgAAAAFzJo1eOB1CmVhf62gaoQNYBMxs3mVFOvuuv7ODEElWpwAAAA8AAAAJbWF4X2RlYml0AAAAAAAACgAAAAAAAAAAAAAAAAAAAGQAAAAPAAAACm1pbl9jcmVkaXQAAAAAAAoAAAAAAAAAAAAAAAAAAADIAAAADwAAAAZvdXRwdXQAAAAAABIAAAABKjbe8nRo1UzFqe46jrTov+oaE858MvA0lTRmYWqXJVIAAAAPAAAABHBvb2wAAAASAAAAAe/Kop+F8n8PyCWetTKJkusQFDkiaT2YyAhLrA257J5GAAAADwAAAAhyZWNlaXZlcgAAABIAAAAB3BhGSlBOHcWNosq8LZ4svonwqLQR2f4hcEJYHWOS9koAAAAQAAAAAQAAAAQAAAAQAAAAAQAAAAIAAAASAAAAASo23vJ0aNVMxanuOo606L/qGhPOfDLwNJU0ZmFqlyVSAAAAEAAAAAEAAAABAAAADwAAAAxTdGVsbGFyQXNzZXQAAAAQAAAAAQAAAAIAAAASAAAAAXMmjV44HUKZWF/raBqhA1gEzGzeZUU6+66/s4MQSVanAAAAEAAAAAEAAAABAAAADwAAAAxTdGVsbGFyQXNzZXQAAAAQAAAAAQAAAAIAAAASAAAAAam/fofpKptz7+Ap59+JyhxrQNyoeGB/FmDH0VWGpuDHAAAAEAAAAAEAAAACAAAADwAAAARXYXNtAAAADQAAACDJM+VsVA5OXbM/9EWQWiI4jQZcqAIdnJ4Qo3a0cUIGFQAAABAAAAABAAAAAgAAABIAAAAB78qin4Xyfw/IJZ61MomS6xAUOSJpPZjICEusDbnsnkYAAAAQAAAAAQAAAAIAAAAPAAAABFdhc20AAAANAAAAILw3LhA/xH0pO5lIP2QtneW/0BB+fWtx+xZ0Fk/c8+AuAAAAAQAAAAEAAAAB3BhGSlBOHcWNosq8LZ4svonwqLQR2f4hcEJYHWOS9kpJo/Qrge+QEABjTAoAAAABAAAAAAAAAAFE07XZ4toH0c/p4kVfAhjuJ8N0g6wDKphDJPmu2//6jAAAAAdzd2FwX3YyAAAAAAQAAAASAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZKAAAAEgAAAAGpv36H6Sqbc+/gKefficoca0DcqHhgfxZgx9FVhqbgxwAAABEAAAABAAAABwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAAZAAAAA8AAAAFaW5wdXQAAAAAAAASAAAAAXMmjV44HUKZWF/raBqhA1gEzGzeZUU6+66/s4MQSVanAAAADwAAAAltYXhfZGViaXQAAAAAAAAKAAAAAAAAAAAAAAAAAAAAZAAAAA8AAAAKbWluX2NyZWRpdAAAAAAACgAAAAAAAAAAAAAAAAAAAMgAAAAPAAAABm91dHB1dAAAAAAAEgAAAAEqNt7ydGjVTMWp7jqOtOi/6hoTznwy8DSVNGZhapclUgAAAA8AAAAEcG9vbAAAABIAAAAB78qin4Xyfw/IJZ61MomS6xAUOSJpPZjICEusDbnsnkYAAAAPAAAACHJlY2VpdmVyAAAAEgAAAAHcGEZKUE4dxY2iyrwtniy+ifCotBHZ/iFwQlgdY5L2SgAAABAAAAABAAAABAAAABAAAAABAAAAAgAAABIAAAABKjbe8nRo1UzFqe46jrTov+oaE858MvA0lTRmYWqXJVIAAAAQAAAAAQAAAAEAAAAPAAAADFN0ZWxsYXJBc3NldAAAABAAAAABAAAAAgAAABIAAAABcyaNXjgdQplYX+toGqEDWATMbN5lRTr7rr+zgxBJVqcAAAAQAAAAAQAAAAEAAAAPAAAADFN0ZWxsYXJBc3NldAAAABAAAAABAAAAAgAAABIAAAABqb9+h+kqm3Pv4Cnn34nKHGtA3Kh4YH8WYMfRVYam4McAAAAQAAAAAQAAAAIAAAAPAAAABFdhc20AAAANAAAAIMkz5WxUDk5dsz/0RZBaIjiNBlyoAh2cnhCjdrRxQgYVAAAAEAAAAAEAAAACAAAAEgAAAAHvyqKfhfJ/D8glnrUyiZLrEBQ5Imk9mMgIS6wNueyeRgAAABAAAAABAAAAAgAAAA8AAAAEV2FzbQAAAA0AAAAgvDcuED/EfSk7mUg/ZC2d5b/QEH59a3H7FnQWT9zz4C4AAAABAAAAAAAAAAGpv36H6Sqbc+/gKefficoca0DcqHhgfxZgx9FVhqbgxwAAAARzd2FwAAAABgAAABIAAAAB3BhGSlBOHcWNosq8LZ4svonwqLQR2f4hcEJYHWOS9koAAAASAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZKAAAAEgAAAAHvyqKfhfJ/D8glnrUyiZLrEBQ5Imk9mMgIS6wNueyeRgAAABIAAAABcyaNXjgdQplYX+toGqEDWATMbN5lRTr7rr+zgxBJVqcAAAASAAAAASo23vJ0aNVMxanuOo606L/qGhPOfDLwNJU0ZmFqlyVSAAAACgAAAAAAAAAAAAAAAAAAAGQAAAABAAAAAAAAAAFzJo1eOB1CmVhf62gaoQNYBMxs3mVFOvuuv7ODEElWpwAAAAh0cmFuc2ZlcgAAAAMAAAASAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZKAAAAEgAAAAHvyqKfhfJ/D8glnrUyiZLrEBQ5Imk9mMgIS6wNueyeRgAAAAoAAAAAAAAAAAAAAAAAAABkAAAAAAAAAAEAAAAAAAAADwAAAAAAAAAAZPigKI99OBUCW0aRXEBZ5RSdeQPVwWFJqjuTOyqTCnsAAAAGAAAAASo23vJ0aNVMxanuOo606L/qGhPOfDLwNJU0ZmFqlyVSAAAAFAAAAAEAAAAGAAAAAUTTtdni2gfRz+niRV8CGO4nw3SDrAMqmEMk+a7b//qMAAAAFAAAAAEAAAAGAAAAAXMmjV44HUKZWF/raBqhA1gEzGzeZUU6+66/s4MQSVanAAAAFAAAAAEAAAAGAAAAAam/fofpKptz7+Ap59+JyhxrQNyoeGB/FmDH0VWGpuDHAAAAFAAAAAEAAAAGAAAAAb5FIPB+5t4IEYDaPwiOxql12sLV+mPMfWrBP4TdM/KHAAAAFAAAAAEAAAAGAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZKAAAAEAAAAAEAAAACAAAADwAAAA9Db250ZXh0UnVsZURhdGEAAAAAAwAAAAAAAAABAAAABgAAAAHcGEZKUE4dxY2iyrwtniy+ifCotBHZ/iFwQlgdY5L2SgAAABAAAAABAAAAAgAAAA8AAAAKU2lnbmVyRGF0YQAAAAAAAwAAAAAAAAABAAAABgAAAAHcGEZKUE4dxY2iyrwtniy+ifCotBHZ/iFwQlgdY5L2SgAAABQAAAABAAAABgAAAAHvyqKfhfJ/D8glnrUyiZLrEBQ5Imk9mMgIS6wNueyeRgAAABQAAAABAAAAB7w3LhA/xH0pO5lIP2QtneW/0BB+fWtx+xZ0Fk/c8+AuAAAAB8UU016mfq6pv8H7MyeFTAwGERvB3evU/iF8UEwQBLnhAAAAB8kz5WxUDk5dsz/0RZBaIjiNBlyoAh2cnhCjdrRxQgYVAAAAB+WgMebRMOvf2n02QFl5Dm0iWhNMDqyWUx8FTBhWRQ3eAAAAB+Y6Aw0PGhSB42BZpIN8QzCDsz5wTB+WJbcxR5W21yt2AAAABQAAAAYAAAABKjbe8nRo1UzFqe46jrTov+oaE858MvA0lTRmYWqXJVIAAAAQAAAAAQAAAAIAAAAPAAAAB0JhbGFuY2UAAAAAEgAAAAHcGEZKUE4dxY2iyrwtniy+ifCotBHZ/iFwQlgdY5L2SgAAAAEAAAAGAAAAASo23vJ0aNVMxanuOo606L/qGhPOfDLwNJU0ZmFqlyVSAAAAEAAAAAEAAAACAAAADwAAAAdCYWxhbmNlAAAAABIAAAAB78qin4Xyfw/IJZ61MomS6xAUOSJpPZjICEusDbnsnkYAAAABAAAABgAAAAFzJo1eOB1CmVhf62gaoQNYBMxs3mVFOvuuv7ODEElWpwAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZKAAAAAQAAAAYAAAABcyaNXjgdQplYX+toGqEDWATMbN5lRTr7rr+zgxBJVqcAAAAQAAAAAQAAAAIAAAAPAAAAB0JhbGFuY2UAAAAAEgAAAAHvyqKfhfJ/D8glnrUyiZLrEBQ5Imk9mMgIS6wNueyeRgAAAAEAAAAGAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZKAAAAFUmj9CuB75AQAAAAAACFIt8AAACQAAADyAAAAAAAC+mbAAAAAA==",
      "result": "AAAAAAAAUBf/////AAAAAQAAAAAAAAAY/////gAAAAA=",
      "diagnostics": [
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAADAAAADwAAAAdmbl9jYWxsAAAAAA0AAAAgRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAAPAAAAB3N3YXBfdjIAAAAAAQ==",
        "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACDcGEZKUE4dxY2iyrwtniy+ifCotBHZ/iFwQlgdY5L2SgAAAA8AAAAMX19jaGVja19hdXRoAAAAAQ==",
        "AAAAAAAAAAAAAAAB3BhGSlBOHcWNosq8LZ4svonwqLQR2f4hcEJYHWOS9koAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACC+RSDwfubeCBGA2j8IjsapddrC1fpjzH1qwT+E3TPyhwAAAA8AAAAGdmVyaWZ5AAAAAAAB",
        "AAAAAAAAAAAAAAABvkUg8H7m3ggRgNo/CI7GqXXawtX6Y8x9asE/hN0z8ocAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAGdmVyaWZ5AAAAAAAAAAAAAQ==",
        "AAAAAAAAAAAAAAAB3BhGSlBOHcWNosq8LZ4svonwqLQR2f4hcEJYHWOS9koAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAMX19jaGVja19hdXRoAAAAAQ==",
        "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBsAAAAEAAAAAEAAAACAAAADgAAABtmYWlsaW5nIHdpdGggY29udHJhY3QgZXJyb3IAAAAAAwAAEGw=",
        "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAABBsAAAADgAAAEtlc2NhbGF0aW5nIGVycm9yIHRvIFZNIHRyYXAgZnJvbSBmYWlsZWQgaG9zdCBmdW5jdGlvbiBjYWxsOiBmYWlsX3dpdGhfZXJyb3IA",
        "AAAAAAAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAEAAAAPAAAAA2xvZwAAAAAQAAAAAQAAAAMAAAAOAAAAHlZNIGNhbGwgdHJhcHBlZCB3aXRoIEhvc3RFcnJvcgAAAAAADwAAAAdzd2FwX3YyAAAAAAIAAAAAAAAQbA==",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAA5ob3N0X2ZuX2ZhaWxlZAAAAAAAAgAAAAAAABBsAAAAAQ==",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAFA==",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAAAA==",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAJA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAAA",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAACg=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAJA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAA==",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAAZotV",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAO+Ol",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAACg=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAJA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAAA"
      ],
      "projectionHash": "793240bc32f0b3409206f5f1a50132999ce462611e6951b68e2b56dbefb89749"
    },
    {
      "ledger": 6490256,
      "status": "SUCCESS",
      "hash": "9f49837ea3037dbd79c7052fdcea772bce7667530698d9d81fdf0c1c5ccf895d",
      "source": "GCGYWOE5VK3V6OR6INYKNMGOY5PEHROAYJ4IA4O2QPR5YUYRY7HQRXQ6",
      "contract": "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX",
      "fn": "swap_v2",
      "authBytes": [
        2124
      ],
      "feeStroops": "677217",
      "metrics": {
        "read_entry": "20",
        "write_entry": "5",
        "ledger_read_byte": "144",
        "ledger_write_byte": "968",
        "read_key_byte": "40",
        "write_key_byte": "0",
        "read_data_byte": "144",
        "write_data_byte": "968",
        "read_code_byte": "0",
        "write_code_byte": "0",
        "emit_event": "2",
        "emit_event_byte": "508",
        "cpu_insn": "8164168",
        "mem_byte": "4117838",
        "max_rw_key_byte": "112",
        "max_rw_data_byte": "224",
        "max_rw_code_byte": "0",
        "max_emit_event_byte": "244"
      },
      "firstContractError": null,
      "firstErrorText": null,
      "calls": [
        "CBCNHNOZ4LNAPUOP5HREKXYCDDXCPQ3UQOWAGKUYIMSPTLW3775IZCTX.swap_v2",
        "CDOBQRSKKBHB3RMNULFLYLM6FS7IT4FIWQI5T7RBOBBFQHLDSL3EVTH7.__check_auth",
        "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F.verify",
        "CBZSNDK6HAOUFGKYL7VWQGVBANMAJTDM3ZSUKOX3V273HAYQJFLKP5GH.balance",
        "CAVDNXXSORUNKTGFVHXDVDVU5C76UGQTZZ6DF4BUSU2GMYLKS4SVES5N.balance",
        "CCU367UH5EVJW47P4AU6PX4JZIOGWQG4VB4GA7YWMDD5CVMGU3QMPZQC.swap",
        "CBZSNDK6HAOUFGKYL7VWQGVBANMAJTDM3ZSUKOX3V273HAYQJFLKP5GH.transfer",
        "CDX4VIU7QXZH6D6IEWPLKMUJSLVRAFBZEJUT3GGIBBF2YDNZ5SPEN7YV.pay",
        "CAVDNXXSORUNKTGFVHXDVDVU5C76UGQTZZ6DF4BUSU2GMYLKS4SVES5N.transfer",
        "CBZSNDK6HAOUFGKYL7VWQGVBANMAJTDM3ZSUKOX3V273HAYQJFLKP5GH.balance",
        "CAVDNXXSORUNKTGFVHXDVDVU5C76UGQTZZ6DF4BUSU2GMYLKS4SVES5N.balance"
      ],
      "envelope": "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",
      "result": "AAAAAAAKVWEAAAAAAAAAAQAAAAAAAAAYAAAAAGdS4/9qc/yRi85a6Duv//JCETaIqKGNuEu4Pabuxb1lAAAAAA==",
      "diagnostics": [
        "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",
        "AAAAAQAAAAAAAAABvkUg8H7m3ggRgNo/CI7GqXXawtX6Y8x9asE/hN0z8ocAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAGdmVyaWZ5AAAAAAAAAAAAAQ==",
        "AAAAAQAAAAAAAAAB3BhGSlBOHcWNosq8LZ4svonwqLQR2f4hcEJYHWOS9koAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAMX19jaGVja19hdXRoAAAAAQ==",
        "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACBzJo1eOB1CmVhf62gaoQNYBMxs3mVFOvuuv7ODEElWpwAAAA8AAAAHYmFsYW5jZQAAAAASAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZK",
        "AAAAAQAAAAAAAAABcyaNXjgdQplYX+toGqEDWATMbN5lRTr7rr+zgxBJVqcAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHYmFsYW5jZQAAAAAKAAAAAAAAAAAAAAAAAAAD6A==",
        "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACAqNt7ydGjVTMWp7jqOtOi/6hoTznwy8DSVNGZhapclUgAAAA8AAAAHYmFsYW5jZQAAAAASAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZK",
        "AAAAAQAAAAAAAAABKjbe8nRo1UzFqe46jrTov+oaE858MvA0lTRmYWqXJVIAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHYmFsYW5jZQAAAAAKAAAAAAAAAAAAAAAAAAAAAA==",
        "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAMAAAAPAAAAB2ZuX2NhbGwAAAAADQAAACCpv36H6Sqbc+/gKefficoca0DcqHhgfxZgx9FVhqbgxwAAAA8AAAAEc3dhcAAAABAAAAABAAAABgAAABIAAAAB3BhGSlBOHcWNosq8LZ4svonwqLQR2f4hcEJYHWOS9koAAAASAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZKAAAAEgAAAAHvyqKfhfJ/D8glnrUyiZLrEBQ5Imk9mMgIS6wNueyeRgAAABIAAAABcyaNXjgdQplYX+toGqEDWATMbN5lRTr7rr+zgxBJVqcAAAASAAAAASo23vJ0aNVMxanuOo606L/qGhPOfDLwNJU0ZmFqlyVSAAAACgAAAAAAAAAAAAAAAAAAAGQ=",
        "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",
        "AAAAAQAAAAAAAAABKjbe8nRo1UzFqe46jrTov+oaE858MvA0lTRmYWqXJVIAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHYmFsYW5jZQAAAAAKAAAAAAAAAAAAAAAAAAAAyQ==",
        "AAAAAQAAAAAAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAACAAAAAAAAAAIAAAAPAAAACWZuX3JldHVybgAAAAAAAA8AAAAHc3dhcF92MgAAAAAKAAAAAAAAAAAAAAAAAAAAyQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACnJlYWRfZW50cnkAAAAAAAUAAAAAAAAAFA==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAC3dyaXRlX2VudHJ5AAAAAAUAAAAAAAAABQ==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEGxlZGdlcl9yZWFkX2J5dGUAAAAFAAAAAAAAAJA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEWxlZGdlcl93cml0ZV9ieXRlAAAAAAAABQAAAAAAAAPI",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADXJlYWRfa2V5X2J5dGUAAAAAAAAFAAAAAAAAACg=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADndyaXRlX2tleV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfZGF0YV9ieXRlAAAAAAAFAAAAAAAAAJA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2RhdGFfYnl0ZQAAAAAFAAAAAAAAA8g=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAADnJlYWRfY29kZV9ieXRlAAAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD3dyaXRlX2NvZGVfYnl0ZQAAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACmVtaXRfZXZlbnQAAAAAAAUAAAAAAAAAAg==",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD2VtaXRfZXZlbnRfYnl0ZQAAAAAFAAAAAAAAAfw=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACGNwdV9pbnNuAAAABQAAAAAAfJNI",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAACG1lbV9ieXRlAAAABQAAAAAAPtVO",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAD21heF9yd19rZXlfYnl0ZQAAAAAFAAAAAAAAAHA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19kYXRhX2J5dGUAAAAFAAAAAAAAAOA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAEG1heF9yd19jb2RlX2J5dGUAAAAFAAAAAAAAAAA=",
        "AAAAAQAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAAxjb3JlX21ldHJpY3MAAAAPAAAAE21heF9lbWl0X2V2ZW50X2J5dGUAAAAABQAAAAAAAAD0"
      ]
    }
  ]
}
```

</details>

<details><summary>V1 browser checks · public assertions</summary>

```json
{
  "at": "2026-12-28T16:20:36.374Z",
  "browser": "159.0.8154.113",
  "seconds": 242,
  "passed": true,
  "checks": [
    {
      "name": "entry page loads without the Stellar SDK",
      "ok": true
    },
    {
      "name": "entry page: the key fits its own code and jams on the other",
      "ok": true
    },
    {
      "name": "a new lookup clears the invalid-ID message",
      "ok": true
    },
    {
      "name": "guard: build attestation found",
      "ok": true
    },
    {
      "name": "rate limit: nothing funded",
      "ok": true
    },
    {
      "name": "passkey refused: no account",
      "ok": true
    },
    {
      "name": "one click made the wallet, router and tokens",
      "ok": true,
      "seen": {
        "seconds": 30
      }
    },
    {
      "name": "account deployed with a passkey",
      "ok": true,
      "seen": "CB4LQQ7G63Q7ALZNQ6UHQGXQGXJGFE2ACH6WH6FHVW7MJGEHU64J5XCP"
    },
    {
      "name": "passkey's relying party is this host",
      "ok": true,
      "seen": [
        "localhost"
      ]
    },
    {
      "name": "pinning stored the router's code",
      "ok": true
    },
    {
      "name": "cancelled prompt: not signed",
      "ok": true
    },
    {
      "name": "two signed approvals for the same swap",
      "ok": true,
      "seen": [
        [
          "guarded",
          3,
          "1000000000"
        ],
        [
          "normal",
          2,
          "1000000000"
        ]
      ]
    },
    {
      "name": "warning shows the pinned and the running hash",
      "ok": true,
      "seen": [
        "17946cea4aa903fed859280613255e75ed7dfe548f452e6dc6303ef701f3fff6",
        "7350268ae4e9da429992a0cb2e20dd87bf072cdaf8eed4154d983f6d550a1879"
      ]
    },
    {
      "name": "nothing sent before the warning",
      "ok": true
    },
    {
      "name": "RPC failure: approval still open",
      "ok": true
    },
    {
      "name": "normal: executed on the new code; 100 TUSD paid, nothing received",
      "ok": true,
      "seen": {
        "hash": "9d0f7f8d2627bebbef9c375edc494574d75aced214cf87f83f4c0ac7c15e7d7f",
        "ledger": 6490254,
        "before": {
          "CDZOVKZA3YS447WIGT36EU73CEKUANFPRSN6Q6EJRNIWY5EW2L4DTASD": "10000000000",
          "CCADTZBGNXCJW3G7C4VJFD3N5K5PRYBUOQEWEBHB4RNWUVPYL4C3GUTK": "0"
        },
        "after": {
          "CDZOVKZA3YS447WIGT36EU73CEKUANFPRSN6Q6EJRNIWY5EW2L4DTASD": "9000000000",
          "CCADTZBGNXCJW3G7C4VJFD3N5K5PRYBUOQEWEBHB4RNWUVPYL4C3GUTK": "0"
        }
      }
    },
    {
      "name": "pinned: failed on chain with #1, balances unchanged",
      "ok": true,
      "seen": {
        "hash": "494149a78ef33e008d8e70e97b5a7b591d086ccb111b5890094a3218497db4ed",
        "ledger": 6490256
      }
    },
    {
      "name": "the list links all 9 transactions, in order",
      "ok": true,
      "seen": [
        "899b7682d270c3283fbc81795944c7261d4171b11c0eb342f57a11416cc9f90f",
        "cfa9cd97e48b02a34359d7bda595425aa5b70dd8897a9bfd2be8f8d801441f53",
        "928ebe9c1d920c6c645376c9b634be7829629a288065dfd1d8d977db31ee7af4",
        "37fd845c38774539ec26c7cf8f3382f2c9cdef4cac13fc5f95cf6ac4cdc4ce2a",
        "25bd85a4702d04b0eca99c8bca9c70d96a7d699321be3dc4d1b7472c48134319",
        "42494509bb6127da2fbc863c47f769524fc3b7fa4e6c9a826384decdf173e336",
        "9982e5db6c589511b09c13022dc387904b439ab3394a38e6f79039d0d0a58c08",
        "9d0f7f8d2627bebbef9c375edc494574d75aced214cf87f83f4c0ac7c15e7d7f",
        "494149a78ef33e008d8e70e97b5a7b591d086ccb111b5890094a3218497db4ed"
      ]
    },
    {
      "name": "contracts: the replacement is listed",
      "ok": true
    },
    {
      "name": "session key installed; codepin check verdict",
      "ok": true,
      "seen": "WARN"
    },
    {
      "name": "spending limit shown",
      "ok": true
    },
    {
      "name": "session key refused after the code changed (#4106)",
      "ok": true
    },
    {
      "name": "session key revoked",
      "ok": true
    },
    {
      "name": "lost connection: the sent transaction stays open with its hash",
      "ok": true
    },
    {
      "name": "after a reload, the result is read from the network",
      "ok": true,
      "seen": {
        "hash": "79a2723124091d98aea4786901743a0b3be353f9d2c9e1e28cd6297dd76784dc",
        "ledger": 6490276
      }
    },
    {
      "name": "no sideways scrolling at 1024 px: /",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 1024 px: /play",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 1024 px: /approvals",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 1024 px: /approvals/…",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 1024 px: /contracts/…",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 1024 px: /session-keys",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 390 px: /",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 390 px: /play",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 390 px: /approvals",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 390 px: /approvals/…",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 390 px: /contracts/…",
      "ok": true,
      "seen": 0
    },
    {
      "name": "no sideways scrolling at 390 px: /session-keys",
      "ok": true,
      "seen": 0
    },
    {
      "name": "requests go only to the app, testnet, friendbot and GitHub",
      "ok": true,
      "seen": [
        "localhost:4186",
        "soroban-testnet.stellar.org",
        "api.github.com",
        "friendbot.stellar.org"
      ]
    },
    {
      "name": "no script errors",
      "ok": true,
      "seen": []
    }
  ]
}
```

</details>

**Final local and Testnet controls.** On the fa99bb9 implementation, `make test` again passed 63 Rust + 68 SDK + 13 app tests with zero skips and both import checks. SDK and app production builds, `make review-json` and the no-JavaScript site build with `--check` completed. With PublicKeyCredential unavailable in a 320 px Chrome viewport on localhost:5175, setup was disabled and the replay link opened the pool walkthrough without a page error. The two local build trees each passed `shasum -a 256 -c` for 22 files and the lists matched. The original V1 guard and pin sources, both V1 deployment manifests and docs/evidence had no diff against da2f0a2.

The expanded `make verify-v2` and `make verify-v2-live` outputs matched byte for byte across **16** receipts including the second browser trial. This checks transaction result discriminants, signed and submitted calls, threshold signer count and session rule IDs and policy frames. The offline negative control changed the post-call pool output in a temporary copy from 9400 to 999. The validator rejected it with an assertion failure and exit 1. The unmodified record remained intact.

### Read-only Testnet recheck · 28 December

<details><summary>RPC operation changes and setup records</summary>

<!-- codepin-effects -->
```json
{
  "87df037b2d3a6b2b9b4ac10988e7a84c478426f71716c242a79fc8ba8453ec83": {
    "ledger": 6489923,
    "envelope": "AAAAAgAAAACWfrNhGPlVVhpqN/x6tZgp9p8wTaE02DJx8tNAn8Il9wAPtKIAYwc9AAAABQAAAAEAAAAAAAAAAAAAAABrMoiPAAAAAAAAAAEAAAAAAAAAGAAAAAMAAAAAAAAAAAAAAACWfrNhGPlVVhpqN/x6tZgp9p8wTaE02DJx8tNAn8Il91BwTbZtoc+Je70/+uzmqn1yJ70CrNyGNGjOGApYRLWgAAAAAOWgMebRMOvf2n02QFl5Dm0iWhNMDqyWUx8FTBhWRQ3eAAAAAAAAAAEAAAAAAAAAAgAAAAAAAAAAAAAAAJZ+s2EY+VVWGmo3/Hq1mCn2nzBNoTTYMnHy00CfwiX3UHBNtm2hz4l7vT/67OaqfXInvQKs3IY0aM4YClhEtaAAAAAA5aAx5tEw69/afTZAWXkObSJaE0wOrJZTHwVMGFZFDd4AAAAAAAAAAAAAAAEAAAAAAAAAAQAAAAfloDHm0TDr39p9NkBZeQ5tIloTTA6sllMfBUwYVkUN3gAAAAEAAAAGAAAAAUTTtdni2gfRz+niRV8CGO4nw3SDrAMqmEMk+a7b//qMAAAAFAAAAAEAC5fcAAAAAAAAAGgAAAAAAAByYgAAAAGfwiX3AAAAQFFGffbV1IiHodYIwWEwevsUPTTcbxf7X2nsAMSS7JeDXXUm6h8cCRF0Bni78JWg6Qo3/WLBRAIK0vejrNMKIQM=",
    "result": "AAAAAAAAVTYAAAAAAAAAAQAAAAAAAAAYAAAAAP0uWEbwe6OUdP4ulSygh985uG2JDA7FuvyGwgwBfv2+AAAAAA==",
    "value": "AAAAEgAAAAFE07XZ4toH0c/p4kVfAhjuJ8N0g6wDKphDJPmu2//6jA==",
    "changes": [
      "AAAAAABjB0MAAAAGAAAAAAAAAAFE07XZ4toH0c/p4kVfAhjuJ8N0g6wDKphDJPmu2//6jAAAABQAAAABAAAAEwAAAADloDHm0TDr39p9NkBZeQ5tIloTTA6sllMfBUwYVkUN3gAAAAAAAAAA"
    ]
  },
  "17697b0f9a629523a69e09592d47a8c454972876c36f062fbe53f69855ce90cc": {
    "ledger": 6490057,
    "envelope": "AAAAAgAAAABrObuwFiRz8rXRd02EfTs5n7ESb1LM78K+dir2UAYf3AAPYwQAYwexAAAADwAAAAEAAAAAAAAAAAAAAABrMosrAAAAAAAAAAEAAAAAAAAAGAAAAAAAAAABx1uZsZGnQ7MSfmp7O2PDstHNZ3szJCp/qJlUfxwPxEcAAAAHdXBncmFkZQAAAAABAAAADQAAACB5/ATIxJSfuZBHBxrjzget/QEKH5SL8zVOEqGYR29p8wAAAAAAAAABAAAAAAAAAAIAAAAHefwEyMSUn7mQRwca484Hrf0BCh+Ui/M1ThKhmEdvafMAAAAHvDcuED/EfSk7mUg/ZC2d5b/QEH59a3H7FnQWT9zz4C4AAAABAAAABgAAAAHHW5mxkadDsxJ+ans7Y8Oy0c1nezMkKn+omVR/HA/ERwAAABQAAAABAAaZywAAAAAAAACUAAAAAAAAIMQAAAABUAYf3AAAAEDrtrjCtBA8dt3KYzwnjadTaVIhQYOBDzeovtz1MHMFznBzlM99+0F9OXEl3S7srtcLom4LQZzOmMLfgVjRoYsH",
    "result": "AAAAAAAAEZYAAAAAAAAAAQAAAAAAAAAYAAAAAJOH05ORHjnThi1FPbtsCEFOvXO7eGaEYOUJhytR6359AAAAAA==",
    "value": "AAAAAQ==",
    "changes": [
      "AAAAAwBjB8cAAAAGAAAAAAAAAAHHW5mxkadDsxJ+ans7Y8Oy0c1nezMkKn+omVR/HA/ERwAAABQAAAABAAAAEwAAAAC8Ny4QP8R9KTuZSD9kLZ3lv9AQfn1rcfsWdBZP3PPgLgAAAAEAAAACAAAAAwAAAAAAAAAKAAAAAAAAAAAAAAAAAAAAyAAAAAMAAAABAAAAAQAAAAA=",
      "AAAAAQBjB8kAAAAGAAAAAAAAAAHHW5mxkadDsxJ+ans7Y8Oy0c1nezMkKn+omVR/HA/ERwAAABQAAAABAAAAEwAAAAB5/ATIxJSfuZBHBxrjzget/QEKH5SL8zVOEqGYR29p8wAAAAEAAAACAAAAAwAAAAAAAAAKAAAAAAAAAAAAAAAAAAAAyAAAAAMAAAABAAAAAQAAAAA="
    ]
  },
  "5acc54be54c35b0e80842b1a2bc8d9687c8765f70a35a5b6e67728367ad4ed92": {
    "ledger": 6490053,
    "envelope": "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",
    "result": "AAAAAAAGLgAAAAAAAAAAAQAAAAAAAAAYAAAAADebqo9qsCrR4F/0YoJC73lZwxlatHRqngX9Qc+KglPaAAAAAA==",
    "value": "AAAAEgAAAAGVdeBABsgCp3om1kLVAegTiY8QGa2YeI/4DGw9kB3KTQ==",
    "changes": [
      "AAAAAABjB8UAAAAGAAAAAAAAAAGVdeBABsgCp3om1kLVAegTiY8QGa2YeI/4DGw9kB3KTQAAABQAAAABAAAAEwAAAAChfqvbMsP5QJ2tfqNkKvCEC32gJh1HOxHxyMoHRij1vgAAAAEAAAAEAAAAEAAAAAEAAAABAAAADwAAAAVDb3VudAAAAAAAAAMAAAABAAAAEAAAAAEAAAABAAAADwAAAAZOZXh0SWQAAAAAAAMAAAABAAAAEAAAAAEAAAABAAAADwAAAAxOZXh0UG9saWN5SWQAAAADAAAAAQAAABAAAAABAAAAAQAAAA8AAAAMTmV4dFNpZ25lcklkAAAAAwAAAAMAAAAA"
    ]
  },
  "80bda2b57d7ee8d23218ab7ca9ee928e0587e737879039ec3b845259d5de434f": {
    "ledger": 6490065,
    "envelope": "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",
    "result": "AAAAAAACKicAAAAAAAAAAQAAAAAAAAAYAAAAAAHdLEn7lDPgsWs42C0US+WK62JNaF+rJKKln70kf851AAAAAA==",
    "value": "AAAAEQAAAAEAAAAIAAAADwAAAAxjb250ZXh0X3R5cGUAAAAQAAAAAQAAAAIAAAAPAAAADENhbGxDb250cmFjdAAAABIAAAABRNO12eLaB9HP6eJFXwIY7ifDdIOsAyqYQyT5rtv/+owAAAAPAAAAAmlkAAAAAAADAAAAAQAAAA8AAAAEbmFtZQAAAA4AAAAHdHJpYWwtMAAAAAAPAAAACHBvbGljaWVzAAAAEAAAAAEAAAAAAAAADwAAAApwb2xpY3lfaWRzAAAAAAAQAAAAAQAAAAAAAAAPAAAACnNpZ25lcl9pZHMAAAAAABAAAAABAAAAAQAAAAMAAAADAAAADwAAAAdzaWduZXJzAAAAABAAAAABAAAAAQAAABAAAAABAAAAAwAAAA8AAAAIRXh0ZXJuYWwAAAASAAAAAcD0X1VlPffezGqd7s+iluCxM7nb7rssdWTqZ/kead+5AAAADQAAACAhaZKRqf6QMGu8DzP36Z8JHj7TvrC0l4l/pn1U1WOM3QAAAA8AAAALdmFsaWRfdW50aWwAAAAAAwBjCMo=",
    "changes": []
  },
  "2cbe27011ce25f13829f388e7efb6b9ac00646a1c7af6ab879c4a6664af0224a": {
    "ledger": 6490066,
    "envelope": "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",
    "result": "AAAAAAACRLoAAAAAAAAAAQAAAAAAAAAYAAAAAHuvBtgJ1JN2XVEF4Z7Q1+FWTme5k5kgb0+TcugpTTxCAAAAAA==",
    "value": "AAAAEQAAAAEAAAAIAAAADwAAAAxjb250ZXh0X3R5cGUAAAAQAAAAAQAAAAIAAAAPAAAADENhbGxDb250cmFjdAAAABIAAAABC45+615qAHJcpp7jeMKw08z04EUhxMHaF+s+AyqoCiIAAAAPAAAAAmlkAAAAAAADAAAAAgAAAA8AAAAEbmFtZQAAAA4AAAAHdHJpYWwtMQAAAAAPAAAACHBvbGljaWVzAAAAEAAAAAEAAAAAAAAADwAAAApwb2xpY3lfaWRzAAAAAAAQAAAAAQAAAAAAAAAPAAAACnNpZ25lcl9pZHMAAAAAABAAAAABAAAAAQAAAAMAAAADAAAADwAAAAdzaWduZXJzAAAAABAAAAABAAAAAQAAABAAAAABAAAAAwAAAA8AAAAIRXh0ZXJuYWwAAAASAAAAAcD0X1VlPffezGqd7s+iluCxM7nb7rssdWTqZ/kead+5AAAADQAAACAhaZKRqf6QMGu8DzP36Z8JHj7TvrC0l4l/pn1U1WOM3QAAAA8AAAALdmFsaWRfdW50aWwAAAAAAwBjCMo=",
    "changes": []
  },
  "dd79f137ec056c1b0d7301217bebdc9b1f2c241e480e76026bd8495dc6cf2434": {
    "ledger": 6490067,
    "envelope": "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",
    "result": "AAAAAAAFlE8AAAAAAAAAAQAAAAAAAAAYAAAAAI51VFrIdBCTfiGi31iJH2eHmXDLeF5x5Sc70w1JxGapAAAAAA==",
    "value": "AAAAEQAAAAEAAAAIAAAADwAAAAxjb250ZXh0X3R5cGUAAAAQAAAAAQAAAAIAAAAPAAAADENhbGxDb250cmFjdAAAABIAAAABtbdJdPm6x5wVvHeNhGNppcfyg8nKOp3ZaTY79ywKAVAAAAAPAAAAAmlkAAAAAAADAAAAAwAAAA8AAAAEbmFtZQAAAA4AAAAHdHJpYWwtMgAAAAAPAAAACHBvbGljaWVzAAAAEAAAAAEAAAACAAAAEgAAAAFA4UXH9E7WRApJThKdJepLDRTrAfzgdjo2a+ArVYlczwAAABIAAAABWyKfKFqXE54kJw18pIpARjSlxpErwX4VZnlZ2VNFGmwAAAAPAAAACnBvbGljeV9pZHMAAAAAABAAAAABAAAAAgAAAAMAAAABAAAAAwAAAAIAAAAPAAAACnNpZ25lcl9pZHMAAAAAABAAAAABAAAAAQAAAAMAAAADAAAADwAAAAdzaWduZXJzAAAAABAAAAABAAAAAQAAABAAAAABAAAAAwAAAA8AAAAIRXh0ZXJuYWwAAAASAAAAAcD0X1VlPffezGqd7s+iluCxM7nb7rssdWTqZ/kead+5AAAADQAAACAhaZKRqf6QMGu8DzP36Z8JHj7TvrC0l4l/pn1U1WOM3QAAAA8AAAALdmFsaWRfdW50aWwAAAAAAwBjCMo=",
    "changes": []
  },
  "97097ae2c79999ced5334b4f54aeb75543f601321dbcf9416ecaa5d542f596a1": {
    "ledger": 6490046,
    "value": "AAAACgAAAAAAAAAAAAAAAAAAAMg=",
    "changes": [
      "AAAAAABjB74AAAAGAAAAAAAAAAH21Iu8r2t8Zj8/uDh7oH+qDQj0JdkgitYyfeQ60CermgAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAf3gJgIq8a1f6KA2gtyHMUX8p1foatWK4ShPG/SmUCEjAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAAyAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAwBjB7wAAAAGAAAAAAAAAAH21Iu8r2t8Zj8/uDh7oH+qDQj0JdkgitYyfeQ60CermgAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAcdbmbGRp0OzEn5qeztjw7LRzWd7MyQqf6iZVH8cD8RHAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAnEAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAQBjB74AAAAGAAAAAAAAAAH21Iu8r2t8Zj8/uDh7oH+qDQj0JdkgitYyfeQ60CermgAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAcdbmbGRp0OzEn5qeztjw7LRzWd7MyQqf6iZVH8cD8RHAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAmSAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAABjB74AAAAGAAAAAAAAAAEHYV5KjRgkqsJy4I4zAuAG2I6GXmGtAmgHxfuJQXvGVQAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAcdbmbGRp0OzEn5qeztjw7LRzWd7MyQqf6iZVH8cD8RHAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAAZAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAwBjB7sAAAAGAAAAAAAAAAEHYV5KjRgkqsJy4I4zAuAG2I6GXmGtAmgHxfuJQXvGVQAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAf3gJgIq8a1f6KA2gtyHMUX8p1foatWK4ShPG/SmUCEjAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAD6AAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAQBjB74AAAAGAAAAAAAAAAEHYV5KjRgkqsJy4I4zAuAG2I6GXmGtAmgHxfuJQXvGVQAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAf3gJgIq8a1f6KA2gtyHMUX8p1foatWK4ShPG/SmUCEjAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAADhAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA"
    ]
  },
  "d37397b10bc563f29bc0ea25987a8e011f24dbcd9b4d5d4e1b8f2d6b95bbd2d1": {
    "ledger": 6490047,
    "value": "AAAACgAAAAAAAAAAAAAAAAAAAMg=",
    "changes": [
      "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"
    ]
  },
  "4661a95d7b553a39d292fe94aa626a4ee4d65cfd99c1eb732961a71eea79ae18": {
    "ledger": 6490048,
    "value": "AAAACgAAAAAAAAAAAAAAAAAAAMg=",
    "changes": [
      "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"
    ]
  },
  "1e44db7bd5b16b364669bdec658a2181cb808a1d0acbbc787ee05c26b05b0c53": {
    "ledger": 6490049,
    "value": null,
    "changes": []
  },
  "e2422e2a6ea1c9f12e04d2a36210f3d8a6cf4463f8f44cd7ca1a44a8ee2fbbd2": {
    "ledger": 6490051,
    "value": null,
    "changes": []
  },
  "473da51ccc0ff3b6d3895fe5aa300a4aba2a05c79a31b948031c42f69b6ad68b": {
    "ledger": 6490054,
    "value": null,
    "changes": []
  },
  "32b51594ad0861357c3da653a8593db857f240be6fc9a2fefcd3b81132a85f0f": {
    "ledger": 6490058,
    "value": null,
    "changes": []
  },
  "77894674b5ae8d0bd1ead65fb717a03ea7df20936d7958c2a922b72d74e1cf80": {
    "ledger": 6490061,
    "value": "AAAACgAAAAAAAAAAAAAAAAAAAMk=",
    "changes": [
      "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"
    ]
  },
  "c4e8380ecc3869fb3005d7796a6f57265e57d564ce0874bfab4b270d7ab31c34": {
    "ledger": 6490062,
    "value": "AAAACgAAAAAAAAAAAAAAAAAAAMg=",
    "changes": [
      "AAAAAABjB84AAAAGAAAAAAAAAAG1t0l0+brHnBW8d42EY2mlx/KDyco6ndlpNjv3LAoBUAAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAATkslckOOC27xqnk0e8uTFtfGdw2g/jhVIn7oaCHR0vjAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAAZAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAwBjB8sAAAAGAAAAAAAAAAG1t0l0+brHnBW8d42EY2mlx/KDyco6ndlpNjv3LAoBUAAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAZV14EAGyAKneibWQtUB6BOJjxAZrZh4j/gMbD2QHcpNAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAD6AAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAQBjB84AAAAGAAAAAAAAAAG1t0l0+brHnBW8d42EY2mlx/KDyco6ndlpNjv3LAoBUAAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAZV14EAGyAKneibWQtUB6BOJjxAZrZh4j/gMbD2QHcpNAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAADhAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAwBjB8wAAAAGAAAAAAAAAAECg0C4W/ieUARGv/KdCXF0D0Me7v9TB4Y6ADHKN3dWdgAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAATkslckOOC27xqnk0e8uTFtfGdw2g/jhVIn7oaCHR0vjAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAnEAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAQBjB84AAAAGAAAAAAAAAAECg0C4W/ieUARGv/KdCXF0D0Me7v9TB4Y6ADHKN3dWdgAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAATkslckOOC27xqnk0e8uTFtfGdw2g/jhVIn7oaCHR0vjAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAmSAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAABjB84AAAAGAAAAAAAAAAECg0C4W/ieUARGv/KdCXF0D0Me7v9TB4Y6ADHKN3dWdgAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAZV14EAGyAKneibWQtUB6BOJjxAZrZh4j/gMbD2QHcpNAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAAyAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA"
    ]
  },
  "67ce938214f9de161e10450598a1468608e8dbbe9e2ac1d206d99fe1d62c7222": {
    "ledger": 6490068,
    "value": "AAAACgAAAAAAAAAAAAAAAAAAAMg=",
    "changes": [
      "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"
    ]
  },
  "0d8ce9dbb787774279acb15051f94569267042a0a3bca3bbdf5f8c7c0bc25b7c": {
    "ledger": 6490094,
    "value": "AAAAAQ==",
    "changes": [
      "AAAAAwBjB+oAAAAGAAAAAAAAAAE2uMMTeZpP3tRJW2ZNZnlve6msbUPBM4b9GTQiVORRsgAAABQAAAABAAAAEwAAAAC8Ny4QP8R9KTuZSD9kLZ3lv9AQfn1rcfsWdBZP3PPgLgAAAAEAAAACAAAAAwAAAAAAAAAKAAAAAAAAAAAAAAAAAAAAyAAAAAMAAAABAAAAAQAAAAA=",
      "AAAAAQBjB+4AAAAGAAAAAAAAAAE2uMMTeZpP3tRJW2ZNZnlve6msbUPBM4b9GTQiVORRsgAAABQAAAABAAAAEwAAAAB5/ATIxJSfuZBHBxrjzget/QEKH5SL8zVOEqGYR29p8wAAAAEAAAACAAAAAwAAAAAAAAAKAAAAAAAAAAAAAAAAAAAAyAAAAAMAAAABAAAAAQAAAAA="
    ]
  },
  "a5d35a1e1fda798f8ab69d207f0430b730e76e0b784ce73eedae88acb603d754": {
    "ledger": 6490096,
    "value": null,
    "changes": []
  },
  "5cf35e54c242829789cedae8a6dcbb9f216d2948b28b12ff13ba1297b4ecd24a": {
    "ledger": 6490098,
    "value": "AAAACgAAAAAAAAAAAAAAAAAAAMk=",
    "changes": [
      "AAAAAwBjB+sAAAAGAAAAAAAAAAG/7DoLZ3lP74CWJVKCJvd0XW6RcZAMPzbVK71evTa+yQAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nqAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAD6AAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAQBjB/IAAAAGAAAAAAAAAAG/7DoLZ3lP74CWJVKCJvd0XW6RcZAMPzbVK71evTa+yQAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nqAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAADhAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAABjB/IAAAAGAAAAAAAAAAG/7DoLZ3lP74CWJVKCJvd0XW6RcZAMPzbVK71evTa+yQAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAATa4wxN5mk/e1ElbZk1meW97qaxtQ8Ezhv0ZNCJU5FGyAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAAZAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAABjB/IAAAAGAAAAAAAAAAGc38ch1pmtwdoDqQJHFIT+Drw6DHPZQboWdg1oUvwC2QAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAeB+QmuBvNpao0fL/JoRuefEbdB435hvdFHlfEqAI7nqAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAAyQAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAwBjB+wAAAAGAAAAAAAAAAGc38ch1pmtwdoDqQJHFIT+Drw6DHPZQboWdg1oUvwC2QAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAATa4wxN5mk/e1ElbZk1meW97qaxtQ8Ezhv0ZNCJU5FGyAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAnEAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAQBjB/IAAAAGAAAAAAAAAAGc38ch1pmtwdoDqQJHFIT+Drw6DHPZQboWdg1oUvwC2QAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAATa4wxN5mk/e1ElbZk1meW97qaxtQ8Ezhv0ZNCJU5FGyAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAmRwAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA"
    ]
  },
  "e004e742aaf8a6ddbc50c6c807a40865a480a53bbf15738d6427cb22376d4f37": {
    "ledger": 6490252,
    "value": "AAAAAQ==",
    "changes": [
      "AAAAAwBjCIcAAAAGAAAAAAAAAAHvyqKfhfJ/D8glnrUyiZLrEBQ5Imk9mMgIS6wNueyeRgAAABQAAAABAAAAEwAAAAC8Ny4QP8R9KTuZSD9kLZ3lv9AQfn1rcfsWdBZP3PPgLgAAAAEAAAACAAAAAwAAAAAAAAAKAAAAAAAAAAAAAAAAAAAAyAAAAAMAAAABAAAAAQAAAAA=",
      "AAAAAQBjCIwAAAAGAAAAAAAAAAHvyqKfhfJ/D8glnrUyiZLrEBQ5Imk9mMgIS6wNueyeRgAAABQAAAABAAAAEwAAAAB5/ATIxJSfuZBHBxrjzget/QEKH5SL8zVOEqGYR29p8wAAAAEAAAACAAAAAwAAAAAAAAAKAAAAAAAAAAAAAAAAAAAAyAAAAAMAAAABAAAAAQAAAAA="
    ]
  },
  "4220c65d4228768d4ac26fce41cdcb8aab3bbae442cb160e30b6e95bf5c12185": {
    "ledger": 6490254,
    "value": null,
    "changes": []
  },
  "9f49837ea3037dbd79c7052fdcea772bce7667530698d9d81fdf0c1c5ccf895d": {
    "ledger": 6490256,
    "value": "AAAACgAAAAAAAAAAAAAAAAAAAMk=",
    "changes": [
      "AAAAAABjCJAAAAAGAAAAAAAAAAFzJo1eOB1CmVhf62gaoQNYBMxs3mVFOvuuv7ODEElWpwAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAe/Kop+F8n8PyCWetTKJkusQFDkiaT2YyAhLrA257J5GAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAAZAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAABjCJAAAAAGAAAAAAAAAAEqNt7ydGjVTMWp7jqOtOi/6hoTznwy8DSVNGZhapclUgAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZKAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAAyQAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAwBjCIgAAAAGAAAAAAAAAAFzJo1eOB1CmVhf62gaoQNYBMxs3mVFOvuuv7ODEElWpwAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZKAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAD6AAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAQBjCJAAAAAGAAAAAAAAAAFzJo1eOB1CmVhf62gaoQNYBMxs3mVFOvuuv7ODEElWpwAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAdwYRkpQTh3FjaLKvC2eLL6J8Ki0Edn+IXBCWB1jkvZKAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAADhAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAwBjCIkAAAAGAAAAAAAAAAEqNt7ydGjVTMWp7jqOtOi/6hoTznwy8DSVNGZhapclUgAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAe/Kop+F8n8PyCWetTKJkusQFDkiaT2YyAhLrA257J5GAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAnEAAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA",
      "AAAAAQBjCJAAAAAGAAAAAAAAAAEqNt7ydGjVTMWp7jqOtOi/6hoTznwy8DSVNGZhapclUgAAABAAAAABAAAAAgAAAA8AAAAHQmFsYW5jZQAAAAASAAAAAe/Kop+F8n8PyCWetTKJkusQFDkiaT2YyAhLrA257J5GAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGYW1vdW50AAAAAAAKAAAAAAAAAAAAAAAAAAAmRwAAAA8AAAAKYXV0aG9yaXplZAAAAAAAAAAAAAEAAAAPAAAACGNsYXdiYWNrAAAAAAAAAAAAAAAA"
    ]
  }
}
```
</details>

**Testnet reads only.** The manifest deployment, setup and receipt lists contain 51 distinct hashes. The verifier checks Horizon success for setup, plus 16 distinct trial receipts in detail (8 CLI including warm-up and V1, 2 wallet, 6 browser). The nine highlighted links cover eight trials and one additional deployment. Six setup records below include the deployment, pool upgrade, OZ constructor and three rule installations. RPC confirmed the created guard instance at ledger 6489923 with Wasm `e5a031e6d130ebdfda7d364059790e6d225a134c0eac96531f054c1856450dde`. The original guard upload receipt remains unavailable. The deployment used local bytes.

The [upgrade at 6490057](https://stellar.expert/explorer/testnet/tx/17697b0f9a629523a69e09592d47a8c454972876c36f062fbe53f69855ce90cc) changed the pool instance from the signed original to the replacement. The signed router address and hash match at 6490048, 6490058 and 6490061. RPC returned 200 and 201 for the two successes. Their SAC operation changes for wallet IN / OUT were −100 / +200 and −100 / +201, respectively, with inverse pool changes. In the four CLI rejections RPC reported no persisted operation changes and Horizon reported no token movements. First contract errors from the guard in the archived diagnostics matched live RPC (#4206, #4207, #4205, #4204 in ledger order). Fees remained payable separately. Balance snapshots and preparation times come from the original client. Independent RPC reads sometimes reordered changes to distinct keys. The check compares the complete multiset of relevant typed XDR changes for each operation and validates the before/after pairs by token and holder.

**Size correction.** Each length is binary XDR from the same Horizon envelope per row. The first column of sizes is a single signed SorobanAuthorizationEntry inside the operation. The Transaction includes that operation. TransactionEnvelope includes the discriminator and outer signatures. The sizes are nested, never added together.

| Receipt | Authorization entry B | Transaction B | Envelope B | Fee charged (stroops) | CPU instructions |
|---|---:|---:|---:|---:|---:|
| [V1 · 6490047](https://stellar.expert/explorer/testnet/tx/d37397b10bc563f29bc0ea25987a8e011f24dbcd9b4d5d4e1b8f2d6b95bbd2d1) | 1212 | 2968 | 3048 | 18896 | 4500589 |
| [V2 · 6490048](https://stellar.expert/explorer/testnet/tx/4661a95d7b553a39d292fe94aa626a4ee4d65cfd99c1eb732961a71eea79ae18) | 1668 | 3880 | 3960 | 20228 | 5234604 |

On this warmed pair only, the difference was 1332 stroops (+7.05%). The V2 relayer paid 0.0020228 XLM. CPU comes from diagnostic metrics. The transaction result and Horizon supply the fee.

The [account constructor](https://stellar.expert/explorer/testnet/tx/5acc54be54c35b0e80842b1a2bc8d9687c8765f70a35a5b6e67728367ad4ed92) installed three external members and a threshold of two. Ledgers 6490065–67 installed three CallContract rules through 6490314 for guard, router and IN. Only IN carried the pool recipient and 100 per 300 ledgers limit. The single-signature refusal and repeat spend were simulation observations only. The successful wallet and session entries and policy calls appear in the 16 receipts. No claim of mandatory V2 routing.

**Publication projection.** For both failed browser approvals, the public record removes the WebAuthn signature, outer signatures and diagnostic function arguments. The projected hash and entry size describe that sanitized representation. Original transaction IDs remain separate. Live mode recomputes the projection from the RPC original after matching it to Horizon. Offline mode checks the projection and cannot recover or verify those two original hashes. The four CLI failures used expired ledger bounds. Virtual CTAP2 supplied browser signatures in the original trials. No physical device was tested.

**Local checks.** Repeated production dependency audits found Axios 1.20.0 under @stellar/stellar-sdk 17.4.0 in both trees, two high package entries in sdk and four in app. Both trace to the same two advisories recorded above. Issue #1 remained open. No lockfile changes. The initial clean debug build exhausted disk during linking. The retry uses no debug symbols or incremental caches for local tests.

**Local candidate controls.** The reduced-debug retry of `make test` completed 63 Rust, 68 SDK and 13 app tests, zero failures or skips. Both import checks passed. CLI 27 reproduced 16 historical hashes. Two independent stellar-cli 30.0.1 builds of the unchanged guard source with SEP-0055 metadata matched the deployment digest above. An initial second Vite preview refused the project lock. The existing local build preview passed the recorded walkthrough and read-only navigation checks at 1440, 390, 320 and 1024 px including both deep links on refresh. No live browser trials or ledger writes were run for these checks. The new verifier returned identical sanitized summaries offline and against Horizon and RPC.

## December 28 · Standalone Pages review

**Local browser and static build only.** Served the Pages artifact at the project subpath. The archive uses the public [candidate export](https://github.com/karagozemin/CODEPIN/blob/c18c6f964778a304e6080cd2d037a024a88fb824/docs/review/v2.json) and selected public fields from its test log and manifest. No new Testnet runs. The builder checked all 16 trial IDs and six setup IDs and verified wallet and pool arithmetic for the three signed swap observations.

Chrome exercised initial load and refresh at 320, 375, 390, 768, 1024 and 1440 CSS pixels. All four steps, the two approval comparisons, receipt panels and calculator passed with no overflow or nonlocal requests. Mobile widths used emulation. A JavaScript-disabled browser read all four steps and all receipt links. The unchanged V1 walkthrough navigated 1 → 2 → 3 → 4 → 5 → 4. All 108 distinct external URL targets in the two rendered pages returned HTTP 200. That check measures reachability only.

The seven recorded-site tests passed. The offline browser suite checked the four V1 runs, 38 transaction links, two attestation links and simulated local funding failure. The five existing root files remained in the artifact. The V1 changes were limited to a link and its styling.

## 2026-12-29 · Integrating the V2 candidate with Pages

**Local host only.** Combined main at 9f15c34 and the candidate at c18c6f9. Rust sources and fixtures match the candidate. Its 63 Rust tests passed and both SDK vectors stayed unchanged. In the integration checkout, 68 SDK tests and 13 app tests passed with no skips. Both guard import checks, the TypeScript checks, production app build, offline review and V2 archive verification passed.

Chrome exercised the local app at 1440, 390 and 320 px, then 1024 px in a separate run after the first run was interrupted. The Pages build included the standalone V2 review. The offline browser checks found four V1 runs, 38 transaction links and two attestation links on the static page. The walkthrough worked without JavaScript. The funding failure used a local HTTP 429 stub. No Testnet writes.

## 2026-12-29 · Documentation and consistency checks

**Local host.** Starting from `27f27fd`, `make test` ran 63 Rust, 68 SDK and 13 app tests with no failures or skips, including the README checks. Both guard import checks and TypeScript checks passed. The SDK and app production builds, `make review-json`, `make review-mcp`, `make verify-v2`, `make reproduce-review` and all 16 CLI 27 historical hashes passed. The Pages builder ran with `--check`. Chrome rendered the Markdown and four Mermaid diagrams. At 320 CSS pixels the V1 contract ID grid overflowed by 14 pixels. Stacking the labels fixed it. Both static walkthroughs fit at 320, 390 and 1440 px. The offline browser suite exercised the no-JavaScript V1 walkthrough and the app review suite covered 320, 390, 1024 and 1440 px. Mobile widths were emulated.

**Read-only Testnet and provenance.** The V1 verifier checked 30 outcomes on Horizon and used archived diagnostics for all 12 key traces. `make verify-v2-live` matched the offline summary byte for byte. CLI 30.0.1 rebuilds matched the V1 deployments and the experimental SwapGuard digest. A source-constrained attestation lookup initially returned a later build of identical bytes. Selecting the original bundles from the API and running `gh attestation verify` with `--bundle` and `--source-digest` verified both V1 files against run 49558804489 and the matching V2 build against run 52340834025. The experimental deployment still came from local builds.

**External records.** Horizon returned matching transaction hashes, successful status, ledgers and fees for all 17 submitted attempts in the [Invoice 201 evidence](https://github.com/erdem-kocan/stellar-invoice-relay/blob/cc965d65b6ceddd4a22e4867a72b662b94d2b15a/docs/codepin-v2-evidence.json). Simulation and consent are reported by the relay. The hosted MCP client listed three tools and read the three public Testnet examples. Automated browser access encountered verification pages on npm and DoraHacks. The npm registry and 0.1.1 tarball were accessible. No live signing or submission tests ran.

## Full Orbit release checks · 29 December 2026

Isolated worktree from origin/main `45eb75c38b2459144ec5ed8ef67a443024f08290`. macOS arm64, Rust 1.95.0, wasm32v1-none, Node 24.22.2, npm 11.19.1. Baseline `make test` with CLI 27.0.0 passed 63 Rust, 68 SDK and 13 app tests, zero failed or skipped. Both guard import checks passed. All 16 historical hashes matched. `make reproduce-review` ran four host cases and matched the archived JSON. These are local checks.

### Production trees after the scoped override

On December 29, npm's manifest for both Stellar SDK 17.4.0 and latest 17.5.0 pinned Axios 1.20.0. GitHub lists [GHSA-6746-99mh-37fc](https://github.com/advisories/GHSA-6746-99mh-37fc) for 1.7.6 through versions below 1.21.0 and [GHSA-26pv-57r2-4g6r](https://github.com/advisories/GHSA-26pv-57r2-4g6r) for 1.x below 1.22.0. Each affected root now overrides only Axios under the Stellar SDK, retaining the exact Stellar pin, Kit version and signing formats. npm regenerated the locks.

Each row used `npm ci`, `npm ls axios --all`, `npm explain axios` and `npm audit --omit=dev --json`. Counts include dependents reported by npm.

| Root | Initial Axios / findings | With root override / findings |
|---|---|---|
| sdk | 1.20.0 / 2 | 1.23.0 / 0 |
| app | 1.20.0 / 4 | 1.23.0 / 0 |
| examples/smart-account-kit | 1.20.0 / 4 | 1.23.0 / 0 |
| e2e | absent / 0 | unchanged |
| Clean npm 0.1.1 consumer | 1.20.0 / 3 | 1.23.0 / 0 |
| Clean local npm pack consumer | 1.20.0 / 3 | 1.23.0 / 0 |

Separate scratch projects installed the published version or the tarball, then repeated with the [consumer override](../sdk/README.md#consumer-dependency-check). The package imported and the CLI returned usage in each. The CLI uses a nonzero status for usage. Node RPC returned the Testnet passphrase in all four configurations. The Kit mutation check ran three cases. A clean audit cannot establish runtime reachability or clear untested transports. No package publication. [Issue #1](https://github.com/karagozemin/CODEPIN/issues/1) stays open.

### Attested V2 release on Testnet

[CI run 52514648660](https://github.com/karagozemin/CODEPIN/actions/runs/52514648660) had successful build and quality jobs. The ZIP and Wasm matched the [recorded SHA-256 values](../deployments/testnet-v2-attested.json). The exact run's GitHub signature verified with repository, workflow and source constraints. A separate CLI 30.0.1 build of the archived source with SEP-0055 metadata matched byte for byte.

RPC reported the Testnet passphrase. The code was installed already. The [new direct guard](https://stellar.expert/explorer/testnet/tx/e7d410981a30b8cdabdd69689e0710940b49e7fc87ab36ce8e9526dc255fa985) was created at ledger 6504655. The direct instance and downloaded code matched. The old experiment remains bound to its original manifest.

The [11 new projections](review/attested.json) retain results, selected operation changes, IDs and fees. RPC readback checked the invocation trees and token deltas. Exact bounds settled. A cap of 99, payout of 199, pool self-update and stale code produced #4206, #4207, #4205 and #4204 respectively with rollback. Explicit scripted review of the expected replacement hash preceded a 201 OUT settlement. Two of three signatures and limited session settlement succeeded. One signer (#3202) and a repeat session spend (#3221) stopped in simulation. Chrome 159 with a virtual authenticator completed five stages at four widths. Its signature counter advanced 1 → 2 → 3. The held transaction failed with #4204 and the separately approved replacement settled. The public projection omits credentials and envelopes. These records are separate from Invoice 201 and the earlier 16 receipts.

### Fleet · public Testnet

[Runner source](https://github.com/karagozemin/CODEPIN/commit/db7401ced955748e2553afa735bde0c310283b52) and [sanitized archive](review/fleet.json). The CLI 30.0.1 demo builds used the repository metadata. They were local fixture builds. Only the direct SwapGuard used the verified CI release path. The publisher initialized tag `fleet` with H1. Five different salts created members at ledgers 6504708–6504712. Independent client reads found 200 OUT for each member and control at 6504718, then 201 for each member and 200 for the control at 6504722–6504723. The two observations include the raw owner and tag plus resolved hashes. They do not establish every intervening state.

| Ledger and transaction | Wallet IN / OUT | Pool IN / OUT | Network fee in stroops |
|---|---|---|---|
| [6504720 baseline](https://stellar.expert/explorer/testnet/tx/9a89aa4e77f2a0e81b2dada88f2e61fd4d5ee5a44149b42cc842b39d40e19250) | −100 / +200 | +100 / −200 | 553238 |
| [6504722 tag publication](https://stellar.expert/explorer/testnet/tx/57fedde018092259566352566f1c2ddcf431544e1afd28e4ae9a468409127671) | No swap | H1 → H2 | Setup transaction |
| [6504724 held #4204](https://stellar.expert/explorer/testnet/tx/3a54fa47c0016a3e704bea631de17a610e047f007e24686e54e61e45a201bfda) | 0 / 0 | 0 / 0 | 17820 |
| [6504726 direct control](https://stellar.expert/explorer/testnet/tx/6fcda2a089ecd37284ca4b17704b236df96a02adcff793054a67f09874db75ac) | −100 / +200 | +100 / −200 | 159299 |
| [6504756 fresh](https://stellar.expert/explorer/testnet/tx/b95194b04288c2ef234fd73d9afd1a5e614825f5b9c3fe7c948e252c50a37be9) | −100 / +201 | +100 / −201 | 20353 |

The held entry passed enforcing simulation at 6504720. The submitted failure had the attested guard as first contract error emitter and no router swap call. RPC operation changes and separate wallet and pool reads showed no token movement. The control had its own approval. After expiry at 6504752 the runner compared both nested trees, checked H2 and quote 201, then made a fresh scripted approval for the same account and receiver. All four signatures had expired by archive ledger 6504779. The offline verifier checked both Ed25519 signatures per swap, including the relayer. Live checks compared nine setup records, four swap receipts and current identities at 6504784 and again at 6504834.

### Regression and browser checks

A first resolver test run found three failures. SDK 17.4.0 wraps the reference tag in an XDR string. Reading its exact UTF-8 bytes corrected the shared path. The direct control and shared member both rendered in Chrome. The current state read matched at ledger 6504786. At 320, 390, 1024 and 1440 px the app replay, deep link refresh, keyboard navigation, receipt targets, offline fallback and script-free static page passed without page overflow. The earlier V2 review passed at all four widths.

The first V1 browser launcher could not connect to its own preview port 5176. No app assertions ran there. A control request to the existing production preview at 4177 succeeded. With APP_URL pointing there, the V1 browser run passed 39 checks, including cancellation, a simulated rate limit, actual signatures, RPC interruption and reconciliation. The Smart Account Kit example settled the [guarded](https://stellar.expert/explorer/testnet/tx/6d1dbbc529d62c763c36543d63779625496b2c2378cf9f6b8d5261ebd04eb486) and [session](https://stellar.expert/explorer/testnet/tx/9e674afec074f3e1f1cc37ed0baa12af861e024300d487ee5035dfe768025329) swaps. The [held session](https://stellar.expert/explorer/testnet/tx/9d36c3e10751ac0e5160ae37604b737a2e50771d027a08627be774427c51309a) failed with #4106 and the fresh attempt stopped in simulation. Vite's production module list and Node resolution hooks showed feaxios on the default path. The explicit Stellar Axios transport also returned the expected Testnet passphrase under the override.

A clean clone ran the release checks. SDK and app production builds, both guard import scans, the 16 historical CLI 27 hashes, four-case host reproduction, review-json, review-mcp, verify-v2, verify-v2-live, verify-fleet, verify-fleet-live, verify-attested with isolated CLI 30.0.1 and verify-attested-checks passed. The earlier V1 on-chain checker also passed with archived diagnostics for expired RPC history. Pages generation checked 38 V1 transaction links and rendered the V2 and fleet routes. The new Rust packages passed Clippy with warnings denied. The four architecture diagrams rendered in Chromium.

The clean release rerun at d9647bf included the direct-trust and cross-receipt continuity regressions. Local totals were 63 Rust, 87 SDK and 13 app tests passed, 0 failed, 0 skipped. All 16 CLI 27 hashes matched. The read-only fleet recheck matched at ledger 6504858. The [verification guide](fleet.md) lists the commands and the limits of offline evidence.

### Fleet replay edit · 29 December 2026

Local worktree from `23b77a7`, Node 24.22.2 and Chrome 159.0.8154.113. App tests passed 13/13 and the targeted SDK fleet and swap review tests passed 30/30, with zero failures or skips. Both type checks, the review TypeScript project, the production app build, `make verify-fleet`, static generation with `--check` and `git diff --check` passed. The static JSON matched the original archive byte for byte.

Automated browser checks passed at 320, 390, 1024 and 1440 px for Fleet and the existing review flow. Checks covered keyboard access, back and refresh, the intervening control, local #4207 rollback, the separate passkey setup screen, blocked RPC and script-free HTML. The separate read-only Testnet check matched current identities at ledger 6505562 and inspected a shared pool and the direct control. No new wallet setup, signing or submission. No independent human timing study.

### Fleet MCP projection and release controls · 29 December 2026

Local checkout based on `6c01527`, Node 24.22.2, npm 11.19.1. SDK 92/92 including four MCP tests, app 13/13, no skips. SDK and app type checks and builds, offline Fleet and V2 verification, review JSON, stdio transcript, static page checks and bundle drift check passed. Tests used existing local Wasm files. The HTTP test used a loopback server and compared the returned content with the verified archive projection. The archive, deployment manifests and historical transcripts were unchanged.

Chrome checked the local replay at 320, 390, 1024 and 1440 px, including Held, Fresh, local short credit, the separate trial landing screen and blocked RPC fallback. No wallet setup or transaction was started. Read-only Testnet checks found the direct SwapGuard matching the attested manifest at ledger 6506050 and the Fleet identities matching at 6506057.

Hosted baseline only. A fresh MCP client initialized the public service, listed three tools, called all 15 previous record IDs, compared a public observation and inspected a known fixture. The hosted schema lacked fleet. Both fleet and an unknown ID returned errors. Hosted testnet_fresh remained at ledger 6490061.

Registry baseline at https://registry.npmjs.org/. The latest release was codepin-sdk 0.1.1 (27 files, V1). A new consumer installed Axios 1.20.0 through Stellar SDK 17.4.0. npm audit --omit=dev reported three high-severity package findings including the dependent packages. A separate consumer with the scoped root override installed 1.23.0 and reported zero findings, as did the SDK, app and Smart Account Kit roots. Stellar SDK 17.5.0 still pins 1.20.0. Issue #1 remains open.

## Invoice adapter deployment selection · 29–30 December 2026

**Local checks on 7c816de and the proposed change.** Reproduced the [Invoice Relay finding](https://github.com/erdem-kocan/stellar-invoice-relay/blob/45263b1e43a668c91e2918d6edb6504241429c1d/docs/test-log.md#fleet-review) with the archived Fleet failure at ledger 6504724. The original adapter returned `hold`. The two manifests name different guards with the same Wasm hash. With the patch, the configured attested adapter returned `owner-review` with 4204 for Fleet. The original exports and explicit experimental adapter still recognized their own guard. Each adapter held errors from the other guard. Empty evidence, a malformed first diagnostic and an unknown code (4999) stayed on hold. A later 4204 did not override the first error. Unknown submission status required receipt lookup.

**Local host.** Node 24.22.2 and Rust 1.95.0. Rust 63/63, SDK 96/96 (six invoice tests) and app 13/13 passed with no skips. Quote checks used mocked network and executable reads, stopping at transaction construction. Order checks used signed archived entries. Typechecks, SDK and app builds, fmt, Clippy, both guard import checks, offline archive checks, the local MCP client and the static Pages build passed. Chrome passed the recorded review and Fleet at 320, 390, 1024 and 1440 px. The offline playground passed with a local funding stub. Live transaction suites were excluded.

**Reproduction.** Built 25 Wasm files with stellar-cli 27.0.0. The initial checksum invocation ran outside the output directory. The repository checker verified all 16 historical hashes. An initial swap replay reused a Rust binary with CI-built fixtures from a shared target directory. Its router and pool hashes differed from the historical record. Rebuilding the test with a separate target and the CLI 27 fixtures reproduced `docs/review/swaps.json` byte for byte.

**Read-only Testnet and build verification.** Verified the direct SwapGuard workflow attestation and rebuilt its Wasm from 45eb75c with stellar-cli 30.0.1. The bytes matched the CI artifact and the deployed executable. The eleven recorded attested checks matched. Fleet receipts and current identities matched at ledger 6510874. No new blockchain transactions were sent.

## Invoice 202 verification

On 30 December 2026 (UTC+3), a read-only check compared [Invoice Relay at ea810a1](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/inv-202.json) with public Testnet records. The [relay log](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/test-log.md#attested-invoice-adapter) reports four V1 tests and 15 funding tests per deployment (34 total). Those tests belong to the relay and are separate from CODEPIN CI.

Horizon matched 17 distinct submitted hashes, ledgers, statuses and fees totaling 1,541,017 stroops excluding Friendbot. The archive records one funding swap at 6512442 and a separate [payment and receipt](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/test-log.md#inv-202-vendor-payment-and-receipt) at 6512496. The relay reports a #4204 in enforcing simulation at 6512250. The withheld order has no submitted hash. The trial used CODEPIN source `c50e3ae`. No new transactions were sent for this check.

## npm 0.2.0 consumer check

30 December 2026 (UTC+3) · [SDK source](https://github.com/karagozemin/CODEPIN/tree/7ee4f53b7939fa4d7d08809c1989c7ce259707cb/sdk) · [Release CI](https://github.com/karagozemin/CODEPIN/actions/runs/52639695700) · [Registry package](https://www.npmjs.com/package/codepin-sdk/v/0.2.0)

- Both `latest` and `next` pointed to `0.2.0` at verification time. The downloaded tarball matched the registry SHA-512 integrity value.
- Two fresh projects on Node 24.24.0 and npm 11.21.3 installed `codepin-sdk@0.2.0` without overrides. The first used `--ignore-scripts`. The second ran the [documented commands](review/invoice-relay.md#try-the-published-adapter) with the default npm settings. The bundled offline example returned `changed-before` for the updated pool and `consistent` for the hypothetical control.
- [The same archived Fleet diagnostics](review/invoice-relay.md#try-the-published-adapter) produced `owner-review / version` for the attested deployment and `hold / unexpected-emitter` for the experimental one. Both reported 4204. Empty diagnostics for a failed transaction returned `hold / missing-diagnostics`. Unknown submission status returned `lookup-receipt / pending`.
- `npm ls axios --all` resolved `@stellar/stellar-sdk@17.4.0` → `axios@1.20.0`. `npm audit --omit=dev --json` reported three high-severity package entries (Axios, Stellar SDK and CODEPIN SDK) in this dependency chain. These entries do not establish runtime exploitability. The [repository override](../sdk/README.md#consumer-dependency-check) does not propagate to consumers. [Issue #1](https://github.com/karagozemin/CODEPIN/issues/1) tracks this dependency.

**Documentation check.** The first SDK run lacked the Wasm fixtures for three spec tests. With archived Wasm fixtures restored locally, 106 SDK and 13 app tests passed. SDK and app builds, the static Pages check, `make verify-fleet`, `make verify-v2` and `make review-mcp` passed. This check did not rebuild Wasm, rerun Rust tests or submit transactions.

## Soroswap single-hop feasibility

30 December 2026 (UTC+3) · base `d8a2605` · [reproduction steps](../examples/soroswap/README.md)

**Testnet, read only.** `make verify-soroswap-live` checked the [published router and factory](https://github.com/soroswap/core/blob/6438eb78a5470a82bb857ab029fa5da58135b6dd/public/testnet.contracts.json) and the [pinned identities](../sdk/validation/soroswap.ts). The router and factory agreed on pair `CCBX3NZTCQLQFSPG7HBOKL4P2RVPOPVFHDNRTOSCCJWBTPL2GHEH7RQS`. Both tokens were Stellar Asset Contracts. The first probe began and ended at ledger 6513761. A repeat spanned 6513791–6513792. At 6513792, the pool reported 7,861,122,384,314 test USDC and 21,175,278,489,751 XLM in base units. The router quoted 3,701,266 base units of test USDC for 10,000,000 base units of XLM. These were unsigned RPC reads. No deployment or swap was submitted.

**Local Soroban host.** `make test-soroswap` fetched and SHA-256 checked the three Testnet Wasm programs. The local factory created a fresh pair. Its initial input and output balances were 10,000,000 and 20,000,000 base units. All 14 cases passed with real Ed25519 authorizations on a local OpenZeppelin account.

- Direct and guarded swaps each debited 100,000 and credited 197,431. Pool balances moved by the opposite amounts and matched the updated reserves. The TypeScript reconstruction matched the signed four-context Rust invocation byte for byte. The default three-context tree differed.
- Incorrect router and pair code pins each returned #4204. A debit limit of 99,999 returned #4206. A net credit minimum of 197,432 returned #4207 with the router floor held at 197,431. Raising the router floor alone to 197,432 instead returned #507.
- The adapter rejected a different recipient, wrong factory and wrong pool with #4301, #4302 and #4303 respectively. A changed root minimum, mismatched signed child deadline, corrupted signature and expired authorization failed with host authentication diagnostics.
- All 12 rejected cases preserved the four observed balances and both reserves.

Five local runs gave identical measurements for the successful calls. Host estimates exclude setup and follow-up balance reads. The byte count covers one serialized authorization entry. These figures do not estimate Testnet fees.

| Path | Host instructions | Host memory in bytes | Authorization XDR in bytes |
| --- | ---: | ---: | ---: |
| Direct | 2,875,362 | 2,746,318 | 748 |
| V2 with local adapter | 5,793,747 | 5,510,661 | 2,172 |

**Regression checks.** `make test` passed 63 Rust, 106 SDK and 13 app tests plus both guard import checks. The review TypeScript check, workspace format check and Clippy for the test and adapter packages passed. All 16 historical hashes matched with stellar-cli 27.0.0.

## Soroswap per-order adapter

30 December 2026 (UTC+3) · base `9400e0a` · [reproduction and scope](../examples/soroswap/README.md)

**Local Soroban host.** The 20 opt-in tests used the [new adapter](../contracts/codepin-soroswap/src/lib.rs), the original V2 SwapGuard, real Ed25519 entries and SHA-256 checked Soroswap Wasm. All passed. A signed stage call now sets the router floor and deadline for the owner. A separate signature covers the four-context swap. The SDK reconstruction matched the signed invocation XDR. The direct and protected calls each exchanged 100,000 input units for 197,431 output units using local liquidity.

- An absent quote returned #4304. Invalid stage signatures, a zero floor and a deadline over one hour away left no usable quote. A swap at its deadline returned #4305.
- Replacing the quote after signing changed the router child and caused an authentication failure. A successful swap consumed its quote. A fresh authorization without restaging returned #4304.
- With a debit ceiling of 99,999 or a credit floor of 197,432, the guard returned #4206 or #4207 respectively. Both cases preserved balances and reserves. New signatures on corrected limits succeeded without restaging, confirming that the rejected calls also rolled back quote removal.
- Host estimates were 2,876,370 instructions for the direct call and 5,912,695 for the protected call. The latter excludes the separate stage call. These figures do not include network fees.

**Read-only Testnet.** At ledger 6514662 the [probe](../sdk/validation/soroswap-market.ts) verified the selected Soroswap identities and returned 3,700,607 test USDC base units for 10,000,000 XLM base units. The preflight also matched the existing V2 guard executable and the SHA-256 digests of the guard, account and verifier programs. This check did not fund an account, deploy an adapter or submit any swap.

**Local regression checks.** 63 standard Rust, 110 SDK and 13 app tests passed in addition to the 20 opt-in tests. The SDK and app builds, formatting, Clippy for the adapter and test packages, both guard import checks, the 16 historical Wasm hashes, V2 and Fleet verification and MCP review passed. The build provenance gate rejected a dirty working tree before returning any Wasm. The successful CI provenance path and Testnet submission path remain untested in this check.

## Soroswap Testnet execution

30 December 2026 (UTC+3) · [experiment guide](../examples/soroswap/README.md) · [runner](../sdk/validation/soroswap-run.ts)

**Build provenance.** The [initial CI build](https://github.com/karagozemin/CODEPIN/actions/runs/52759701558) produced a different OpenZeppelin account hash from the historical experiment. The historical account's GitHub attestation lookup returned 404. No deployment used that account hash for this trial. The [updated build check](../scripts/verify-soroswap-build.py) requires the adapter, account, verifier and existing V2 guard to match subjects in one verified CI statement for the selected commit and run attempt. The historical deployment files were left intact.

**Partial Testnet trial.** [CI 52760134555](https://github.com/karagozemin/CODEPIN/actions/runs/52760134555) built `5aa6223`. RPC and Horizon agreed on seven submitted transactions and 53,285,371 stroops in fees excluding Friendbot. These included the [adapter upload](https://horizon-testnet.stellar.org/transactions/669578134d1f7e308818ceada54fd28f22235d11cba89d4bf7ad49dec0088a82) and [account upload](https://horizon-testnet.stellar.org/transactions/883a7adbd4651d3d570dadfd2a538f69f36a9160dfbb2cae01681f8001e75814). The [direct swap](https://horizon-testnet.stellar.org/transactions/61a10be70ea5d7fd3c40ee935e29df3281b2c2f2638387e19759f041dd9c286f) settled at ledger 6522820. Its deadline was incorrectly long because RPC returned a string timestamp and JavaScript concatenated `600`. The SDK rejected that deadline before staging. No protected swap was submitted in this trial. The process did not retain its disposable keys. One test XLM and 0.3683397 test USDC remained in that account.

**Regression control.** The [funding receipt](https://horizon-testnet.stellar.org/transactions/a35d61726e3ba68b697e9b9caea2bd0661145a1add4c686f5e286bc07335871f) reproduced the issue. Treating the timestamp as integer seconds gave 1798638357 instead of 1798637757600. The new test covers both numeric and decimal string inputs. The runner now checks the deadline before either swap.

**Completed Testnet trial.** [CI 52761305318](https://github.com/karagozemin/CODEPIN/actions/runs/52761305318) built [3614558](https://github.com/karagozemin/CODEPIN/commit/361455878ac473aae3d4202e0b3282a5e3ac8b5c). The four checked Wasm programs were byte-identical to the prior CI build. The runner verified all four against the new run's signed statement, checked the existing guard and used fresh disposable accounts. The adapter Wasm SHA-256 was `3c1c4d4d33b08229d9da6f7dfa6d637cf279b81c46e0f114af6e665ee66b020d`.

- The [adapter](https://stellar.expert/explorer/testnet/contract/CBTEUBHTOPF2SHPQDU5FJEH72NYYH4W4CW4A7TIDB74UL7SHQSSXGCC2) called the [Soroswap router](https://stellar.expert/explorer/testnet/contract/CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD) for the [XLM and test USDC pair](https://stellar.expert/explorer/testnet/contract/CCBX3NZTCQLQFSPG7HBOKL4P2RVPOPVFHDNRTOSCCJWBTPL2GHEH7RQS). The owner and recipient were both `CDBSOA4PC4UEUESPXEWD6SCHF23GGLABDTL6Z7OD2ZCIBS5ZGCEC5JRC`.
- Both swaps spent one test XLM. The first credited 0.3683394 test USDC and the protected swap credited 0.3683391. Each matched its own quote. The signed router floor and guard credit minimum were both 0.3664974. The owner ended with zero XLM and 0.7366785 test USDC. The temporary keys were not retained.
- At ledger 6522900 an enforcing RPC simulation with a maximum debit of 9,999,999 base units returned #4206 from the [attested V2 guard](https://stellar.expert/explorer/testnet/contract/CB4K4PBLMA2GE6C3KOBR3KI7MWYNXFLX5ST2PN6YO6723IIAGLTA4VT2). The owner balances were unchanged. This was a simulation only. There is no submitted rejection hash. A fresh signature with a 10,000,000 limit settled at 6522902.
- The protected swap charged 28,022 stroops plus 9,711 for staging. The earlier direct swap created the account's test USDC balance entry. These two fees reflect different ledger states and do not measure a general cost advantage. The seven transactions in this trial cost 976,305 stroops, excluding Friendbot and the earlier trial's uploads.

| Completed trial on Stellar Testnet | Ledger | Fee in stroops | Authorization bytes |
| --- | ---: | ---: | ---: |
| [Deploy adapter](https://horizon-testnet.stellar.org/transactions/ea1d4b7f5a76bb7e0141ef3e443a40017ff073827d255c4c093ebf53238358e1) | 6522893 | 43,930 | — |
| [Deploy verifier](https://horizon-testnet.stellar.org/transactions/668d5c5fd2e10992e999af0416ae00b1226d06e8f5512cadd993c8a7f02e84e7) | 6522894 | 23,374 | — |
| [Deploy account](https://horizon-testnet.stellar.org/transactions/3e5e61496a846064ce30c7df255a199645cdb08899cd7181e6cd675573bd0b52) | 6522895 | 176,365 | — |
| [Fund account](https://horizon-testnet.stellar.org/transactions/7c00049983b9efb9ab880dcfed968dd6c682cfbb0523b258955d635e39421857) | 6522896 | 179,776 | — |
| [Direct swap](https://horizon-testnet.stellar.org/transactions/49b3a3934a7222f65aaa445d0d281e515b705c66b4d30db93b5c386992393c42) | 6522898 | 515,127 | 748 |
| [Stage quote](https://horizon-testnet.stellar.org/transactions/5bda340812922d1032de41d66dbe94f3221427292634ab5cb10cd27bc1bfc704) | 6522900 | 9,711 | 448 |
| [Protected swap](https://horizon-testnet.stellar.org/transactions/94137d761b04ab2aaf88f25a860baa4bb9420df103b8c1ed1f899700ac32c262) | 6522902 | 28,022 | 2,172 |

**Independent checks.** RPC and Horizon returned the same envelope XDR, result XDR, ledger, status and fee for all 14 submissions across the two trials. A separate local replay recomputed the Testnet transaction hashes, checked payer and smart account signatures, matched the four-context protected invocation and verified opposite owner and pool balance deltas from operation metadata. Simulation evidence is separate from these submitted transactions.

**Local and CI checks.** The corrected commit passed 63 standard Rust, 111 SDK and 13 app tests in CI and locally. The 20 additional local Soroswap tests passed with the CI Wasm and with the local builds. Reusing a Cargo output directory across the two builds initially left the CI adapter hash in the Rust vector while the SDK read the local Wasm. Rebuilding the affected test binary restored the exact XDR match. The contract source and deployed V2 guard were unchanged by the deadline fix.

## Soroswap receipt viewer

30 December 2026 (UTC+3) · [Open the replay](https://codepin-app.vercel.app/#/soroswap) · [Recorded trial](#soroswap-testnet-execution)

The [replay inputs](review/soroswap-xdr.json) contain public XDR for the completed trial's direct swap, quote setup and protected swap. The [decoder](../sdk/review/soroswap-view.ts) checks the saved signatures, invocation, fee and swap balance changes. The archive digest covers the metadata and expected profile. The optional Horizon lookup compares the three transaction envelopes, results, timestamps and ledger numbers. It does not verify the simulation or supply the archived balance metadata.

**Local checks.** The first Node check passed an XDR object between separate SDK installations and failed serialization. Keeping the decoder with the SDK review modules resolved it. All 63 standard Rust, 20 Soroswap, 111 SDK and 16 app tests passed. The app tests included damaged archives, a Horizon mismatch and unavailable history. The SDK and app builds, both guard import checks, 16 historical Wasm hashes, V2, Fleet, MCP and static Pages checks passed.

**Browser and read-only Testnet checks.** Chrome opened the replay from the home page and review examples at widths 320, 390 and 1366 pixels. The direct and guarded views switched without wallet access. Opening the replay made no Stellar requests. The explicit Horizon check matched all three archived transactions using GET requests. No new transaction was submitted.

## Interactive demo

30 December 2026 (UTC+3) · [Try the decision](https://codepin-app.vercel.app/#/demo) · [Six saved Testnet results](review/attested.json) · [Verifier](../sdk/review/demo.ts)

**Local checks.** `make test` passed 64 Rust, 114 SDK and 16 app tests, both guard import checks and type checks. `make test-soroswap` passed 20 additional local tests and matched the SDK tree. The full count was 214. Formatting, Clippy for the swap review target, all 16 historical CLI 27 hashes, the SDK and app builds, Pages build with 38 transaction links, `make review-json`, `make review-mcp`, `make verify-fleet`, `make verify-v2` and `make verify-demo` passed. The original local swap vectors reproduced byte for byte.

**Browser.** The first 320 × 640 check put the decision buttons below the fold. After shortening the copy, [Chrome](../e2e/demo.e2e.ts) reached both choices without scrolling at 320 × 640, 390 × 844, 820 × 900 and 1366 × 768. Each width covered both choices across six scenarios, transaction links and full hashes. No credential request or write was observed. Reproduce with a built app served at port 4177 and `cd e2e && npm ci && node --import tsx demo.e2e.ts`. Set `LIVE=1` for the six optional Horizon reads.

**Read-only Testnet checks.** `make verify-demo LIVE=1` matched all six transaction hashes, ledgers, result XDRs, fees, guard calls and authorization trees. Chrome also matched all six through Check Horizon. The codes below come from the archived RPC first contract error and emitter. Attempted terms come from the [controlled run](../sdk/validation/run.ts). A failed transaction paid a fee without settling the swap.

| Submitted transaction | Ledger | Outcome |
|---|---:|---|
| [Code changed before entry](https://stellar.expert/explorer/testnet/tx/7098f19ba2585ec0edfa32b87dddabd813d04be625c2e4c837c42892ea57502e) | 6504680 | #4204, old approval despite the better quote |
| [Normal swap](https://stellar.expert/explorer/testnet/tx/29cfa24f85734903f49209c866439d19d7e8b942f6e36973c1281b6d2b4cd97c) | 6504670 | 100 IN for 200 OUT |
| [Code changed during execution](https://stellar.expert/explorer/testnet/tx/f25d9e6906c38d5bbdcb46b9ebb18f89b34d062f3a42d660b1f97b22d383ceb9) | 6504677 | #4205, rolled back |
| [Debit above cap](https://stellar.expert/explorer/testnet/tx/a18da828a32fce07dd8c4f268ee3e7cdac54c21970e8a46c4b4ea1af2e7e6158) | 6504672 | #4206, 100 IN against 99 |
| [Credit below floor](https://stellar.expert/explorer/testnet/tx/d6360f85512ec8c74e54811a4469ba8ad68847d8e6f837a25a2a92dec5e68843) | 6504674 | #4207, 199 OUT against 200 |
| [New approval](https://stellar.expert/explorer/testnet/tx/23cae9ce89e80b6646f95e463c3efc1c7d66f6716a35bdaab1ea3cc67b4e1361) | 6504682 | 100 IN for 201 OUT |

The same live command matched the separate Fleet update and four swap submissions, three Soroswap records and the two [Invoice 202](review/invoice-relay.md#invoice-202) guard calls. The offline invoice check exercised the adapter using Fleet diagnostics. The external funding and payment check covered inclusion, success, ledger, contract and function. Soroswap #4206 and Invoice 202 #4204 were simulation only. No transaction was sent in this review.

## Matched swap benchmark

30 December 2026 (UTC+3) · Local Soroban host · [Harness](../tests/tests/swap_review.rs) · `make benchmark-v2`

Nine rounds rotated the three routes, each with a fresh host at ledger 50. The test asserted matching network, signing key, verifier, rule, router and pool code, token identities, quote and balances. Every route transferred 100 IN to the pool and 200 OUT to the receiver, creating the receiver's output balance. Each used a real Ed25519 signature on the OpenZeppelin account. Direct routing signed two contexts. The guarded routes added a third for the guard.

| Route | Host instructions | Host memory, bytes | Signed authorization XDR, bytes |
|---|---:|---:|---:|
| Direct router | 1,636,964 | 2,448,258 | 760 |
| V1 Route Guard | 2,111,508 | 3,672,372 | 1,212 |
| V2 SwapGuard | 2,832,285 | 3,735,340 | 1,668 |

Each median equaled its minimum and maximum in the 27 measurements. With these fixtures V2 used 720,777 more instructions and 456 more authorization bytes than V1 to check the selected executables and net balances. Host counters cover the invocation including authorization verification. They exclude setup, client signing and subsequent balance reads. Authorization size covers one serialized entry. Testnet fees, wall time and Soroswap costs require separate measurements.

## Treasury queue and invoice allocation

30 December 2026 (UTC+3) · [Pool model](fleet.md#which-orders-need-review) · [Allocation and reproduction](../examples/invoice-allocation/README.md)

**Local replay.** The supplied prototype's `node check.mjs` completed under Node 24.22.2. Its Fleet input was byte-identical to this repository's [archive](review/fleet.json). The integrated model matched pool IDs across snapshots, including a reordered snapshot. The initial six rows had matching pins. Applying the archived publication changed five rows to `owner-review` and left the direct control at `pins-match`. These rows are hypothetical. Only the existing pool 1 approval, separately signed direct control and fresh approval supply the three linked receipts.

**Recorded Testnet evidence, read only.** The supplied INV-202 JSON matched [the external file](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/inv-202.json) byte for byte. Testnet Horizon and RPC agreed on hash, success, ledger, envelope and result for [funding at 6512442](https://stellar.expert/explorer/testnet/tx/4f7f7b1820e8edd2109893791a513204bdb4709f887e241a5c3c617ad17ba2fd) and [payment at 6512496](https://stellar.expert/explorer/testnet/tx/711953bc77b4ceda04b0ba7bcf37bccea6d8ee1fb15fba8945393359f2be4218). For both, the saved return value and ordered operation events reproduced the success digest. The verified V2 transfer credited the treasury 201 BILL. The separate V1 transfer paid the vendor 200 BILL. No transaction was submitted. The external [AI-operated assessment](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/README.md#integration-assessment-after-inv-202) raised the allocation question. The reservation tested below exists only in this local example.

**Local database exercises, Node 24.22.2.** Two SQLite child processes raced on one host. The wrong invoice was held and the registered invoice allocated once. Two identical requests produced one allocation and one duplicate. Reopening each database preserved one credit. Missing and unknown receipts produced lookup, a delayed valid record could still allocate, and conflicting plan inserts failed both uniqueness checks. PostgreSQL 16.16 ran separately on a disposable Unix socket. Two independent clients attempted the same credit. The test observed the second blocked by the first via `pg_blocking_pids`, disconnected the uncommitted writer, then observed the retry commit. A server restart and replay left one matching credit. This covered one server, with no cross-host recovery or on-chain payment guarantee.

**Build and browser checks.** An unused binding initially blocked app type checking. The first SDK run had three missing Wasm fixture failures and a negative test that substituted SUCCESS for SUCCESS. Removed the binding, copied unchanged base fixtures into the isolated checkout, verified all 16 historical hashes and tested a FAILED result explicitly. On Node 22.12.0 the rerun passed 120 SDK and 16 app tests, type checks, SDK and app builds, `make verify-fleet`, `make review-json` and `make verify-demo`. The last also passed with Node fetch and outbound sockets disabled. Chrome exercised the keyboard and reset at widths 320, 390, 820 and 1440 with only local GET requests permitted. The invoice illustration kept one credit on retry. All three explorer targets matched. The [existing demo test](../e2e/demo.e2e.ts) exercised both choices on all six swaps at four widths. No wallet prompt, horizontal overflow or page error was observed.
