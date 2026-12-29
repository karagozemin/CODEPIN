import { observeCodes } from "../src/executable.js";
// Controlled Testnet fixtures only. Never use these unrestricted contracts with real assets.
import { Address, Networks, scValToNative, xdr } from "@stellar/stellar-sdk";
import { executableOf } from "../src/chain.js";
import { i128 } from "../src/calls.js";
import { discoverSwap, selectSwap } from "../src/discovery.js";
import { invokeOp } from "../src/net.js";
import { Ops } from "../src/ops.js";
import { swapRoute, type SwapTerms } from "../src/swap.js";

export type Experiment = { network: string; guard: string; wasm: Record<string, string> };
export const addr = (v: string) => Address.fromString(v).toScVal();
export const bytes = (v: string) => xdr.ScVal.scvBytes(Buffer.from(v, "hex"));

export async function control(ops: Ops, contract: string, fn: string, args: xdr.ScVal[]) {
  const result = await ops.sourceCall(contract, fn, args);
  if (!result.ok) throw Error(result.message ?? fn + " " + result.status + " " + result.hash);
  return result;
}
export async function createRoute(ops: Ops, d: Experiment, owner: string): Promise<SwapTerms> {
  if (
    d.network !== Networks.TESTNET ||
    ops.net.passphrase !== Networks.TESTNET ||
    (await ops.net.server.getNetwork()).passphrase !== Networks.TESTNET ||
    (await executableOf(ops.net, d.guard)) !== "wasm:" + d.wasm.guard
  )
    throw Error("Testnet guard unavailable or changed. Stop and check the deployment.");
  const router = await ops.deploy(d.wasm.router),
    pool = await ops.deploy(d.wasm.pool);
  const tag = Buffer.from(crypto.getRandomValues(new Uint8Array(4)))
    .toString("hex")
    .toUpperCase();
  const input = await ops.sac("IN" + tag),
    output = await ops.sac("OUT" + tag);
  await control(ops, pool, "set", [i128(200), xdr.ScVal.scvVoid()]);
  await control(ops, input, "mint", [addr(owner), i128(1000)]);
  await control(ops, output, "mint", [addr(pool), i128(10000)]);
  return {
    guard: d.guard,
    owner,
    receiver: owner,
    router,
    pool,
    input,
    output,
    amount: "100",
    maxDebit: "100",
    minCredit: "200",
  };
}

export async function snapshot(ops: Ops, t: SwapTerms) {
  const { net, payer } = ops;
  const balance = async (id: string, holder: string) =>
    String(scValToNative(await net.read(payer, id, "balance", [addr(holder)])));
  const [input, output, poolInput, poolOutput, observation, quote] = await Promise.all([
    balance(t.input, t.owner),
    balance(t.output, t.receiver),
    balance(t.input, t.pool),
    balance(t.output, t.pool),
    observeCodes(net.server, [t.router, t.pool]),
    net.read(payer, t.pool, "quote"),
  ]);
  const [router, pool] = observation.codes.map(c => {
    if (!("hash" in c)) throw Error("Route executable unavailable");
    return "wasm:" + c.hash;
  });
  return { input, output, poolInput, poolOutput, router, pool, quote: String(scValToNative(quote)) };
}

export async function inspect(ops: Ops, d: Experiment, t: SwapTerms, replacement = false) {
  const { net, payer } = ops;
  const route = swapRoute(t);
  const tx = await net.build(payer, invokeOp(route.contract, route.fn, route.args));
  for (let attempt = 0; ; attempt++) {
    try {
      const discovery = await discoverSwap(net.server, tx);
      if (
        discovery.network !== Networks.TESTNET ||
        discovery.unresolved.length ||
        t.guard !== d.guard ||
        (await executableOf(net, t.guard)) !== "wasm:" + d.wasm.guard
      )
        throw Error("Unresolved contract or unexpected guard");
      const call = selectSwap(t, discovery, [
        { address: t.router, code: d.wasm.router },
        { address: t.pool, code: replacement ? d.wasm.replacement : d.wasm.pool },
        { address: t.input, code: "sac" },
        { address: t.output, code: "sac" },
      ]);
      return { call, ledger: discovery.ledger };
    } catch (e) {
      if (attempt >= 4 || !(e instanceof Error && e.message.includes("crossed a ledger"))) throw e;
    }
  }
}
