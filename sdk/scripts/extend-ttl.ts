/**
 * Reads, and with --extend extends, how long the published contracts and the demo
 * fixtures stay live on testnet. Soroban entries are archived when their time-to-live
 * runs out; anyone may extend it. Uses a throwaway friendbot key, no secrets.
 *
 * Usage (from sdk/): npx tsx scripts/extend-ttl.ts [--extend] > out.json
 */
import { Address, Keypair, Networks, Operation, SorobanDataBuilder, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { Net, field, friendbot } from "../src/net.js";
import { KNOWN_RG_WASM, KNOWN_SL_WASM } from "../src/session.js";
import { loadDeployments } from "../src/deployments.js";
import { readFileSync } from "node:fs";
import { CONTRACTS_CLI27 } from "./verify-onchain.js";

const EXTEND_TO = 3_000_000; // ledgers from now; about 170 days at 5 s
const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
const d = loadDeployments();
const app = JSON.parse(readFileSync(new URL("../../deployments/testnet-app.json", import.meta.url), "utf8")) as Record<"recipientGuard" | "spendingLimit", { id: string }>;
const code = (h: string) => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(h, "hex") }));
const instance = (c: string) =>
  xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: Address.fromString(c).toScAddress(),
    key: xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: field(xdr.ContractDataDurability, "persistent"),
  }));

const ITEMS: [string, xdr.LedgerKey][] = [
  ["guard instance", instance(d.guard.id)],
  ["guard Wasm", code(d.guard.wasm)],
  ["pin instance", instance(d.pin.id)],
  ["pin Wasm", code(d.pin.wasm)],
  ["fx-router R1 Wasm", code("17946cea4aa903fed859280613255e75ed7dfe548f452e6dc6303ef701f3fff6")],
  ["fx-router R2 Wasm", code("7350268ae4e9da429992a0cb2e20dd87bf072cdaf8eed4154d983f6d550a1879")],
  // Used by examples/quickstart
  ["OZ account example Wasm", code("0f9489e1a2cd45ef90bbaf38b8b3d439f1aced270224bbfe37985f3435ae69d3")],
  ["OZ Ed25519 verifier example Wasm", code("7b813eae23b0f181ab813c77cf78585249cd5f23ac14da3ab56e57cf602d4e0d")],
  ["OZ recipient_guard Wasm (CI build)", code(KNOWN_RG_WASM[0])],
  ["OZ spending_limit Wasm (CI build)", code(KNOWN_SL_WASM[0])],
  ["app: shared recipient_guard instance", instance(app.recipientGuard.id)],
  ["app: shared spending_limit instance", instance(app.spendingLimit.id)],
  // Historical contracts that verify-onchain.ts still checks
  ...CONTRACTS_CLI27.map((c): [string, xdr.LedgerKey] => [c.what, instance(c.id)]),
];

async function ttl() {
  const now = await net.latestLedger();
  const r = await net.server.getLedgerEntries(...ITEMS.map(([, k]) => k));
  return ITEMS.map(([what, k]) => {
    const until = r.entries.find((e) => e.key.toXDR("base64") === k.toXDR("base64"))?.liveUntilLedgerSeq ?? null;
    return { what, liveUntilLedger: until, daysLeft: until === null ? null : +(((until - now) * 5) / 86400).toFixed(1) };
  });
}

const before = await ttl();
let tx: { hash: string; status: string } | undefined;
if (process.argv.includes("--extend")) {
  const payer = Keypair.random();
  await friendbot(payer.publicKey());
  const raw = new TransactionBuilder(await net.server.getAccount(payer.publicKey()), { fee: "1000000", networkPassphrase: net.passphrase })
    .addOperation(Operation.extendFootprintTtl({ extendTo: EXTEND_TO }))
    .setSorobanData(new SorobanDataBuilder().setReadOnly(ITEMS.map(([, k]) => k)).build())
    .setTimeout(300)
    .build();
  const sim = await net.server.simulateTransaction(raw);
  if (!rpc.Api.isSimulationSuccess(sim)) throw new Error(`simulation: ${JSON.stringify((sim as any).error)}`);
  const t = rpc.assembleTransaction(raw, sim).build();
  t.sign(payer);
  const res = await net.send(t);
  tx = { hash: res.hash, status: res.status };
}
console.log(JSON.stringify({ at: new Date().toISOString(), before, tx, after: tx && (await ttl()) }, null, 2));
