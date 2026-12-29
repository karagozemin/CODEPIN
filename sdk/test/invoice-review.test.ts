import { test } from "node:test";
import assert from "node:assert/strict";
import { Networks, scValToNative, xdr } from "@stellar/stellar-sdk";
import attested from "../../deployments/testnet-v2-attested.json" with { type: "json" };
import experimental from "../../deployments/testnet-experiment.json" with { type: "json" };
import fleet from "../../docs/review/fleet.json" with { type: "json" };
import { createInvoiceAdapter, relayDecision } from "../src/index.js";
import { archive } from "../validation/archive.js";

const { before, post, over, short } = archive("swaps").rows;
const receipts = [before, post, over, short].map(row => row.receipt);
const app = createInvoiceAdapter("attested");
const guard = attested.guard;
const stale = fleet.stale.receipt.diagnostics;
const decode = (raw: string) => xdr.DiagnosticEvent.fromXDR(raw, "base64");
const isError = (raw: string) => scValToNative(decode(raw).event.body.v0.topics[0]) === "error";
const known = stale.find(isError)!;

// Derive additional cases in memory. Fleet itself recorded only 4204.
function withCode(code: number) {
  const event = decode(known);
  event.event.body.v0.topics[1] = xdr.ScVal.scvError(xdr.ScError.sceContract(code));
  return event.toXDR("base64");
}

test("both frozen invoice descriptors match the Testnet manifests, including separate addresses", () => {
  assert.notEqual(attested.guard, experimental.guard);
  for (const [name, manifest] of [["attested", attested], ["experimental", experimental]] as const) {
    const { deployment } = createInvoiceAdapter(name);
    assert.ok(Object.isFrozen(deployment));
    assert.equal(manifest.network, Networks.TESTNET);
    assert.deepEqual(deployment, { name, network: manifest.network, guard: manifest.guard, guardHash: manifest.wasm.guard });
  }
  assert.throws(() => createInvoiceAdapter(undefined as never));
});

for (const [index, receipt] of receipts.entries()) {
  const code = 4204 + index;
  test(`invoice ${code} requires the configured guard at both stages, preserving legacy decisions`, () => {
    assert.equal(receipt.status, "FAILED");
    assert.equal(fleet.stale.receipt.status, "FAILED");
    for (const [emitter, events] of [
      [experimental.guard, receipt.diagnostics],
      [guard, code === 4204 ? stale : [withCode(code)]],
    ] as const) {
      for (const name of ["attested", "experimental"] as const) {
        const adapter = createInvoiceAdapter(name);
        const expectedGuard = adapter.deployment.guard;
        const match = emitter === expectedGuard;
        const reason = code < 4206 ? "version" : "terms";
        for (const stage of ["simulation", "failed"] as const) {
          const legacy = adapter.nextAction(stage, events);
          assert.deepEqual(legacy, match ? { kind: "owner-review", code } : { kind: "hold" });
          assert.deepEqual(adapter.explainAction(stage, events), {
            kind: legacy.kind, stage, expectedGuard, emitter, code, reason: match ? reason : "unexpected-emitter",
          });
          assert.deepEqual(relayDecision(stage, events, "", undefined, expectedGuard), {
            stage, emitter, code, reason: match ? reason : "unclassified", action: match ? "review" : "investigate",
          });
        }
      }
    }
  });
}

test("missing, malformed and non-error diagnostics have distinct holds without invented evidence", () => {
  const clean = stale.filter(raw => !isError(raw));
  assert.ok(clean.length);
  for (const [events, reason] of [
    [undefined, "missing-diagnostics"], [[], "missing-diagnostics"],
    [["invalid", known], "malformed-diagnostic"], [clean, "no-error-event"],
  ] as const) {
    assert.deepEqual(app.explainAction("failed", events), { kind: "hold", stage: "failed", reason, expectedGuard: guard });
    assert.deepEqual(app.nextAction("failed", [...(events ?? [])]), { kind: "hold" });
  }
});

test("an absent emitter, unknown code or unexpected first emitter cannot be displaced by a later match", () => {
  const missing = decode(known).toXdrObject();
  missing.event.contractId = null;
  const absent = xdr.DiagnosticEvent.fromXdrObject(missing).toXDR("base64");
  for (const [first, fields] of [
    [absent, { reason: "missing-emitter", code: 4204 }],
    [withCode(4999), { reason: "unknown-code", emitter: guard, code: 4999 }],
    [before.receipt.diagnostics.find(isError), { reason: "unexpected-emitter", emitter: experimental.guard, code: 4204 }],
  ] as const) {
    const events = [first, known];
    assert.deepEqual(app.nextAction("simulation", events), { kind: "hold" });
    assert.deepEqual(app.explainAction("simulation", events), {
      stage: "simulation", kind: "hold", expectedGuard: guard, ...fields,
    });
  }
  assert.deepEqual(relayDecision("failed", [absent], "", undefined, guard),
    { stage: "failed", action: "investigate", reason: "unclassified" });
});

test("uncertain submission always requires lookup without interpreting evidence", () => {
  for (const events of [[], ["bad"], stale, before.receipt.diagnostics]) {
    assert.deepEqual(app.nextAction("unknown", events), { kind: "lookup-receipt" });
    assert.deepEqual(app.explainAction("unknown", events),
      { kind: "lookup-receipt", reason: "pending", stage: "unknown", expectedGuard: guard });
  }
});

test("system errors retain the original account and footprint decisions", () => {
  for (const [message, reason, action, kind] of [
    ["failed account authentication", "authorization", "inspect-auth", "check-account"],
    ["outside of the footprint", "footprint", "resimulate", "check-footprint"],
    ["other failure", "unclassified", "investigate", "hold"],
  ] as const) {
    const ev = decode(known).toXdrObject();
    const body = ev.event.body.v0;
    body.topics[1] = xdr.ScVal.scvError(xdr.ScError.sceAuth(xdr.ScErrorCode.scecInvalidAction)).toXdrObject();
    body.data = xdr.ScVal.scvString(message).toXdrObject();
    const events = [xdr.DiagnosticEvent.fromXdrObject(ev).toXDR("base64"), known];
    assert.deepEqual(relayDecision("failed", events, ""), { stage: "failed", action, reason });
    assert.deepEqual(app.nextAction("failed", events), { kind });
    assert.deepEqual(app.explainAction("failed", events),
      { stage: "failed", expectedGuard: guard, kind, reason, emitter: guard, code: 6 });
  }
});
