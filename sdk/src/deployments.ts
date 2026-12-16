/**
 * Published testnet deployments of the CODEPIN guard and pin. A copy of
 * deployments/testnet.json, so the npm package and browsers need no file access;
 * test/package.test.ts checks that the two are equal. Both are built by CI (.github/workflows/ci.yml)
 * with a GitHub build attestation over the Wasm; see docs/verification.md.
 */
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

const TESTNET: Deployments = {
  network: "Test SDF Network ; September 2015",
  guard: {
    id: "CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS",
    wasm: "634d6cff545cdd6411365994b17bc586f6272f109ce0a385b256020100d44363",
    deployTx: "df47900a0d15fa316fd83434a406f4fa2fd05c43d2f67adbe26225cf8de4177d",
    ciRun: "https://github.com/karagozemin/CODEPIN/actions/runs/49558804489",
    commit: "8e435cc9d83956f61454326c259765424672c5f7",
  },
  pin: {
    id: "CAGQ2SONO3NWPKMQ2XJRWRZNHI224FMDNRKLHMCV7LFLCUGYLI2VUV3S",
    wasm: "6e1f4a48485f84b46369d85f875dd5ef660f69cdb0c0e2ccf49cbf338144e62a",
    deployTx: "82d7a919144ee502750b4ae82330171160f84ad582b9ceffe13dafb30d544f9a",
    ciRun: "https://github.com/karagozemin/CODEPIN/actions/runs/49558804489",
    commit: "8e435cc9d83956f61454326c259765424672c5f7",
  },
};

export function loadDeployments(): Deployments {
  return structuredClone(TESTNET);
}

/** The published deployment, if it still exists on chain with the published Wasm (testnet resets). */
export async function liveDeployment(net: Net, which: "guard" | "pin"): Promise<Deployment | null> {
  const d = loadDeployments()[which];
  try {
    return (await executableOf(net, d.id)) === `wasm:${d.wasm}` ? d : null;
  } catch {
    return null;
  }
}

export { attestationFor, attestationUrl, type Attestation } from "./attestation.js";
