/** Turns whatever was thrown into one short, accurate message. */
import { FriendbotError, SimulationError } from "@codepin/net";
import { codesFromSim } from "@codepin/ops";

export interface Problem {
  kind: "funding" | "passkey" | "unsupported" | "network" | "contract" | "other";
  title: string;
  detail: string;
  codes?: number[];
}

export const CONTRACT_ERRORS: Record<number, string> = {
  1: "Contract error #1. Check the emitting contract before requesting a new approval.",
  3000: "Account: the rule no longer exists",
  3002: "Account: no rule allows this call",
  3016: "Account: this key isn't on the rule",
  3221: "Spending limit exceeded",
  3245: "Recipient not allowed",
  4102: "Pin: session keys can only use execute",
  4104: "Pin: target not allowed",
  4105: "Pin: function not allowed",
  4106: "Pin: the target's code isn't an approved version",
};

export class AppError extends Error {
  constructor(readonly title: string, detail: string) {
    super(detail);
  }
}

const chain = (e: unknown): any[] => {
  const out: any[] = [];
  for (let x: any = e; x && out.length < 6; x = x.cause) out.push(x);
  return out;
};

export function explain(e: unknown): Problem {
  if (e instanceof AppError) return { kind: "other", title: e.title, detail: e.message };
  if (e instanceof FriendbotError) {
    const limited = e.status === 429;
    return {
      kind: "funding",
      title: limited ? "Testnet funding is rate-limited" : "Testnet funding is unavailable",
      detail: limited
        ? "Friendbot refused the request (HTTP 429). Nothing was created. Wait a minute, then try again."
        : `Friendbot ${e.status === "network" ? "couldn't be reached" : `returned HTTP ${e.status}`}. Nothing was created. Try again in a minute.`,
    };
  }
  if (e instanceof SimulationError) {
    const codes = codesFromSim(e);
    return { kind: "contract", title: "The network would reject this call", detail: describeCodes(codes) || e.message.slice(0, 200), codes };
  }
  const all = chain(e);
  const names = all.map((x) => String(x?.name ?? ""));
  const text = all.map((x) => String(x?.message ?? x)).join(" ");
  if (names.some((n) => n === "NotAllowedError" || n === "AbortError")) {
    return { kind: "passkey", title: "Passkey prompt closed", detail: "It was cancelled or timed out. Nothing was signed. Try again when you're ready." };
  }
  if (names.includes("NotSupportedError") || /WebAuthn is not supported/i.test(text)) {
    return { kind: "unsupported", title: "Passkeys aren't available here", detail: "This browser or device can't create a passkey. Use a current version of Chrome, Safari or Edge with a screen lock turned on." };
  }
  if (names.includes("InvalidStateError")) {
    return { kind: "passkey", title: "This passkey already exists", detail: "The device refused to create it again. Start over, or use another device." };
  }
  if (/Failed to fetch|NetworkError|Load failed|ERR_NETWORK|network error|fetch failed|status code 5\d\d|status code 429|ECONN/i.test(text)) {
    return { kind: "network", title: "Can't reach the Stellar testnet", detail: "The RPC server didn't answer. Check your connection and try again." };
  }
  // stellar-sdk 17.4.0 hides a connection lost in the middle of an RPC answer behind this TypeError.
  if (/Cannot convert undefined or null to object/.test(text)) {
    return { kind: "network", title: "The connection to the Stellar testnet dropped", detail: "The RPC server's answer didn't arrive in full. Check your connection and try again." };
  }
  const codes = [...new Set([...text.matchAll(/#(\d{1,5})\b/g)].map((m) => Number(m[1])))];
  if (codes.length && describeCodes(codes)) return { kind: "contract", title: "The network rejected this call", detail: describeCodes(codes), codes };
  return { kind: "other", title: "Something went wrong", detail: text.slice(0, 240) };
}

export const describeCodes = (codes: number[]) =>
  codes.filter((c) => CONTRACT_ERRORS[c]).map((c) => `${CONTRACT_ERRORS[c]} (#${c}).`).join(" ");
