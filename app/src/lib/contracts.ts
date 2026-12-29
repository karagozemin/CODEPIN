/** Contract lookup: current code, build attestation (SEP-55) and recent code changes. */
import { Address, StrKey, scValToNative, xdr } from "@stellar/stellar-sdk";
import { observeCodes, type Identity } from "@codepin/executable";
import { hash } from "@stellar/stellar-sdk";
import { attestationFor } from "@codepin/attestation";
import release from "../../../deployments/testnet-v2-attested.json";
import published from "../../../deployments/testnet.json";
import { RPC_URL } from "./config";
import { AppError } from "./errors";
import { net } from "./chain";
import { readFunctions, readMeta, type FnInfo } from "./wasm";

export interface ContractInfo {
  id: string;
  metadataUnavailable?: boolean;
  identity: Identity;
  ledger: number;
  wasm: string | null;
  functions: FnInfo[];
  meta: Record<string, string>;
}

export const isContractId = (s: string) => StrKey.isValidContract(s);

export async function lookup(id: string): Promise<ContractInfo> {
  const { ledger, codes: [identity] } = await observeCodes(net.server, [id]);
  if (identity.kind === "missing") throw new AppError("Contract not found", "Missing or archived on Testnet.");
  if (identity.kind === "unsupported") throw new AppError("Unsupported executable", "This SDK cannot identify the code.");
  if (identity.kind === "asset") return { id, ledger, identity, wasm: null, functions: [], meta: {} };
  if (!("hash" in identity)) throw new AppError("Unresolved executable", "The instance or shared tag could not be read. Try again.");
  const wasm = identity.hash;
  const bytes = await net.server.getContractWasmByHash(Buffer.from(wasm, "hex")).catch(() => null);
  if (!bytes) return { id, ledger, identity, wasm, metadataUnavailable: true, functions: [], meta: {} };
  if (Buffer.from(hash(Buffer.from(bytes))).toString("hex") !== wasm) throw Error("Wasm digest mismatch");
  return { id, ledger, identity, wasm, functions: readFunctions(bytes), meta: readMeta(bytes) };
}

// ------------------------------------------------------------------ attestation

export type Attestation =
  | { state: "found"; repo: string; workflow: string; commit: string; run: string; others: number }
  | { state: "none"; reason: string }
  | { state: "unknown"; reason: string };

export const repoOf = (meta: Record<string, string>) => /^github:([\w.-]+\/[\w.-]+)$/.exec(meta.source_repo ?? "")?.[1];

/** Looks for GitHub build provenance from the repository named in the contract's own metadata. */
export async function attestation(wasm: string, meta: Record<string, string>): Promise<Attestation> {
  const repo = repoOf(meta);
  if (!repo) return { state: "none", reason: "The contract doesn't name a source repository." };
  try {
    // Many commits can build the same bytes: for CODEPIN's own contracts, show the one they were deployed from.
    const preferred = release.wasm.guard === wasm ? release.proof.source
      : [published.guard, published.pin].find((d) => d.wasm === wasm)?.commit;
    const a = await attestationFor(repo, wasm, preferred);
    if (a.ok) return { state: "found", repo, workflow: a.workflow, commit: a.commit, run: a.run, others: a.all.length - 1 };
    if (a.http === 403 || a.http === 429) return { state: "unknown", reason: "GitHub is rate-limiting this address. Try again later." };
    if (a.http >= 500) return { state: "unknown", reason: `GitHub returned HTTP ${a.http}.` };
    return { state: "none", reason: `${repo} has no build attestation for this hash.` };
  } catch {
    return { state: "unknown", reason: "GitHub couldn't be reached." };
  }
}

// ------------------------------------------------------------------ code changes

export interface CodeChange { from: string; to: string; ledger: number; at: string; tx: string }
export interface CodeHistory { changes: CodeChange[]; since: string; sinceLedger: number }

const hashOf = (b64: string) => {
  const v = scValToNative(xdr.ScVal.fromXDR(b64, "base64")) as [string, Uint8Array?];
  return v[1] ? Buffer.from(v[1]).toString("hex") : String(v[0]);
};

/** Reads an `executable_update` system event. */
export function readCodeChange(e: { topic: string[]; ledger: number; ledgerClosedAt: string; txHash: string }): CodeChange | null {
  if (e.topic.length < 3 || scValToNative(xdr.ScVal.fromXDR(e.topic[0], "base64")) !== "executable_update") return null;
  return { from: hashOf(e.topic[1]), to: hashOf(e.topic[2]), ledger: e.ledger, at: e.ledgerClosedAt, tx: e.txHash };
}

async function rpcCall(method: string, params?: unknown) {
  const r = await fetch(RPC_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (!r.ok) throw new Error(`fetch failed: status code ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(`${method}: ${j.error.message}`);
  return j.result;
}

/**
 * Every code replacement RPC still has events for (about 7 days). RPC scans at most
 * 10,000 ledgers per request, so the range is split.
 */
export async function codeHistory(id: string): Promise<CodeHistory> {
  Address.fromString(id);
  const health = await rpcCall("getHealth");
  const oldest = Number(health.oldestLedger) + 20; // the window moves while we read
  const latest = Number(health.latestLedger);
  const ranges: [number, number][] = [];
  for (let a = oldest; a <= latest; a += 10_000) ranges.push([a, Math.min(a + 10_000, latest + 1)]);
  const read = async ([startLedger, endLedger]: [number, number]) =>
    (await rpcCall("getEvents", { startLedger, endLedger, filters: [{ type: "system", contractIds: [id] }], pagination: { limit: 1000 } })).events as Parameters<typeof readCodeChange>[0][];
  const found: CodeChange[] = [];
  for (let i = 0; i < ranges.length; i += 4) {
    for (const evs of await Promise.all(ranges.slice(i, i + 4).map(read))) for (const e of evs) { const c = readCodeChange(e); if (c) found.push(c); }
  }
  return {
    changes: found.sort((a, b) => b.ledger - a.ledger),
    sinceLedger: oldest,
    since: new Date(Date.now() - (latest - oldest) * 5000).toISOString(),
  };
}
