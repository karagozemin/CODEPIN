# CODEPIN architecture decision record

> Historical V1 decision record. Route Guard (B) and Session Pin (D) both shipped with the [session tools](../ARCHITECTURE.md#installation-and-revocation). See the [current architecture](../ARCHITECTURE.md) for V2 SwapGuard. The dates and conditions below describe the original decision.

**Status: DECIDED (2026-12-15): B + D, conditional on the SDK installing and checking D's configuration (§4.2).**

**Sequence (gated, not dated):**
1. ~~Remaining B tests: G1–G3, G7, G8, G9(b)–(d).~~ Done (test log D2.8).
2. ~~D1–D7.~~ Done on the local host (test log D2.11).
3. ~~The decision, recorded here.~~ Done (§4).
4. D conditions (§4.2), then build.

Each step moves on as soon as the current one is diagnosed. The only fixed date is **submission: 2026-12-29 23:00 (UTC+3)**. If a step runs long, cut scope instead of extending, and **drop D first**.
Measured results live in `docs/test-log.md`; this file cites them by test ID and doesn't repeat expectations as results. `§` references point to the unpublished planning document.

## 1. Candidates (as of Day 2)

| | Mechanism | Status |
|---|---|---|
| **A** | Custom OZ account with `execute_pinned`; owner/multisig only | Fallback. Can't be selected without its original R7 technical and market-fit gate. Spike not run. |
| **B** | Independent, stateless, non-upgradeable Route Guard (`contracts/codepin-guard`) | Spike run. R4(B) and R5(B) confirmed locally and on testnet; R6(B), R7(B), G1–G9 locally (test log D2.4, D2.8). Existing OZ policies stay effective under the guard; recorded limitations: opt-in routing (G6b), account configuration not overridden (G7b), confused deputy (G9b/G9c). |
| ~~C~~ | Callee-side `codepin_pin` policy on `CallContract(target)` rules, plus B | **Dropped (Day 2).** R2 shows a callee-side pin is bypassed by a target that swaps itself to the pinned hash before `require_auth`. That is consistent with an independent host-level test (test log D2.3). |
| **D** | Unmodified OZ account (1f88887) with the stock `execute` entry point, plus a pin policy on the rule covering the account's own `execute` context, and no rule for the pinned targets | Spike run on the local host (test log D2.11): D1–D5 pass, D6 diagnosed, one standing-permission flow works end to end. Recorded limitations: policies after the pin can change the target before the invoke (D7); the token rule needed for nested transfers also allows direct transfers unless it carries a recipient guard (D6); D2 depends on the owner never adding a target rule. Not run on testnet. |

**Shipping rule.** Ship one execution mechanism plus at most one policy. D ships alongside B only if all of these hold:
- D1–D5 pass;
- D6 is diagnosed;
- one realistic standing-permission flow works end to end.

Otherwise B ships alone, provided B's own criteria hold. The scope doesn't grow.

## 2. Measured inputs so far

- **Premise (R1).** A signature made for code H is honored after an upgrade to H2 once the holder re-simulates. The stale *prepared* transaction failed only on its footprint. Testnet tx `58919352…f740`.
- **Callee-side pins are bypassable (R2).** Confirmed on the local host; consistent with the independent host probe on host v28.0.2 and v30.0.1.
- **B rejects before invocation (R4(B), R5(B)).** On-chain failures with guard error #1; the masquerading code never ran. Testnet txs `5648b6e1…66dc` and `36df5b05…1429`.
- **B is opt-in (G6b).** A signer can always sign a direct entry that skips the guard. This is a limitation, not a defect.
- **Demo premise on fx-router (D2.10, local).** A stock signature made while the router ran v1, submitted after an upgrade to v2: input taken, nothing paid. The same swap signed through the guard fails with #1, and no tokens move.
- **D's check runs before the target's frame (D4, local).** A router upgraded to R2 and the masquerade fixture are both rejected with `#4106` before their code runs. A reset done earlier in the transaction passes, and the pinned code then really runs (same as G5).
- **D didn't weaken signers in the 9 tested configurations (D5, local).** Every signer set rejected without the pin was rejected with it.
- **D's nested auth (D6, local).** A signed `token.transfer` child directly under `execute`, plus a token rule for the key, is required. `spending_limit` on that rule runs. That token rule also allows direct transfers unless a `recipient_guard` limits recipients to the pinned targets.
- **D's window (D7, local).** A policy ordered after the pin can upgrade the target before the invoke, and the upgraded code runs. B has only host code in that window.
- **Cost (local).** The pin adds 593,145 instructions (+19.7%) to an `execute` swap.

## 3. Market fit

**Threat-model wording.** Use this wording; it must stay consistent with what we told reviewers:

> The risk is **pending authorizations**: multi-day multisig signature collection, entries held by a sponsor or relayer, and standing session permissions. These can be honored against contract code the signer never reviewed. CODEPIN makes the expected code part of what is signed, so such an authorization can't be used against different code. The new code still can't exceed the signed authorization tree; we never claim it can.

### 3.1 Feedback received

Each item is recorded as stated. None of it is an endorsement, partnership or adoption. The people behind it have since agreed to be named: see [`design-input.md`](design-input.md), which is the current record. This section is kept as it was written on Day 2.

- **An OpenZeppelin maintainer (private conversation).**
  - Considered the scenario "a legitimate third-party upgrade invalidates the signer's intent" valid and invited a GitHub issue on `OpenZeppelin/stellar-contracts`.
  - Asked that a colleague who leads upgradeability and policies review it.
  - The issue will be opened by the CODEPIN author after R4/R5, with the repo link. **R4/R5 were run on Day 2 (test log D2.4, D2.6).**
  - Allowed wording: "considered the scenario valid and invited an issue". Never "endorsed", "approved" or "partnered".
- **Ecosystem developers (public Discord), skeptical.**
  - One saw no current DAO risk; no use case came to mind.
  - One asked two questions, answered here:
    1. *What exact attack does this prevent?* An authorization is honored against code the signer never reviewed, when the authorization is pending (multisig collection, sponsor/relayer-held entries, standing session permissions). Evidence: R1 on testnet. This is about the signer's intent, not about stopping upgrades.
    2. *How is the target kept from being called outside the check?* For B: **it isn't, on-chain.** Routing is opt-in per signature (G6b). Signing a guarded entry protects that signature; a separately signed direct entry isn't protected. Mandatory routing isn't achievable with unmodified OZ accounts. D is the candidate that tries to make routing mandatory for one key, by giving that key no direct rule for the target (D2). Its result is open.
- **An ecosystem expert (public Discord).**
  - **Scope.** Pinning protects **immediate operations only**: swaps with a minimum output, payment forwarding, batch payouts. It does **not** protect funds that stay in a contract's custody after the transaction (deposits), because a later upgrade can still take them. Adopted as the first non-claim in the README.
  - **D's shape.** Confirmed the `execute` + Wasm-pin policy + no-target-rule route (Architecture D) as the right shape for standing permissions.
  - **Protocol-level hash.** Said a protocol-level executable hash in auth is not safe today, for the same reason as R2.
  - **Future work.** Binding auth to the target's Wasm hash *as of transaction start* (a protocol-level idea), credited in ARCHITECTURE.md, section 10.
- **Tyler van der Hoeven (kalepail)** shared a host-level self-swap test (test log D2.3). [His patch](evidence/kalepail-self-swap.patch) is included with his permission. That is credit, not an endorsement.

### 3.2 Scope consequence

Demo and tests use **immediate operations**. The primary demo target is `fx-router`: a swap with a `min_out` check, plus a malicious v2 that drops the check and keeps the input. `fx-vault` is kept only as a nested-auth fixture for R7/G tests. It is not a protection claim, because a vault holds funds after the transaction.

### 3.3 Open market-fit questions for the decision

- Is there at least one realistic **pending-authorization** flow where opt-in protection (B) is valuable on its own? Candidates: multisig treasury payouts collected over days; a relayer-held entry for a sponsored transaction.
- Does D make a **standing-permission** flow (a session key limited to pinned targets) work end to end with an unmodified OZ account? *Measured (local host, D2.11):* yes, for a session key swapping on one pinned router under a spending limit. That includes install by real owner signatures, rejection after an upgrade, rejection of admin self-calls, and revocation. Whether anyone needs this flow is still a market question, not a test result.

## 4. Decision

### 4.1 Selected

**Ship B (Route Guard) and D (pin policy on the account's own `execute` rule).** Architecture A is not selected: its spike was not run and its R7 gate was never measured. C stays dropped (R2).

- **B** is the execution mechanism for one-off authorizations (pending multisig payouts, relayer-held or sponsored entries). Its hash check is signature-bound, and only host code runs between the check and the invoke (R4(B), R5(B), G5).
- **D** is the one policy, for standing permissions (session keys) on an unmodified OZ account. Its hash check is configuration-bound and runs before the target's frame starts (D4).

Reasons: B qualifies on every test (D2.4, D2.8). D meets its three shipping conditions on the local host: D1–D5 pass, D6 is diagnosed, and the standing-permission flow works end to end (D2.11).

### 4.2 Condition on D: the SDK installs and checks the configuration

The aim was that D's safety shouldn't depend on users configuring it by hand. What was built covers less than that: the installer refuses some unsafe plans, and the checker detects the unsafe configurations listed here at the moment it runs. Neither stops an owner from changing the rules later. The conditions were:
1. **SDK installer.** One installer call installs the pin and an OZ `recipient_guard` (limited to the pinned targets) on the key's token rule together. It refuses to install the pin without the recipient guard.
2. **Config checker** (`codepin check <account>`). It fails if:
   - the key has any rule covering a pinned target (D2);
   - any token rule of a pinned key lacks a recipient guard;
   - the pin isn't the last policy on its rule.
3. **D7.** Test whether installing the pin as the last policy on its rule closes the window. If it does, the installer enforces that. If it doesn't, D7 stays a limitation, and the guard is the stronger path when the window matters.
4. **Testnet.** Re-run D4 and the session-key flow on testnet, with the recipient guard.

**Status (2026-12-15):**
1. Installer: done (SDK `installSession`, `planSessionInstall`). Unit-tested, and used on testnet (D2.13).
2. Checker: done (`checkSession`, `codepin check`). Unit-tested; on testnet it detected `KEY_HAS_TARGET_RULE` and passed the clean configuration (D2.13).
3. D7: tested (D2.12). Installing the pin last does **not** close the window, because policies on later contexts run after it. D7 stays a limitation; the checker still requires the pin to be last.
4. Testnet: D4a, D4b and the session-key flow with recipient_guard all done (D2.13).
5. Extra residual found on testnet: revocation must also remove the key's token rules. Addressed by SDK `planSessionRevoke` and `orphanTokenRules`: unit-tested, and run end to end on testnet (test log D2.17). After a full revoke, no rule names the key and every attempt is rejected. A partial revoke leaves an orphan token rule that `orphanTokenRules` finds and that still moves tokens until removed.

**Timebox:** if 1–4 aren't done and diagnosed by **2026-12-20**, D moves to future work and B ships alone. No scope growth beyond this.

### 4.3 D's limitations (shipped with D, stated in the README and in ARCHITECTURE.md, section 7)

1. **D7: a window between the check and the invoke.** Policies that run after the pin on the same authorization can change the target before `execute` invokes it, and the changed code runs (D2.11 D7). B has only host code in that window.
2. **The token rule allows direct transfers.** The `CallContract(token)` rule a session key needs for nested transfers also lets the key sign direct transfers that never pass the pin. A `recipient_guard` limited to the pinned targets closes this (D2.11, D6 extra case). The installer refuses a token rule without one, and the checker reports it (§4.2).
3. **D2 depends on configuration.** If the owner gives the key any rule covering a pinned target, the key can call the target directly and the pin doesn't apply. The checker detects this; the pin can't prevent it.
4. **Revocation must remove token rules too.** A key's leftover token rule still allows transfers to the pinned targets up to its limit (D2.13). The SDK's revoke plan removes them, but an owner who removes only the session rule leaves that path open.

D is configuration-bound. It checks the account's configuration when the authorization runs, not something the signer signed. It never claims to stop an upgrade, only to refuse authorizing a call while the target's code isn't on the configured list.

### 4.4 Rejected

- **A:** not run; it can't be selected without its R7 technical and market-fit gate.
- **C:** a callee-side pin is bypassable by self-masquerade (R2).
- **B alone:** remains the fallback if the §4.2 conditions miss the 2026-12-20 timebox.
