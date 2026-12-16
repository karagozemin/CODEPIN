/**
 * What the guard costs (testnet): the same swap, direct and through the guard.
 *
 * Same OpenZeppelin account, owner key, router, tokens, amounts and signature lifetime;
 * direct and guarded swaps alternate. The first swap of each kind is a warm-up, because
 * it creates or extends token balance entries, and is left out of the summary.
 *
 * - fee: what the submitting account's balance dropped by, which includes any refund;
 * - cpu, read and write bytes: the host's own `core_metrics` events in the transaction;
 * - auth entry: the size in bytes of the signed SorobanAuthorizationEntry (XDR).
 *
 * Usage (from sdk/): npx tsx scripts/measure-overhead.ts > ../docs/evidence/overhead-testnet.json
 * Fresh friendbot keys, no secrets, no local build: contracts are created from code already on testnet.
 * TEST FIXTURES: the router has an unauthenticated upgrade(). Never use it for anything real.
 */
import { Keypair, Networks, scValToNative, xdr } from "@stellar/stellar-sdk";
import { Net, field, friendbot, invokeOp, simResources } from "../src/net.js";
import { Ops } from "../src/ops.js";
import { ed25519Signer, nativeToScVal, randomNonce, signOzAuthEntry, signerScVal } from "../src/ozAuth.js";
import { directCall, guardedCall, i128 } from "../src/calls.js";
import { liveDeployment } from "../src/deployments.js";

const RUNS = Number(process.env.RUNS ?? 5);
const SIGNATURE_LEDGERS = 1000;
const CODE = {
  account: "0f9489e1a2cd45ef90bbaf38b8b3d439f1aced270224bbfe37985f3435ae69d3",
  verifier: "7b813eae23b0f181ab813c77cf78585249cd5f23ac14da3ab56e57cf602d4e0d",
  router: "17946cea4aa903fed859280613255e75ed7dfe548f452e6dc6303ef701f3fff6",
};
const say = (...a: unknown[]) => console.error("[overhead]", ...a);
const addr = (s: string) => nativeToScVal(s, { type: "address" });

const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
const [payer, submitter, owner] = [Keypair.random(), Keypair.random(), Keypair.random()];
const ops = new Ops(net, payer);
for (const k of [payer, submitter]) await friendbot(k.publicKey());
const guard = await liveDeployment(net, "guard");
if (!guard) throw new Error("the published guard is not live on testnet");

const verifier = await ops.deploy(CODE.verifier);
const signers = [ed25519Signer(verifier, owner)];
const account = await ops.deploy(CODE.account, [xdr.ScVal.scvString("owner"), xdr.ScVal.scvVec(signers.map(signerScVal)), xdr.ScVal.scvMap([])]);
const router = await ops.deploy(CODE.router);
const tIn = await ops.sac("IN");
const tOut = await ops.sac("OUT");
for (const [t, to, n] of [[tIn, account, 100_000], [tOut, router, 1_000_000]] as const) {
  const r = await ops.sourceCall(t, "mint", [addr(to), i128(n)]);
  if (!r.ok) throw new Error(`mint: ${r.status}`);
}
say("ready", account, router);

async function stroops(pk: string): Promise<bigint> {
  const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(pk).xdrAccountId() }));
  const e = (await net.server.getLedgerEntries(key)).entries[0];
  return BigInt(String(field(field(e.val, "account"), "balance")));
}

/** The host's `core_metrics` events: topics ["core_metrics", name], data the value. */
function metrics(diagnostics: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of diagnostics) {
    const body = field(field(field(xdr.DiagnosticEvent.fromXDR(d, "base64"), "event"), "body"), "v0");
    const [tag, name] = (field(body, "topics") as xdr.ScVal[]).map((t) => scValToNative(t));
    if (tag === "core_metrics") out[name] = Number(scValToNative(field(body, "data")));
  }
  return out;
}

type Kind = "direct" | "guarded";
async function swap(kind: Kind) {
  const p = {
    account, target: router, fn: "swap", args: [addr(account), addr(tIn), addr(tOut), i128(100), i128(190)],
    transfers: [{ token: tIn, to: router, amount: 100 }],
  };
  const call = kind === "direct" ? directCall(p) : guardedCall({ ...p, guard: guard!.id, expectedWasm: CODE.router });
  const entry = await signOzAuthEntry({
    account, invocation: call.invocation, ruleIds: Array(call.contexts).fill(0), signers,
    nonce: randomNonce(), expirationLedger: (await net.latestLedger()) + SIGNATURE_LEDGERS, networkPassphrase: net.passphrase,
  });
  const { tx, sim } = await net.prepare(submitter, invokeOp(call.contract, call.fn, call.args, [entry]));
  const before = await stroops(submitter.publicKey());
  const r = await net.send(tx);
  const after = await stroops(submitter.publicKey());
  if (r.status !== "SUCCESS") throw new Error(`${kind} swap: ${r.status} ${r.hash}`);
  const m = metrics(r.diagnostics);
  const row = {
    kind, hash: r.hash, ledger: r.ledger, feeStroops: Number(before - after), feeChargedInResult: Number(r.feeCharged),
    authEntryBytes: entry.toXDR().length, txBytes: tx.toEnvelope().toXDR().length, metrics: m, declared: simResources(sim),
  };
  say(kind, r.hash, row.feeStroops, m.cpu_insn, m.ledger_read_byte, row.authEntryBytes);
  return row;
}

const warmup = [await swap("direct"), await swap("guarded")];
const runs = [];
for (let i = 0; i < RUNS; i++) runs.push(await swap("direct"), await swap("guarded"));

type Row = (typeof runs)[number];
const MEASURES: Record<string, (r: Row) => number> = {
  feeStroops: (r) => r.feeStroops,
  cpuInstructions: (r) => r.metrics.cpu_insn,
  memoryBytes: (r) => r.metrics.mem_byte,
  ledgerReadBytes: (r) => r.metrics.ledger_read_byte,
  ledgerReadEntries: (r) => r.metrics.read_entry,
  ledgerWriteBytes: (r) => r.metrics.ledger_write_byte,
  authEntryBytes: (r) => r.authEntryBytes,
  txBytes: (r) => r.txBytes,
};
const summary = Object.fromEntries(Object.entries(MEASURES).map(([name, f]) => {
  const of = (k: Kind) => {
    const v = runs.filter((r) => r.kind === k).map(f).sort((a, b) => a - b);
    return { min: v[0], median: v[Math.floor(v.length / 2)], max: v[v.length - 1] };
  };
  const [direct, guarded] = [of("direct"), of("guarded")];
  const added = guarded.median - direct.median;
  return [name, { direct, guarded, added, addedPercent: +((100 * added) / direct.median).toFixed(1) }];
}));
console.log(JSON.stringify({ at: new Date().toISOString(), guard: guard.id, account, router, tIn, tOut, submitter: submitter.publicKey(), runsOfEachKind: RUNS, summary, warmup, runs }, null, 2));
