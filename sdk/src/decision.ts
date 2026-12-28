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

// Only classify a known failure. Later errors can be propagated through other frames.
export function relayDecision(
  stage: FailureStage,
  events: string[],
  guard: string,
  pin?: string,
  swapGuard?: string,
): RelayDecision {
  if (stage === "unknown") return { stage, reason: "pending", action: "reconcile" };
  const unknown: RelayDecision = { stage, reason: "unclassified", action: "investigate" };
  try {
    for (const raw of events) {
      const ev = xdr.DiagnosticEvent.fromXDR(raw, "base64").event;
      const { topics, data } = ev.body.v0;
      if (!topics.length || scValToNative(topics[0]) !== "error") continue;
      const err = scValToNative(topics[1]);
      if (err.type === "contract" && ev.contractId) {
        const emitter = StrKey.encodeContract(Buffer.from(String(ev.contractId), "hex"));
        const code = Number(err.code);
        if (emitter === swapGuard && [4204, 4205, 4206, 4207].includes(code))
          return { stage, reason: code < 4206 ? "version" : "terms", action: "review", emitter, code };
        return (emitter === guard && code === 1) || (emitter === pin && code === 4106)
          ? { stage, reason: "version", action: "review", emitter, code }
          : { ...unknown, emitter, code };
      }
      const msg = String(scValToNative(data));
      if (err.type === "system" && /outside of the footprint/.test(msg))
        return { stage, reason: "footprint", action: "resimulate" };
      if (
        err.type === "system" &&
        /failed account authentication|authorization not tied|Unauthorized function call/.test(msg)
      )
        return { stage, reason: "authorization", action: "inspect-auth" };
      return unknown;
    }
  } catch {
    return unknown;
  }
  return unknown;
}
