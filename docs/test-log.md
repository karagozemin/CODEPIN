# CODEPIN test log

Runtime results only. Plans and expectations are in a separate planning document that is not published with this repo; `§` references point to it. Nothing here is copied from it. A test is marked PASS only if it ran and its assertion held. Raw output is in `docs/evidence/`.

Status words used below:
- **CONFIRMED (local host)**: ran on `soroban-env-host` 28.0.2 through the real auth path with real signatures. Not yet re-run on the P30 testnet (C4).
- **CONFIRMED (testnet)**: ran on the public testnet, with transaction hashes recorded.
- **BLOCKED**: not run to completion, with the cause diagnosed (§8.1).
- **NOT RUN**: not attempted.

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

#### R3: the updating frame keeps its old code

**Result: CONFIRMED (local host).** Test `r3_frame_keeps_old_code_after_self_update`, PASS.

- A contract at H_A calls `go(H_B)`, which runs `update_current_contract_wasm(H_B)` and then reads `current_contract_address().executable()`.
- It returns `(10, Wasm(H_B))`: code A (id 10) kept running in that frame, while the instance already reported H_B.
- The next top-level call `id()` returns 11, so code B runs in new frames.

This is the mechanism behind R2.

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
