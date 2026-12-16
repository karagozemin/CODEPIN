import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { FriendbotError, friendbot } from "../src/net.js";

const evidenceDir = new URL("../../docs/evidence/", import.meta.url);
const evidence = readdirSync(evidenceDir)
  .filter((f) => /\.(json|txt)$/.test(f))
  .map((f) => readFileSync(new URL(f, evidenceDir), "utf8"))
  .join("\n");
const recorded = JSON.parse(readFileSync(new URL("../playground/recorded.json", import.meta.url), "utf8"));

test("recorded run: every tx hash and contract ID appears in docs/evidence", () => {
  let n = 0;
  for (const run of recorded.runs) {
    for (const id of [...Object.values(run.contracts), ...(run.scenarios ?? []).flatMap((x: { account?: string }) => x.account ?? [])] as string[]) assert.ok(evidence.includes(id), `contract ${id} (${run.id})`);
    for (const s of run.steps) {
      if (!s.tx) continue;
      assert.match(s.tx, /^[0-9a-f]{64}$/);
      assert.ok(s.closedAt && s.ledger, `ledger close time of ${s.tx}`);
      assert.ok(evidence.includes(s.tx), `tx ${s.tx} (${run.id}: ${s.what})`);
      n++;
    }
  }
  assert.ok(n >= 15);
});

async function withFriendbot(statuses: number[], fn: (hits: () => number) => Promise<void>) {
  let i = 0;
  const srv = createServer((_req, res) => { res.writeHead(statuses[Math.min(i++, statuses.length - 1)]); res.end(); });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const prev = process.env.FRIENDBOT_URL;
  process.env.FRIENDBOT_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/`;
  try { await fn(() => i); } finally {
    if (prev === undefined) delete process.env.FRIENDBOT_URL; else process.env.FRIENDBOT_URL = prev;
    srv.close();
  }
}

test("friendbot: 429 is retried, then a FriendbotError names the rate limit", async () => {
  await withFriendbot([429], async (hits) => {
    await assert.rejects(friendbot("GX", { attempts: 3, backoffMs: 1 }), (e: unknown) =>
      e instanceof FriendbotError && e.status === 429 && /rate-limiting/.test(e.message));
    assert.equal(hits(), 3);
  });
});

test("friendbot: recovers after a 429; 400 (already funded) counts as success", async () => {
  await withFriendbot([429, 200], async (hits) => { await friendbot("GX", { backoffMs: 1 }); assert.equal(hits(), 2); });
  await withFriendbot([400], async (hits) => { await friendbot("GX", { backoffMs: 1 }); assert.equal(hits(), 1); });
});

test("friendbot: other 4xx is not retried", async () => {
  await withFriendbot([403], async (hits) => {
    await assert.rejects(friendbot("GX", { attempts: 3, backoffMs: 1 }), (e: unknown) => e instanceof FriendbotError && e.status === 403);
    assert.equal(hits(), 1);
  });
});

test("static site: pre-rendered HTML passes the check; the check catches Loading, a missing hash and a script", async () => {
  const { renderSite, checkSite } = await import("../playground/build-site.js");
  const { html, recorded, deployments } = renderSite();
  assert.deepEqual(checkSite(html, recorded, deployments), []);
  const tx = recorded.runs[0].steps.find((s: { tx?: string }) => s.tx)!.tx!;
  assert.ok(checkSite(html.replace("</main>", "Loading…</main>"), recorded, deployments).some((p) => p.includes("Loading")));
  assert.ok(checkSite(html.split(tx).join("0".repeat(64)), recorded, deployments).some((p) => p.includes(tx)));
  assert.ok(checkSite(html.replace("</body>", "<script></script></body>"), recorded, deployments).some((p) => p.includes("script")));
});
