/** Prints the error-related diagnostic events of recorded testnet results. */
import { readFileSync } from "node:fs";
import { xdr, scValToNative } from "@stellar/stellar-sdk";
const f = (o: any, k: string) => (typeof o?.[k] === "function" ? o[k]() : o?.[k]);
const d = JSON.parse(readFileSync(process.argv[2], "utf8"));
const paths: [string, any][] = [
  ["R1.a_prepared_before_upgrade", d.R1?.a_prepared_before_upgrade],
  ["R4B.prepared_before_upgrade_submitted_after", d.R4B?.prepared_before_upgrade_submitted_after],
  ["R5B.prepared_before_upgrade_submitted_after", d.R5B?.prepared_before_upgrade_submitted_after],
];
const show = (v: xdr.ScVal) => { try { return JSON.stringify(scValToNative(v), (_k, x) => typeof x === "bigint" ? x.toString() : x); } catch { return v.switch().name; } };
for (const [name, r] of paths) {
  if (!r) continue;
  console.log(`== ${name} ${r.hash} ${r.status}`);
  for (const b64 of r.diagnostics as string[]) {
    const ev = xdr.DiagnosticEvent.fromXDR(b64, "base64");
    const e = f(ev, "event");
    const body = f(f(e, "body"), "v0");
    const topics = (f(body, "topics") as xdr.ScVal[]).map(show);
    const text = `${topics.join(" ")} | ${show(f(body, "data"))}`;
    if (/error|Error|fail|trapped/.test(text)) console.log("  ", text.slice(0, 400));
  }
}
