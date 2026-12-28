import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scValToNative, xdr } from "@stellar/stellar-sdk";
import { replayEvidence } from "../scripts/review-evidence.js";
import { relayDecision } from "../src/decision.js";
const load = (path: string) => JSON.parse(readFileSync(new URL("../../docs/" + path, import.meta.url), "utf8"));

test("archive hashes, signed calls, session diagnostics and invoice payee match the replay", () => {
  assert.deepEqual(replayEvidence(), load("review/records.json"));
});
test("relay decisions require the right emitter and distinguish pending from failed", () => {
  const r = replayEvidence().invoice;
  const d = load("review/invoice.json")[r.previous.hash].diagnostic_events_xdr;
  const guard = r.mismatch.emitter!;
  assert.equal(relayDecision("simulation", d, guard).action, "review");
  assert.equal(relayDecision("failed", d, r.previous.target).reason, "unclassified");
  assert.equal(relayDecision("unknown", d, guard).action, "reconcile");
  assert.equal(relayDecision("failed", ["bad", ...d], guard).action, "investigate");
  const kit = load("evidence/testnet-2026-12-28-xdr.json").txs;
  const events = kit[replayEvidence().session.transactions[2].hash].diagnostic_events_xdr;
  const auth = events.filter((raw: string) =>
    String(scValToNative(xdr.DiagnosticEvent.fromXDR(raw, "base64").event.body.v0.data)).includes(
      "failed account authentication",
    ),
  );
  assert.equal(relayDecision("failed", auth, guard).action, "inspect-auth");
});

test("V2 decision codes require the V2 emitter (synthetic diagnostic control)", () => {
  const r = replayEvidence().invoice;
  const events: string[] = load("review/invoice.json")[r.previous.hash].diagnostic_events_xdr;
  const first = events
    .map((s) => xdr.DiagnosticEvent.fromXDR(s, "base64"))
    .find((e) => scValToNative(e.event.body.v0.topics[0]) === "error")!;
  const id = r.mismatch.emitter!;
  for (const code of [4204, 4205, 4206, 4207]) {
    first.event.body.v0.topics[1] = xdr.ScVal.scvError(xdr.ScError.sceContract(code));
    const raw = [first.toXDR("base64")];
    assert.equal(relayDecision("failed", raw, id).reason, "unclassified");
    assert.equal(
      relayDecision("failed", raw, r.previous.target, undefined, id).reason,
      code < 4206 ? "version" : "terms",
    );
  }
});
