/** Where the visitor is in the testnet walkthrough, derived from the app state. */
import { ROUTER } from "./config";
import { demoOf, type AppState, type Proposal } from "./store";

export interface Progress {
  setup: boolean;
  versionApproved: boolean;
  pair?: { normal: Proposal; guarded: Proposal };
  signed: boolean;
  replaced: boolean;
  submitted: boolean;
}

export function progressOf(s: AppState): Progress {
  const d = demoOf(s);
  const of = (mode: Proposal["mode"]) => s.proposals.find((p) => p.mode === mode && p.target === d?.router && !p.discardedAt);
  const normal = d && of("normal"), guarded = d && of("guarded");
  const pair = normal && guarded ? { normal, guarded } : undefined;
  return {
    setup: !!(d && s.account),
    versionApproved: !!pair || s.versions.some((v) => v.contract === d?.router && v.wasm === ROUTER.honest),
    pair,
    signed: !!(pair?.normal.signed && pair.guarded.signed),
    replaced: !!pair && s.upgrades.some((u) => u.to === ROUTER.malicious && u.at > pair.guarded.createdAt),
    submitted: !!(pair?.normal.outcome && pair.guarded.outcome),
  };
}

export const STEPS = [
  { label: "Set up a testnet account and router", path: "/testnet" },
  { label: "Approve the router's current code", path: "/contracts" },
  { label: "Propose the same swap twice", path: "/testnet" },
  { label: "Sign both proposals", path: "/approvals" },
  { label: "Replace the router's code", path: "/testnet" },
  { label: "Submit both proposals", path: "/approvals" },
];

/** Index of the next step in STEPS; STEPS.length when done. */
export function nextStep(p: Progress): number {
  const done = [p.setup, p.versionApproved, !!p.pair, p.signed, p.replaced, p.submitted];
  const i = done.indexOf(false);
  return i === -1 ? STEPS.length : i;
}
