/**
 * Saves the raw envelope (Horizon) and diagnostic events (RPC, kept only about
 * 7 days) of the key transactions, so verify-onchain.ts and the tests can still
 * decode them later. Usage (from sdk/): npx tsx scripts/save-tx-xdr.ts > ../docs/evidence/tx-xdr.json
 */
import { rpc } from "@stellar/stellar-sdk";
import { SAME_AUTH, TXS } from "./verify-onchain.js";

const server = new rpc.Server("https://soroban-testnet.stellar.org");
const out: Record<string, unknown> = {};
for (const hash of new Set([SAME_AUTH.failed, ...TXS.map((t) => t.hash)])) {
  const h = (await (await fetch(`https://horizon-testnet.stellar.org/transactions/${hash}`)).json()) as any;
  const t = (await server.getTransaction(hash)) as any;
  if (t.status === "NOT_FOUND") throw new Error(`${hash}: outside RPC retention`);
  out[hash] = {
    successful: h.successful, ledger: h.ledger, closed_at: h.created_at, fee_charged: h.fee_charged,
    envelope_xdr: h.envelope_xdr,
    diagnostic_events_xdr: (t.diagnosticEventsXdr ?? []).map((e: any) => e.toXDR("base64")),
  };
}
console.log(JSON.stringify({ saved_at: new Date().toISOString(), network: "testnet", txs: out }, null, 1));
