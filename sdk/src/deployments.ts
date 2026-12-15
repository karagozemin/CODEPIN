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

/** GitHub's attestation API for a Wasm hash (public, no auth needed). */
export const attestationUrl = (repo: string, sha256: string) => `https://api.github.com/repos/${repo}/attestations/sha256:${sha256}`;

/**
 * Fetches the attestations for `sha256` and checks that one of them is SLSA build
 * provenance from `repo`'s CI workflow with that exact subject digest. This reads the
 * signed statement; full signature verification is `gh attestation verify <file> --repo <repo>`.
 */
export async function attestationFor(repo: string, sha256: string) {
  const r = await fetch(attestationUrl(repo, sha256), { headers: { accept: "application/vnd.github+json" } });
  if (!r.ok) return { ok: false as const, http: r.status };
  const j = (await r.json()) as { attestations: { bundle: { dsseEnvelope: { payload: string } } }[] };
  for (const a of j.attestations ?? []) {
    const st = JSON.parse(Buffer.from(a.bundle.dsseEnvelope.payload, "base64").toString("utf8"));
    const wf = st?.predicate?.buildDefinition?.externalParameters?.workflow;
    const subject = (st?.subject ?? []).find((s: { digest?: { sha256?: string } }) => s.digest?.sha256 === sha256);
    if (subject && st.predicateType === "https://slsa.dev/provenance/v1" && wf?.repository === `https://github.com/${repo}`) {
      return {
        ok: true as const,
        http: r.status,
        subject: subject.name as string,
        workflow: `${wf.path}@${wf.ref}`,
        run: st.predicate?.runDetails?.metadata?.invocationId as string,
        commit: st.predicate?.buildDefinition?.resolvedDependencies?.[0]?.digest?.gitCommit as string,
      };
    }
  }
  return { ok: false as const, http: r.status };
}
