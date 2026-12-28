// Temporary Testnet experiment only. Never writes the published manifests.
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { Keypair, Networks, hash } from "@stellar/stellar-sdk";
import { Net, friendbot, executableOf } from "../src/index.js";
import { Ops } from "../src/ops.js";

const [a, b, confirm] = process.argv.slice(2);
assert(a && b && confirm === "--disposable-testnet" && realpathSync(a) !== realpathSync(b));
const names = {
  guard: "codepin_swap",
  router: "fx_review_router",
  pool: "fx_review_pool",
  replacement: "fx_review_replacement",
  account: "fx_oz_account",
  verifier: "fx_oz_ed25519_verifier",
  threshold: "fx_oz_threshold_policy",
  recipient: "fx_oz_recipient_guard_policy",
  limit: "fx_oz_spending_limit_policy",
};
const artifacts = Object.entries(names).map(([name, file]) => {
  const load = (dir: string) => readFileSync(join(dir, file + ".wasm"));
  const bytes = load(a);
  assert(bytes.equals(load(b)), file + " build mismatch");
  return { name, bytes, digest: Buffer.from(hash(bytes)).toString("hex") };
});
const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
const payer = Keypair.random(),
  ops = new Ops(net, payer);
await friendbot(payer.publicKey());
const wasm: Record<string, string> = {};
for (const { name, bytes, digest } of artifacts) {
  console.error(name, digest);
  wasm[name] = await ops.uploadIfMissing(bytes);
  assert.equal(wasm[name], digest);
  assert(ops.txLog.every((t) => t.status === "SUCCESS"));
}
const guard = await ops.deploy(wasm.guard, [], "deploy disposable V2");
assert.equal(await executableOf(net, guard), "wasm:" + wasm.guard);
console.log(
  JSON.stringify(
    {
      network: net.passphrase,
      build: "local double build, no CI attestation",
      guard,
      wasm,
      transactions: ops.txLog,
    },
    null,
    2,
  ),
);
