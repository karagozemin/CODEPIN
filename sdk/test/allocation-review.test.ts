import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Networks, xdr } from "@stellar/stellar-sdk";
import { archive, order, verifyFunding, verifyPayment } from "../review/allocation.js";

test("reject changed bytes in any pinned source", () => {
  const dir = mkdtempSync(join(tmpdir(), "inv-archive-"));
  try {
    for (const file of ["fund", "pay", "inv-202"] as const) {
      writeFileSync(join(dir, file + ".json"), "{}");
      assert.throws(() => archive(file, pathToFileURL(dir + "/")), /Unexpected archive/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("funding and payment have distinct authorized trees and transfer events", () => {
  const funding = archive("fund"),
    payment = archive("pay");
  assert.equal(verifyFunding(order, funding), order.funding);
  assert.equal(verifyPayment(order, payment), archive("inv-202").receipt.transaction);
  assert.throws(() => verifyFunding(order, payment));
  assert.throws(() => verifyPayment(order, funding));
  assert.throws(() => verifyFunding(order, { ...funding, status: "FAILED" }));
  for (const field of ["txHash", "ledger", "resultXdr", "envelopeXdr", "effects"] as const)
    assert.throws(() => verifyFunding(order, { ...funding, [field]: payment[field] }));
  for (const record of [funding, payment]) {
    const effects = xdr.InvokeHostFunctionSuccessPreImage.fromXDR(record.effects, "base64");
    effects.events.pop();
    const altered = { ...record, effects: effects.toXDR("base64") };
    assert.throws(() => (record === funding ? verifyFunding : verifyPayment)(order, altered));
  }
});
test("a valid receipt cannot supply a different business binding", () => {
  for (const patch of [
    { network: Networks.PUBLIC },
    { invoice: 203 },
    { vendor: order.treasury },
    { contract: order.token },
    { treasury: order.contract },
    { token: order.contract },
    { credit: "200" },
    { payment: "201" },
    { guard: order.treasury },
    { approval: order.funding },
    { funding: order.approval },
  ]) {
    assert.throws(() => verifyFunding({ ...order, ...patch }, archive("fund")));
  }
});
