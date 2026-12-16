/**
 * App state, kept in this browser's localStorage. It includes two testnet-only keys
 * made in the browser: the fee key and, if one was created here, a session key.
 * The account's own key is the passkey, which never leaves the authenticator.
 */
import { useSyncExternalStore } from "react";

export interface ApprovedVersion {
  contract: string;
  wasm: string;
  approvedAt: string;
}

export interface ArgView {
  name: string;
  type: string;
  value: string;
  /** Amount in token units, when the argument is known to be one. */
  note?: string;
}

export interface TransferView {
  token: string;
  to: string;
  amount: string;
}

export type Outcome = {
  status: "executed" | "refused" | "failed";
  /** simulation: never sent to the network. ledger: recorded on chain. */
  stage: "simulation" | "ledger";
  hash?: string;
  ledger?: number;
  closedAt?: string;
  codes: number[];
  /** Code the target ran just before this was sent. */
  ranWasm?: string | null;
  before?: Record<string, string>;
  after?: Record<string, string>;
};

export interface Proposal {
  id: string;
  mode: "guarded" | "normal";
  account: string;
  target: string;
  fn: string;
  args: ArgView[];
  argsXdr: string[];
  transfers: TransferView[];
  /** Code hash approved (guarded: signed; normal: only what ran when it was created). */
  approvedWasm: string;
  invocationXdr: string;
  contexts: number;
  createdAt: string;
  signed?: {
    entryXdr: string;
    at: string;
    expirationLedger: number;
    /** Resources prepared while the approved code was running, to send without a new simulation. */
    sorobanData: string;
    fee: string;
  };
  /** Sent to the network, result not read yet. Saved before sending, so a lost connection or a reload can't hide it. */
  sent?: { hash: string; at: string; before: Record<string, string>; ranWasm: string | null };
  outcome?: Outcome;
  discardedAt?: string;
}

export interface SetupStep {
  id: string;
  value: string;
  hash?: string;
}

export interface SessionKeyRecord {
  secret: string;
  publicKey: string;
  target: string;
  tokenRule?: number;
  sessionRule?: number;
  createdAt: string;
}

export interface AppState {
  payer?: { secret: string; publicKey: string; funded: boolean };
  /** Passkey created, account not deployed yet. */
  pendingCredential?: { id: string; contract: string };
  account?: { id: string; credentialId: string; hash?: string };
  demo: { steps: SetupStep[] };
  tokens: Record<string, { symbol: string; decimals: number }>;
  versions: ApprovedVersion[];
  proposals: Proposal[];
  session?: SessionKeyRecord;
  /** Code replacements made from this app. */
  upgrades: { router: string; to: string; hash?: string; at: string }[];
}

const KEY = "codepin.app.v1";
const EMPTY: AppState = { demo: { steps: [] }, tokens: {}, versions: [], proposals: [], upgrades: [] };

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as AppState) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

let state = load();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const getState = () => state;

export function setState(change: (s: AppState) => Partial<AppState>) {
  state = { ...state, ...change(state) };
  localStorage.setItem(KEY, JSON.stringify(state));
  emit();
}

export function updateProposal(id: string, patch: Partial<Proposal>) {
  setState((s) => ({ proposals: s.proposals.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
}

export function resetState() {
  localStorage.removeItem(KEY);
  state = EMPTY;
  emit();
}

if (typeof window !== "undefined") {
  // Another tab changed the state.
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    state = load();
    emit();
  });
}

export function useApp(): AppState {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), getState);
}

export const step = (s: AppState, id: string) => s.demo.steps.find((x) => x.id === id);
/** The walkthrough's contracts, once every setup step is done. */
export function demoOf(s: AppState) {
  const v = (id: string) => step(s, id)?.value;
  const router = v("router"), pay = v("pay"), receive = v("receive");
  return router && pay && receive && v("fundAccount") && v("fundRouter") ? { router, pay, receive } : undefined;
}
