import assert from "node:assert/strict";
import { test } from "node:test";
import { quoteDeadline } from "../validation/soroswap-market.js";
import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import { decodeSwap, ed25519Signer, reviewSoroswap, signOzAuthEntry, soroswapOrder } from "../src/index.js";

const id = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n));
const key = Keypair.random();
const order = {
  guard: id(1),
  owner: id(2),
  adapter: id(3),
  router: id(4),
  factory: id(5),
  pool: id(6),
  input: id(7),
  output: id(8),
  hashes: {
    adapter: "ab".repeat(32),
    router: "12".repeat(32),
    factory: "cd".repeat(32),
    pool: "34".repeat(32),
  },
  amount: "10000000",
  maxDebit: "10000000",
  minCredit: "3700000",
  floor: "3600000",
  deadline: 600,
};
const profile = {
  owner: order.owner,
  guard: order.guard,
  rule: 0,
  verifier: id(9),
  key: Buffer.from(key.rawPublicKey()).toString("hex"),
  network: Networks.TESTNET,
};
const calls = soroswapOrder(order);
async function sign(phase: keyof typeof calls, count = calls[phase].contexts) {
  const entry = await signOzAuthEntry({
    invocation: calls[phase].invocation,
    account: order.owner,
    signers: [ed25519Signer(profile.verifier, key)],
    networkPassphrase: profile.network,
    expirationLedger: 120,
    nonce: 31n,
    ruleIds: Array<number>(count).fill(0),
  });
  return entry.toXDR("base64");
}

test("stage signs only the adapter quote, separately from the four-context swap", async () => {
  const stage = await sign("stage");
  const record = reviewSoroswap(stage, profile, order, "stage", 120, 599);
  assert.equal(record.phase, "stage");
  assert(!("amount" in record));
  assert.throws(() => reviewSoroswap(stage, profile, order, "protectedSwap", 120, 599));
  const swap = await sign("protectedSwap");
  assert.equal(reviewSoroswap(swap, profile, order, "protectedSwap", 120, 599).nonce, "31");
  assert.throws(() => decodeSwap(swap, profile));
  assert.throws(() => reviewSoroswap(swap, profile, order, "stage", 120, 599));
});

test("Soroswap review binds the exact router child, pins, balances and recipient", async () => {
  const swap = await sign("protectedSwap");
  for (const diff of [
    { deadline: 601 },
    { floor: "1" },
    { amount: "1" },
    { maxDebit: "2" },
    { minCredit: "3" },
    { router: id(22) },
    { factory: id(23) },
    { input: id(24) },
    { output: id(25) },
    { pool: id(26) },
    { adapter: id(27) },
    { owner: id(28) },
    { hashes: { ...order.hashes, router: "ff".repeat(32) } },
  ])
    assert.throws(() => reviewSoroswap(swap, profile, { ...order, ...diff }, "protectedSwap", 90, 100));
});

test("wrong network, OZ signer, rule count, expiry and deadline fail closed", async () => {
  const swap = await sign("protectedSwap");
  const three = await sign("protectedSwap", 3);
  assert.throws(() => reviewSoroswap(three, profile, order, "protectedSwap", 110, 599));
  for (const diff of [{ network: "other" }, { key: "00".repeat(32) }, { rule: 1 }, { verifier: id(29) }])
    assert.throws(() => reviewSoroswap(swap, { ...profile, ...diff }, order, "protectedSwap", 110, 599));
  assert.throws(() => reviewSoroswap(swap, profile, order, "protectedSwap", 121, 599));
  assert.throws(() => reviewSoroswap(swap, profile, order, "protectedSwap", 120, 600));
});

test("invalid Soroswap order inputs cannot be built", () => {
  for (const diff of [
    { adapter: order.router },
    { deadline: NaN },
    { deadline: 1.2 },
    { floor: "00" },
    { floor: "0" },
    { hashes: { ...order.hashes, factory: "sac" } },
  ])
    assert.throws(() => soroswapOrder({ ...order, ...diff }));
});

test("Soroswap computes a ten-minute deadline from numeric and decimal RPC timestamps", () => {
  for (const value of [1798637757, "1798637757"]) assert.equal(quoteDeadline(value), 1798638357);
  for (const value of [0, -1, null, true, "", "1.5", "1e9", 1798637757000, "1798637757600"])
    assert.throws(() => quoteDeadline(value));
});
