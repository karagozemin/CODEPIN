// Disposable compatibility experiment. Expiring CallContract rules permit
// other paths too. They do not require the session signer to choose V2.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { Address, Keypair, Networks, xdr } from "@stellar/stellar-sdk";
import {
  Net,
  friendbot,
  ed25519Signer,
  signOzAuthEntry,
  signerScVal,
  randomNonce,
  contractFn,
  i128,
  type OzExternalSigner,
} from "../src/index.js";
import { Ops } from "../src/ops.js";
import { addr, createRoute, inspect, snapshot, type Experiment } from "./route.js";
import { capture } from "./record.js";

const [config, out, flag] = process.argv.slice(2);
assert(out && flag === "--disposable-testnet");
const d: Experiment = JSON.parse(readFileSync(config, "utf8"));
const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
assert.equal(d.network, Networks.TESTNET);
const payer = Keypair.random();
await friendbot(payer.publicKey());
const ops = new Ops(net, payer);
const verifier = await ops.deploy(d.wasm.verifier);
const threshold = await ops.deploy(d.wasm.threshold);
const makeSigner = () => ed25519Signer(verifier, Keypair.random());
const members = [makeSigner(), makeSigner(), makeSigner()],
  quorum = members.slice(0, 2),
  session = makeSigner();
const { scvSymbol: sym, scvU32: u32, scvVec: vec, scvString: str } = xdr.ScVal;
const map = (entries: [xdr.ScVal, xdr.ScVal][]) =>
  xdr.ScVal.scvMap(entries.map(([key, val]) => new xdr.ScMapEntry({ key, val })));
const account = await ops.deploy(d.wasm.account, [
  str("treasury"),
  vec(members.map(signerScVal)),
  map([[addr(threshold), map([[sym("threshold"), u32(2)]])]]),
]);
const terms = await createRoute(ops, d, account);
const { call } = await inspect(ops, d, terms);
const log = {
  network: net.passphrase,
  terms,
  verifier,
  threshold,
  transactions: ops.txLog,
  payer: payer.publicKey(),
};
const save = (values: object) => {
  Object.assign(log, values);
  writeFileSync(out, JSON.stringify(log, null, 2) + "\n");
};
const sign = async (
  invocation: xdr.SorobanAuthorizedInvocation,
  signers: OzExternalSigner[],
  ruleIds: number[],
) =>
  signOzAuthEntry({
    invocation,
    account,
    signers,
    ruleIds,
    nonce: randomNonce(),
    networkPassphrase: net.passphrase,
    expirationLedger: (await net.latestLedger()) + 150,
  });
const swap = async (signers: OzExternalSigner[], rules = [0, 0, 0]) =>
  ops.attempt(call.contract, call.fn, call.args, [await sign(call.invocation, signers, rules)]);
const one = await swap(members.slice(0, 1));
save({ one });
console.error(one);
assert(one.stage === "simulation" && !one.ok && one.errorCodes.includes(3202));
async function settle(name: string, signers: OzExternalSigner[], rules?: number[]) {
  const before = await snapshot(ops, terms),
    result = await swap(signers, rules);
  console.error(name, result);
  assert(result.ok && result.hash);
  const receipt = await capture(net, result.hash),
    after = await snapshot(ops, terms);
  assert.equal(BigInt(before.input) - BigInt(after.input), 100n);
  assert.equal(BigInt(after.output) - BigInt(before.output), 200n);
  save({ [name]: { before, after, receipt } });
}
await settle("quorum", quorum);
const recipient = await ops.deploy(d.wasm.recipient),
  limit = await ops.deploy(d.wasm.limit);
const until = (await net.latestLedger()) + 250;
const policies: [string, xdr.ScVal][] = [
  [recipient, map([[sym("recipients"), vec([addr(terms.pool)])]])],
  [
    limit,
    map([
      [sym("period_ledgers"), u32(300)],
      [sym("spending_limit"), i128(100)],
    ]),
  ],
];
policies.sort(([a], [b]) =>
  Buffer.compare(Address.fromString(a).toScAddress().toXDR(), Address.fromString(b).toScAddress().toXDR()),
);
const rules: number[] = [];
for (const [index, id] of [terms.guard, terms.router, terms.input].entries()) {
  const args = [
    vec([sym("CallContract"), addr(id)]),
    str("trial-" + index),
    u32(until),
    vec([signerScVal(session)]),
    map(index === 2 ? policies.map(([p, v]) => [addr(p), v]) : []),
  ];
  const fn = "add_context_rule";
  const installed = await ops.attempt(account, fn, args, [
    await sign(contractFn(account, fn, args), quorum, [0]),
  ]);
  console.error(installed);
  assert(installed.ok);
  const rule = Number((installed.returnValue as { id: number }).id);
  assert(Number.isInteger(rule) && rule > 0);
  rules.push(rule);
}
save({ rules, until, recipient, limit });
await settle("session", [session], rules);
const repeat = await swap([session], rules);
save({ repeat });
console.error(repeat);
assert(!repeat.ok && repeat.stage === "simulation" && repeat.errorCodes.includes(3221));
