/**
 * Published testnet deployments of the CODEPIN guard and pin
 * (deployments/testnet.json). Both are built by CI (.github/workflows/ci.yml)
 * with a GitHub build attestation over the Wasm; see README "Verify on chain".
 */
import { readFileSync } from "node:fs";
import type { Net } from "./net.js";
import { executableOf } from "./chain.js";

export interface Deployment {
  id: string;
  wasm: string;
  deployTx: string;
  ciRun: string;
  commit: string;
}
export interface Deployments {
  network: string;
  guard: Deployment;
  pin: Deployment;
}

const FILE = new URL("../../deployments/testnet.json", import.meta.url);

export function loadDeployments(): Deployments | null {
  try {
    return JSON.parse(readFileSync(FILE, "utf8")) as Deployments;
  } catch {
    return null;
  }
}

/** The published deployment, if it still exists on chain with the published Wasm (testnet resets). */
export async function liveDeployment(net: Net, which: "guard" | "pin"): Promise<Deployment | null> {
  const d = loadDeployments()?.[which];
  if (!d) return null;
  try {
    return (await executableOf(net, d.id)) === `wasm:${d.wasm}` ? d : null;
  } catch {
    return null;
  }
}

export { attestationFor, attestationUrl } from "./attestation.js";
