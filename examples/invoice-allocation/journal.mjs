import { readFileSync } from "node:fs";
import { order, verifyFunding } from "../../sdk/review/allocation.ts";

const sql = (name) => readFileSync(new URL(name + ".sql", import.meta.url), "utf8");
export const schema = sql("schema");
export const claim = sql("claim");
export const register = "INSERT INTO plans (network,tx,invoice,terms) VALUES ($1,$2,$3,$4)";
export const credited = "SELECT tx FROM credits WHERE network=$1 AND tx=$2 AND invoice=$3 AND terms=$4";

// One funding credit per treasury/invoice identity. A different beneficiary
// or amount must conflict with the binding, not create a new invoice key.
export function fields(o) {
  return [
    o.network,
    o.funding,
    JSON.stringify([o.treasury, o.contract, o.invoice]),
    JSON.stringify([o.token, o.credit, o.vendor, o.payment, o.guard, o.approval]),
  ];
}
const bind = (o) => Object.fromEntries(fields(o).map((v, i) => ["$" + (i + 1), v]));

// Trusted setup only. Workers cannot create plans via the allocation path.
export function prepare(db) {
  db.exec(schema);
  db.prepare(register).run(bind(order));
}
export function allocate(db, request, receipt) {
  if (!receipt || !["SUCCESS", "FAILED"].includes(receipt.status)) return "lookup-receipt";
  try {
    verifyFunding(request, receipt);
  } catch {
    return "hold";
  }
  const values = bind(request);
  if (db.prepare(claim).get(values)) return "allocated";
  return db.prepare(credited).get(values) ? "already-allocated" : "hold";
}
