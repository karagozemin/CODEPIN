// Historical pool-level comparison. No outcome grants authority to submit.
import { hash } from "@stellar/stellar-sdk";
import { createInvoiceAdapter } from "../src/invoice.js";
import { swapV2, type SwapTerms, type VersionPin } from "../src/swap.js";
import { fleetView } from "./fleet-view.js";
import type archive from "../../docs/review/fleet.json";

type Fleet = typeof archive;
type Order = SwapTerms & { network: string; expiry: number; nonce?: string; pins: VersionPin[] };
type Receipt = Fleet["stale" | "fresh"]["receipt"];
type Submission = { hash: string; receipt?: Receipt };
type Decision = "hold" | "lookup-receipt" | "owner-review" | "pins-match" | "settled";
const adapter = createInvoiceAdapter("attested");
const digest = "3ea8d3fd49a295370ca10d123d715503533cc884f3654b3e8fa004d6a19b3015";

// verifyFleet in verify-demo checks the complete archive. Bind the browser to
// that same data without bundling filesystem, RPC or Node assertion modules.
export function treasury(input: Fleet) {
  try {
    // Join each snapshot by contract ID. Reject duplicates, omissions and extras
    // before normalizing the presentation order for the archive check.
    const f = structuredClone(input);
    const ids = [...f.members.map((m) => m.id), f.direct];
    for (const state of [f.before, f.after]) {
      const pools = new Map(state.pools.map((p) => [p.id, p]));
      if (pools.size !== ids.length || pools.size !== state.pools.length || ids.some((id) => !pools.has(id)))
        return null;
      state.pools = ids.map((id) => pools.get(id)!);
    }
    if (Buffer.from(hash(Buffer.from(JSON.stringify(f)))).toString("hex") !== digest) return null;
    const view = fleetView(f);
    if (!view) return null;
    const { before, terms, direct, stale } = f;
    const verifiedRows = view.rows;
    const orders: Order[] = ids.map((pool) => ({
      ...terms,
      pool,
      network: f.profile.network,
      expiry: stale.approval.expiry,
      pins: stale.approval.pins.map((p) =>
        p.address === terms.pool
          ? { address: pool, code: before.pools.find((b) => b.id === pool)!.hash }
          : { ...p },
      ),
    }));

    function decide(
      order: Order,
      snapshot: "before" | "after",
      ledger: number,
      submitted?: Submission,
    ): Decision {
      try {
        // A missing outcome has priority even if a pending order would have expired.
        if (submitted && (!submitted.receipt || !["SUCCESS", "FAILED"].includes(submitted.receipt.status)))
          return adapter.explainAction("unknown").kind === "lookup-receipt" ? "lookup-receipt" : "hold";
        if (
          order.network !== adapter.deployment.network ||
          order.guard !== adapter.deployment.guard ||
          order.pins.length !== 4 ||
          !Number.isSafeInteger(order.expiry)
        )
          return "hold";
        const call = swapV2(order, order.pins).invocation.toXDR("base64");
        if (submitted) {
          const row = verifiedRows.find((r) => r.receipt.hash === submitted.hash);
          const r = submitted.receipt;
          if (
            !row ||
            !r ||
            JSON.stringify(r) !== JSON.stringify(row.receipt) ||
            order.nonce !== row.approval.nonce ||
            order.expiry !== row.approval.expiry ||
            r.ledger > order.expiry ||
            call !== swapV2(row.approval, row.approval.pins).invocation.toXDR("base64")
          )
            return "hold";
          if (r.status === "SUCCESS") return "settled";
          const d = adapter.explainAction("failed", r.diagnostics);
          return d.kind === "owner-review" && d.code === 4204 && d.emitter === order.guard
            ? "owner-review"
            : "hold";
        }
        const state = f[snapshot];
        if (!Number.isSafeInteger(ledger) || ledger < state.through || ledger > order.expiry) return "hold";
        const pool = state.pools.find((p) => p.id === order.pool);
        if (
          !pool ||
          order.router !== terms.router ||
          order.input !== terms.input ||
          order.output !== terms.output ||
          order.owner !== terms.owner ||
          order.receiver !== terms.receiver ||
          order.amount !== terms.amount ||
          order.maxDebit !== terms.maxDebit ||
          order.minCredit !== terms.minCredit
        )
          return "hold";
        // The two SAC identities are fixed by the verified archive. Only resolved
        // pool and router versions are compared. A price is never a permission.
        const expected = new Map([
          [order.input, "sac"],
          [order.output, "sac"],
          [order.router, state.router.hash],
          [order.pool, pool.hash],
        ]);
        return order.pins.some((p) => p.code !== expected.get(p.address)) ? "owner-review" : "pins-match";
      } catch {
        return "hold";
      }
    }
    function rows(updated: boolean) {
      const key = updated ? "after" : "before";
      return orders.map((order) => {
        const code = order.pins.find((p) => p.address === order.pool)!.code;
        const current = f[key].pools.find((p) => p.id === order.pool)!.hash;
        return {
          pool: order.pool,
          control: order.pool === direct,
          changed: code !== current,
          decision: decide(order, key, f[key].through),
        };
      });
    }
    return { orders, rows, decide };
  } catch {
    return null;
  }
}
