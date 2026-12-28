import { test } from "node:test";
import assert from "node:assert/strict";
import { attestationFor } from "../src/attestation.js";
import { sourceSummary } from "../scripts/tx-evidence.js";

const REPO = "o/r", SHA = "ab".repeat(32);
const att = (commit: string, over: { repository?: string; sha?: string } = {}) => {
  const st = {
    predicateType: "https://slsa.dev/provenance/v1",
    subject: [{ name: "x.wasm", digest: { sha256: over.sha ?? SHA } }],
    predicate: {
      buildDefinition: {
        externalParameters: { workflow: { repository: over.repository ?? `https://github.com/${REPO}`, path: "ci.yml", ref: "main" } },
        resolvedDependencies: [{ digest: { gitCommit: commit } }],
      },
      runDetails: { metadata: { invocationId: `run-${commit}` } },
    },
  };
  return { bundle: { dsseEnvelope: { payload: Buffer.from(JSON.stringify(st)).toString("base64") } } };
};

async function withPages<T>(pages: (unknown[] | number)[], run: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const i = Number(new URL(url).searchParams.get("after") ?? 0);
    const p = pages[i];
    if (typeof p === "number") return new Response("", { status: p });
    const link = i + 1 < pages.length ? { link: `<https://api.github.com/x?after=${i + 1}>; rel="next"` } : undefined;
    return new Response(JSON.stringify({ attestations: p }), { headers: link });
  }) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = real; }
}

test("attestations: every match is listed across pages, and the deployed commit is found on a later one", async () => {
  const pages = [[att("new"), att("other-repo", { repository: "https://github.com/evil/r" })], [att("other-bytes", { sha: "cd".repeat(32) }), att("deployed")]];
  const r = await withPages(pages, () => attestationFor(REPO, SHA, "deployed"));
  assert.ok(r.ok);
  assert.deepEqual(r.all.map((x) => x.commit), ["new", "deployed"]);
  assert.deepEqual([r.commit, r.run, r.complete], ["deployed", "run-deployed", true]);
  const newest = await withPages(pages, () => attestationFor(REPO, SHA));
  assert.equal(newest.ok && newest.commit, "new");
});

test("attestations: a failing later page is reported as incomplete; none is not ok", async () => {
  const r = await withPages([[att("new")], 403], () => attestationFor(REPO, SHA, "deployed"));
  assert.ok(r.ok);
  assert.deepEqual([r.commit, r.complete], ["new", false]);
  assert.deepEqual(await withPages([404], () => attestationFor(REPO, SHA)), { ok: false, http: 404 });
});

test("verify-onchain's summary separates live RPC results from archived ones", () => {
  const lines = sourceSummary({ contracts: 6, attested: 2, txs: 30, diagnostics: ["rpc", "docs/evidence/tx-xdr.json", "docs/evidence/tx-xdr.json"] });
  assert.match(lines[0], /^live, testnet RPC: .*1 of 3/);
  assert.match(lines[3], /^archived, .*: errors and calls of 2 of 3/);
  assert.match(sourceSummary({ contracts: 6, attested: 2, txs: 30, diagnostics: ["rpc"] })[3], /no result/);
});

test("a transient gateway failure retries only the missing provenance page", async () => {
  const real = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    urls.push(url);
    if (urls.length === 2) return new Response("", { status: 502 });
    const first = urls.length === 1;
    return new Response(JSON.stringify({ attestations: [att(first ? "latest" : "deployed")] }), {
      headers: first ? { link: '<https://api.github.com/x?after=1>; rel="next"' } : undefined,
    });
  }) as typeof fetch;
  try {
    const result = await attestationFor(REPO, SHA, "deployed");
    assert.ok(result.ok && result.complete);
    assert.equal(result.commit, "deployed");
    assert.equal(result.all.length, 2);
    assert.equal(urls.length, 3);
    assert.equal(urls[1], urls[2]);
  } finally { globalThis.fetch = real; }
});
