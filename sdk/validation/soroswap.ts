// Local experiment and Testnet reads only. No keypair, signing or submission.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  Account, Address, Asset, Networks, StrKey, TransactionBuilder,
  nativeToScVal, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import { Net, contractFn, executableOf, i128, invokeOp, swapV2 } from "../src/index.js";

// https://github.com/soroswap/core/blob/6438eb78a5470a82bb857ab029fa5da58135b6dd/public/testnet.contracts.json
const hashes = {
  router: "4b95bbf9caec2c6e00c786f53c5f392c2fcdb8435ac0a862ab5e0645eb65824c",
  factory: "86285a9234d3f0d687eaf88efe8d5d72172b38c9a86624c9934c0cbf2aff2993",
  pair: "8447525edd62f72ffaf52136358034657ea0511a8fec1cd0ebde649f86cca464",
};
const router = "CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD";
const factory = "CDP3HMUH6SMS3S7NPGNDJLULCOXXEPSHY4JKUKMBNQMATHDHWXRRJTBY";
const pair = "CCBX3NZTCQLQFSPG7HBOKL4P2RVPOPVFHDNRTOSCCJWBTPL2GHEH7RQS";
const issuer = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const addr = (s: string) => Address.fromString(s).toScVal();
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const dir = new URL("../../target/soroswap/", import.meta.url);

async function fetchPrograms(net: Net) {
  mkdirSync(dir, { recursive: true });
  for (const [name, sha] of Object.entries(hashes)) {
    const dest = new URL(name + ".wasm", dir);
    const bytes = await net.server.getContractWasmByHash(Buffer.from(sha, "hex"));
    assert.equal(digest(bytes), sha, name);
    writeFileSync(dest, bytes);
    console.log("Verified Testnet Wasm", name, sha);
  }
}

async function probe(net: Net) {
  const input = Asset.native().contractId(Networks.TESTNET);
  const output = new Asset("USDC", issuer).contractId(Networks.TESTNET);
  const amount = 10_000_000n;
  const source = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 6));
  async function read(id: string, fn: string, ...args: xdr.ScVal[]) {
    const tx = new TransactionBuilder(new Account(source, "0"), {
      fee: "1000", networkPassphrase: Networks.TESTNET,
    }).addOperation(invokeOp(id, fn, args)).setTimeout(180).build();
    const sim = await net.simulate(tx, "record");
    assert(rpc.Api.isSimulationSuccess(sim) && !rpc.Api.isSimulationRestore(sim) && sim.result, fn);
    assert.equal(sim.result.auth.length, 0, "unexpected authorization request from " + fn);
    return { ledger: sim.latestLedger, value: scValToNative(sim.result.retval) };
  }
  // Don't treat independent RPC reads on different ledgers as one snapshot.
  const start = await net.latestLedger();
  const ids = [router, factory, pair, input, output];
  const expected = ["wasm:" + hashes.router, "wasm:" + hashes.factory, "wasm:" + hashes.pair,
    "stellar_asset", "stellar_asset"];
  const identity = () => Promise.all(ids.map(id => executableOf(net, id)));
  assert.deepEqual(await identity(), expected);
  const [routerFactory, pairFactory, derived, registered, token0, token1, reserves, quote] = await Promise.all([
    read(router, "get_factory"), read(pair, "factory"),
    read(router, "router_pair_for", addr(input), addr(output)),
    read(factory, "get_pair", addr(input), addr(output)),
    read(pair, "token_0"), read(pair, "token_1"), read(pair, "get_reserves"),
    read(router, "router_get_amounts_out", i128(amount), xdr.ScVal.scvVec([addr(input), addr(output)])),
  ]);
  assert.deepEqual([routerFactory.value, pairFactory.value], [factory, factory]);
  assert.deepEqual([derived.value, registered.value], [pair, pair]);
  assert.deepEqual([token0.value, token1.value], [output, input]);
  assert(Array.isArray(reserves.value) && reserves.value.length === 2 && reserves.value.every(v => typeof v === "bigint" && v > 0n));
  assert(Array.isArray(quote.value) && quote.value.length === 2 && quote.value[0] === amount &&
    typeof quote.value[1] === "bigint" && quote.value[1] > 0n);
  assert.deepEqual(await identity(), expected);
  const end = await net.latestLedger();
  console.log({ network: Networks.TESTNET, start, end, router, factory, pair, input, output,
    reservesLedger: reserves.ledger, reservesUSDC_XLM: reserves.value,
    quoteLedger: quote.ledger, quoteXLM_USDC: quote.value, units: "base units" });
}

// Reconstruct the four signed contexts instead of reusing the three-context
// authorization for the review router. Never export this as a V2 decoder.
function compare() {
  const v = JSON.parse(readFileSync(new URL("vector.json", dir), "utf8"));
  const adapterHash = digest(readFileSync(new URL("../wasm32v1-none/release/fx_soroswap_router.wasm", dir)));
  const { owner, input, output, pool, adapter, guard, amount, minimum } = v;
  const terms = { guard, owner, receiver: owner, input, output, router: adapter, pool,
    amount, maxDebit: amount, minCredit: minimum };
  const root = swapV2(terms, [
    { address: adapter, code: adapterHash }, { address: pool, code: hashes.pair },
    { address: input, code: "sac" }, { address: output, code: "sac" },
    { address: v.router, code: hashes.router }, { address: v.factory, code: hashes.factory },
  ]);
  const pull = contractFn(input, "transfer", [addr(owner), addr(pool), i128(BigInt(amount))]);
  const swap = contractFn(v.router, "swap_exact_tokens_for_tokens", [
    i128(BigInt(amount)), i128(BigInt(minimum)), xdr.ScVal.scvVec([addr(input), addr(output)]),
    addr(owner), nativeToScVal(BigInt(v.deadline), { type: "u64" }),
  ], [pull]);
  const child = contractFn(adapter, "swap", [
    addr(owner), addr(owner), addr(pool), addr(input), addr(output), i128(BigInt(amount)),
  ], [swap]);
  const tree = contractFn(guard, "swap_v2", root.args, [child]);
  assert.notEqual(root.invocation.toXDR("base64"), v.invocation);
  assert.equal(tree.toXDR("base64"), v.invocation);
  console.log("SDK and signed local Rust invocation trees agree (four contexts)");
}

const mode = process.argv[2];
if (mode === "compare") compare();
else if (mode === "fetch" || mode === "probe") {
  const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
  assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
  if (mode === "fetch") await fetchPrograms(net);
  else await probe(net);
} else throw Error("Expected fetch, probe or compare");
