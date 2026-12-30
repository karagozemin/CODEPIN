# CODEPIN architecture

An ordinary Soroban approval can survive a contract upgrade. CODEPIN lets an existing OpenZeppelin (OZ) smart account constrain which executable may run. For swaps it can also constrain how much two balances change. **Stellar Testnet only · Unaudited.**

| Path | What the signer or owner chooses | Where enforcement ends |
|---|---|---|
| [V1 Route Guard](#route-guard) | One call, its arguments and a direct target executable | Immediately before dispatch. The target enforces any payout. |
| [V1 Session Pin](#session-pin) | A rule with allowed targets, functions and Wasm hashes | During authorization of `account.execute`. Later policies can intervene. |
| [V2 SwapGuard](#swapguard) | A swap route, selected dependencies, maximum net debit and minimum net credit | Checks around dispatch and two balance changes within the guard call. |

The app and [codepin-sdk 0.2.0](https://www.npmjs.com/package/codepin-sdk/v/0.2.0) support both versions. The [V1 contracts](deployments/testnet.json) came from attested CI artifacts. The [live V2 deployment](deployments/testnet-v2-attested.json) uses separately attested SwapGuard bytes. The [experimental V2 guard](deployments/testnet-experiment.json) came from matching local builds.

[System diagram](#3-components-and-trust-boundaries) · [Signing and integration](#sdk-and-integration) · [Failures](#failure-semantics) · [Invariants](#6-invariants) · [Limits](#7-known-limitations) · [Verification](docs/verification.md) · [Glossary](docs/glossary.md)

## 1. Problem and threat model

### What an authorization covers

Consider the [router fixture](tests/tests/router_demo.rs). The wallet authorizes a swap and an input transfer to the router. The original code checks a minimum return. Replacement code can request the same input transfer and omit the payout. The signed amount and recipient still match. The minimum is just an argument unless something enforces it.

The wallet signs a [Soroban authorization entry](https://developers.stellar.org/docs/build/guides/transactions/signing-soroban-invocations#auth-entry-structure) using address credentials. Four objects determine what the signer and the submitter can change.

| Object | What it binds or controls |
|---|---|
| Authorized invocation tree | For this account, the contract functions, arguments and authorized descendants. An in-place upgrade preserves the contract address. |
| Soroban signature payload | SHA-256 of the XDR authorization preimage, including the envelope discriminator, network ID (hash of the network passphrase), nonce, expiration ledger and root invocation with its subtree. |
| OZ account approval | The account's verifier checks a signature over an additional digest containing the account address, Soroban payload and ordered context rule IDs. These IDs select rules whose configuration can change. |
| Transaction | The submitter supplies the operation with its authorization entries, sequence number, fees, bounds and Soroban resources including the footprint. Signing this envelope commits to its transaction data. |

[`signaturePayload` and `authDigest`](sdk/src/ozAuth.ts) implement the two digests. The latter hashes the XDR `ScVal` map representing OZ's `AuthDigestPreimage`. [Rust vectors](tests/tests/x_sdk_vectors.rs) and [TypeScript tests](sdk/test/ozAuth.test.ts) check the encoding. This describes the account path used here. A transaction source or a contract authorizing as direct invoker can satisfy authorization by other means.

**Preparation can happen again.** The footprint declares which ledger entries a transaction may access. A prepared transaction can fail when it tries to load replacement Wasm outside that footprint. Someone holding the separate authorization can simulate again, assemble and sign a different envelope, and submit it while the entry is valid and unused. [Two Testnet envelopes](docs/verification.md#one-signed-entry-two-transactions) contain identical 700-byte entries. The first failed on the footprint. The second ran on replacement code. [R1](tests/tests/r1_premise.rs) includes replay, wrong-key, altered-argument and signature controls.

**Time and identity are separate constraints.** Use short expirations where possible. A long collection period leaves time for an upgrade. Even a short-lived entry can straddle one. A session key can create fresh entries while its rule remains active. Monitoring can prompt review, but cannot enforce code identity at dispatch.

### When it matters: who controls the upgrade

If signers also control upgrades, coordination may suffice. With a third-party router, the signer and upgrader can disagree about which release to use. Even a legitimate fix can invalidate a prior review. This distinction comes from the [design discussions](docs/design-input.md).

[CAP-68](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0068.md) introduced `get_address_executable` in protocol 23. Under [CAP-85](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0085.md), protocol 28, another contract can manage an executable shared by many instances. A change can affect them without updating each instance. The host lookup behind `Address::executable()` returns the **resolved Wasm hash**. Local [G8 tests](tests/tests/b_guard_g.rs#L691-L784) cover the guard with unchanged, repointed and restored references, including changes earlier in the same transaction. A reference change that resolves to the same bytes passes this comparison.

### Shared executables and the direct control

The [resolver](sdk/src/executable.ts) asks the SDK for the instance executable. An ExternalRef preserves owner and exact tag alongside the resolved digest. Direct Wasm and SAC have distinct types. Missing, unsupported and unresolved entries cannot become pins. A batch brackets reads with equal ledger numbers, retries a crossing up to three times and rejects contradictory tag values. Discovery also compares its simulation ledger with the final ledger. Deployment checks use the raw instance kind. An ExternalRef resolving to a trusted hash cannot establish a direct deployment.

The [inspector](app/src/screens/Contracts.tsx) reads metadata from digest-checked bytes. GitHub lookup is advisory until a signature is verified. A publisher contract's identity does not reveal its governance. Instance upgrade events omit shared tag changes. The [fleet](docs/fleet.md) compares two bounded observations and a publication record. Five references can move together, while the separately signed direct control retains H1. Only one shared member appears in the reviewed swap.

### Reviewing a treasury queue

The optional [Fleet step](https://codepin-app.vercel.app/#/fleet/treasury) models one pending order per pool. The [model](sdk/review/treasury.ts) joins both snapshots by contract address, rejects missing or duplicate members and checks the normalized archive digest. The browser also checks the signed replay with `fleetView`. The offline command runs [the complete verifier](sdk/validation/fleet.ts), including the tag publication and operation changes.

Each synthetic order takes its router, two asset contracts and expiry from the held approval. Its fourth pin is the selected pool's original resolved code. A changed pin leads to `owner-review`. A quote cannot override the comparison and `pins-match` grants no authority. Missing or inconsistent evidence and expired pending orders stay on hold. An unresolved submission needs a receipt lookup first. A known submission is matched to its archived hash, signed tree, nonce, expiry and receipt at inclusion. A replacement requires separate consent and does not revoke earlier signatures.

### Actors

| Actor | Authority and assumption |
|---|---|
| Wallet, reviewer and account signers | Choose a trusted guard, network, target, reviewed hash, exact arguments, expiry and rule IDs. A malicious UI can ask for a direct signature or substitute its own guard. |
| Relayer or sponsor | Can defer, omit, re-simulate or submit a valid entry and pay the fee. Cannot change signed fields under the tested account checks. Availability and timely inclusion remain its responsibility. |
| Account owner, verifiers and policies | Determine who may sign, what other paths exist and what code runs during authorization. A compromised account or stolen signer key can authorize other paths. |
| Target upgrader or reference owner | Can change the implementation, restore it, or preserve the interface while changing behavior. May control state or downstream dependencies as well. |
| Session key holder | May deliberately choose adverse arguments or use any other rule available to the key. |
| Host and network | Supply authorization, nonce and expiration enforcement, executable lookup, call dispatch and rollback. RPC, explorers and GitHub are observation channels with separate trust and availability assumptions. |

### Scope

V1 covers a direct target. V2 extends one swap interface to selected dependencies and two net balance limits. A matching router alone says nothing about the pool it calls. CODEPIN does not freeze upgrades, verify source safety, constrain all side effects, or secure balances held by a contract after execution. Rediscovering the original hash cannot reveal intermediate changes to storage.

## 2. Why the check runs on the caller side

A policy attached to a target's own authorization request can run too late. The target is already executing when it asks the host for authorization.

1. [R3](tests/tests/r3_frame.rs) starts code A and replaces its executable with B. The current frame still returns A's identifier while the lookup reports B. The next invocation runs B.
2. [R2](tests/tests/r2_masquerade.rs) installs a policy checking the target during its `require_auth`. The approved version passes and an ordinary changed version fails. A third version switches its executable back to the approved one before requesting authorization. The check passes and the already-running implementation continues.
3. The pre-invocation control in R2 sees the unexpected hash. [R5(B)](tests/tests/b_guard.rs#L208) and [D4](tests/tests/d_pin.rs#L707) exercise the caller-side checks against that case.

These are local host experiments. The [credited host probe](docs/evidence/kalepail-self-swap.patch) independently tests the in-frame lookup on [host 28.0.2 and 30.0.1](docs/evidence/day2-host-self-swap-probe.txt). The full policy result comes from R2. The experiments show why the **timing of the read** matters. Section 5 shows why a read too early can also fail to protect dispatch.

## 3. Components and trust boundaries

The wallet selects a path and signs an authorization tree. A relayer can pay for a separate transaction without receiving the wallet key. The host mediates every contract call. The dotted edges show checks and evidence reads.

```mermaid
flowchart TD
  W["Wallet + SDK"] -->|Review tree| S["Passkey or key signers"]
  S -->|Signed entry| F["Fee payer or relayer"]
  F -->|Prepare and submit| H["Stellar RPC and Soroban host"]
  H --> G["V1 Route Guard"]
  H --> V["V2 SwapGuard"]
  H --> E["Account execute"]
  G -.->|Auth| A["OZ account rules"]
  V -.->|Auth| A
  E -.->|Self auth| A
  A -.->|Session rule| P["V1 Session Pin"]
  G -->|Match| T["Target or router"]
  E -->|Authorized| T
  V -->|Selected pins match| R["Router and pool"]
  R --> B["Asset contracts"]
  V -.->|Balance reads| B
  H -.->|Recorded receipts| D["Evidence archive"]
  D -.-> Q["Pages, app replay and MCP"]
  L["Local host fixtures"] -.-> Q
```

The guards and policy are separate contracts. A wallet can use any one of them without changing the account implementation. The [Kit example](examples/smart-account-kit) and [app](#9-web-app) choose their own authorization paths. The [playground](sdk/playground) uses disposable [fixtures](fixtures), some with unrestricted upgrades.

### Review and execution

| Surface | What it can establish |
|---|---|
| [V1 Pages](https://karagozemin.github.io/CODEPIN/) and [V2 Pages](https://karagozemin.github.io/CODEPIN/v2/) | Recorded Testnet transactions. The limits calculator compares local numbers only. |
| [App review](https://codepin-app.vercel.app/#/review) | Testnet receipts alongside separate [local host examples](tests/tests/swap_review.rs). The replacement prompt replays a decision without signing. |
| [Local MCP](sdk/review/mcp.ts) and [hosted MCP](https://codepin-mcp.niftyhome64.chatgpt.site/) | `explain_record` reads examples, `compare_swap` compares supplied observations and `inspect_approval` checks public samples. The [hosted endpoint](https://codepin-mcp.niftyhome64.chatgpt.site/api/mcp) adds archived Testnet cases. Neither service queries the live ledger, signs or submits. [Client guide](docs/review/README.md#local-mcp-client). |
| [Testnet app](https://codepin-app.vercel.app/) | Starting V1 `/#/play` or V2 `/#/live` setup creates disposable resources. Submissions are public and can cost fees even on failure. |

<a id="4-flow-a-one-off-signatures-through-the-guard"></a>
<a id="route-guard"></a>

<a id="4-route-guard"></a>

## 4. One-off approvals

### V1 Route Guard

[`CodepinGuard::call`](contracts/codepin-guard/src/lib.rs#L42-L68) takes `account: Address`, `target: Address`, `expected: Executable`, `func: Symbol` and `args: Vec<Val>`. It returns the target's `Val` on success. The SDK encodes `Executable::Wasm` as an XDR vector with symbol `Wasm` and 32 hash bytes. Supply the 64 hex digits of the reviewed target Wasm. The contract compares the entire executable enum. The SDK helper builds the Wasm case.

#### What the signer sees

For the example swap, the account authorizes this tree. `H` is the approved router hash. Define `args` as `[account, tokenIn, tokenOut, 100, 190]` in the types expected by the router.

```text
guard.call(account, router, Wasm(H), swap, args)
└── router.swap(account, tokenIn, tokenOut, 100, 190)
    └── tokenIn.transfer(account, router, 100)
```

An ordinary entry starts at `router.swap`. Adding the outer node binds the guard address, account, target, executable, function and argument vector. The signer also commits to the authorized children. The amounts are base units. There is no guard-level check of the output balance.

**An authorization tree is selective.** It tracks the authorization required from this account. The payout from the router need not be a node for the user. Each call that actually requires the account's authority must be satisfiable. Direct invoker authorization, calls needing no authorization and `require_auth_for_args` can give other trees. Inspect the target's implementation and simulate the exact operation before relying on these helpers.

#### Dispatch order

```mermaid
---
config:
  sequence:
    width: 80
    height: 38
    actorMargin: 18
    messageMargin: 20
    mirrorActors: false
---
sequenceDiagram
  participant H as Host
  participant G as Guard
  participant A as Account
  participant T as Router
  H->>G: call
  G->>H: require_auth
  H->>A: __check_auth
  A-->>H: Accepted
  H-->>G: Authorized
  G->>H: Read executable
  H-->>G: Current value
  alt Mismatch
    G-->>H: Error 1
  else Equal
    G->>H: Invoke swap
    H->>T: Start swap
  end
```

1. The guard requires the named account's authorization. In this flow OZ verifies the signers and applies [policies](https://docs.openzeppelin.com/stellar-contracts/accounts/policies) selected for the relevant contexts. If authorization fails, the guard never reaches its comparison.
2. The guard rejects itself as target (`TargetIsGuard`, #2) and its address as a top-level argument (`GuardAddressInArgs`, #3). The scan is shallow.
3. It compares `target.executable()` with `Some(expected)`. Inequality triggers `ExecutableMismatch` (#1). A host failure during lookup can abort earlier.
4. On equality it calls `invoke_contract`. Only host operations intervene. There is no callback to a policy or token between this read and dispatch. The target can still fail, require further authorization or change its own executable while running.

The guard has no state, admin, constructor or upgrade method. Deploy it directly by Wasm hash. A mutable external reference for the guard itself would put the checking code under another party's control. The [import check](scripts/check-guard-imports.py) rejects three named executable-changing host imports. It does not test storage use.

**A public invoker must have no privileges.** Anyone can use the guard as the direct caller of a target. A role stored against its address or a nested argument can escape the shallow check. Never give the guard roles, funds or allowances. [G9b–G9d2](tests/tests/b_guard_g.rs) cover nested values, a stored admin, a blocked top-level transfer and the direct-invoker boundary.

#### What the guard costs

On 16 December 2026 the [measurement script](sdk/scripts/measure-overhead.ts) alternated the direct and guarded swap on Testnet. Both paths used the same account, one Ed25519 signer, router, tokens and submitter. Each swap specified 100 input units, a minimum of 190 output units and a 1,000-ledger signature lifetime. The comparison excluded one warm-up per path. The first created a balance entry and cost 1,729,205 stroops. All five measured executions per path gave the values below.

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

The fee is the submitter's balance delta checked against the transaction result. CPU, memory, reads and writes come from host `core_metrics`. Sizes are signed XDR lengths. The extra invocation adds an authorization context and repeats the arguments. The fee difference was 0.0001648 XLM at those rates. [CAP-66](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0066.md) explains why live state reads can cost zero disk bytes.

[Raw transactions](docs/evidence/overhead-testnet.json) · [Method and results](docs/test-log.md#d249-what-the-guard-costs-testnet). These numbers apply only to this operation and environment. A separate [local session experiment](docs/test-log.md#d211-architecture-d-spike-d1d7-and-a-standing-permission-flow-local-host) measured 593,145 additional instructions (+19.7%) on an `execute` swap.

<a id="11-swap-guard-v2"></a>
<a id="swapguard"></a>

### V2 SwapGuard

[SwapGuard](contracts/codepin-swap/src/lib.rs) is a separate stateless contract. A signer can pin a pool independently of the router. The receiver can differ from the input owner. The contract supports one swap ABI, two distinct Stellar Asset Contracts (SACs) and a fixed transfer subtree in the [SDK profile](sdk/src/swap.ts). It has no owner, storage, upgrade function or asset-management interface. As with V1, deploy directly from trusted Wasm, never through an external reference, and grant it no assets, allowances or permissions.

#### Approval lifecycle

```mermaid
sequenceDiagram
  participant W as Wallet
  participant S as Simulation RPC
  participant G as SwapGuard
  participant A as OZ account
  participant R as Router and pool
  W->>S: Unsigned swap, record auth
  S-->>W: Footprint and authorization roots
  W->>S: Read instances and resolve shared tags
  S-->>W: Candidates and unresolved reads
  W->>W: Owner reviews versions, holders, limits and tree
  W->>S: Fee payer prepares signed entry in enforce mode
  S-->>W: Simulation result
  W->>G: Submit prepared swap via fee payer
  G->>A: require_auth on exact root
  A-->>G: Check configured rules, verifier and signature
  G->>G: Validate pins, read SAC balances, recheck pins
  G->>R: swap with the signed arguments
  R-->>G: Return from pool payout
  G->>G: Read final balances, recheck pins and compare deltas
  G-->>W: Return router result or roll back swap
```

#### From discovery to dispatch

The [source SDK](sdk/src/swap.ts) builds this owner authorization. The input goes to the pool. In the V1 example it goes to the router.

```text
swap_v2(owner, router, terms, pins)
└── router.swap(owner, receiver, pool, input, output, amount)
    └── input.transfer(owner, pool, amount)
```

1. [Simulate](https://developers.stellar.org/docs/build/guides/transactions/simulateTransaction-Deep-Dive) a single proposed router operation using record mode. [Discovery](sdk/src/discovery.ts) accepts one matching root and reads the identity from address or addressV2 credentials. The wallet builds new credentials. During selection it reconstructs the entire route authorization, including the input transfer, and compares its XDR and authorizer. A footprint lists possible ledger accesses. It cannot establish invocation order, hidden branches, actual transfers or future state.
2. Inspect contract instance keys in both footprint halves, up to 256 ledger keys and 32 distinct instances. Reject duplicate instance keys. Read each instance with Stellar SDK 17.4.0. Direct Wasm supplies a digest, a SAC supplies its built-in kind, and an external reference resolves through the owner's executable tag via `getExternalRefWasmHash`. Failed reads remain unresolved. Abort on an observed ledger advance. These RPC reads require an honest server and are not an atomic snapshot. A large footprint can require a retry. Contract code keys alone can't establish an address-to-version mapping.
3. The owner selects 4–8 distinct addresses and their reviewed values. The SDK sorts by address XDR. The contract rejects unordered or duplicate pins and excludes the guard itself. Required entries are the router, pool and both assets. Other selected entries must be Wasm. Optional unresolved instances are outside protection unless selected, in which case the builder rejects them. The SDK never derives acceptable limits from a quote. An unsupported target, pairing, missing pin or failed simulation has no automatic V1 fallback.
4. [Soroban authorization](https://developers.stellar.org/docs/learn/fundamentals/contract-development/authorization) binds the guard address and versioned function `swap_v2(owner, router, terms, pins)`. Terms contain pool, receiver, input, output, amount, max_debit and min_credit. The pool payout spends its own reserve. An authorization tree covers calls requiring that account's permission. It is not a trace of every contract. The guard fixes the dispatch arguments. The account remains responsible for authorizing its children.
5. Credentials carry the nonce and inclusive expiration ledger. The network passphrase is external context hashed into the signature preimage. The OZ digest additionally binds account and ordered rule IDs. [decodeSwap](sdk/src/swap.ts) requires a trusted, single external Ed25519 key, verifier, default rule, guard and network. It rebuilds the full invocation and OZ payload and verifies the signature. It cannot authenticate a supplied profile, prove deployed code, rule liveness or nonce availability. The sample key is a public test fixture. Never configure it on a real account.
6. After authorization, validate the selection and check all executables before touching tokens. Read both balances, then check the selection immediately before dispatch. Read both final balances and check the selection again before evaluating limits. The host resolves executable references. The committed value is the resolved executable, so a tag change to identical code is allowed. Changes restored between snapshots, state changes, later calls, unselected dependencies and effects outside the frame remain uncovered. An earlier authorization policy can run before the initial balance reads. The guard returns the router result unchanged. Its balance checks do not rely on that return value.

#### Economic conditions and evidence

Use canonical decimal integer strings and checked i128 arithmetic. Format decimals using token metadata only for display. A seven-decimal token displays 100 base units as 0.0000100. Input and output are different SACs. Require positive transfer amount and bounds. The account may receive its own proceeds or name another holder. A recipient is a G or C address in the SDK. The only comparisons are

```text
owner input before − owner input after ≤ max_debit
recipient output after − recipient output before ≥ min_credit
```

Equality succeeds. A refund can offset gross expenditure and an unrelated credit during the route can satisfy the floor. Neither the origin of funds nor unrelated assets, SAC issuer powers, fees outside the frame or funds left on deposit are covered. Only built-in balances are trusted. A failed guard invocation rolls its effects back. Submitted failures may still cost network fees. The local quote getter is an unsigned observation. Even a more attractive quote cannot override a changed pin. Executing arbitrary getters would add callbacks and an application-specific trust assumption.

| Swap guard error | Decision |
|---|---|
| 4201, 4202, 4203 | Check terms, ordered required pins or unsupported asset kind. |
| 4204 | A selected executable differs before dispatch. No completed call snapshot. |
| 4205 | A selected executable differs after dispatch. Inspect the route before reuse. |
| 4206, 4207 | Net debit too high or net credit too low. Retain the owner's limits. |
| 4208 | Arithmetic failed. Stop and inspect values. |

Classify by the first diagnostic emitter and code. A generic failure or missing status cannot establish any of these outcomes. The [review model](sdk/review/model.ts) separates pre-call observations, committed balances and the returned domain error. A reverted run has no committed post-call sample. A hypothetical comparison has no settlement authority. The [Testnet receipt guide](docs/review/testnet.md) follows a pool upgrade, an included #4204 failure at ledger 6490058 and a separately approved swap. The two transactions have different nonces. **A replacement never revokes a prior authorization.** Use `make reproduce-review` with CLI 27.0.0 fixture builds for the local controls. [Cost measurements](docs/test-log.md#compatible-pool-and-recovery--local-28-dec) compare one exact-bound path on the same host. `make review-json` exposes instructions, memory and authorization sizes. Reproduction verifies the local artifacts, while independent live checks remain necessary for deployment claims.

<a id="5-flow-b-session-keys-with-the-pin"></a>
<a id="session-pin"></a>

## 5. Session Pin

An owner delegates repeated calls by installing [`CodepinPin`](contracts/codepin-pin/src/lib.rs) on a `CallContract(account)` rule. The session key signs the stock account's `execute(target, target_fn, target_args)`. The permitted code is read from configuration at authorization time. Changing the configuration can change the outcome of an already signed entry.

| Example rule | Signer and policies | What the rule permits |
|---|---|---|
| Account itself | Session key with Session Pin | Only `execute` with a listed target, function and currently allowed Wasm hash |
| Input token | Session key with OZ `recipient_guard` and `spending_limit` | A transfer to a permitted recipient within the configured limit, including a direct transfer |

For the example the account signs two contexts with rule IDs in this order.

```text
account.execute(router, swap, args)             session rule
└── tokenIn.transfer(account, router, 100)      token rule
```

The account calls the router directly. The router can satisfy its request for the account's authorization through direct invoker authorization. The token is one call further away and requires a signed context. This is why [`sessionExecute`](sdk/src/calls.ts) places the transfer directly under `execute` even though the router makes the transfer call.

### Policy lifecycle

- **Install.** `install` requires the smart account's authorization and the self-call rule type. Persistent storage maps `(smart_account, rule_id)` to `Map<Address, PinTarget>`. Each target has a nonempty vector of 32-byte hashes and a nonempty vector of function symbols. The two lists are independent. Every listed function is allowed on every listed hash for that target. The policy rejects empty maps, the account or policy as target, and duplicate installation.
- **Read and enforce.** `config(account, rule_id)` returns the optional map. Installation and enforcement request TTL extension with a threshold of 120,960 ledgers and an extension target of 518,400. This storage lifetime is separate from the rule's validity and the signature's expiry.
- **Change or remove.** `uninstall` requires the account's authorization and deletes that rule's map. There is no in-place update function. Reconfigure through authorized policy or rule management and review any pending approvals. A rule ID in a signature does not commit to the contents of the map.

### Policy order

```mermaid
---
config:
  sequence:
    width: 80
    height: 38
    actorMargin: 18
    messageMargin: 20
    mirrorActors: false
---
sequenceDiagram
  participant A as Account
  participant H as Host
  participant P as Pin
  participant T as Router
  H->>A: execute
  A->>H: Self auth
  H->>A: __check_auth
  A->>P: Enforce rule
  P->>H: Read executable
  H-->>P: Current value
  alt Hash rejected
    P-->>A: Error 4106
  else Allowed
    P-->>A: Return
    A->>A: Later checks
    A-->>H: Auth accepted
    H-->>A: Resume
    A->>T: Invoke swap
  end
```

The account dispatches policies through the host. The diagram expands the executable lookup and self-authorization. Remaining checks include any policies for later contexts such as the token transfer.

1. The pin requires at least one authenticated signer. A policy-free OZ rule requires all its signers. When the pin is the only policy, it checks that the authenticated signer count equals the rule's signer count. With multiple policies those policies determine any additional threshold. This relies on OZ to supply the correct signers and rule.
2. The policy accepts only the account's own `execute` with three arguments. It decodes the target and function, reads the map, checks membership and requires `Some(Executable::Wasm(h))` with an allowed hash. A Stellar Asset Contract cannot be a pinned target. It can still be a transfer token.
3. The account finishes authorization before `execute` invokes the router. [D7](tests/tests/d_pin.rs#L1381) shows that another policy can change the router after the pin checks it. [D7b](tests/tests/d_pin.rs#L1460) reproduces this with the pin last on its own rule, using a later context. A positive check describes the instant it ran. Review every participating policy and verifier.

### Installation and revocation

[`planSessionInstall`](sdk/src/session.ts) validates a proposed plan. It excludes overlapping target and token rules and requires a recipient guard per token. It sets the recipients to the pinned targets and requires a positive spending limit and period unless the caller explicitly opts out with `unlimitedSpending: true`. The planner has no view of existing permissions.

`installSession` runs the caller's owner-authorized submit callback for token rules first, then the session rule. It stops at the first error. **Installation is not atomic.** Inspect `InstallError.steps`, reconcile submitted calls with the account and remove any unwanted token rules before retrying. A recipient guard alone can still let the key send tokens directly to a listed router without any swap.

Run [`codepin check`](sdk/src/cli.ts) against a deployed account. Set `ACCOUNT` to its contract ID and `SOURCE` to an existing public Testnet account address used for read-only simulation. No secret is needed.

```sh
npx codepin check "$ACCOUNT" --source "$SOURCE" --json
```

[`fetchAccountSnapshot`](sdk/src/chain.ts) gathers rules, policy identities, configuration and available contract specifications. [`checkSession`](sdk/src/session.ts) inspects that snapshot. Reads can span ledgers. Policies are recognized by Wasm hash. Custom `--pin-wasm`, `--rg-wasm` and `--sl-wasm` lists change what the checker trusts.

| Verdict | Exit | Interpretation |
|---|---:|---|
| `FAIL` | 1 | A finding such as a conflicting default, target or unpinned self rule, a missing recipient guard, an extra recipient, a missing pin configuration or a pin that runs too early on its rule |
| `INCOMPLETE` | 3 | A gap such as unreadable configuration or no recognized pinned rule. A guard-only account can give this verdict. |
| `WARN` | 0 | Review address arguments, missing spending limits or unrecognized policies. Read the verdict even when the exit code is zero. |
| `PASS` | 0 | No detected findings, gaps or warnings within the recognized configuration |

Findings take precedence over gaps, then warnings. Usage and top-level network errors exit 2. A clean snapshot cannot exclude the D7b ordering risk or prove a function safe.

`planSessionRevoke` schedules removal of the session rule first and then its token rules. Submit all removals and inspect for leftovers with `orphanTokenRules`. In the [revocation experiment](docs/test-log.md#d217-session-key-revocation-on-testnet-with-plansessionrevoke), removing only the session rule left a usable transfer permission. After complete removal all six attempted uses were rejected.

## SDK and integration

The [ES module](sdk/src/index.ts) exports V1 signing and session helpers, [V2 swap review](sdk/README.md#v2-swap-review) and the invoice adapter. The `codepin` binary checks Session Pin. The app compiles local SDK source. The SDK pins `@stellar/stellar-sdk@17.4.0`. See the [consumer dependency check](sdk/README.md#consumer-dependency-check). The playground and archive verifiers stay in the repository.

| Module | Responsibility | Caller supplies or checks |
|---|---|---|
| [Deployments](sdk/src/deployments.ts) and [provenance](sdk/src/attestation.ts) | `loadDeployments` returns a copy of published Testnet data. `liveDeployment` compares the selected address's current Wasm. `attestationFor` reads GitHub statements. | Confirm network, trusted source and exact build. A null live result can also mean RPC failure. Inspect `complete` and the returned commit. |
| [Chain](sdk/src/chain.ts) | `executableOf` and `instanceValue` read ledger data. `fetchAccountSnapshot` combines reads and simulations. | A raw instance read does not resolve CAP-85 references like the host lookup. Do not assume every result is `wasm:<hex>`. |
| [Calls](sdk/src/calls.ts) | `guardedCall`, `sessionExecute` and `directCall` build operation arguments, the proposed authorization tree and context count. `i128` encodes an amount. | Supply exact argument types and nested transfers. Use `bigint` for large amounts. The builders neither sign nor discover arbitrary call graphs. |
| [OZ auth](sdk/src/ozAuth.ts) | `contractFn` builds nodes. `ed25519Signer` adapts a keypair and verifier. `signOzAuthEntry` collects signatures over one digest and encodes the signer map and rule IDs. | Supply the approved tree, correct signers and verifier, rule IDs, `randomNonce()`, expiration ledger and network passphrase. |
| [Network](sdk/src/net.ts) | `invokeOp` attaches entries. `Net.build` constructs an envelope. `simulate` defaults to enforcement. `prepare` builds, simulates, assembles and signs with the transaction source. `send` submits and polls. `invoke` combines preparation and submission. | Decide whether to release the job. Check final status, result, movements and diagnostics. `Net.read` uses simulation. |
| [V2 discovery](sdk/src/discovery.ts) and [swap](sdk/src/swap.ts) | `discoverSwap` records candidates. `selectSwap` checks the simulated tree and selected versions. `swapV2` builds the signed call structure. | Verify the network independently. Review exact pins, terms and children. [Example](sdk/review/example.ts). |
| [Relay decisions](sdk/src/decision.ts) | `relayDecision` interprets the first diagnostic error for known guards, authorization and footprint failures. | Provide the correct stage, trusted IDs and base64 events. Reconcile uncertain submissions. |
| [Invoice funding](sdk/src/invoice.ts) | `createInvoiceAdapter` binds an order workflow to one configured Testnet deployment. `explainAction` returns the decision, reason, expected guard and available emitter and code. | Persist the guard with the order. Verify receipts separately and obtain explicit approval for payment. |
| [Sessions](sdk/src/session.ts) | Plan, install, inspect and revoke account rules as described [above](#installation-and-revocation). | Authorize administration and reconcile partial operations. |

### Existing accounts and external relayers

1. Verify the account implementation, signer format, permissions and guard deployment. Review the target release independently. A current hash obtained from an RPC server tells you what it reports now. It cannot choose a trustworthy release for you.
2. Construct the tree and assign one rule ID per account context in traversal order. The [swap example](examples/guarded-call/guarded-call.ts) repeats 0 because its default rule applies everywhere. For multisig, agree on one payload, including the nonce and expiry, before collecting signatures. The account determines the threshold.
3. Send the operation containing the signed entry to the fee payer. The [two-signer wallet test](docs/evidence/wallet-relay-check.mjs) sends one XDR operation to a [child process](docs/evidence/wallet-relay-check.mjs#L18-L41) that pays the fee using only the Stellar SDK. Only the wallet branch imports CODEPIN. The [2-of-3 treasury](docs/treasury-run.md) was a separate experiment.
4. Before sponsorship, decode the operation, check the contract, function, arguments, authorized tree, credential address, expiry and fee bounds against your job. Simulate with enforcement. If the approval is stale, return it for review. Never silently replace the expected hash or switch to a direct call.

**Expiration and replacement.** The last valid ledger is inclusive. A failed attempt can leave an unused approval valid if the reviewed code returns. A new nonce creates separate authority. Reconcile the transaction hash, balances and application receipt before retrying. Wait past expiry or enforce duplicate prevention at the application level. For V2, `reviewPoolReplacement` checks the rebuilt call and tree against trusted terms with only the approved pool hash changed. Request fresh consent. The helper neither authenticates that release nor invalidates any entry.

For a disposable Testnet account, the [quickstart](examples/quickstart/quickstart.mjs) lists verifier and account Wasm references, deploys the verifier and passes the external signer to the account constructor. It depends on those Wasm entries remaining available. After expiry or a reset, check the network and deployment record before attempting setup again.

### Smart Account Kit

The [example](examples/smart-account-kit/run.ts) uses `smart-account-kit@0.11.1`. Its account runs OZ v0.8.0. The local fixture and policy build use [revision `1f88887`](https://github.com/OpenZeppelin/stellar-contracts/tree/1f88887cacd8b4788226db406dbee32527293858/packages/accounts) (v0.9.0-rc.1). The example exercised the shared rule interface on the older account, whose constructor omits the name parameter.

- **Kit** creates the wallet with `createWallet`. The Node example uses a software WebAuthn signer. The browser uses a passkey. The Kit checks its account's own Wasm when signing.
- **CODEPIN** builds the guarded tree. The Kit signs the base64 entry with `signAuthEntry`. The tree contains no recognized wallet mutation at any depth. The [mutation review](examples/smart-account-kit/README.md) explains why wrapping an account `execute` inside a guard would still be refused.
- **Administration** uses `installSession` with `kit.rules.add` and `kit.signAndSubmitAdmin`. The key's subsequent `execute` is signed through `signOzAuthEntry` because the Kit's `signAuthEntryWithSigners` refuses it. [Kit #51](https://github.com/stellar/smart-account-kit/issues/51) tracks that integration question.
- **Observed scope** includes a successful session swap, a held call rejected on chain and a fresh call rejected during simulation. See the [Kit diagnostics](docs/evidence/smart-account-kit-d4-diag.txt) and [separate later run](docs/test-log.md#fresh-testnet-transactions). Other local policy tests use the pinned OZ revision.

### Invoice approvals

[Stellar Invoice Relay](https://github.com/erdem-kocan/stellar-invoice-relay) is a requested, AI-assisted evaluation in a separate repository. A single process used distinct keys for the Ed25519 approver, upgrade administrator and fee payer. Its [invoice contract](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/contract/src/lib.rs) records which version paid each invoice. In the [approval builder](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/src/approval.ts) the nested transfer goes to the **vendor**, unlike the router example. The fee payer receives serialized operation XDR.

The version numbers in this first exercise refer to the invoice contract. CODEPIN used V1 throughout. Invoice 101 paid 125 BILL base units on V1. The relayer prepared 102 before the upgrade. Afterward, re-preparation failed in simulation and submitting the held envelope incurred a fee and guard error #1. Direct control 103 paid 250 on V2. A fresh V2 approval paid 102 once for 250. [Recorded balances and receipts](https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/docs/test-log.md#payment-outcomes) are client observations. The [RPC recheck](docs/test-log.md#invoice-relay-verification) verifies the submitted operations and results. The experiment covers one signer and a short delay.

**[Invoice 201](docs/review/invoice-relay.md#invoice-201)** used two distinct authorizations. In this requested, AI-operated Testnet exercise, enforcing simulation caught the upgraded pool (#4204). The relay never submitted the stale swap. After expiry and explicit approval of the new hash, SwapGuard exchanged 100 IN for 201 BILL. A separate Route Guard payment sent 200 BILL to the vendor, leaving 1 BILL in the treasury (base units). Payment failure would leave the treasury funded. The trial provides no atomicity across steps, general exactly-once guarantee, independent human validation or production adoption.

**[Invoice 202](docs/review/invoice-relay.md#invoice-202)** used the attested Fleet guard on another pool. The relay selected its deployment before quoting. The experimental guard has the same Wasm hash at another address. A #4204 from the selected guard requires owner review. The same code from a different contract leaves the order on hold. If submission status is unknown, look up the receipt first. The [adapter](sdk/src/invoice.ts) never signs or resubmits an order. The application must associate a treasury credit with an invoice and coordinate recovery across workers.

### Allocating a funding credit

The [allocation example](examples/invoice-allocation/README.md) separates three decisions. The application registers a trusted order, the worker verifies a funding receipt, and the payment verifier independently checks the vendor transfer. The swap signs the treasury as receiver. Only the payment tree names the invoice and vendor. The reservation is a local replay assumption, with no claim that the original relay stored it.

The [database](examples/invoice-allocation/schema.sql) enforces uniqueness by network and funding hash, and separately by network, treasury, invoice contract and invoice ID. The plan also binds the token, amounts, vendor, guard and authorization digest. The [insert](examples/invoice-allocation/claim.sql) can only copy a matching plan. A retry recognizes an identical allocation and a conflicting request stays on hold. These constraints apply within one database. They cannot stop a separate on-chain payment or make funding and payment atomic.

## Failure semantics

Use the first failing component and call order to classify a refusal. A failed transaction alone cannot prove that CODEPIN enforced a pin. Contract error numbers are local to their emitter. The actions below are recommendations for integrators. Use the source SDK’s [decision helper](sdk/src/decision.ts) for recognized errors. The application owns its queue and settlement journal.

| Observation | Interpretation and recommended action |
|---|---|
| `SUCCESS` in a ledger | Check the actual contract path, return value and token deltas. A successful ordinary swap can pay nothing. |
| [SwapGuard #4201–4208](#economic-conditions-and-evidence) | Distinguish invalid inputs, pre- and post-dispatch mismatches, balance limits and arithmetic failure. Never weaken the signed constraints on retry. |
| Guard `ExecutableMismatch` (#1) | The lookup returned a different executable or no value. Check the deployment and target. For a replacement version, require review and a fresh approval. |
| Guard `TargetIsGuard` (#2) or `GuardAddressInArgs` (#3) | Reject the constructed operation and inspect the selected addresses. |
| Pin `ExecutableNotAllowed` (#4106) | Missing, non-Wasm or unlisted executable at enforcement. Review the rule and target with the owner. Signing again with the same key cannot update the allowlist. |
| Pin `NotExecute` (#4102), `MalformedArgs` (#4103), `TargetNotAllowed` (#4104), `FnNotAllowed` (#4105) | Inspect the self-call, argument encoding and configured permissions. |
| Pin `NoSigners` (#4107), `NotAllSigners` (#4108) or account authorization error | Check signer membership, thresholds, verifier, selected rules, nonce, children and policy diagnostics. A failed `__check_auth` may itself contain a pin rejection. |
| Pin `NotInstalled` (#4101), `AlreadyInstalled` (#4109), `BadConfig` (#4110), `WrongRuleType` (#4111) | Reconcile account, rule ID, storage and installation state before another administrative action. |
| Expired entry or consumed nonce | Check for prior execution first. Obtain fresh authorization if the operation is still required. Rebuilding the envelope cannot extend an entry. |
| `SimulationError` from `prepare` | No transaction was sent by this call. Inspect `sim`. A footprint issue can warrant fresh simulation of an unchanged, still-valid entry. |
| `ERROR(send)` or ledger `FAILED` | Distinguish a submission error from an included failure. An included failure rolls back contract effects and can charge the submitter. Decode the diagnostics before attributing a cause. |
| Lookup trap, unavailable Wasm, RPC timeout or unknown status | Check archival, network, endpoint and transaction hash. Resolve uncertain inclusion before retrying. Restore access or retry infrastructure where appropriate. Missing observations cannot establish a hash mismatch. |

In the [treasury run](docs/treasury-run.md), account authorization succeeded before the guard reported #1. [`viewDiagnostics`](sdk/scripts/tx-evidence.ts) extracts the first contract error and invoked functions. Inspect the raw events to establish the return from `__check_auth`. The [archived replay instructions](docs/test-log.md#fresh-testnet-transactions) use a separate set of ten transactions.

## 6. Invariants

Each row names the enforcement point, a condition for relying on it and a way to challenge it. Test codes link to local Rust tests unless marked Testnet. The [harness](tests/src/harness.rs) uses real Ed25519 signatures. The [test log](docs/test-log.md) distinguishes test D2 from numbered sections such as D2.13.

| Property and enforcement | Required condition or limit | Experiment |
|---|---|---|
| [SwapGuard](contracts/codepin-swap/src/lib.rs) checks selected executables around dispatch and enforces two net limits | Trusted guard, two distinct SACs and correct holders. Temporary changes between reads can escape detection. | [Local controls](tests/tests/swap_review.rs) · [Testnet #4204–4207 and equality](docs/review/testnet.md) |
| [OZ authorization](sdk/src/ozAuth.ts) binds the [guard root](contracts/codepin-guard/src/lib.rs) and its arguments | Correct digest scheme and trusted guard. A second, direct approval is separate authority. | [G4, G6a, G6b](tests/tests/b_guard.rs#L430-L490) mutate the root or try a direct call. |
| [Guard comparison](contracts/codepin-guard/src/lib.rs) precedes entry into the target | Direct deployment and host dispatch semantics. An earlier restoration of the approved code passes. | [R4(B), R5(B), G5](tests/tests/b_guard.rs) · [Testnet controls](docs/verification.md#what-is-measured) |
| [Guard lookup](contracts/codepin-guard/src/lib.rs) uses the resolved executable | Host implements CAP-85. A matching hash reveals no upgrade history. | [G8](tests/tests/b_guard_g.rs) changes shared references. |
| [Guard forwarding](contracts/codepin-guard/src/lib.rs) supplies no extra authority for the user's transfers | The fixture requires the user's authorization at the target and token. The guard itself is still the direct invoker. | [R6(B), R7(B)](tests/tests/b_guard.rs) omit nodes or change amounts. [G9](tests/tests/b_guard_g.rs) exercises invoker privileges. |
| [Account rules](fixtures/fx-oz-account/src/contract.rs) govern the corresponding signed contexts | Correct rule selection, signer set and policies. An open policy can accept zero signers. | [G1–G3, G7a–G7c](tests/tests/b_guard_g.rs) cover limits, recipients and authorization. |
| [Guard source](contracts/codepin-guard/src/lib.rs) exposes no state or upgrade API | Review source and verify deployed bytes. The import check alone cannot establish statelessness. | [Wasm import check](scripts/check-guard-imports.py) in [CI](.github/workflows/ci.yml) |
| [Pin enforcement](contracts/codepin-pin/src/lib.rs#L76-L130) restricts the selected rule to approved `execute` targets, functions and hashes | No alternate permissions. Check time precedes invocation. Arguments remain free. | [D1–D4, D7, D7b, D8](tests/tests/d_pin.rs) · [Testnet D4](https://stellar.expert/explorer/testnet/tx/5d9d353ffea909b5b5538e2420a24dc7a85a879143a31b75f3ee26fbb1b9dd0d) |
| [Pin signer checks](contracts/codepin-pin/src/lib.rs) preserve the all-signers requirement when installed alone | OZ supplies authenticated rule signers. Multi-policy thresholds require separate review. | [D5](tests/tests/d_pin.rs) compares nine configurations. |
| [OZ spending limit](fixtures/fx-oz-spending-limit-policy/src/contract.rs) can cap a nested transfer | Correct token rule, units and period. No output guarantee. | [D6](tests/tests/d_pin.rs) · [Testnet error #3221](docs/evidence/d-testnet.json) |

## 7. Known limitations

- **Custody outlives authorization.** Pinning a vault deposit does nothing to prevent a later upgrade from moving funds already held there. A swap is a better fit when its reviewed code enforces the intended result in the same transaction.
- **Code identity is a narrow property.** V1 leaves dependencies unchecked. V2 checks only the selected set at specific points. Neither version verifies storage, oracle data, protocol behavior or code safety. A restored hash can coexist with changed state. Signed authority limits what the entry grants on behalf of that signer. The target may have other authority of its own.
- **Both guards change the immediate caller.** Contracts relying on direct invocation by the user's account may behave differently. Grant neither guard privileges, allowances or funds. A signer can skip it with another signature. The guard cannot repair a weak rule.
- **Session authority is configuration-dependent.** Check alternate rules, later contexts and partial removal. A key can set zero minimum output or select another beneficiary if a function permits it. In [D8](tests/tests/d_pin.rs#L1773), the recipient guard sees the input sent to the router. A spending limit caps that input without protecting the output.
- **Dependencies need review.** The [production dependency review](docs/test-log.md#production-dependency-review) and [issue #1](https://github.com/karagozemin/CODEPIN/issues/1) trace two advisory IDs through `@stellar/stellar-sdk@17.4.0` to `axios@1.20.0`. The observed default Node and browser paths used `feaxios`. That observation neither proves exploitability nor clears other transports. The invoice prototype applied its own Axios 1.23.0 override. Three maintained npm roots now override Axios only beneath the pinned Stellar SDK. The [consumer test](sdk/README.md#consumer-dependency-check) explains why downstream installs still need their own decision.

## 8. Build provenance

[`deployments/testnet.json`](deployments/testnet.json) is the V1 record of the network passphrase, two contract IDs, Wasm SHA-256 hashes, deployment transactions, commit and CI run. [Explorer links and build instructions](docs/verification.md#verify-the-deployed-contracts) identify the same artifacts. The [package test](sdk/test/package.test.ts) compares the embedded copy with the file.

1. **Build.** [CI](.github/workflows/ci.yml) uses [Rust 1.95.0 and `wasm32v1-none`](rust-toolchain.toml), `soroban-sdk` 28.0.0 and checksum-pinned stellar-cli 30.0.1. [`stellar contract build`](scripts/build-fixtures.sh) adds `source_repo=github:karagozemin/CODEPIN` following [SEP-55](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0055.md). The CLI embeds its version. Historical Day 1–2 builds used CLI 27.0.0 and have [separate hashes](docs/verification.md#historical-day-12-deployments-built-locally-with-stellar-cli-2700).
2. **Test and attest.** The quality job uses the built Wasm, checks formatting and Clippy, runs local Rust tests, compares SDK vectors, checks guard imports, type-checks and tests the SDK and app, and builds the app. The build job publishes GitHub attestations outside pull requests. An attestation identifies a build. Check the quality job separately. Browser and live Testnet runs are separate evidence.
3. **Deploy.** [`deploy-ci.ts`](sdk/scripts/deploy-ci.ts) requires matching provenance metadata for the requested run before deploying a Wasm. It trusts the GitHub response. Both V1 deployments trace to [run 49558804489](https://github.com/karagozemin/CODEPIN/actions/runs/49558804489), commit `8e435cc`. Later builds can attest the same bytes.
4. **Reproduce.** [`make verify-build`](scripts/verify-build.sh) rebuilds both contracts with the exact metadata and compares local hashes with those returned by Testnet for the recorded IDs. This path depends on the checkout, toolchain and network view. [Verify the attestation signature](docs/verification.md#check-the-build-attestation) with `gh` as a separate provenance check. [SEP-58](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0058.md) describes reproducibility metadata. CODEPIN makes no compliance claim.

**Current V2 deployment.** [The attestation gate](scripts/verify-swap-build.py) binds the CI archive and signed Wasm to the source, repository and actual workflow. [The Testnet deployer](sdk/validation/attested.ts) checks the passphrase and direct executable, reuses installed bytes and records the creation separately. See [verification](docs/fleet.md#verify-swapguard-provenance) and [fresh checks](docs/review/attested.json).

**Historical V2 provenance.** The [experiment manifest](deployments/testnet-experiment.json) records two matching local builds. [CI run 52340834025](https://github.com/karagozemin/CODEPIN/actions/runs/52340834025) subsequently built matching bytes with an [attestation](https://github.com/karagozemin/CODEPIN/attestations/87956573). This does not change which artifact was deployed. V1 deployment verification does not cover SwapGuard.

### Reading historical evidence

Use `make verify-v2` for [archived V2 receipts](docs/review/v2.json) and `make verify-v2-live` to compare with Horizon, RPC and current executables while available. [Invoice 201 and 202 records](docs/review/invoice-relay.md) belong to the external relay and are outside both CODEPIN verifiers.

[`make verify-onchain`](sdk/scripts/verify-onchain.ts) checks a [fixed historical set](docs/verification.md#what-verify-onchaints-checks). Horizon supplies transaction outcomes, envelope comparison and token movements. RPC supplies contract data and recent diagnostics. The verifier labels [archived XDR](docs/evidence/tx-xdr.json) used for older call traces and errors. It reads GitHub provenance statements without verifying bundle signatures.

The [V1 browser records](docs/test-log.md#testnet-and-diagnostic-sources), [ten additional transactions](docs/test-log.md#fresh-testnet-transactions) and [invoice run](docs/test-log.md#invoice-relay-verification) have separate coverage. RPC retention, ledger entry archival and Testnet resets are different failure modes. An archived trace records an earlier observation. It cannot confirm the present deployment or replace a missing live balance check.

## 9. Web app

The [hosted application](https://codepin-app.vercel.app/) is static. It builds and signs in the browser, using the [Kit wallet adapter](app/src/lib/wallet.ts), [session code](app/src/lib/sessions.ts) and a locally generated fee payer. There is no CODEPIN signing server. Keep the same WebAuthn relying party across sessions.

The V1 [proposal builder](app/src/lib/proposals.ts) records the simulated account tree, verifies its root against the proposed call and shows transfers for review. The browser sets the passkey entry’s expiry 17,280 ledgers ahead. Discarding a proposal or changing a local pin cannot revoke an entry already shared. The [contract lookup](app/src/lib/contracts.ts) displays direct Wasm only. Use V2 discovery to resolve shared references.

The [live V2 screen](app/src/screens/LiveSwap.tsx) shares [route construction](sdk/validation/route.ts) with the CLI. It verifies the network and configured guard, creates a router, pool and two assets, then uses Kit to sign. The browser holds the prepared transaction in memory. The demonstration deliberately submits it after the upgrade. Replacement requires an attributed #4204 failure, unchanged balances and new consent. Leaving the page loses the trial state. Save transaction hashes for reconciliation.

The live V2 relayer has a separate in-memory key. The browser’s stored fee key covers wallet operations. Recording simulation discovers candidates, while enforcing simulation checks the signed entry. The client can repeat discovery across ledger changes and back off on preflight queue errors. The [network helper](sdk/src/net.ts) sets an inclusion bid of 1,000,000 stroops before resource fees. Read the actual charge from the ledger. It never retries a submission automatically.

The [compatibility runner](sdk/validation/wallets.ts) separately exercises a 2-of-3 account and a delegated key with expiring rules for SwapGuard, router and input token. Recipient and spending policies apply to the token. This path does not install Session Pin or require V2 for every action. The single-key decoder cannot verify threshold or Kit signatures. See [wallet evidence](docs/review/testnet.md#what-to-verify).

| Data | Where it goes |
|---|---|
| Passkey | The authenticator manages the private key. The public key and signed assertions participate in account setup and authorization. |
| Fee and optional session secrets | [Browser local storage](app/src/lib/store.ts). Scripts running in that origin can access them. Use disposable Testnet keys. Removing local data does not revoke on-chain rules. |
| Proposals, approvals, hashes and progress | Stored locally. The relevant arguments, approvals and signed transactions go to Testnet RPC when simulated or submitted. |
| Fee address and contract hashes | Friendbot receives the funding address. The [provenance lookup](app/src/lib/contracts.ts) sends Wasm hashes to GitHub. The user decides whether to approve the proposed code. |

The [production content security policy](app/vite.config.ts) allows connections to the app origin, Testnet RPC, Horizon, Friendbot and the GitHub API. [D2.42](docs/test-log.md#d242-new-app-address-readme-restructure-and-architecturemd-testnet) links to the [observed requests](docs/evidence/app/run-codepin-app.json) for the hosted run. [Automated Chrome tests](e2e/app.e2e.ts) use a virtual authenticator. [D2.41](docs/test-log.md#d241-walkthrough-by-hand-with-touch-id-on-the-hosted-app-testnet) records a separate manual Touch ID run in Chrome on macOS. [Screenshots](docs/evidence/app) illustrate earlier runs. These checks establish no broader browser or device coverage.

## 10. Alternatives and related work

The [decision record](docs/ab-decision.md) uses design letters. B became Route Guard and D became Session Pin, conditional on tooling to install and inspect the configuration. A custom account with `execute_pinned` (A) would require a different account implementation and was never built or measured. A callee-side policy (C) failed the [R2 self-update experiment](#2-why-the-check-runs-on-the-caller-side).

Another option from the [design discussions](docs/design-input.md) was to collect approvals on chain, check the executable and invoke with contract authority. Each approval would be a transaction and the collector would hold the authority. That alternative was not implemented.

### Comparing Stellar implementations

The [extended comparison](docs/related-work.md) covers executable and setting guards, embedded libraries, upgrade monitors, agent policies and three additional public leads. The tables below distinguish both CODEPIN versions.

[Discussion #1595](https://github.com/orgs/stellar/discussions/1595) raised the wallet use case in 2024. CAP-68 already describes executable-dependent account policies and dependency checks. The distinction here is the placement of the check and who can authorize a change.

The following comparison is a source review of the linked revisions. **Unknown** means not established from reviewed materials. The [public authorization comparison](docs/test-log.md#stellar-authorization-comparison) covers selected transactions separately.

| Implementation | Who sets the commitment and where | When and what is checked |
|---|---|---|
| [CODEPIN SwapGuard](contracts/codepin-swap/src/lib.rs) | Signer selects 4–8 pins, swap terms and two balance limits. | Around a fixed router call, with net checks at the owner and receiver. |
| [CODEPIN Route Guard](contracts/codepin-guard/src/lib.rs) | Signer includes the direct target, executable, function and arguments in the guard root. | One direct target after authorization, immediately before invocation. |
| [CODEPIN Session Pin](contracts/codepin-pin/src/lib.rs) | Owner configures target, hashes and functions per account rule. The key signs `execute`. | One direct target during self-authorization. Later policies can intervene. |
| [Linchpin](https://github.com/promise-paula/linchpin/blob/11722d7a25449fa76f7e4e1eef3d2dcd007f939e/contracts/guard/src/lib.rs#L31-L57) | Caller authorizes a guard call including one reviewed hash and call parameters. | Compares the direct target's Wasm before invocation. |
| [Void If Altered](https://github.com/Driedsandwich/void-if-altered/blob/9c949ee4f1630cf527c531d49b3b677b4119832c/contracts/guard/src/lib.rs#L48-L79) | Signer commits to the call, a list of pins and token balance limits. | Checks listed code before and after invocation and compares balance deltas with signed limits. Includes listed dependencies and limit tokens. |
| [Ancla account](https://github.com/Psybre/Ancla/blob/c2f991bc5bedf5aaa937e7c4b6a8c6cd7c2295a3/contracts/ancla-account/src/lib.rs#L264-L366) and [policy](https://github.com/Psybre/Ancla/blob/c2f991bc5bedf5aaa937e7c4b6a8c6cd7c2295a3/contracts/code-pin-policy/src/lib.rs#L53-L116) | Account administration sets pins across rules or per target rule. The user authorizes calls subject to these settings. | Checks configured hashes and revocations during authorization. Includes specific receiver checks for escrow releases. |
| [Fuenzer Lock](https://github.com/Yogs4R/fuenzer-lock/blob/43434f1601c23de526d562dc07f08ceff1c3b971/crates/fuenzer-lock/src/lib.rs#L100-L218) | An admin authorizes dependency hashes stored by the integrating contract. An optional next hash can be staged. | The caller contract invokes `check` or `check_all` at chosen points for named dependencies. A matching staged hash can be promoted. |

| Integration | Account and session path | Evidence at the reviewed revision |
|---|---|---|
| CODEPIN | Existing OZ account with a V1 or V2 guarded tree, or a V1 session rule with token policies. | [Kit](examples/smart-account-kit) · [Testnet and local controls](docs/verification.md) |
| Linchpin | Route through a separate guard. Existing OZ integration and session support unknown. | [Vault demo, guard and upgrade threshold estimates](https://github.com/promise-paula/linchpin/blob/11722d7a25449fa76f7e4e1eef3d2dcd007f939e/README.md#how-it-works) |
| Void If Altered | Client simulates and seals a request for a guard. Existing OZ and standing session integration unknown. | [Request construction and treasury demo](https://github.com/Driedsandwich/void-if-altered/blob/9c949ee4f1630cf527c531d49b3b677b4119832c/README.md#how-it-works) |
| Ancla | OZ-based account for account-wide checks, plus a distinct rule policy. Equivalent session-key workflow unknown. | [Testnet scenarios including a rule bypass and escrow](https://github.com/Psybre/Ancla/blob/c2f991bc5bedf5aaa937e7c4b6a8c6cd7c2295a3/README.md#what-it-does) |
| Fuenzer Lock | Integrate a Rust library into the calling contract. Wallet and session integration unknown. | [Vault and shared-executable Testnet records](https://github.com/Yogs4R/fuenzer-lock/blob/43434f1601c23de526d562dc07f08ceff1c3b971/README.md#proof-on-testnet) |

For a router that uses other contracts, Void If Altered covers a broader explicit set and enforces balance changes itself. Fuenzer Lock lets a contract developer choose several dependency checks. V1 relies on the router for minimum output. V2 enforces its own net floor on a specific swap interface. The [replacement review](sdk/src/swap.ts) keeps the intended recipient and limits fixed.

### Protocol-level routes

These questions remain open. Reading an executable during a direct target's `require_auth` has the frame problem shown by R2. Checking code as of transaction start would concern that transaction alone. [Draft CAP-90](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0090.md) raises a further question about carrying a hash in a custom signature payload for the account's own `execute`. None of these protocol approaches was tested here.

[Kit #51](https://github.com/stellar/smart-account-kit/issues/51) and [OpenZeppelin #1028](https://github.com/OpenZeppelin/stellar-contracts/issues/1028) ask about session signing and policy placement. [Clear-signing descriptors](https://github.com/orgs/stellar/discussions/2026) are a separate design direction. Mainnet use would require further review and an audit.
