# One funding credit, one invoice

A swap can credit the treasury without naming the vendor or invoice. The application needs its own record of who can claim that credit. This local example replays [INV-202](../../docs/review/invoice-relay.md#invoice-202) against a **hypothetical reservation**. The historical trial made no such pre-binding claim.

## Try it

From the repository root, run `make verify-demo` with Node 22.12+ and npm. This installs missing SDK dependencies and checks archived evidence offline after setup. Run `make app` and open [the optional Fleet step](http://localhost:5175/#/fleet/treasury). Try INV-203 first, then INV-202 twice. The browser illustrates the invoice check in memory. It never accesses a database or signs anything.

The database exercises are separate from the normal build. After SDK setup, use Node 24 from the repository root.

```sh
cd sdk
node --import tsx ../examples/invoice-allocation/sqlite.mjs
# Optional, with PostgreSQL 16 tools on PATH
node --import tsx ../examples/invoice-allocation/postgres.mjs
```

The SQLite exercise runs two child processes against a temporary database on one machine. The optional PostgreSQL exercise starts a disposable cluster on a private Unix socket using `initdb`, `pg_ctl` and two `psql` clients. It checks for a lock wait, disconnects the uncommitted writer, waits for the retry, then restarts the server. Use a non-root account. Neither exercise connects to an existing database.

## Trust and ordering

1. The application commits [the plan](order.json) before consuming any funding result. In a new system, persist this association before submitting the prepared transaction. Only the trusted application may register plans. Receipt workers must never create or replace a binding on demand.
2. A missing or unresolved receipt calls for lookup. A mismatched record stays on hold. The [verifier](../../sdk/review/allocation.ts) checks the network, treasury, invoice contract and ID, vendor, amounts, token, guard, expected transaction hash and signed authorization digest. It checks the relayer signature, reconstructs the account authorization tree, verifies the OZ signature at the recorded ledger and matches the return value and contract events to the operation result digest. Funding requires the exact BILL transfer from pool to treasury.
3. A single [conditional insert](claim.sql) selects the registered terms. [Unique constraints](schema.sql) cover both the funding hash and the treasury, contract and invoice ID within the network. The foreign key requires the full plan. A retry only counts as a duplicate if the existing allocation matches every field. A competing invoice cannot claim the credit by arriving first.
4. Payment needs a separate V1 authorization and successful transfer to the vendor. The historical payment check validates its own tree, event and recorded invoice key and version. Funding does not mark the invoice paid. Reconcile a missing payment before retrying.

## Inputs and limits

- [External JSON](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/docs/inv-202.json) at commit `ea810a16df6d76d1104d4e66560b48391013c804`, SHA-256 `8596a93c7e30a35247571dab852ade3ac034d45860b0993232530754b370e2ea`. The [assessment](https://github.com/erdem-kocan/stellar-invoice-relay/blob/ea810a16df6d76d1104d4e66560b48391013c804/README.md#integration-assessment-after-inv-202) describes an AI-operated Testnet trial. It identifies the allocation and recovery questions. It does not evaluate this new example.
- [Funding](fund.json) and [payment](pay.json) are pinned public Stellar Testnet RPC projections. For each `getTransaction` result keep `txHash`, `ledger`, `status`, `envelopeXdr` and `resultXdr`. Encode `effects` as the base64 XDR of `InvokeHostFunctionSuccessPreImage` from the v4 Soroban return value and sole operation's ordered events. Byte digests live in the verifier. The transaction result hash binds the effects. Offline checks rely on the recorded inclusion data and account profile. They do not establish consensus independently.
- The example assumes trusted setup, a single database and one full allocation per invoice. It does not implement partial funding, cross-host recovery, failover, distributed payment locks or a live relay. One database credit cannot guarantee one on-chain payment. All amounts are token base units.

[Recorded checks](../../docs/test-log.md#treasury-queue-and-invoice-allocation)
