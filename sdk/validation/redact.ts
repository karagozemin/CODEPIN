// Publish the failed browser invocation, with no reusable WebAuthn signature.
// The live check reconstructs this projection from the original transaction.
import assert from "node:assert/strict";
import { scValToNative, xdr } from "@stellar/stellar-sdk";
import { describe, type capture } from "./record.js";

export function redactFailure(r: Awaited<ReturnType<typeof capture>>) {
  assert.equal(r.status, "FAILED");
  const env = xdr.TransactionEnvelope.fromXDR(r.envelope, "base64");
  assert("v1" in env);
  const op = env.v1.tx.operations[0].body;
  assert("invokeHostFunctionOp" in op);
  const auth = op.invokeHostFunctionOp.auth;
  assert.equal(auth.length, 1);
  const c = auth[0].credentials;
  assert("address" in c);
  Object.assign(c.address, { signature: xdr.ScVal.scvVoid() });
  Object.assign(env.v1, { signatures: [] });
  const envelope = env.toXDR("base64");
  const diagnostics = r.diagnostics.map((raw) => {
    const event = xdr.DiagnosticEvent.fromXDR(raw, "base64");
    const body = event.event.body.v0;
    if (scValToNative(body.topics[0]) === "fn_call") Object.assign(body, { data: xdr.ScVal.scvVoid() });
    return event.toXDR("base64");
  });
  const { hash: projectionHash, ...fields } = describe(envelope, diagnostics, r.result);
  return { ...r, ...fields, envelope, diagnostics, projectionHash };
}
