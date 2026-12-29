# Design input

Feedback, not endorsement. Nobody listed here has audited or approved CODEPIN.

Everyone below agreed to be named. Roles are as shown on the Stellar Discord. What each person said is paraphrased. Codes such as R2 and D8 are tests in the [test log](test-log.md).

## Tyler van der Hoeven (kalepail), SDF

**Where:** private Discord conversation.

**Said:** He shared a probe, `wasm-pin-self-swap.patch`. Code at the target can set its own Wasm to the pinned hash before `require_auth`, so a check made on the callee's side passes while the old code keeps running. He also offered to look at a smart-account-kit example.

**Changed:** The callee-side design (C) was dropped. CODEPIN checks on the caller's side instead: the guard (B) and the pin on the account's own `execute` (D). We also built the [smart-account-kit example](../examples/smart-account-kit).

**Evidence:**
- [His patch](evidence/kalepail-self-swap.patch), credited to him and included with his permission. It shows that the reported hash changes during the swap, on two host versions ([results](evidence/day2-host-self-swap-probe.txt), test log D2.3).
- Our own tests show the rest. R3: the replaced code keeps running ([`r3_frame.rs`](../tests/tests/r3_frame.rs)). R2: the same trick passes a callee-side policy on an OpenZeppelin account ([`r2_masquerade.rs`](../tests/tests/r2_masquerade.rs)).
- The example: test log D2.30 and D2.32.

**Later:** Reviewed the smart-account-kit example on testnet (Dec 16, 2026). He pointed out two things:
- Our explanation of why the kit signs the guarded call was inaccurate. Fixed in [`30d2818`](https://github.com/karagozemin/CODEPIN/commit/30d2818) (test log D2.44).
- The kit's `signAuthEntryWithSigners` refuses `execute`, so it can't sign a session key's call through the pin. The example signs that entry with the CODEPIN SDK instead. At his request, an issue was opened in the kit's repository: [#51](https://github.com/stellar/smart-account-kit/issues/51).

Earlier public evidence of the need: he opened [stellar-protocol discussion #1595](https://github.com/stellar/stellar-protocol/discussions/1595) in December 2024, asking for a way to determine whether a contract has been upgraded.

## Alex Mootz (mootz12), SDF, co-author of CAP-85

**Where:** public thread on the Stellar Discord, December 14, 2026.

**Said:** There is no existing on-chain way to bind a governance proposal to a Wasm hash. He didn't see this as a real risk for DAOs today: Soroban has no `delegatecall`, and an invoked contract can only change its own state, with a possible caveat around sub-authorizations. A reusable assertion module could be useful, but he had no concrete use case in mind.

**Changed:** The focus moved from governance proposals to pending smart-account authorizations: multisig signatures collected over time, and entries held by a sponsor or relayer. There, signed sub-invocations such as token transfers do reach upgraded code. His point stays as a stated limit: new code never gets more authority than the signed call tree contains.

**Evidence:**
- The 2-of-3 treasury run ([`treasury-run.md`](treasury-run.md), test log D2.31).
- The stated limit, in [ARCHITECTURE.md, section 7](../ARCHITECTURE.md#7-known-limitations), and the measurement behind it (test log D2.10).

## Dmytro (dmytro_stellar), SDF

**Where:** the same public thread, December 15, 2026.

**Said:**
- He asked exactly which attack is prevented.
- A short signature expiry is probably the answer for most cases. Long collection could use invoker auth: collect the signatures on chain, check the executable, then invoke.
- An executable hash in the signed invocation isn't safe today, because a contract can fake an update inside its own frame. Matching the Wasm hash as of the start of the transaction is a possible protocol idea, useful only for immediate operations.
- Deposits and swaps differ: a deposit stays exposed after the transaction.
- The route through the account's own `execute` is the shape he described.

**Changed:**
- The guarantee is scoped to operations that finish inside the signed transaction, such as a swap with a minimum output. Custody became the first non-claim.
- The session pin (D) was kept.
- Short expiry is documented as the baseline that CODEPIN complements.
- His two other suggestions are recorded as alternatives. Neither is built.

**Evidence:**
- Scope: commit [`fb5270a`](https://github.com/karagozemin/CODEPIN/commit/fb5270a) and the README's [What CODEPIN does not protect](../README.md#what-codepin-does-not-protect).
- The frame behaviour he described matches R2 and R3. The pin on `execute`: D4.
- Short expiry: [ARCHITECTURE.md, section 1](../ARCHITECTURE.md#what-an-authorization-covers). The alternatives: [section 10](../ARCHITECTURE.md#10-alternatives-and-related-work).

## Jacob Lindahl, formerly at Templar Protocol

**Where:** private conversation, December 12-13, 2026.

**Said:** If a DAO controls the target's upgrades itself, the risk is small. It becomes a real security issue when the entity that controls upgrades is not the one that signs or executes, so "the relevant question is the trust model". The check is useful anyway, to prevent mistakes.

**Changed:** The threat model is framed around this split. CODEPIN matters when the signer does not control the target's upgrades: a third-party router or vault, or the owner of a CAP-85 reference.

**Evidence:** [ARCHITECTURE.md, section 1](../ARCHITECTURE.md#when-it-matters-who-controls-the-upgrade), and the README's [Who benefits](../README.md#who-benefits). A changed CAP-85 reference: G8.

## Özgün Özerk, OpenZeppelin

**Where:** private conversation.

**Said:** The scenario is valid. Suggested opening a GitHub issue on the OpenZeppelin repository.

**Status:** Opened on December 16, 2026: [OpenZeppelin/stellar-contracts#1028](https://github.com/OpenZeppelin/stellar-contracts/issues/1028). It describes the scenario, what we tried and its limits, and asks how OpenZeppelin accounts and policies should handle it.
