# CODEPIN architecture

CODEPIN checks, on chain and before a call runs, that the called contract still has the code a signer or account owner approved. It has two on-chain parts: a **guard** contract for one-off signatures and a **pin** policy for session keys. This document explains why they are built this way, what they guarantee, and where they stop.

Identifiers such as R2, G4 or D7 are tests, and D2.11 is a section number; both are in [`docs/test-log.md`](docs/test-log.md), the record of every result. "Local" means the Soroban host run by the Rust test suite with real signatures. "Testnet" means recorded transactions. CODEPIN runs on testnet only and has not been audited.

**Contents:** [1. Problem and threat model](#1-problem-and-threat-model) · [2. Why the check runs on the caller side](#2-why-the-check-runs-on-the-caller-side) · [3. Components and trust boundaries](#3-components-and-trust-boundaries) · [4. Flow A: one-off signatures](#4-flow-a-one-off-signatures-through-the-guard) · [5. Flow B: session keys](#5-flow-b-session-keys-with-the-pin) · [6. Invariants](#6-invariants) · [7. Known limitations](#7-known-limitations) · [8. Build provenance](#8-build-provenance) · [9. Web app](#9-web-app) · [10. Alternatives and related work](#10-alternatives-and-related-work)

## 1. Problem and threat model

### What an authorization covers

A Soroban authorization entry authorizes one tree of contract calls for one account. The signature covers the network, the call tree (contract addresses, function names, arguments and nested calls), a nonce and an expiration ledger. The Stellar documentation describes the [auth entry structure](https://developers.stellar.org/docs/build/guides/transactions/signing-soroban-invocations#auth-entry-structure).

Two things are not covered:

- **The code of the called contracts.** The entry names a contract by address. An upgradeable contract can keep its address and change its Wasm, and the entry stays valid (R1, local and testnet).
- **The transaction's footprint and resources.** The submitter adds them when preparing the transaction. In D2.6 the original footprint omitted the new code, so the prepared transaction failed. The holder could simulate again and build a new transaction around the same signed entry. The [two envelopes in D2.34](docs/verification.md#one-signed-entry-two-transactions) illustrate that difference. A signature over the whole transaction also covers its footprint.

The exposure lasts from signing until the entry is used or expires. It matters most when that time is long: multisig signatures collected over hours or days, entries held by a relayer or sponsor, and standing session keys.

**Short expiry is the baseline.** A signature that expires soon leaves little time for the code to change, and that is probably enough for most cases ([design input](docs/design-input.md)). CODEPIN complements it where an authorization has to stay valid for longer. Use both: expiry limits when an entry can run, and the hash limits what code it can run on.

### When it matters: who controls the upgrade

The question that decides whether CODEPIN is useful is the trust model: does the signer control the target's upgrades?

- **No, someone else does.** This is the case CODEPIN is for. The code behind a signature can change without the signer's agreement. Examples are a third-party router or vault, and a contract whose code comes from a CAP-85 reference that another contract owns. For a vault, CODEPIN covers only the signed call, not the funds that stay there afterwards (section 7).
- **Yes, the signer does.** An example is a DAO that controls the upgrades of the contract it calls. The security risk is then small, because the attacker would have to be the signer. The check can still catch a mistake, such as a proposal that runs after an upgrade its signers had forgotten.

This framing comes from [feedback by Jacob Lindahl](docs/design-input.md).

### Actors

| Actor | What they can do | Example in the tests |
|---|---|---|
| Holder of a signed entry (relayer, sponsor, co-signer) | Delay it, prepare it again for new code, submit it. Can't change what was signed | R1, G4 |
| Upgrader of the target, honest | Ship a legitimate upgrade that behaves differently from what the signer reviewed | R4(B) |
| Upgrader of the target, malicious | Install code that keeps the interface but takes the input and pays nothing, or code that hides its own hash | Router demo, R2, R5(B), D4 |
| Owner of a CAP-85 reference | Change the code of every contract that points to the reference, without a transaction that touches those contracts | C2, G8 |
| Holder of a session key | Choose any arguments the account's rules allow | D1, D8 |

[CAP-85](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0085.md) lets a contract take its executable from a reference that another contract manages. CODEPIN compares the resolved Wasm hash, so a repointed reference counts as changed code (G8).

### Scope

**In scope:** an authorization given for a contract running code H must not run against that contract when it runs other code, if the call goes through the guard or through a pinned session rule.

**Out of scope:**

- funds that stay in a contract after the transaction;
- the code of contracts that the target calls in turn;
- contract state and configuration;
- whether the approved code is safe, or whether H was the right hash to approve;
- calls signed without CODEPIN;
- a stolen signer key.

**Background.** The need to detect that a contract has been upgraded was raised publicly in [stellar-protocol discussion #1595](https://github.com/stellar/stellar-protocol/discussions/1595) (December 2024).

## 2. Why the check runs on the caller side

The obvious place for a hash check is the account's own policy for the target: when the target calls `require_auth`, the account looks at the target's current code and refuses if the hash is wrong. That check can be bypassed.

By the time the target calls `require_auth`, the target is already running. Two facts then combine:

1. **A running contract keeps its old code after it replaces itself.** A contract that swaps its own Wasm continues to run the old code until that call ends, while the ledger already reports the new hash (R3, local: `r3_frame_keeps_old_code_after_self_update`).
2. **So malicious code can show the approved hash.** It first sets its own executable to H and only then calls `require_auth`. The account's policy reads H and accepts, and the malicious code carries on (R2, local: `r2_masquerade_vs_callee_side_pin`). Afterwards the contract still reports H.

An independent host-level test agrees on the part it covers: during the swap, the contract reports the new hash. It passes on host versions 28.0.2 and 30.0.1 (D2.3).

The check is sound only if it happens **before the target's code starts**. In the same R2 setup, the hash read before the call is the malicious one (`r2_diag_pre_invocation_state_is_h_m`). Both CODEPIN parts are built on this:

- **The guard** is the target's caller. It reads the hash, then makes the call (R5(B), local and testnet).
- **The pin** is a policy, but not on a rule for the target. It sits on the rule for the account's own `execute` function, which the account authorizes before `execute` calls the target (D4, local and testnet).

If the target's code was set back to H earlier in the same transaction, the check passes and H is the code that runs (G5, D4).

## 3. Components and trust boundaries

```mermaid
flowchart TB
  subgraph off["Off chain"]
    S["Signer or session key"]
    K["SDK, CLI or web app"]
    R["Relayer (untrusted)"]
    CI["CI build and attestation"]
  end
  subgraph on["On chain"]
    G["Guard"]
    A["OZ smart account"]
    P["Pin policy"]
    T["Target (untrusted code)"]
  end
  S -->|signs| K
  K -->|signed entry| R
  R -->|"flow A: call"| G
  R -->|"flow B: execute"| A
  G -->|require_auth| A
  A -->|enforce| P
  A -->|"call, after the pin"| T
  G -->|"check, then call"| T
  P -.->|check hash| T
  CI -.->|attested Wasm| G
  CI -.->|attested Wasm| P
  style off fill:none,stroke:#888
  style on fill:none,stroke:#888
  linkStyle 7,8 stroke:#cf2a14,stroke-width:3px
```

*Components and who calls whom. The two highlighted links are the hash checks; both happen before the target runs.*

In words: the signer signs with the SDK, the CLI or the web app. A relayer, which needs no trust, submits the signed entry. In flow A it calls the guard, which asks the account to authorize the call, checks the target's hash and calls the target. In flow B it calls the account's `execute`; the account asks the pin policy, which checks the target's hash, and then the account calls the target. CI builds and attests the Wasm of the guard and the pin.

| Component | What it does | What it trusts | What it holds |
|---|---|---|---|
| **Guard** ([`contracts/codepin-guard`](contracts/codepin-guard/src/lib.rs)) | Requires the named account's authorization, compares the target's executable with the signed one, calls the target | The Soroban host, and the account to verify its own signers | **Nothing.** No storage, no admin, no upgrade function. It must never be given assets, allowances or roles (G9) |
| **Pin policy** ([`contracts/codepin-pin`](contracts/codepin-pin/src/lib.rs)) | Allows a rule's signers to call only `execute`, only for listed targets, functions and Wasm hashes | The host, the account that calls it, and the configuration the owner installed | A configuration per account and rule |
| **Smart account** ([OpenZeppelin `stellar-accounts`](https://github.com/OpenZeppelin/stellar-contracts/tree/1f88887cacd8b4788226db406dbee32527293858/packages/accounts), unmodified) | Verifies signatures, applies its rules and [policies](https://docs.openzeppelin.com/stellar-contracts/accounts/policies), offers `execute` | Its owner, its verifiers and every policy installed on it | The user's assets, rules and signers |
| **Target contract** | The contract the user wants to call | n/a. CODEPIN trusts it only to be the code with the approved hash | Its own state, and anything users deposit in it |
| **SDK and CLI** ([`sdk/`](sdk)) | Build and sign entries, install and revoke session keys, run `codepin check` | The RPC server it reads from, and the hash the caller passes in | Nothing. The caller supplies the keys |
| **Web app** ([`app/`](app)) | A testnet wallet that uses the SDK in the browser | The browser, the host that serves its files, the RPC server, GitHub's API | Testnet-only keys in the browser's storage (section 9) |
| **CI and attestation** ([`ci.yml`](.github/workflows/ci.yml)) | Builds the Wasm, runs the tests, publishes attestations | GitHub Actions and its signing service, a checksum-pinned stellar-cli, the pinned Rust toolchain | No deployment keys. Deployment is a separate script |

## 4. Flow A: one-off signatures through the guard

The signer signs a tree whose root is the guard, not the target:

```
guard.call(account, target, Wasm(H), "swap", args)
└── target.swap(args)
    └── token.transfer(account, target, amount)
```

`Wasm(H)` is an argument of the root call, so the expected hash is part of what is signed. The child nodes are there because the guard grants nothing: each `require_auth(account)` further down still needs its own signed node.

```mermaid
sequenceDiagram
  participant S as Signer
  participant R as Relayer
  participant G as Guard
  participant A as Smart account
  participant T as Target
  S->>R: signed entry, including hash H
  R->>R: hold it, the target may be upgraded
  R->>G: call(account, target, H, fn, args)
  G->>A: require_auth
  A-->>G: signatures and policies accepted
  rect rgba(207, 42, 20, 0.14)
    G->>T: read the current executable
    G->>G: is it H?
  end
  alt same code
    G->>T: fn(args)
    T-->>G: result
  else changed code
    G-->>R: error 1, the transaction fails
  end
```

*Flow A. The hash is signed in the first step and checked in the highlighted step, after the account's authorization and before the target runs.*

Step by step:

1. **Build.** The SDK's `guardedCall` builds the tree for a given target, function, arguments and expected hash.
2. **Sign.** The signer, or each signer of a multisig, signs the same entry. With an OpenZeppelin account, what is signed is a digest over the Soroban signature payload and the ids of the account rules that apply.
3. **Hold.** The entry can wait until its expiration ledger.
4. **Authorize.** The guard first calls `require_auth` on the named account. The account verifies the signatures and runs its policies on every node of the tree, so spending limits, recipient guards and thresholds still apply (G1–G3, G7a).
5. **Check.** The guard rejects itself as target (error #2) and its own address as a top-level argument (#3). It then compares `target.executable()` with the signed value and fails with `ExecutableMismatch` (#1) if they differ.
6. **Call.** The guard invokes the target with the signed function and arguments. Only host code runs between the check and this call.

On testnet, a relayer's simulation already refuses a guarded entry after an upgrade. Submitted anyway, the transaction fails with #1: no tokens move, and the submitter pays the fee. The recorded trace shows the account accepting both signatures of a 2-of-3 treasury, then the guard failing, with no call to the target (D2.31).

### What the guard costs

The same swap, direct and through the guard: same account with one Ed25519 signer, same router, tokens, amounts and signature lifetime. Five runs of each on testnet gave the same numbers every time (D2.49).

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

- **Why it costs more.** There is one more contract call, one more node for the account to authorize, and two more ledger entries to read. The signed entry is larger because the arguments appear twice, in `guard.call` and in the swap itself, so the difference grows with the arguments.
- **Why nothing is read from disk.** Since protocol 23 live contract state is read from memory ([CAP-66](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0066.md)).
- **What this doesn't cover.** Fees are at testnet's rates on that day. Other targets, more signers and the session pin were not measured on testnet. Locally the pin added 593,145 instructions (19.7%) to an `execute` swap (D2.11).

## 5. Flow B: session keys with the pin

A session key acts without its owner present, so its limits live in the account's configuration. The owner installs two rules for the key:

| Rule covers | Signer | Policies | Purpose |
|---|---|---|---|
| The account itself | Session key | The pin: target → allowed Wasm hashes and functions | Allows `execute` on pinned code only |
| The token | Session key | `recipient_guard` (pinned targets only) and `spending_limit` | Allows the nested transfer, capped, and only to a pinned target |

The token rule is needed because the target's nested `token.transfer` requires the account's authorization (D6). On its own, that rule would also let the key transfer tokens directly, without the pin. The recipient guard restricts those transfers to the pinned targets (D2.11, D2.12).

```mermaid
sequenceDiagram
  participant O as Owner
  participant K as Session key
  participant A as Smart account
  participant P as Pin policy
  participant L as Token policies
  participant T as Target
  O->>A: add the token rule, then the pinned rule
  K->>A: execute(target, fn, args), signed by the key
  rect rgba(207, 42, 20, 0.14)
    A->>P: enforce
    P->>T: read the current executable
    P->>P: target, function, hash listed?
  end
  alt listed
    A->>L: check recipient and limit
    A->>T: fn(args)
  else changed code
    P-->>A: error 4106, the call is refused
  end
  O->>A: revoke: remove the pinned rule and the token rule
```

*Flow B. The owner sets the limits once. The highlighted check runs on every use of the key, before the target is called.*

**Execute.** The account's `execute` calls `require_auth` on itself. While authorizing, the account runs the policies of every rule involved: the pin on the `execute` context, then the token policies on the nested transfer. Then `execute` calls the target. The pin rejects any other self-call (#4102), so the key can't change rules or signers (D1). It also rejects unlisted targets (#4104), unlisted functions (#4105) and changed or masquerading code (#4106) (D3, D4).

**Signer requirement.** An OpenZeppelin rule without policies needs all of its signers. Adding a policy removes that requirement, so the pin restores it when it is the rule's only policy (#4108), and it always requires at least one signer (#4107). In the 9 tested configurations, adding the pin never let a call through that was refused without it (D5).

**Install.** `installSession` creates the token rules first and the pin rule last, and stops at the first failed call. It refuses a plan in which a token rule has no `recipient_guard`, a token rule has no spending limit (unless the caller writes `unlimitedSpending: true`), or a token is also a pinned target. It sets each recipient guard's list to the pinned targets. It does not look at rules already on the account.

**Check.** `codepin check` reads the account's rules at the moment it runs.

- It fails if a session key also has a default rule, a direct rule for a pinned target, or a self-call rule without the pin.
- It fails if one of the key's token rules has no recognised `recipient_guard`, or allows a recipient that isn't a pinned target.
- It fails if the pin isn't the last policy on its rule or has no readable configuration.
- It reports each token rule's spending limit and period.
- Its verdict is **PASS**, **WARN** (nothing unsafe found, but something to review, such as a pinned function that takes an address or a missing spending limit), **INCOMPLETE** (something couldn't be read, or no known pin was found, so nothing is confirmed) or **FAIL**.

It recognises policies by Wasm hash, its reads are not atomic, and it doesn't judge whether the pinned code is safe (D2.35).

**Revoke.** Both rules must go. A leftover token rule still lets the key transfer tokens to the pinned targets, up to the limit. `planSessionRevoke` plans both removals and `orphanTokenRules` finds leftovers. On testnet, no rule named the key after a full revocation, and all 6 attempts it then made were rejected; a control that removed only the pinned rule showed the leftover token rule still moving tokens (D2.17).

## 6. Invariants

Each statement holds in the tests listed next to it. The test files are in [`tests/tests/`](tests/tests). "Both" means local tests and testnet transactions.

| # | Invariant | Tests | Where |
|---|---|---|---|
| 1 | The expected hash is part of the signed root. Changing the hash, target, function or arguments invalidates the authorization | G4: `g4_each_mutation_invalidates_authorization` | Local |
| 2 | The guard's check runs after the account's authorization and before the target's frame: changed or masquerading code never starts | R4(B): `r4b_stale_signature_rejected_after_upgrade`; R5(B): `r5b_masquerade_rejected_before_vm_runs` | Both |
| 3 | If the guard's check passes, the code that runs is the code that was checked, also after a swap earlier in the same transaction | G5: `g5_reset_earlier_in_same_tx_runs_h` | Local |
| 4 | The guard grants nothing. The target's and the token's own `require_auth` calls still need signed nodes | R6(B): `r6b_negative_tree_without_target_child_rejected`; R7(B): `r7b_negative_missing_token_node_rejected` | Local |
| 5 | The guard can't change its own code and stores nothing: its Wasm imports no function that could | [`check-guard-imports.py`](scripts/check-guard-imports.py) (D2.4), run in CI | Wasm |
| 6 | The account's policies and signer rules still apply under the guard | G1: `g1_spending_limit_enforced_on_guarded_transfer`; G2, G3, G7a | Local |
| 7 | CAP-85 references are compared by their resolved hash, so repointing one counts as a change | G8: `g8_cap85_repointed_in_earlier_tx_rejected`, `g8_cap85_repointed_earlier_in_same_tx_rejected` | Local |
| 8 | An entry signed for the guard can't be used to call the target directly | G6a: `g6a_guard_bound_entry_cannot_authorize_direct_call` | Local |
| 9 | A rule whose only policy is the pin authorizes no self-call other than `execute`, and only listed targets and functions | D1: `d1_pin_rejects_every_non_execute_self_call`; D3: `d3_target_fn_and_stellar_asset_rejections` | Local |
| 10 | The pin refuses changed or masquerading code before the target runs | D4: `d4_changed_executable_rejected_before_invocation` | Both |
| 11 | Adding the pin doesn't weaken the rule's signer requirement, in the 9 tested configurations | D5: `d5_pin_never_weakens_signer_requirements` | Local |
| 12 | The spending limit applies to the nested transfer of a session call | D6: `d6_spending_limit_runs_on_nested_transfer` | Both (#3221, D2.13) |

Invariant 10 covers the moment of the check. What can happen between that check and the call is limitation D7, below.

## 7. Known limitations

| Limitation | Applies to | Reference |
|---|---|---|
| **Custody is not protected.** Pinning helps when the whole effect happens inside the signed transaction, such as a swap with a minimum output. Funds that stay in a contract afterwards, such as a vault deposit, can be taken by a later upgrade, and no signature is involved then | Both | By design; no test |
| **Nested callees are not checked.** Only the directly called target is pinned, not the contracts it calls | Both | By design; no test |
| **State, configuration and safety are not checked.** CODEPIN doesn't stop upgrades, doesn't watch contract state and doesn't judge whether code is safe | Both | By design; no test |
| **The guard is opt-in.** A signer can always sign a direct entry that skips it | Guard | G6b: `g6b_delegate_can_sign_independent_direct_authorization` |
| **The guard doesn't repair a weak account.** If an account's rule accepts zero signatures, so does a guarded call | Guard | G7b: `g7b_policy_accepting_empty_signers_is_not_overridden_by_guard` |
| **Anything granted to the guard's address is usable by anyone.** The guard refuses its own address only as a top-level argument; it doesn't see it inside a nested value or as a contract's stored admin | Guard | G9b: `g9b_guard_address_nested_in_vec_argument_is_not_detected`; G9c: `g9c_contract_storing_guard_as_admin_is_administrable_by_anyone` |
| **The pin is bound to configuration, not to a signature.** It checks what the owner configured, not something the session key signed | Pin | D2.11 |
| **A window remains between the pin's check and the call.** A policy that runs later in the same authorization can change the target, and the changed code then runs. Putting the pin last on its rule doesn't close this, because policies on later contexts still follow. The guard has only host code in that window | Pin | D7: `d7_policy_after_pin_can_change_target_before_invoke`; D7b: `d7b_pin_last_on_its_rule_does_not_close_the_window` |
| **The pin doesn't constrain arguments.** The key can set a minimum output of 0 and, on a router with a recipient argument, pay the output to any address. The recipient guard sees only the input transfer. The token rule's spending limit caps the loss. `codepin check` warns about every pinned function that takes an address | Pin | D8: `d8_pin_does_not_constrain_arguments` |
| **The pin depends on the account's other rules.** If the owner also gives the key a direct rule for the target, the key can skip the pin. `codepin check` detects this; no contract enforces it | Pin | D2: `d2_no_target_rule_direct_calls_fail` |
| **Revocation must remove the token rules too** | Pin | D2.17 |
| **Stellar Asset Contracts can't be pinned targets.** Their executable is not a Wasm hash, so the pin always refuses them | Pin | D3 |

New code never gets more authority than the signed tree contains, with or without CODEPIN. The risk is that it uses that authority differently: the malicious demo router makes the same signed transfer as the honest one and pays nothing back (D2.10).

## 8. Build provenance

```mermaid
flowchart TB
  C["Source commit"] --> B["CI build"]
  B --> W["Wasm with source_repo meta"]
  W --> AT["GitHub attestation"]
  W --> D["Deploy script"]
  AT -->|"required to deploy"| D
  D --> N["Testnet contract"]
  C --> L["Local rebuild"]
  L --> M{"Same hash?"}
  N --> M
  style M stroke:#cf2a14,stroke-width:3px
```

*From source to deployed contract. The highlighted step is the check anyone can repeat.*

In words: CI builds the Wasm from a commit and publishes an attestation for each file. The deploy script refuses Wasm without one. Anyone can rebuild the same commit's contracts locally and compare the hash with the one on chain.

1. **Build.** CI installs stellar-cli 30.0.1 from a checksum-pinned release and Rust 1.95.0 from `rust-toolchain.toml`, and builds every Wasm with `source_repo=github:karagozemin/CODEPIN` in its contract metadata, following [SEP-55 (Draft)](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0055.md).
2. **Attest.** GitHub publishes a signed build-provenance statement that names the workflow, the commit and the Wasm hash.
3. **Deploy.** [`deploy-ci.ts`](sdk/scripts/deploy-ci.ts) looks up the attestation of each Wasm, refuses to continue without one from the named CI run, and deploys with a throwaway testnet key. Neither contract has an admin or a constructor. The deployed guard and pin come from commit `8e435cc` (D2.20).
4. **Verify.** There are two independent ways:
   - `make verify-build` rebuilds both contracts and compares them with the chain. It needs no trust in GitHub. It requires stellar-cli 30.0.1 exactly, because the CLI writes its version into each Wasm (D2.27).
   - `stellar contract info build` reads the hash and `source_repo` from chain and looks up the attestation. It relies on GitHub.

Both show where the code came from, not that it is safe. The commands and contract IDs are in [`docs/verification.md`](docs/verification.md).

[SEP-58 (Draft)](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0058.md) defines a shared vocabulary for the information needed to reproduce a contract build. `make verify-build` serves the same purpose, but CODEPIN doesn't record the SEP-58 fields and doesn't claim compliance.

## 9. Web app

The app at [codepin-app.vercel.app](https://codepin-app.vercel.app/) is a static site. All signing, building and checking happens in the browser, with the SDK compiled from [`sdk/src`](sdk/src). There is no backend.

- **Account.** A passkey (WebAuthn) created through `smart-account-kit` 0.11.1 controls an OpenZeppelin smart account. A passkey belongs to the domain where it was made, so an account created on one host can't sign on another.
- **Fees.** The app makes a testnet key in the browser, funds it with friendbot and uses it to pay for and submit transactions.
- **Expected hash.** The app offers the code a contract runs now, and shows its build attestation if GitHub has one. It reads the attestation but doesn't verify its signature. Deciding that the code is right stays with the user.

| Data | Where it is kept | Sent to |
|---|---|---|
| Passkey private key | The user's device or password manager. The app never sees it | Nobody |
| Passkey public key and account address | Browser storage, and on chain | Testnet |
| Fee key and session key (testnet only) | Browser `localStorage` | Nobody. Only their public keys and signatures leave the browser |
| Approvals, pinned hashes, walkthrough progress | Browser `localStorage` | Nobody |
| Signed transactions and ledger reads | n/a | Testnet RPC server |
| Wasm hash being looked up | n/a | GitHub API, to find an attestation |
| Fee key's address | n/a | Friendbot, for test funds |

A Content Security Policy limits connections to the app's own host, the testnet RPC and Horizon servers, friendbot and the GitHub API. In the end-to-end test on the hosted app, the browser contacted only the app, the RPC server, friendbot and GitHub (D2.42; [screenshots](docs/evidence/app) from earlier runs). That test uses a virtual authenticator. The walkthrough was also completed once by hand, with Touch ID in Chrome on a Mac (D2.41). Safari, Firefox and other devices have not been tested.

## 10. Alternatives and related work

| Option | Idea | Outcome |
|---|---|---|
| **A. Custom account** | A modified OpenZeppelin account with an `execute_pinned` function | Not built, so not measured. It would need users to adopt a new account contract |
| **B. Guard** | A separate stateless contract that checks, then calls | **Shipped** for one-off signatures. The hash is signed, and only host code runs between the check and the call |
| **C. Callee-side policy** | A policy on the account's rule for the target, run during the target's `require_auth` | **Rejected.** Malicious code can show the approved hash first (R2; section 2) |
| **On-chain collection with invoker auth** | Signers approve in a contract on chain. That contract checks the executable, then calls the target and authorizes as the caller | Not built. Suggested by Dmytro ([design input](docs/design-input.md)). Like the guard, it checks before the call. But the collecting contract itself must hold the authority, and each approval becomes a transaction. CODEPIN works with the off-chain signatures of an existing account |
| **D. Pin policy on `execute`** | A policy on an unmodified account's own `execute` rule | **Shipped** for session keys, with an installer and a checker, because its safety depends on the account's configuration |

B and D cover different cases. B binds the hash to a signature, which suits a person or a multisig approving one action. D binds it to configuration, which suits a key that acts repeatedly without its owner. The full record, including the conditions under which D ships, is in [`docs/ab-decision.md`](docs/ab-decision.md).

**Protocol basis.** [CAP-68](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0068.md) added the host function that returns the executable behind an address. It was created in January 2025 and shipped in protocol 23. Its motivation lists custom accounts whose authorization policies depend on executables, and contracts that pin the implementation of their dependencies. The pin policy is one of these, and the guard uses the same function.

### Comparing Stellar implementations

[Discussion #1595](https://github.com/orgs/stellar/discussions/1595) raised the smart-wallet use case in December 2024. Several implementations now use executable hashes. For a wallet developer, the first decision is whether the signer approves code for one call or the owner sets a rule for future calls.

| Approach | Where the expected code lives | What the implementation checks |
|---|---|---|
| [Linchpin guard](https://github.com/promise-paula/linchpin/blob/11722d7a25449fa76f7e4e1eef3d2dcd007f939e/contracts/guard/src/lib.rs#L31-L57) | The caller authorizes `call` with one reviewed Wasm hash. | It compares the direct target's hash before invoking it. Linchpin also [estimates how many signatures an upgrade requires](https://github.com/promise-paula/linchpin/blob/11722d7a25449fa76f7e4e1eef3d2dcd007f939e/README.md#how-it-works). |
| [Void If Altered](https://github.com/Driedsandwich/void-if-altered/blob/9c949ee4f1630cf527c531d49b3b677b4119832c/contracts/guard/src/lib.rs#L48-L79) | The signer authorizes a list of pins and token balance limits. Its [client builds the list from simulation](https://github.com/Driedsandwich/void-if-altered/blob/9c949ee4f1630cf527c531d49b3b677b4119832c/README.md#how-it-works). | The guard checks the listed contracts before and after the call and enforces the specified changes in the signer's token balances. |
| [Ancla](https://github.com/Psybre/Ancla/blob/c2f991bc5bedf5aaa937e7c4b6a8c6cd7c2295a3/contracts/ancla-account/src/lib.rs#L264-L366) | Its account stores pins across rules. A [separate policy](https://github.com/Psybre/Ancla/blob/c2f991bc5bedf5aaa937e7c4b6a8c6cd7c2295a3/contracts/code-pin-policy/src/lib.rs#L53-L116) stores a pin per target rule. | During authorization it checks configured hashes and revocations. The account also supports a [receiver pin for escrow releases](https://github.com/Psybre/Ancla/blob/c2f991bc5bedf5aaa937e7c4b6a8c6cd7c2295a3/README.md#what-it-does). |
| [CODEPIN guard](contracts/codepin-guard/src/lib.rs#L42-L68) | Each signer authorizes a root call containing the expected executable, target, function and arguments. | After account authorization, the guard checks the direct target immediately before invocation. Only host code runs between those steps. |
| [CODEPIN session pin](contracts/codepin-pin/src/lib.rs#L76-L130) | The owner configures allowed hashes and functions on the existing account's own `execute` rule. | The policy reads the proposed target and function from `execute` before the target starts. Later policies can still change the target (D7). The key chooses the arguments (D8). |

**For an existing OpenZeppelin wallet**, the CODEPIN guard and Linchpin guard share the direct-target check. CODEPIN's [SDK](sdk/README.md) builds the authorization tree for the guard, swap and token transfer. The [relayer example](docs/evidence/wallet-relay-check.mjs) separates wallet signing from transaction submission. For recurring permissions, the [session installer and checker](sdk/src/session.ts) work with the account's existing rules. Both paths keep the account contract in place.

**For a swap through a router**, CODEPIN checks the router alone. The signer can specify a minimum output in the guarded call, and the router must enforce it. Void If Altered can additionally check listed dependencies and enforce a balance limit in the guard itself. A separate OpenZeppelin spending limit on a CODEPIN session caps spending but does not guarantee an output amount.

The external links above identify the source revisions reviewed on 27 December 2026. The [test log](docs/test-log.md#stellar-authorization-comparison) compares specific public authorization entries. The examples establish neither project priority nor adoption.

### Protocol-level routes

CODEPIN builds none of these.

- **An executable hash in the signed invocation.** Judged not safe today in the [feedback we received](docs/design-input.md): a contract can fake an update inside its own frame, so a host check at `require_auth` time would fail for the reason in section 2.
- **The Wasm hash as of the start of the transaction.** An idea Dmytro floated in the same feedback. It would help only immediate operations. It is an open question, and not our proposal.
- **A custom signature payload.** [CAP-90 (Draft)](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0090.md) would let an account require extra signed data and read it in `__check_auth`. Open question: could that payload carry an executable hash, so that a check on the account's own `execute` is bound to the signature instead of to configuration? We haven't tested this. For a direct call to the target, the account would still read the hash too late (section 2).
