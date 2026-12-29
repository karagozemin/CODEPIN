import { StrKey, scValToNative, xdr } from "@stellar/stellar-sdk";

export type FailureStage = "simulation" | "failed" | "unknown";
export type RelayReason = "version" | "terms" | "authorization" | "footprint" | "unclassified" | "pending";
export interface RelayDecision {
  stage: FailureStage;
  reason: RelayReason;
  action: "review" | "inspect-auth" | "resimulate" | "investigate" | "reconcile";
  emitter?: string;
  code?: number;
}

export type InvoiceReason = RelayReason | "missing-diagnostics" | "malformed-diagnostic"
  | "no-error-event" | "unexpected-emitter" | "missing-emitter" | "unknown-code";

type Classification =
  | (RelayDecision & { action: Exclude<RelayDecision["action"], "investigate"> })
  | (Omit<RelayDecision, "reason"> & { action: "investigate"; reason: InvoiceReason });

// Only classify a known failure. Later errors can be propagated through other frames.
export function classifyRelay(
  stage: FailureStage,
  events: readonly string[] | undefined,
  guard: string,
  pin?: string,
  swapGuard?: string,
): Classification {
  if (stage === "unknown") return { stage, reason: "pending", action: "reconcile" };
  const hold = (reason: InvoiceReason): Classification => ({ stage, reason, action: "investigate" });
  if (!events?.length) return hold("missing-diagnostics");
  try {
    for (const raw of events) {
      const ev = xdr.DiagnosticEvent.fromXDR(raw, "base64").event;
      const { topics, data } = ev.body.v0;
      if (!topics.length || scValToNative(topics[0]) !== "error") continue;
      if (topics[1]?.type !== "scvError") return hold("malformed-diagnostic");
      const err = scValToNative(topics[1]);
      const code = Number(err.code);
      const emitter = ev.contractId ? StrKey.encodeContract(Buffer.from(String(ev.contractId), "hex")) : undefined;
      if (err.type === "contract") {
        if (!emitter) return { ...hold("missing-emitter"), code };
        if (emitter === swapGuard && [4204, 4205, 4206, 4207].includes(code))
          return { stage, reason: code < 4206 ? "version" : "terms", action: "review", emitter, code };
        return (emitter === guard && code === 1) || (emitter === pin && code === 4106)
          ? { stage, reason: "version", action: "review", emitter, code }
          : { ...hold(emitter === swapGuard ? "unknown-code" : "unexpected-emitter"), emitter, code };
      }
      const evidence = { code, emitter };
      const msg = String(scValToNative(data));
      if (err.type === "system" && /outside of the footprint/.test(msg))
        return { ...evidence, stage, reason: "footprint", action: "resimulate" };
      if (
        err.type === "system" &&
        /failed account authentication|authorization not tied|Unauthorized function call/.test(msg)
      )
        return { ...evidence, stage, reason: "authorization", action: "inspect-auth" };
      return { ...hold("unclassified"), ...evidence };
    }
  } catch {
    return hold("malformed-diagnostic");
  }
  return hold("no-error-event");
}

// Preserve the original public decision, including the absence of evidence
// fields on errors without a contract ID.
export function relayDecision(
  stage: FailureStage,
  events: string[],
  guard: string,
  pin?: string,
  swapGuard?: string,
): RelayDecision {
  const result = classifyRelay(stage, events, guard, pin, swapGuard);
  if (result.action === "investigate") {
    const unknown: RelayDecision = { stage, reason: "unclassified", action: "investigate" };
    return result.reason === "unexpected-emitter" || result.reason === "unknown-code"
      ? { ...unknown, emitter: result.emitter, code: result.code }
      : unknown;
  }
  if (result.action === "resimulate" || result.action === "inspect-auth")
    return { stage, reason: result.reason, action: result.action };
  return result;
}
