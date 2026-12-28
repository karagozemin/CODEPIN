import { decodeSwap, compareSwap, units, type Observation, type ReviewAccount } from "../src/swap.js";
import samples from "../../docs/review/swaps.json" with { type: "json" };
import records from "../../docs/review/records.json" with { type: "json" };

export { records };
export const profile: ReviewAccount = {
  owner: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAITA4",
  guard: "CCEVTMBYVABHXBWF2GPLB33JDZFAUAC5MZHCXLPEJ2Q3BL6OENKRFDUK",
  network: "CODEPIN local host / swap review v2",
  verifier: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAK3IM",
  key: "bc7cbcb5636375fa1d82434d466724d92377f53b980695dd49d26d0ce12205a5",
  rule: 0,
};
export const cases = ["before", "short", "exact", "post", "over", "fresh"] as const;
export type Scenario = (typeof cases)[number];
const reasons = {
  fresh: [0, "Fresh approval settled", "New nonce and pool hash. Both limits held."],
  before: [4204, "Pool code changed", "Review the replacement Wasm and obtain a new signature."],
  short: [4207, "Below the minimum", "Keep the minimum. Wait for a better quote."],
  exact: [0, "Both limits met", "Settlement recorded locally. Do not retry."],
  post: [4205, "Code changed during the swap", "Inspect the route before granting another approval."],
  over: [4206, "Above the maximum", "Reduce the proposed input. Keep the spending cap."],
} as const;

export function review(id: Scenario, source = samples) {
  const rows = source.filter((s) => s.case === id);
  if (rows.length !== 1) throw new Error("Missing or duplicated local record");
  const r = rows[0];
  const approval = decodeSwap(r.entry, profile);
  const [code, title, action] = reasons[id];
  if (
    r.error !== code ||
    r.network !== profile.network ||
    r.verifier !== profile.verifier ||
    r.rule !== profile.rule ||
    r.key !== profile.key ||
    r.ledger > approval.expiry ||
    r.start.length !== 4 ||
    r.end.length !== 4 ||
    r.cost.authBytes !== Buffer.from(r.entry, "base64").length ||
    !Object.values(r.cost).every((n) => Number.isSafeInteger(n) && n > 0)
  )
    throw new Error("Inconsistent host record");
  const start = r.start.map(units),
    end = r.end.map(units);
  const observation: Observation = { ledger: r.ledger, before: r.before };
  // A reverted state is never passed off as a successful post-call snapshot.
  if (!code) Object.assign(observation, { after: r.settled, start: r.start.slice(0, 2), end: r.end.slice(0, 2) });
  const diff = compareSwap(approval, observation);
  const deltas = end.map((n, i) => n - start[i]);
  if (
    JSON.stringify(r.before) !== JSON.stringify(r.settled) ||
    (id === "before"
      ? diff.pre.length !== 1 ||
        diff.pre[0] !== approval.pool ||
        units(r.currentQuote) <= units(approval.minCredit)
      : diff.pre.length || units(r.currentQuote) < units(approval.minCredit) !== (id === "short")) ||
    units(r.quote) !== units(approval.minCredit) ||
    units(approval.amount) > units(approval.maxDebit) !== (id === "over") ||
    (code
      ? deltas.some((x) => x !== 0n)
      : diff.status !== "consistent" ||
        deltas[0] !== -units(approval.amount) ||
        deltas[1] !== units(r.currentQuote!) ||
        deltas[2] !== -deltas[0] ||
        deltas[3] !== -deltas[1])
  )
    throw new Error("Inconsistent observations");
  return {
    source: "Local Soroban host · docs/review/swaps.json",
    approval,
    title,
    action,
    code,
    observation,
    comparison: diff,
    quote: r.quote,
    currentQuote: r.currentQuote,
    start: r.start,
    end: r.end,
    cost: r.cost,
  };
}
export function costs() {
  const baseline = samples.filter((s) => s.case === "v1");
  if (
    baseline.length !== 1 ||
    baseline[0].error !== 0 ||
    !Object.values(baseline[0].cost).every((n) => Number.isSafeInteger(n) && n > 0)
  )
    throw new Error("Missing V1 sample");
  return { network: profile.network, v1: baseline[0].cost, v2: review("exact").cost };
}
