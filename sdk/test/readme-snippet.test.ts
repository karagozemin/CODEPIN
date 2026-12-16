import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Address, Keypair, StrKey, scValToNative } from "@stellar/stellar-sdk";
import { ed25519Signer } from "../src/ozAuth.js";
import { signGuardedSwap } from "../../examples/guarded-call/guarded-call.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("the README's snippet is the code in examples/guarded-call (which npm test compiles)", () => {
  const src = read("../../examples/guarded-call/guarded-call.ts");
  const region = src.split("  // README:start\n")[1].split("  // README:end")[0].replace(/^ {2}/gm, "").trim();
  const block = read("../../README.md").match(/```ts\n([\s\S]*?)```/)![1].trim();
  assert.equal(block, region);
});

test("the README's snippet signs guard.call with the expected hash, and the swap and transfer as children", async () => {
  const c = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n));
  const [guard, account, router, tokenIn, tokenOut, verifier] = [1, 2, 3, 4, 5, 6].map(c);
  const expectedWasm = "ab".repeat(32);
  const { entry } = await signGuardedSwap({
    guard, account, router, tokenIn, tokenOut, expectedWasm,
    signers: [ed25519Signer(verifier, Keypair.random())], expirationLedger: 1000, networkPassphrase: "test",
  });
  const node = (i: typeof entry.rootInvocation) => {
    const f = i.function as any;
    const a = f.contractFn ?? f.value;
    return { at: Address.fromScAddress(a.contractAddress).toString(), fn: String(a.functionName), args: a.args.map((x: any) => scValToNative(x)) };
  };
  const root = node(entry.rootInvocation);
  assert.deepEqual([root.at, root.fn, root.args[0], root.args[1], root.args[3]], [guard, "call", account, router, "swap"]);
  assert.equal(root.args[2][0], "Wasm");
  assert.equal(Buffer.from(root.args[2][1]).toString("hex"), expectedWasm);
  const swap = entry.rootInvocation.subInvocations[0];
  assert.deepEqual([node(swap).at, node(swap).fn], [router, "swap"]);
  const transfer = node(swap.subInvocations[0]);
  assert.deepEqual([transfer.at, transfer.fn, transfer.args], [tokenIn, "transfer", [account, router, 100n]]);
});

test("examples/quickstart imports only codepin-sdk, the Stellar SDK it installs, and names the package exports", async () => {
  const src = read("../../examples/quickstart/quickstart.mjs");
  const names = src.match(/import \{([^}]*)\} from "codepin-sdk"/)![1].split(",").map((n) => n.trim()).filter(Boolean);
  const sdk: Record<string, unknown> = await import("../src/index.js");
  assert.ok(names.length > 5);
  assert.deepEqual(names.filter((n) => !(n in sdk)), []);
  const froms = [...src.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(froms, ["codepin-sdk", "@stellar/stellar-sdk"]);
});
