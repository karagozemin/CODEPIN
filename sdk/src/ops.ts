/**
 * Testnet operations shared by the playground and evidence scripts: upload,
 * deploy, Stellar Asset Contracts, and submits whose failures are attributed
 * to contract error codes (from on-chain diagnostics or failed simulations).
 */
import { Address, Asset, Keypair, Operation, scValToNative, xdr } from "@stellar/stellar-sdk";
import { Net, SimulationError, field, invokeOp, simResources } from "./net.js";

export function codesFromDiagnostics(diags: string[]): number[] {
  const out = new Set<number>();
  for (const b64 of diags) {
    try {
      const ev = xdr.DiagnosticEvent.fromXDR(b64, "base64");
      const body = field(field(field(ev, "event"), "body"), "v0");
      for (const t of field(body, "topics") as xdr.ScVal[]) {
        const err = field(t, "error");
        const code = err ? field(err, "contractCode") : undefined;
        if (code !== undefined) out.add(Number(code));
      }
    } catch {
      /* not a readable event */
    }
  }
  return [...out];
}

export function codesFromSim(e: SimulationError): number[] {
  const text = [...new Set([...e.message.matchAll(/Error\(Contract, #(\d+)\)/g)].map((m) => Number(m[1])))];
  const evs: any[] = (e.sim as any).events ?? [];
  return [...new Set([...text, ...codesFromDiagnostics(evs.map((ev) => (typeof ev === "string" ? ev : ev.toXDR("base64"))))])];
}

export interface Attempt {
  ok: boolean;
  stage: "submitted" | "simulation";
  status?: string;
  /** Transaction result code (e.g. txBadSeq for a send-time rejection). */
  resultCode?: string;
  hash?: string;
  ledger?: number;
  returnValue?: unknown;
  errorCodes: number[];
  resources?: ReturnType<typeof simResources>;
  message?: string;
}

/** A transaction sent by `Ops` (for per-step transaction lists in the playground). */
export interface TxRecord {
  label: string;
  hash: string;
  status: string;
}

const toJson = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

export class Ops {
  constructor(
    readonly net: Net,
    readonly payer: Keypair,
    /** Every transaction this instance sends is appended here. */
    readonly txLog: TxRecord[] = [],
  ) {}

  private record(label: string, r: { hash: string; status: string }) {
    this.txLog.push({ label, hash: r.hash, status: r.status });
  }

  async uploadIfMissing(wasm: Buffer): Promise<string> {
    const { tx, sim } = await this.net.prepare(this.payer, Operation.uploadContractWasm({ wasm }), "record");
    const h = Buffer.from(scValToNative(sim.result!.retval)).toString("hex");
    const have = await this.net.server.getLedgerEntries(
      xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(h, "hex") })),
    );
    if (have.entries.length === 0) this.record(`upload Wasm ${h.slice(0, 8)}`, await this.net.send(tx));
    return h;
  }

  async deploy(wasmHash: string, ctor: xdr.ScVal[] = [], label = `deploy ${wasmHash.slice(0, 8)}`): Promise<string> {
    const op = Operation.createCustomContract({
      address: Address.fromString(this.payer.publicKey()),
      wasmHash: Buffer.from(wasmHash, "hex"),
      constructorArgs: ctor,
      salt: Buffer.from(crypto.getRandomValues(new Uint8Array(32))),
    });
    const { tx } = await this.net.prepare(this.payer, op, "record");
    const res = await this.net.send(tx);
    this.record(label, res);
    if (res.status !== "SUCCESS") throw new Error(`deploy ${wasmHash.slice(0, 8)}: ${res.status}`);
    return Address.fromScVal(res.returnValue!).toString();
  }

  /** SAC for an asset issued by the payer (who is then its admin). */
  async sac(code: string): Promise<string> {
    const asset = new Asset(code, this.payer.publicKey());
    try {
      const { tx } = await this.net.prepare(this.payer, Operation.createStellarAssetContract({ asset }), "record");
      this.record(`create asset contract ${code}`, await this.net.send(tx));
    } catch (e) {
      if (!(e instanceof SimulationError)) throw e; // already exists
    }
    return asset.contractId(this.net.passphrase);
  }

  /** Call authorized by the payer as source account (setup, admin, unauthenticated fixtures). */
  async sourceCall(contract: string, fn: string, args: xdr.ScVal[], label?: string): Promise<Attempt> {
    return this.attempt(contract, fn, args, [], "record", label);
  }

  /** Simulate (enforce: real __check_auth) and submit; failures come back attributed, not thrown. */
  async attempt(
    contract: string,
    fn: string,
    args: xdr.ScVal[],
    auth: xdr.SorobanAuthorizationEntry[],
    mode: "enforce" | "record" = "enforce",
    label = fn,
  ): Promise<Attempt> {
    let prepared;
    try {
      prepared = await this.net.prepare(this.payer, invokeOp(contract, fn, args, auth), mode);
    } catch (e) {
      if (!(e instanceof SimulationError)) throw e;
      return { ok: false, stage: "simulation", errorCodes: codesFromSim(e), message: e.message.slice(0, 300) };
    }
    return this.submit(prepared.tx, simResources(prepared.sim), label);
  }

  /** Submit an already prepared transaction (e.g. one held by a relayer). */
  async submit(tx: Parameters<Net["send"]>[0], resources?: ReturnType<typeof simResources>, label = "submit"): Promise<Attempt> {
    const r = await this.net.send(tx);
    this.record(label, r);
    return {
      ok: r.status === "SUCCESS",
      stage: "submitted",
      status: r.status,
      resultCode: r.resultCode,
      hash: r.hash,
      ledger: r.ledger,
      returnValue: r.returnValue ? toJson(scValToNative(r.returnValue)) : undefined,
      errorCodes: codesFromDiagnostics(r.diagnostics),
      resources,
    };
  }
}
