import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Account,
  TransactionBuilder,
  StrKey,
  Address,
  SorobanDataBuilder,
  xdr,
  type rpc,
} from "@stellar/stellar-sdk";
import { invokeOp } from "../src/net.js";
import { swapRoute, decodeSwap, compareSwap, swapV2, units } from "../src/swap.js";
import { discoverSwap, selectSwap, resolveInstances } from "../src/discovery.js";
import { review, cases, profile } from "../review/model.js";
import samples from "../../docs/review/swaps.json" with { type: "json" };

const good = review("exact"),
  t = good.approval;
test("decode real Rust entries, rebuild every signed child and check rollback evidence", () => {
  for (const id of cases) assert.equal(review(id).approval.version, 2);
  assert.equal(review("before").comparison.pre[0], t.pool);
  assert.equal(review("short").currentQuote, "199");
  assert.equal(good.comparison.credit, "200");
  assert.throws(() => review("exact", []));
  const altered = structuredClone(samples);
  altered[0].end[1] = "1";
  assert.throws(() => review("exact", altered));
});
test("credentials are bound to network, account configuration and exact invocation", () => {
  const s = samples[0].entry;
  for (const change of [
    { network: "other" },
    { rule: 1 },
    { key: "00".repeat(32) },
    { owner: t.pool },
    { guard: t.pool },
    { verifier: t.router },
  ])
    assert.throws(() => decodeSwap(s, { ...profile, ...change }));
  const raw = Buffer.from(s, "base64");
  raw[raw.length - 5] ^= 1;
  assert.throws(() => decodeSwap(raw.toString("base64"), profile));
  assert.throws(() => decodeSwap(samples[5].entry, profile));
});
test("exact integers, asset kinds and canonical order", () => {
  for (const value of [0.01, 1, NaN, "1e3", "01", "-1", (1n << 127n).toString()])
    assert.throws(() => units(value as string));
  assert.equal(units("9007199254740993"), 9007199254740993n);
  assert.deepEqual(swapV2(t, [...t.pins].reverse()).selected, t.pins);
  for (const pins of [t.pins.slice(1), [...t.pins, t.pins[0]], t.pins.map((p) => ({ ...p, code: "sac" }))])
    assert.throws(() => swapV2(t, pins));
  assert.throws(() => swapV2({ ...t, receiver: "C".repeat(56) }, t.pins));
});
test("missing, extra, expired, pre, post and economic observations stay distinct", () => {
  const o = good.observation;
  const status = (patch: Partial<typeof o>) => compareSwap(t, { ...o, ...patch }).status;
  assert.equal(status({ after: undefined }), "incomplete");
  assert.equal(status({ ledger: t.expiry + 1 }), "expired");
  assert.equal(status({ ledger: t.expiry }), "consistent");
  assert.throws(() => status({ before: {} }));
  assert.throws(() => status({ before: { ...o.before, [t.owner]: "sac" } }));
  assert.equal(status({ after: review("before").observation.before }), "changed-after");
  assert.equal(status({ end: ["899", "200"] }), "excess-debit");
  assert.equal(status({ end: ["900", "199"] }), "short-credit");
});

// Offline RPC boundary control. Real XDR ledger keys, synthetic server responses.
const keys = t.pins.map((p) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: Address.fromString(p.address).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  ),
);
const data = new SorobanDataBuilder().setReadOnly(keys.slice(0, 2)).setReadWrite(keys.slice(2));
const route = swapRoute(t);
const source = StrKey.encodeEd25519PublicKey(Buffer.from(profile.key, "hex"));
const proposal = new TransactionBuilder(new Account(source, "0"), {
  fee: "1000",
  networkPassphrase: profile.network,
})
  .addOperation(invokeOp(route.contract, route.fn, route.args))
  .setTimeout(60)
  .build();
const auth = new xdr.SorobanAuthorizationEntry({
  credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
    new xdr.SorobanAddressCredentials({
      address: Address.fromString(t.owner).toScAddress(),
      nonce: xdr.Int64.fromString("1"),
      signatureExpirationLedger: 0,
      signature: xdr.ScVal.scvVoid(),
    }),
  ),
  rootInvocation: route.invocation,
});
const ref = new xdr.ContractExecutableExternalRef({
  executableOwner: Address.fromString(t.router).toScAddress(),
  tag: "pool",
});
const server = {
  simulateTransaction: async () => ({ transactionData: data, latestLedger: 50, result: { auth: [auth] } }),
  getLatestLedger: async () => ({ sequence: 50 }),
  getContractInstance: async (id: string) => ({
    executable:
      id === t.pool
        ? xdr.ContractExecutable.contractExecutableExternalRef(ref)
        : id === t.router
          ? xdr.ContractExecutable.contractExecutableWasm(Buffer.from(good.observation.before[id], "hex"))
          : xdr.ContractExecutable.contractExecutableStellarAsset(),
  }),
  getExternalRefWasmHash: async (reference: xdr.ContractExecutableExternalRef) => {
    assert.equal(reference, ref);
    return Buffer.from(good.observation.before[t.pool], "hex");
  },
} as unknown as rpc.Server;
test("record simulation combines both footprint halves, resolves shared code, requires explicit selection", async () => {
  const d = await discoverSwap(server, proposal);
  assert.equal(d.network, profile.network);
  assert.throws(() => selectSwap({ ...t, amount: "99" }, d, t.pins));
  assert.deepEqual(
    d.observed.filter((o) => o.shared).map((o) => o.address),
    [t.pool],
  );
  assert.deepEqual(selectSwap(t, d, t.pins).selected, t.pins);
  assert.throws(() => selectSwap(t, { ...d, unresolved: [t.pool] }, t.pins));
  assert.throws(() => selectSwap(t, { ...d, observed: [...d.observed, d.observed[0]] }, t.pins));
  await assert.rejects(resolveInstances([...keys, keys[0]], server));
  const missing = await resolveInstances(keys, {
    getContractInstance: server.getContractInstance,
    getExternalRefWasmHash: async () => {
      throw Error();
    },
  });
  assert.deepEqual(missing.unresolved, [t.pool]);
  await assert.rejects(
    discoverSwap(
      { ...server, getLatestLedger: async () => ({ sequence: 51 }) } as unknown as rpc.Server,
      proposal,
    ),
  );
});
test("a fresh nonce and pool version preserve the original owner bounds", () => {
  const stale = review("before"),
    fresh = review("fresh");
  assert.equal(fresh.comparison.credit, "201");
  assert.notEqual(fresh.approval.nonce, stale.approval.nonce);
  assert.deepEqual(fresh.approval, {
    ...stale.approval,
    nonce: "2",
    pins: stale.approval.pins.map((p) => ({ ...p, code: stale.observation.before[p.address] })),
  });
});

test("record mode reads an addressV2 owner and still checks the entire route", async () => {
  if (!("address" in auth.credentials)) throw Error();
  const observed = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(auth.credentials.address),
    rootInvocation: route.invocation,
  });
  const d = await discoverSwap(
    {
      ...server,
      simulateTransaction: async () => ({
        transactionData: data,
        latestLedger: 50,
        result: { auth: [observed] },
      }),
    } as unknown as rpc.Server,
    proposal,
  );
  assert.equal(d.authorizationRoots[0].owner, t.owner);
  assert.deepEqual(selectSwap(t, d, t.pins).selected, t.pins);
  assert.throws(() => selectSwap({ ...t, receiver: t.pool }, d, t.pins));
});

test("only explicit preflight saturation retries, with a bound", async () => {
  const { preflight } = await import("../src/net.js");
  let calls = 0;
  const busy = { code: -32004, message: "preflight queue full; retry later" };
  const noWait = async () => {};
  assert.equal(
    await preflight(async () => {
      if (++calls < 3) throw busy;
      return true;
    }, noWait),
    true,
  );
  calls = 0;
  await assert.rejects(
    preflight(async () => {
      calls++;
      throw busy;
    }, noWait),
  );
  assert.equal(calls, 5);
  await assert.rejects(
    preflight(async () => {
      calls++;
      throw Error("failed");
    }, noWait),
  );
  assert.equal(calls, 6);
});

test("pool replacement preserves the reviewed tree, display and submission arguments", async () => {
  const { reviewPoolReplacement } = await import("../src/swap.js");
  const old = swapV2(t, t.pins);
  const code = "3a".repeat(32);
  const pins = t.pins.map((p) => (p.address === t.pool ? { ...p, code } : p));
  const next = swapV2(t, pins);
  assert.equal(reviewPoolReplacement(old, next, t, code).replacement, code);
  for (const changed of [
    old,
    { ...next, args: old.args },
    { ...next, selected: old.selected },
    { ...next, invocation: old.invocation },
    swapV2({ ...t, minCredit: "1" }, pins),
    swapV2({ ...t, receiver: t.router }, pins),
    swapV2(
      t,
      pins.map((p) => (p.address === t.router ? { ...p, code } : p)),
    ),
  ])
    assert.throws(() => reviewPoolReplacement(old, changed, t, code));
});

import { observeCodes, resolveCode } from "../src/executable.js";
test("ledger-only identities distinguish unavailable, missing, malformed and non-Wasm", async () => {
  const read = async (ex: unknown, hash?: unknown) => resolveCode({
    getContractInstance: async () => {
      if (ex === null) throw { code: 404, message: "Could not obtain contract instance from server" };
      if (!ex) throw Error("offline");
      return { executable: ex };
    },
    getExternalRefWasmHash: async () => hash,
  } as unknown as rpc.Server, t.pool);
  assert.equal((await read(null)).kind, "missing");
  assert.equal((await read(undefined)).kind, "unresolved");
  assert.equal((await read({ type: "future" })).kind, "unsupported");
  assert.equal((await read(xdr.ContractExecutable.contractExecutableStellarAsset())).kind, "asset");
  const type = "contractExecutableExternalRef";
  for (const externalRef of [ref, {}, { executableOwner: ref.executableOwner }, { tag: "x" }]) {
    assert.equal((await read({ type, externalRef })).kind, "unresolved");
  }
  for (const h of [Buffer.alloc(31), "a".repeat(32), Buffer.alloc(33)]) {
    assert.equal((await read({ type, externalRef: ref }, h)).kind, "unresolved");
    assert.equal((await read({ type: "contractExecutableWasm", value: { value: h } })).kind, "unresolved");
  }
});
test("tag identity, stable observations, movement and bounded ledger retries", async () => {
  let ledger = 1, n = 0;
  const reader = { ...server, getLatestLedger: async () => ({ sequence: ++n === 1 ? 49 : 50 }),
    getExternalRefWasmHash: async () => Buffer.alloc(32, ledger) } as unknown as rpc.Server;
  const read = () => observeCodes(reader, [t.pool, t.router]);
  const first = await read();
  assert.equal(n, 4);
  assert.equal(first.codes[1].kind, "direct");
  assert.deepEqual(first.codes[0], { kind: "shared", owner: t.router, tag: "pool", hash: "01".repeat(32) });
  assert.deepEqual(await read(), first);
  ledger++;
  assert.deepEqual((await read()).codes[0], { ...first.codes[0], hash: "02".repeat(32) });
  await assert.rejects(observeCodes({ ...reader, getLatestLedger: async () => ({ sequence: ++n }) } as rpc.Server, [t.pool]), /Unstable/);
  await assert.rejects(observeCodes({ ...reader, getContractInstance: () => server.getContractInstance(t.pool),
    getExternalRefWasmHash: async () => Buffer.alloc(32, ++ledger) } as unknown as rpc.Server, [t.pool, t.router]), /Mixed/);
});

import { executableOf } from "../src/chain.js";
import type { Net } from "../src/net.js";
test("matching resolved bytes never qualify a shared instance as a direct guard", async () => {
  const digest = Buffer.alloc(32, 42);
  const shared = xdr.ContractExecutable.contractExecutableExternalRef(ref);
  const net = (executable: xdr.ContractExecutable) => ({
    server: { getLedgerEntries: async (key: unknown) => ({
      entries: [{ key, val: { contractData: { val: { instance: { executable } } } } }],
    }) },
  }) as unknown as Net;
  const direct = xdr.ContractExecutable.contractExecutableWasm(digest);
  const trusted = await executableOf(net(direct), t.pool);
  assert.equal(trusted, "wasm:" + digest.toString("hex"));
  assert.notEqual(await executableOf(net(shared), t.pool), trusted);
  const moved = new xdr.ContractExecutableExternalRef({ executableOwner:ref.executableOwner, tag:"Pool / 2" });
  for (const tag of [ref,moved]) {
    const result = await resolveCode({
      getContractInstance: async () => ({ executable:xdr.ContractExecutable.contractExecutableExternalRef(tag) }),
      getExternalRefWasmHash: async () => digest,
    } as unknown as rpc.Server, t.pool);
    assert(result.kind === "shared");
    assert.equal(result.tag, String(tag.tag));
    assert.equal("wasm:" + result.hash, trusted);
  }
});
