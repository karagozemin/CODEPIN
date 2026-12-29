// Read-only by default. Only deploy bytes returned by the provenance gate.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { Address, Keypair, Networks, hash } from "@stellar/stellar-sdk";
import { Net, executableOf, friendbot } from "../src/index.js";
import { Ops } from "../src/ops.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const path = root + "deployments/testnet-v2-attested.json";
const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
const digest = (b: Uint8Array) => Buffer.from(hash(Buffer.from(b))).toString("hex");
assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
const expected = JSON.parse(readFileSync(root + "deployments/testnet-experiment.json", "utf8")).wasm;
const dir = mkdtempSync(tmpdir() + "/swap-");
try {
  const verify = () =>
    JSON.parse(
      execFileSync("python3", ["scripts/verify-swap-build.py", dir + "/ci.wasm"], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "inherit"],
      })
        .trim()
        .split("\n")
        .at(-1)!,
    );
  const fresh = !existsSync(path);
  if (fresh) assert.equal(process.argv[2], "--disposable-testnet");
  const proof = fresh || process.argv.includes("--build") ? verify() : undefined;
  const d = fresh
    ? await (async () => {
        const bytes = readFileSync(dir + "/ci.wasm");
        assert.equal(proof.wasm, expected.guard);
        assert.equal(digest(bytes), proof.wasm);
        const ops = new Ops(net, Keypair.random());
        await friendbot(ops.payer.publicKey());
        assert.equal(await ops.uploadIfMissing(bytes), proof.wasm);
        assert(ops.txLog.every((t) => t.status === "SUCCESS"));
        const installed = ops.txLog.length === 0;
        const guard = await ops.deploy(proof.wasm, [], "deploy direct SwapGuard");
        const tx = ops.txLog.at(-1)!;
        const r = await net.server.getTransaction(tx.hash);
        assert(r.status === "SUCCESS");
        return {
          version: 1,
          network: net.passphrase,
          guard,
          wasm: expected,
          proof,
          repository: "karagozemin/CODEPIN",
          toolchain: "stellar-cli 30.0.1, Rust 1.95.0, SEP-0055",
          verify: "make verify-attested STELLAR=stellar",
          installedBeforeDeploy: installed,
          transactions: ops.txLog,
          ledger: r.ledger,
          utc: new Date(r.createdAt * 1000).toISOString(),
        };
      })()
    : JSON.parse(readFileSync(path, "utf8"));
  if (proof) assert.deepEqual(d.proof, proof);
  assert.deepEqual(d.wasm, expected);
  assert.equal(d.network, Networks.TESTNET);
  assert.equal(d.proof.wasm, expected.guard);
  assert.equal(await executableOf(net, d.guard), "wasm:" + d.proof.wasm);
  assert.equal(
    digest(await net.server.getContractWasmByHash(Buffer.from(d.proof.wasm, "hex"))),
    d.proof.wasm,
  );
  const r = await net.server.getTransaction(d.transactions.at(-1).hash);
  if (r.status === "NOT_FOUND")
    console.warn("Deployment receipt unavailable. Checked current instance and bytes only.");
  else {
    assert(r.status === "SUCCESS");
    assert.equal(r.ledger, d.ledger);
    assert.equal(new Date(r.createdAt * 1000).toISOString(), d.utc);
    assert.equal(Address.fromScVal(r.returnValue!).toString(), d.guard);
  }
  if (fresh) writeFileSync(path, JSON.stringify(d, null, 2) + "\n", { flag: "wx" });
  console.log(d.guard, d.proof.wasm);
} finally {
  rmSync(dir, { recursive: true });
}
