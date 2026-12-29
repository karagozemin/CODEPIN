import assert from "node:assert/strict";
import { scValToNative } from "@stellar/stellar-sdk";
import type { Net } from "../src/net.js";

// Keep only instance, publisher tag and SAC balance changes. No credentials.
export async function changes(net: Net, hash: string) {
  const r = await net.server.getTransaction(hash);
  assert(r.status === "SUCCESS" || r.status === "FAILED", "Receipt unavailable " + hash);
  const meta = r.resultMetaXdr;
  assert("v4" in meta);
  if (r.status === "FAILED") assert.equal(meta.v4.operations.length, 0);
  const records = meta.v4.operations
    .flatMap((o) => o.changes)
    .filter((c) => {
      const entry = "state" in c ? c.state : "created" in c ? c.created : "updated" in c ? c.updated : null;
      if (entry?.data.type !== "contractData") return false;
      const k = entry.data.contractData.key;
      return (
        k.type === "scvLedgerKeyContractInstance" ||
        k.type === "scvExecutableTag" ||
        (k.type === "scvVec" && scValToNative(k)[0] === "Balance")
      );
    });
  return {
    ledger: r.ledger,
    value: r.status === "SUCCESS" ? (r.returnValue?.toXDR("base64") ?? null) : null,
    changes: records.map((c) => c.toXDR("base64")),
  };
}
