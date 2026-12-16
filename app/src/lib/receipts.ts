/** The walkthrough's transactions in order, each with what it did. Derived from the app state. */
import { PAY, RECEIVE, ROUTER } from "./constants";
import { formatUnits } from "./format";
import { balanceChanges, ranOtherCode } from "./proposals";
import { demoOf, step, type AppState, type Proposal } from "./store";
import { progressOf } from "./walkthrough";

export interface Receipt {
  id: string;
  group: "setup" | "attack" | "sent";
  title: string;
  effect: string;
  tone: "ink" | "gold" | "red";
  hash: string;
}

const SETUP: [id: string, title: string, effect: string][] = [
  ["router", "Test router deployed", `Swaps 1 ${PAY.code} for 2 ${RECEIVE.code}`],
  ["pay", `${PAY.code} created`, "The test token you pay with"],
  ["receive", `${RECEIVE.code} created`, "The test token you get back"],
  ["fundAccount", `1,000 ${PAY.code} sent to you`, "Your starting balance"],
  ["fundRouter", "Router stocked", `100,000 ${RECEIVE.code} to pay out`],
];

/** What a sent swap did to the wallet, from the balances before and after it. */
export function effectOf(s: AppState, p: Proposal): string {
  const d = demoOf(s), o = p.outcome;
  if (!o) return "";
  const moved = balanceChanges(o).map((c) => {
    const t = c.token === d?.pay ? PAY : c.token === d?.receive ? RECEIVE : { code: s.tokens[c.token]?.symbol ?? "tokens", decimals: s.tokens[c.token]?.decimals ?? 0 };
    return `${c.change > 0n ? "+" : ""}${formatUnits(c.change, t.decimals).replace(/\.0+$/, "")} ${t.code}`;
  });
  if (o.status === "executed") return moved.length === 0 ? "No tokens moved" : moved.length === 1 && moved[0].startsWith("−") ? `${moved[0]}, nothing back` : moved.join(", ");
  return moved.length ? moved.join(", ") : "Nothing lost";
}

export function receiptsOf(s: AppState): Receipt[] {
  const out: Receipt[] = [];
  const add = (r: Omit<Receipt, "hash"> & { hash?: string }) => { if (r.hash) out.push({ ...r, hash: r.hash }); };
  add({ id: "account", group: "setup", title: "Wallet deployed", effect: "Only your passkey can approve its payments", tone: "ink", hash: s.account?.hash });
  for (const [id, title, effect] of SETUP) add({ id, group: "setup", title, effect, tone: "ink", hash: step(s, id)?.hash });
  const { pair } = progressOf(s), router = demoOf(s)?.router;
  if (!pair) return out;
  add({ id: "attack", group: "attack", title: "Router's code replaced", effect: "Same address, different code", tone: "red", hash: s.upgrades.find((u) => u.router === router && u.to === ROUTER.malicious && u.at > pair.guarded.createdAt)?.hash });
  const { normal, guarded } = pair;
  add({ id: "normal", group: "sent", title: normal.outcome?.status === "executed" ? "Normal signature went through" : "Normal signature failed", effect: effectOf(s, normal), tone: ranOtherCode(normal) ? "red" : "ink", hash: normal.outcome?.hash });
  add({ id: "pinned", group: "sent", title: guarded.outcome?.status === "refused" ? "Pinned signature refused" : guarded.outcome?.status === "executed" ? "Pinned signature went through" : "Pinned signature failed", effect: effectOf(s, guarded), tone: "gold", hash: guarded.outcome?.hash });
  return out;
}
