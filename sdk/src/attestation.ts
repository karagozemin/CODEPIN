/**
 * GitHub build attestations for a Wasm hash (SEP-0055). Browser-safe: no Node APIs
 * besides the global Buffer, which the web app polyfills.
 */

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
