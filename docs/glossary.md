# Glossary

| Term | Meaning in CODEPIN |
|---|---|
| Authorization entry | A signed Soroban invocation tree with credentials, nonce and inclusive expiration ledger. A fee payer can attach it to a separately signed transaction. |
| Footprint | Ledger keys the transaction declares for reading or writing. A simulation can suggest dependencies without proving every possible call. |
| Wasm hash | SHA-256 digest of compiled WebAssembly. A matching hash identifies bytes. It says nothing about contract state or safety. |
| Executable pin | An address paired with an expected executable. CAP-68 exposes the host lookup. For CAP-85 shared code the host returns the resolved hash. |
| ExternalRef | Instance reference to a publisher contract and tag. The current tag value identifies the Wasm. [Fleet example](fleet.md). |
| Route Guard | V1 contract that checks the signed direct target immediately before invoking it. |
| Session Pin | V1 policy that checks a configured target, function and allowed Wasm hash during authorization of the account’s own `execute`. |
| Session key | Delegated signer with reusable permissions. Separate token rules can restrict recipients and spending. Review all rules when revoking it. |
| SwapGuard | V2 contract that checks 4–8 selected executables around a fixed swap and enforces two signed net limits. |
| SAC | Stellar Asset Contract. V2 requires distinct built-in input and output assets. |
| Net debit and net credit | Decrease in the owner’s input balance and increase in the receiver’s output balance across the guarded swap. Amounts use integer token base units. Network fees are separate. |
| Replacement | A new approval after review. An earlier unused entry may still work through its expiry ledger if approved code returns. |
| Enforcing simulation | RPC checks the signed operation against observed state without submitting a transaction. An included failure can cost fees. |
| MCP | Model Context Protocol. CODEPIN’s [read-only tools](review/README.md#local-mcp-client) inspect public samples and recorded observations. |
| Attestation | Signed build provenance linking bytes to a workflow and revision. [V1 and V2 deployment histories](../ARCHITECTURE.md#8-build-provenance) differ. |

- **Test codes and section numbers**: R1, G4, C1 and D1 to D8 are names of tests. `D2` alone is a test: a session key can't call a pinned target directly. `D2.31`, with a dot, is section 31 of "Day 2" in the [test log](test-log.md) and has nothing to do with the test D2. `D4a`, `D4b` and `D7b` are variants of the tests D4 and D7.
