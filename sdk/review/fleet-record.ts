import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type archive from "../../docs/review/fleet.json";
import { verifyFleet } from "../validation/fleet.js";
import { fleetView } from "./fleet-view.js";

const path = new URL("../../docs/review/fleet.json", import.meta.url);
const revision = "6c015278f2229d8abbf9ca6ad112bcfdff7d7e31";
const sha256 = "dcba4663ab3b15d61bd4fcc1eb945e0ef66cefbeb599f0d7e7101a258324480f";
const explorer = (hash: string) => "https://stellar.expert/explorer/testnet/tx/" + hash;

// Bind the projection to the exact public file as well as checking the signed evidence.
export function fleetRecord(file = path) {
  try {
    const bytes = readFileSync(file);
    if (createHash("sha256").update(bytes).digest("hex") !== sha256) return null;
    const f: typeof archive = JSON.parse(bytes.toString("utf8"));
    const checked = verifyFleet(f);
    const view = fleetView(f);
    if (!view) return null;
    const { stale, fresh, update, terms, wasm } = f;
    const wallet = (s: typeof stale.before) => ({ IN: s.input, OUT: s.output });
    const approval = (a: typeof stale.approval) => ({
      poolHash: a.pins.find((p) => p.address === terms.pool)!.code,
      nonce: a.nonce,
      expiry: a.expiry,
    });
    return {
      version: 1,
      source: "Recorded Stellar Testnet trial, not a live query",
      reference: "https://github.com/karagozemin/CODEPIN/blob/" + revision + "/docs/review/fleet.json",
      sha256,
      replay: "https://codepin-app.vercel.app/#/fleet",
      units: "IN and OUT token base units. Network fees in stroops are separate.",
      explanation: [
        "Five known pools kept their addresses when one CAP-85 tag changed from H1 to H2.",
        "Only pool 1, the router and two assets were pinned. Pools 2–5 were observed only.",
        "The held H1 approval passed simulation before publication.",
        view.comparison + ". A fixed quote cannot grant permission or prove a balance change.",
        view.refusal + " on chain. " + view.reason + " No swap tokens moved. The network fee was paid.",
        "A separate approval used the direct H1 control pool.",
        view.renewal + " " + view.limits + ". Signing again does not revoke an earlier approval.",
      ].join(" "),
      record: {
        ...checked,
        consent: f.consent,
        pins: stale.approval.pins,
        held: { ...approval(stale.approval), simulated: stale.simulated, observedQuote: stale.before.quote },
        fresh: approval(fresh.approval),
        update: {
          ledger: update.ledger,
          H1: wasm.pool,
          H2: wasm.replacement,
          explorer: explorer(update.hash),
        },
        receipts: checked.receipts.map((receipt, i) => {
          const row = view.rows[i];
          return {
            ...receipt,
            explorer: explorer(receipt.hash),
            feeStroops: row.receipt.feeStroops,
            pool: row.approval.pool,
            before: wallet(row.before),
            after: wallet(row.after),
          };
        }),
      },
    };
  } catch {
    return null;
  }
}

export function fleetResult(file = path) {
  const record = fleetRecord(file);
  return record
    ? { content: [{ type: "text" as const, text: JSON.stringify(record) }] }
    : {
        isError: true,
        content: [{ type: "text" as const, text: "Fleet evidence unavailable or unverified." }],
      };
}
