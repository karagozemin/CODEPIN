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
  const { html, recorded, deployments, treasury } = renderSite();
  assert.deepEqual(checkSite(html, recorded, deployments, treasury), []);
  const tx = recorded.runs[0].steps.find((s: { tx?: string }) => s.tx)!.tx!;
  assert.ok(checkSite(html.replace("</main>", "Loading…</main>"), recorded, deployments, treasury).some((p) => p.includes("Loading")));
  assert.ok(checkSite(html.split(tx).join("0".repeat(64)), recorded, deployments, treasury).some((p) => p.includes(tx)));
  assert.ok(checkSite(html.replace("</body>", "<script></script></body>"), recorded, deployments, treasury).some((p) => p.includes("script")));
});

test("walkthrough: each step links its tx, a missing link is caught, and a run with other outcomes is refused", async () => {
  const { renderSite, checkSite } = await import("../playground/build-site.js");
  const { walkthroughHTML, walkthroughTxs } = await import("../playground/walkthrough.js");
  const { html, recorded, deployments, treasury } = renderSite();
  const steps = recorded.runs.find((r) => r.id === "D2.31")!.steps;
  const part = walkthroughHTML(treasury, steps);
  assert.ok(html.includes(part));
  const [upgrade] = walkthroughTxs(treasury)[2];
  const broken = html.replace(part, part.split(upgrade).join("0".repeat(64)));
  assert.deepEqual(checkSite(broken, recorded, deployments, treasury), [`walkthrough step 3 lacks its tx link: ${upgrade}`]);
  const moved = structuredClone(treasury);
  moved.step4_guarded.balances.after.IN = 800;
  assert.throws(() => walkthroughHTML(moved, steps), /moved nothing/);
});

test("docs/verification.md lists every transaction verify-onchain checks, and the walkthrough links only checked ones", async () => {
  const { TXS, TXS_CLI27 } = await import("../scripts/verify-onchain.js");
  const { renderSite } = await import("../playground/build-site.js");
  const { walkthroughTxs } = await import("../playground/walkthrough.js");
  const doc = readFileSync(new URL("../../docs/verification.md", import.meta.url), "utf8");
  for (const t of [...TXS, ...TXS_CLI27]) assert.ok(doc.includes(`/tx/${t.hash}`), `${t.what} ${t.hash}`);
  const checked = new Set(TXS.map((t) => t.hash));
  for (const h of walkthroughTxs(renderSite().treasury).flat()) assert.ok(checked.has(h), h);
});
