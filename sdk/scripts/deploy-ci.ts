/**
 * Deploys the CI-built guard and pin to testnet and writes deployments/testnet.json.
 *
 * Usage (from sdk/):
 *   gh run download <run-id> -n wasm -D <dir>
 *   npx tsx scripts/deploy-ci.ts <dir> <run-id> > ../docs/evidence/deploy-ci.json
 *
 * Refuses to deploy a Wasm that has no build attestation from this repo's CI.
 * The payer is a fresh friendbot key; neither contract has an admin or constructor.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { Net, friendbot } from "../src/net.js";
import { Ops, type TxRecord } from "../src/ops.js";
import { attestationFor, type Deployments } from "../src/deployments.js";

const REPO = "karagozemin/CODEPIN";
const [dir, runId] = process.argv.slice(2);
if (!dir || !runId) throw new Error("usage: deploy-ci.ts <wasm-dir> <ci-run-id>");

const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
const payer = Keypair.random();
const txs: TxRecord[] = [];
const ops = new Ops(net, payer, txs);
await friendbot(payer.publicKey());

const out: Record<string, unknown> = { at: new Date().toISOString(), payer: payer.publicKey() };
const dep: Partial<Deployments> = { network: Networks.TESTNET };
for (const [name, file] of [["guard", "codepin_guard.wasm"], ["pin", "codepin_pin.wasm"]] as const) {
  const bytes = readFileSync(`${dir}/${file}`);
  const sha = createHash("sha256").update(bytes).digest("hex");
  const att = await attestationFor(REPO, sha);
  if (!att.ok) throw new Error(`${file} ${sha}: no CI build attestation from ${REPO} (HTTP ${att.http}); refusing to deploy`);
  const own = att.all.find((a) => a.run?.includes(`/runs/${runId}/`));
  if (!own) throw new Error(`${file}: attested by ${att.all.map((a) => a.run).join(", ")}, not run ${runId}`);
  const uploaded = await ops.uploadIfMissing(bytes);
  if (uploaded !== sha) throw new Error(`${file}: uploaded hash ${uploaded} != file hash ${sha}`);
  const id = await ops.deploy(sha, [], `deploy CODEPIN ${name} (CI-built)`);
  const deployTx = txs.at(-1)!.hash;
  dep[name] = { id, wasm: sha, deployTx, ciRun: `https://github.com/${REPO}/actions/runs/${runId}`, commit: own.commit };
  out[name] = { file, sha256: sha, attestation: own, id, deployTx };
  console.error(`[deploy] ${name}: ${id} wasm ${sha} (attested by ${own.workflow}, commit ${own.commit?.slice(0, 7)})`);
}
out.txs = txs;
writeFileSync(new URL("../../deployments/testnet.json", import.meta.url), JSON.stringify(dep, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
