/**
 * Minimal Soroban RPC helpers used by the SDK and its testnet evidence runs.
 * Separates "prepare" (simulate + assemble + sign) from "send" so a prepared
 * transaction can be held, as a relayer or sponsor would, and submitted later.
 */
import {
  Keypair,
  Operation,
  TransactionBuilder,
  rpc,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";

export interface SendResult {
  hash: string;
  status: string;
  ledger?: number;
  returnValue?: xdr.ScVal;
  resultCode?: string;
  feeCharged?: string;
  diagnostics: string[];
}

/** A busy preflight queue has not submitted anything. Never wrap sendTransaction. */
export async function preflight<T>(read: () => Promise<T>, wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))): Promise<T> {
  for (let n = 0; ; n++) {
    try { return await read(); }
    catch (error) {
      if (n === 4 || (error as { code?: number })?.code !== -32004 ||
          !/preflight queue full/i.test(String((error as Error).message))) throw error;
      await wait(500 * 2 ** n);
    }
  }
}

export class Net {
  readonly server: rpc.Server;
  constructor(
    readonly rpcUrl: string,
    readonly passphrase: string,
  ) {
    this.server = new rpc.Server(rpcUrl);
  }

  async latestLedger(): Promise<number> {
    return (await this.server.getLatestLedger()).sequence;
  }

  async build(source: Pick<Keypair, "publicKey">, op: xdr.Operation, timeoutSec = 600): Promise<Transaction> {
    const acct = await this.server.getAccount(source.publicKey());
    return new TransactionBuilder(acct, { fee: "1000000", networkPassphrase: this.passphrase })
      .addOperation(op)
      .setTimeout(timeoutSec)
      .build();
  }

  /** Enforcing-mode simulation: the account's real __check_auth runs. */
  async simulate(tx: Transaction, mode: rpc.Api.SimulationAuthMode = "enforce"): Promise<rpc.Api.SimulateTransactionResponse> {
    return preflight(() => this.server.simulateTransaction(tx, undefined, mode));
  }

  /**
   * Simulate, assemble and sign. Throws with the simulation error on failure.
   * `enforce` (default) runs supplied auth entries through real __check_auth;
   * `record` is for setup ops whose only auth is the source account's.
   */
  async prepare(
    source: Keypair,
    op: xdr.Operation,
    mode: rpc.Api.SimulationAuthMode = "enforce",
  ): Promise<{ tx: Transaction; sim: rpc.Api.SimulateTransactionSuccessResponse }> {
    const raw = await this.build(source, op);
    const sim = await this.simulate(raw, mode);
    if (!rpc.Api.isSimulationSuccess(sim)) {
      throw new SimulationError(rpc.Api.isSimulationError(sim) ? sim.error : "simulation failed", sim);
    }
    const tx = rpc.assembleTransaction(raw, sim).build();
    tx.sign(source);
    return { tx, sim };
  }

  async send(tx: Transaction): Promise<SendResult> {
    const sent = await this.server.sendTransaction(tx);
    if (sent.status === "ERROR") {
      return {
        hash: sent.hash,
        status: "ERROR(send)",
        resultCode: resultCode(sent.errorResult),
        diagnostics: (sent.diagnosticEvents ?? []).map((d) => d.toXDR("base64")),
      };
    }
    const got = await this.server.pollTransaction(sent.hash, { attempts: 30 });
    const out: SendResult = { hash: sent.hash, status: got.status, diagnostics: [] };
    if (got.status === "SUCCESS" || got.status === "FAILED") {
      out.ledger = got.ledger;
      out.resultCode = resultCode(got.resultXdr);
      out.feeCharged = String(field(got.resultXdr, "feeCharged"));
      out.diagnostics = (got.diagnosticEventsXdr ?? []).map((d) => d.toXDR("base64"));
      if (got.status === "SUCCESS") out.returnValue = got.returnValue;
    }
    return out;
  }

  async invoke(source: Keypair, contract: string, fn: string, args: xdr.ScVal[], auth: xdr.SorobanAuthorizationEntry[] = []) {
    const { tx, sim } = await this.prepare(source, invokeOp(contract, fn, args, auth));
    return { sim, res: await this.send(tx) };
  }

  /** Read-only call via simulation. */
  async read(source: Pick<Keypair, "publicKey">, contract: string, fn: string, args: xdr.ScVal[] = []): Promise<xdr.ScVal> {
    const sim = await this.simulate(await this.build(source, invokeOp(contract, fn, args)));
    if (!rpc.Api.isSimulationSuccess(sim)) throw new SimulationError((sim as any).error, sim);
    return sim.result!.retval;
  }
}

export function invokeOp(contract: string, fn: string, args: xdr.ScVal[], auth: xdr.SorobanAuthorizationEntry[] = []) {
  return Operation.invokeContractFunction({ contract, function: fn, args, auth });
}

export class SimulationError extends Error {
  constructor(message: string, readonly sim: rpc.Api.SimulateTransactionResponse) {
    super(message);
  }
}

/** Funding failed: friendbot rate-limited (429), down (5xx) or unreachable. */
export class FriendbotError extends Error {
  constructor(readonly status: number | "network", readonly attempts: number) {
    super(status === 429
      ? `testnet friendbot is rate-limiting this address or IP (HTTP 429), after ${attempts} attempts`
      : status === "network"
        ? `testnet friendbot could not be reached, after ${attempts} attempts`
        : `testnet friendbot returned HTTP ${status}, after ${attempts} attempts`);
  }
}

/**
 * Funds a testnet account. 400 means "already funded" and counts as success.
 * 429 and 5xx are retried with backoff; then a FriendbotError is thrown.
 * FRIENDBOT_URL overrides the endpoint (used by the browser test to simulate failures).
 */
export async function friendbot(publicKey: string, opts: { attempts?: number; backoffMs?: number } = {}): Promise<void> {
  const base = (typeof process === "undefined" ? undefined : process.env?.FRIENDBOT_URL) ?? "https://friendbot.stellar.org/";
  const attempts = opts.attempts ?? 3;
  const backoff = opts.backoffMs ?? 2000;
  let last: number | "network" = "network";
  for (let i = 1; i <= attempts; i++) {
    try {
      const r = await fetch(`${base}?addr=${encodeURIComponent(publicKey)}`);
      if (r.ok || r.status === 400) return;
      last = r.status;
      if (r.status !== 429 && r.status < 500) break;
    } catch {
      last = "network";
    }
    if (i < attempts) await new Promise((res) => setTimeout(res, backoff * i));
  }
  throw new FriendbotError(last, attempts);
}

/** XDR accessor tolerant of method-style and property-style generated types. */
export function field(o: any, k: string): any {
  const v = o?.[k];
  return typeof v === "function" ? v.call(o) : v;
}

function resultCode(r: unknown): string | undefined {
  const inner = field(r, "result");
  const sw = field(inner, "switch");
  return sw?.name ?? (sw !== undefined ? String(sw) : undefined);
}

/** Resources declared by a successful simulation (instructions, disk read bytes, write bytes). */
export function simResources(sim: rpc.Api.SimulateTransactionSuccessResponse) {
  const r = field(sim.transactionData.build(), "resources");
  return {
    instructions: Number(field(r, "instructions")),
    diskReadBytes: Number(field(r, "diskReadBytes")),
    writeBytes: Number(field(r, "writeBytes")),
    minResourceFee: sim.minResourceFee,
  };
}
