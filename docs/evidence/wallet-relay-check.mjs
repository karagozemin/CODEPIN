// Testnet-only consumer check. Run in an empty directory with Node 24 and
// npm install --save-exact codepin-sdk@0.1.1 @stellar/stellar-sdk@17.4.0
// Only the wallet branch imports CODEPIN. The child receives one XDR operation on stdin.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  Address, Asset, BASE_FEE, Keypair, Networks, Operation, TransactionBuilder,
  nativeToScVal, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";

const url = "https://soroban-testnet.stellar.org";
const networkPassphrase = Networks.TESTNET;
const guard = "CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS";

if (process.argv[2] === "--relay") {
  // This process creates its own fee payer. It receives no wallet or setup keys.
  const server = new rpc.Server(url);
  const op = xdr.Operation.fromXDR(readFileSync(0));
  const invocation = op.body.value;
  assert.equal(invocation.auth.length, 1);
  assert.equal(Address.fromScAddress(invocation.hostFunction.value.contractAddress).toString(), guard);
  const relay = Keypair.random();
  const funded = await fetch("https://friendbot.stellar.org/?addr=" + relay.publicKey());
  assert.ok(funded.ok, "Friendbot returned HTTP " + funded.status);
  const source = await server.getAccount(relay.publicKey());
  const draft = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase })
    .addOperation(op).setTimeout(120).build();
  const tx = await server.prepareTransaction(draft);
  tx.sign(relay);
  const sent = await server.sendTransaction(tx);
  assert.ok(["PENDING", "DUPLICATE"].includes(sent.status), sent.status);
  const done = await server.pollTransaction(sent.hash, { attempts: 45 });
  assert.equal(done.status, "SUCCESS", sent.hash);
  const actual = done.envelopeXdr.value.tx.operations[0].body.value.auth;
  assert.equal(actual.length, 1);
  assert.deepEqual(actual[0].toXDR(), invocation.auth[0].toXDR());
  console.log(JSON.stringify({ payer: relay.publicKey(), hash: sent.hash, ledger: done.ledger,
    status: done.status, entryBytes: actual[0].toXDR().length, sameEntry: true }));
} else {
  const {
    Net, ed25519Signer, executableOf, friendbot, guardedCall, i128, invokeOp,
    loadDeployments, randomNonce, signOzAuthEntry, signerScVal,
  } = await import("codepin-sdk");
  // Test fixtures from the public quickstart. No change to the router during this check.
  const accountCode = "0f9489e1a2cd45ef90bbaf38b8b3d439f1aced270224bbfe37985f3435ae69d3";
  const verifierCode = "7b813eae23b0f181ab813c77cf78585249cd5f23ac14da3ab56e57cf602d4e0d";
  const expectedWasm = "17946cea4aa903fed859280613255e75ed7dfe548f452e6dc6303ef701f3fff6";
  const net = new Net(url, networkPassphrase);
  const deployed = loadDeployments().guard;
  assert.equal(deployed.id, guard);
  assert.equal(await executableOf(net, guard), "wasm:" + deployed.wasm);
  const setup = Keypair.random();
  await friendbot(setup.publicKey());
  const addr = value => nativeToScVal(value, { type: "address" });
  async function setupTx(op) {
    const { tx } = await net.prepare(setup, op, "record");
    const result = await net.send(tx);
    assert.equal(result.status, "SUCCESS", result.hash);
    return result;
  }
  async function create(hash, constructorArgs = []) {
    const result = await setupTx(Operation.createCustomContract({
      address: Address.fromString(setup.publicKey()), wasmHash: Buffer.from(hash, "hex"),
      salt: randomBytes(32), constructorArgs,
    }));
    return { id: Address.fromScVal(result.returnValue).toString(), tx: result.hash };
  }
  const verifier = await create(verifierCode);
  const owners = [Keypair.random(), Keypair.random()];
  const signers = owners.map(key => ed25519Signer(verifier.id, key));
  const wallet = await create(accountCode, [xdr.ScVal.scvString("two owners"),
    xdr.ScVal.scvVec(signers.map(signerScVal)), xdr.ScVal.scvMap([])]);
  const account = wallet.id;
  const router = (await create(expectedWasm)).id;
  assert.equal(await executableOf(net, router), "wasm:" + expectedWasm);
  console.log({ wallet, router, verifier: verifier.id });
  async function issue(code, to, amount) {
    const asset = new Asset(code, setup.publicKey());
    await setupTx(Operation.createStellarAssetContract({ asset }));
    const token = asset.contractId(networkPassphrase);
    await setupTx(invokeOp(token, "mint", [addr(to), i128(amount)]));
    return token;
  }
  const input = await issue("PAY", account, 500n);
  const output = await issue("GET", router, 2000n);
  const balances = () => Promise.all([input, output].map(async t =>
    scValToNative(await net.read(setup, t, "balance", [addr(account)]))));
  const before = await balances();
  assert.deepEqual(before, [500n, 0n]);
  const call = guardedCall({
    guard, account, target: router, expectedWasm, fn: "swap",
    args: [addr(account), addr(input), addr(output), i128(37n), i128(73n)],
    transfers: [{ token: input, to: router, amount: 37n }],
  });
  assert.equal(call.contexts, 3);
  const entry = await signOzAuthEntry({
    account, invocation: call.invocation, signers, networkPassphrase,
    ruleIds: Array(call.contexts).fill(0), nonce: randomNonce(),
    expirationLedger: (await net.latestLedger()) + 180,
  });
  assert.equal(Object.keys(scValToNative(entry.credentials.value.signature).signers).length, 2);
  const operation = invokeOp(call.contract, call.fn, call.args, [entry]);
  const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--relay"], {
    input: operation.toXDR(), timeout: 150000, encoding: "utf8",
  });
  if (child.error) throw child.error;
  assert.equal(child.status, 0, child.stderr);
  const receipt = JSON.parse(child.stdout);
  console.log({ receipt, before });
  assert.ok([setup, ...owners].every(k => k.publicKey() !== receipt.payer));
  assert.equal(receipt.entryBytes, entry.toXDR().length);
  const after = await balances();
  assert.deepEqual(after, [463n, 74n]);
  console.log({ after, input, output, setupPayer: setup.publicKey() });
}
