/**
 * GitHub build attestations for a Wasm hash (SEP-0055). Browser-safe: no Node APIs
 * besides the global Buffer, which the web app polyfills.
 */

/** GitHub's attestation API for a Wasm hash (public, no auth needed). */
export const attestationUrl = (repo: string, sha256: string) => `https://api.github.com/repos/${repo}/attestations/sha256:${sha256}`;

export interface Attestation {
  subject: string;
  workflow: string;
  run: string;
  commit: string;
}

/** The provenance statements in one API page that name `repo`'s workflow and this exact digest. */
export function provenanceIn(page: unknown, repo: string, sha256: string): Attestation[] {
  const out: Attestation[] = [];
  for (const a of (page as { attestations?: { bundle: { dsseEnvelope: { payload: string } } }[] }).attestations ?? []) {
    const st = JSON.parse(Buffer.from(a.bundle.dsseEnvelope.payload, "base64").toString("utf8"));
    const build = st?.predicate?.buildDefinition;
    const wf = build?.externalParameters?.workflow;
    const subject = (st?.subject ?? []).find((s: { digest?: { sha256?: string } }) => s.digest?.sha256 === sha256);
    if (subject && st.predicateType === "https://slsa.dev/provenance/v1" && wf?.repository === `https://github.com/${repo}`) {
      out.push({
        subject: subject.name,
        workflow: `${wf.path}@${wf.ref}`,
        run: st.predicate?.runDetails?.metadata?.invocationId,
        commit: build?.resolvedDependencies?.[0]?.digest?.gitCommit,
      });
    }
  }
  return out;
}

/**
 * Fetches every attestation for `sha256` and keeps those that are SLSA build provenance
 * from `repo`'s CI workflow with that exact subject digest. Every CI run that builds the
 * same bytes adds one, so `all` can be long (newest first). The top-level fields are those
 * of `commit` when it is given and present, otherwise of the newest.
 *
 * This reads the provenance statement. It does not verify its signature: the full check is
 * `gh attestation verify <file> --repo <repo>`.
 */
export async function attestationFor(repo: string, sha256: string, commit?: string) {
  const all: Attestation[] = [];
  let http = 0;
  let next: string | undefined = `${attestationUrl(repo, sha256)}?per_page=30`;
  while (next) {
    const options = { headers: { accept: "application/vnd.github+json" } };
    let r: Response = await fetch(next, options);
    // Re-fetch only this page on transient gateway failures. Keep a partial
    // result explicitly incomplete and never bypass 403 or 429.
    for (const delay of [350, 1100]) {
      if (![502, 503, 504].includes(r.status)) break;
      await r.body?.cancel();
      await new Promise(resolve => setTimeout(resolve, delay));
      r = await fetch(next, options);
    }
    http = r.status;
    if (!r.ok) break;
    all.push(...provenanceIn(await r.json(), repo, sha256));
    next = /<([^>]+)>;\s*rel="next"/.exec(r.headers.get("link") ?? "")?.[1];
  }
  const one = all.find((a) => a.commit === commit) ?? all[0];
  // `next` is still set when a later page failed: the list is then incomplete.
  return one ? { ok: true as const, http, ...one, all, complete: !next } : { ok: false as const, http };
}
