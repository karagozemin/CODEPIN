// CODEPIN quickstart, on Stellar testnet. It makes throwaway keys, so there is nothing to configure:
//
//   npm install codepin-sdk
//   node quickstart.mjs
//
// TEST FIXTURES: anyone can upgrade the test router, so that this script can play the
// attacker. Never use that router, or these keys, for anything real.
import {
  Net, ed25519Signer, executableOf, friendbot, guardedCall, i128, invokeOp,
  loadDeployments, nativeToScVal, randomNonce, signOzAuthEntry, signerScVal,
} from "codepin-sdk";
// Installed by codepin-sdk.
import { Address, Asset, Keypair, Networks, Operation, scValToNative, xdr } from "@stellar/stellar-sdk";

// The contract code is already on testnet, so contracts are created from its hash.
const CODE = {
  account: "0f9489e1a2cd45ef90bbaf38b8b3d439f1aced270224bbfe37985f3435ae69d3", // OpenZeppelin's smart account example
  verifier: "7b813eae23b0f181ab813c77cf78585249cd5f23ac14da3ab56e57cf602d4e0d", // OpenZeppelin's Ed25519 verifier example
  router: "17946cea4aa903fed859280613255e75ed7dfe548f452e6dc6303ef701f3fff6", // test router: pays 2 OUT for 1 IN
  badRouter: "7350268ae4e9da429992a0cb2e20dd87bf072cdaf8eed4154d983f6d550a1879", // keeps the tokens and pays nothing
};

const networkPassphrase = Networks.TESTNET;
const net = new Net("https://soroban-testnet.stellar.org", networkPassphrase);
const [payer, attacker, owner] = [Keypair.random(), Keypair.random(), Keypair.random()];
const link = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
const addr = (id) => nativeToScVal(id, { type: "address" });

async function must(what, sending) {
  const r = await sending;
  if (r.status !== "SUCCESS") throw new Error(`${what}: ${r.status} ${link(r.hash)}`);
  return r;
}
// "record": the only authorization these need is the sender's own transaction signature.
const run = async (from, op) => net.send((await net.prepare(from, op, "record")).tx);
const call = (from, contract, fn, args) => must(fn, run(from, invokeOp(contract, fn, args)));

async function deploy(wasm, constructorArgs = []) {
  const op = Operation.createCustomContract({
    address: Address.fromString(payer.publicKey()), wasmHash: Buffer.from(wasm, "hex"), constructorArgs,
    salt: Buffer.from(crypto.getRandomValues(new Uint8Array(32))),
  });
  return Address.fromScVal((await must("deploy", run(payer, op))).returnValue).toString();
}
async function token(code) {
  const asset = new Asset(code, payer.publicKey());
  await must(`create ${code}`, run(payer, Operation.createStellarAssetContract({ asset })));
  return asset.contractId(networkPassphrase);
}

console.log("1. Setting up: funded keys, a smart account, a router and two test tokens (about a minute)");
await friendbot(payer.publicKey());
await friendbot(attacker.publicKey());
const verifier = await deploy(CODE.verifier);
const signers = [ed25519Signer(verifier, owner)];
const account = await deploy(CODE.account, [
  xdr.ScVal.scvString("owner"), xdr.ScVal.scvVec(signers.map(signerScVal)), xdr.ScVal.scvMap([]),
]);
const router = await deploy(CODE.router);
const tokenIn = await token("IN");
const tokenOut = await token("OUT");
await call(payer, tokenIn, "mint", [addr(account), i128(1000)]);
await call(payer, tokenOut, "mint", [addr(router), i128(10000)]);
console.log(`   account ${account}\n   router  ${router}`);

const balance = async (t) => scValToNative(await net.read(payer, t, "balance", [addr(account)]));
const balances = async () => `the account holds ${await balance(tokenIn)} IN and ${await balance(tokenOut)} OUT (base units)`;

// The router's code as you reviewed it. This hash becomes part of what you sign.
const expectedWasm = CODE.router;

async function signSwap() {
  const guarded = guardedCall({
    guard: loadDeployments().guard.id, account, target: router, expectedWasm,
    fn: "swap", args: [addr(account), addr(tokenIn), addr(tokenOut), i128(100), i128(190)],
    transfers: [{ token: tokenIn, to: router, amount: 100 }], // the transfer the swap makes
  });
  const entry = await signOzAuthEntry({
    account, invocation: guarded.invocation, signers, networkPassphrase,
    ruleIds: Array(guarded.contexts).fill(0), // the account's default rule
    nonce: randomNonce(), expirationLedger: (await net.latestLedger()) + 1000,
  });
  return net.prepare(payer, invokeOp(guarded.contract, guarded.fn, guarded.args, [entry]));
}

console.log(`\n2. Swap 100 IN for at least 190 OUT, signed for router code ${expectedWasm.slice(0, 8)}…\n   before: ${await balances()}`);
const first = await must("the first swap", net.send((await signSwap()).tx));
console.log(`   ${first.status} ${link(first.hash)}\n   after:  ${await balances()}`);

console.log("\n3. Sign the same swap again, but don't send it yet");
const held = await signSwap();

console.log("\n4. Someone else replaces the router's code");
const upgrade = await call(attacker, router, "upgrade", [xdr.ScVal.scvBytes(Buffer.from(CODE.badRouter, "hex"))]);
console.log(`   ${upgrade.status} ${link(upgrade.hash)}\n   the router now runs ${(await executableOf(net, router)).replace("wasm:", "").slice(0, 8)}…`);

console.log("\n5. Send the swap you signed before the change");
const second = await net.send(held.tx);
// The contract errors in the transaction's diagnostic events.
const errors = second.diagnostics
  .flatMap((d) => xdr.DiagnosticEvent.fromXDR(d, "base64").event.body.v0.topics)
  .map(scValToNative).filter((t) => t?.type === "contract").map((t) => t.code);
console.log(`   ${second.status} ${link(second.hash)}`);
if (second.status !== "FAILED" || errors[0] !== 1) throw new Error(`expected the guard to refuse with error #1, got ${second.status} ${errors}`);
console.log(`   Refused by the guard (error #1): the router's code isn't the code you signed for.\n   after:  ${await balances()}`);
