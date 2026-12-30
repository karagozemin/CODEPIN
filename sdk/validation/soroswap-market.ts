import assert from "node:assert/strict";
import {
  Account,
  Address,
  Asset,
  Networks,
  StrKey,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { Net, executableOf, i128, invokeOp } from "../src/index.js";

// https://github.com/soroswap/core/blob/6438eb78a5470a82bb857ab029fa5da58135b6dd/public/testnet.contracts.json
export const hashes = {
  router: "4b95bbf9caec2c6e00c786f53c5f392c2fcdb8435ac0a862ab5e0645eb65824c",
  factory: "86285a9234d3f0d687eaf88efe8d5d72172b38c9a86624c9934c0cbf2aff2993",
  pair: "8447525edd62f72ffaf52136358034657ea0511a8fec1cd0ebde649f86cca464",
};
const router = "CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD";
const factory = "CDP3HMUH6SMS3S7NPGNDJLULCOXXEPSHY4JKUKMBNQMATHDHWXRRJTBY";
const pair = "CCBX3NZTCQLQFSPG7HBOKL4P2RVPOPVFHDNRTOSCCJWBTPL2GHEH7RQS";
const issuer = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const addr = (s: string) => Address.fromString(s).toScVal();

// RPC can return a decimal string even when the SDK declares a number.
export function quoteDeadline(createdAt: unknown) {
  const seconds =
    typeof createdAt === "string" && /^[1-9][0-9]*$/.test(createdAt) ? Number(createdAt) : createdAt;
  assert(
    typeof seconds === "number" && Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 0xffffffff,
  );
  return seconds + 600;
}

export async function probe(net: Net) {
  assert.equal(net.passphrase, Networks.TESTNET);
  assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
  const input = Asset.native().contractId(Networks.TESTNET);
  const output = new Asset("USDC", issuer).contractId(Networks.TESTNET);
  const amount = 10_000_000n;
  const source = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 6));
  async function read(id: string, fn: string, ...args: xdr.ScVal[]) {
    const tx = new TransactionBuilder(new Account(source, "0"), {
      fee: "1000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(invokeOp(id, fn, args))
      .setTimeout(180)
      .build();
    const sim = await net.simulate(tx, "record");
    assert(rpc.Api.isSimulationSuccess(sim) && !rpc.Api.isSimulationRestore(sim) && sim.result, fn);
    assert.equal(sim.result.auth.length, 0, "unexpected authorization request from " + fn);
    return { ledger: sim.latestLedger, value: scValToNative(sim.result.retval) };
  }
  // Don't treat independent RPC reads on different ledgers as one snapshot.
  const start = await net.latestLedger();
  const ids = [router, factory, pair, input, output];
  const expected = [
    "wasm:" + hashes.router,
    "wasm:" + hashes.factory,
    "wasm:" + hashes.pair,
    "stellar_asset",
    "stellar_asset",
  ];
  const identity = () => Promise.all(ids.map((id) => executableOf(net, id)));
  assert.deepEqual(await identity(), expected);
  const [routerFactory, pairFactory, derived, registered, token0, token1, reserves, quote] =
    await Promise.all([
      read(router, "get_factory"),
      read(pair, "factory"),
      read(router, "router_pair_for", addr(input), addr(output)),
      read(factory, "get_pair", addr(input), addr(output)),
      read(pair, "token_0"),
      read(pair, "token_1"),
      read(pair, "get_reserves"),
      read(router, "router_get_amounts_out", i128(amount), xdr.ScVal.scvVec([addr(input), addr(output)])),
    ]);
  assert.deepEqual([routerFactory.value, pairFactory.value], [factory, factory]);
  assert.deepEqual([derived.value, registered.value], [pair, pair]);
  assert.deepEqual([token0.value, token1.value], [output, input]);
  assert(
    Array.isArray(reserves.value) &&
      reserves.value.length === 2 &&
      reserves.value.every((v) => typeof v === "bigint" && v > 0n),
  );
  assert(
    Array.isArray(quote.value) &&
      quote.value.length === 2 &&
      quote.value[0] === amount &&
      typeof quote.value[1] === "bigint" &&
      quote.value[1] > 0n,
  );
  assert.deepEqual(await identity(), expected);
  const end = await net.latestLedger();
  const result = {
    network: Networks.TESTNET,
    start,
    end,
    router,
    factory,
    pair,
    input,
    output,
    reservesLedger: reserves.ledger,
    reservesUSDC_XLM: reserves.value,
    quoteLedger: quote.ledger,
    quoteXLM_USDC: quote.value,
    units: "base units",
  };
  console.log(result);
  return result;
}
