/** Pure formatting helpers. */
import { LEDGER_SECONDS } from "./config";

export const shortId = (s: string) => (s.length <= 12 ? s : `${s.slice(0, 4)}…${s.slice(-4)}`);
export const shortHash = (s: string) => (s.length <= 14 ? s : `${s.slice(0, 8)}…${s.slice(-4)}`);

/** 1234567n with 2 decimals → "12,345.67". Trailing zeros are kept to two places. */
export function formatUnits(raw: bigint | string, decimals: number): string {
  const n = BigInt(raw);
  const neg = n < 0n;
  const digits = (neg ? -n : n).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  let frac = decimals ? digits.slice(-decimals).replace(/0+$/, "") : "";
  if (decimals >= 2) frac = frac.padEnd(2, "0");
  return `${neg ? "−" : ""}${whole.replace(/\B(?=(\d{3})+$)/g, ",")}${frac ? `.${frac}` : ""}`;
}

/** "12,345.67" → raw units. Null when it isn't a positive amount with at most `decimals` places. */
export function parseUnits(text: string, decimals: number): bigint | null {
  const t = text.trim().replace(/,/g, "");
  const m = /^(\d+)(?:\.(\d+))?$/.exec(t);
  if (!m || (m[2]?.length ?? 0) > decimals) return null;
  const v = BigInt(m[1] + (m[2] ?? "").padEnd(decimals, "0"));
  return v > 0n ? v : null;
}

const dt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" });
/** "16 Dec, 03:07:06 UTC" */
export const utc = (iso: string) => `${dt.format(new Date(iso))} UTC`;

/** Ledger count as an approximate duration. */
export function ledgersAsTime(ledgers: number): string {
  const s = ledgers * LEDGER_SECONDS;
  if (s < 5400) return `about ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 172_800) return `about ${Math.round(s / 3600)} h`;
  return `about ${Math.round(s / 86_400)} days`;
}

export const groups = (hash: string) => hash.match(/.{1,8}/g) ?? [];
