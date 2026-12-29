/** Shared testnet access: one RPC client, the fee key, balances and token details. */
import { Address, Keypair, scValToNative } from "@stellar/stellar-sdk";
import { Net } from "@codepin/net";
import { Ops } from "@codepin/ops";
import { observeCodes } from "@codepin/executable";
import { PASSPHRASE, RPC_URL } from "./config";
import { AppError, explain, type Problem } from "./errors";
import { getState, setState } from "./store";

export const net = new Net(RPC_URL, PASSPHRASE);

export function payer(): Keypair {
  const p = getState().payer;
  if (!p?.funded) throw new AppError("No testnet account yet", "Make a wallet first.");
  return Keypair.fromSecret(p.secret);
}

export const ops = () => new Ops(net, payer());

/** Current Wasm hash; null when the contract is missing or is a Stellar asset. */
export async function codeOf(contract: string): Promise<string | null> {
  const { codes: [ex] } = await observeCodes(net.server, [contract]);
  if (ex.kind === "unresolved" || ex.kind === "unsupported") throw Error("Cannot resolve executable");
  return "hash" in ex ? ex.hash : null;
}

export async function token(id: string): Promise<{ symbol: string; decimals: number }> {
  const known = getState().tokens[id];
  if (known) return known;
  const [symbol, decimals] = await Promise.all([net.read(payer(), id, "symbol"), net.read(payer(), id, "decimals")]);
  const t = { symbol: String(scValToNative(symbol)), decimals: Number(scValToNative(decimals)) };
  setState((s) => ({ tokens: { ...s.tokens, [id]: t } }));
  return t;
}

export async function balance(tokenId: string, holder: string): Promise<bigint> {
  return BigInt(scValToNative(await net.read(payer(), tokenId, "balance", [Address.fromString(holder).toScVal()])));
}

export async function balances(holder: string): Promise<Record<string, string>> {
  const ids = Object.keys(getState().tokens);
  const vals = await Promise.all(ids.map((t) => balance(t, holder)));
  return Object.fromEntries(ids.map((t, i) => [t, vals[i].toString()]));
}

/** Ledger close time of a transaction, from RPC. */
export async function closeTime(hash: string): Promise<string | undefined> {
  try {
    const t = await net.server.getTransaction(hash);
    const at = (t as { createdAt?: number | string }).createdAt;
    return at ? new Date(Number(at) * 1000).toISOString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `explain`, plus one check: stellar-sdk reports any failure to load an account, an
 * unreachable RPC server included, as "Account not found".
 */
export async function diagnose(e: unknown): Promise<Problem> {
  if (!/Account not found/i.test(String((e as Error)?.message))) return explain(e);
  try {
    await net.latestLedger();
  } catch {
    return explain(new TypeError("Failed to fetch"));
  }
  return { kind: "other", title: "This account is gone from testnet", detail: "The fee key no longer exists there, which usually means testnet was reset. Open the account menu and start over." };
}
