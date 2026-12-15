/**
 * Headless-browser checks that need no testnet funds:
 *   1. the recorded-run view renders the D2.13/D2.14 evidence with stellar.expert
 *      links, and the page sends no POST while showing it;
 *   2. a friendbot failure (simulated: a local endpoint answering 429) shows a clear
 *      message, creates nothing on chain, and offers the recorded run.
 *
 * Usage (from e2e/): npm ci && npm run offline
 * Output: ../docs/evidence/playground-screenshots/offline-*.png and offline-run.json
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const PORT = Number(process.env.PORT ?? 5189);
const OUT = new URL("../docs/evidence/playground-screenshots/", import.meta.url);
mkdirSync(OUT, { recursive: true });

// A stand-in friendbot that always rate-limits.
let fbHits = 0;
const fb = createServer((_q, r) => { fbHits++; r.writeHead(429); r.end("rate limited"); });
await new Promise<void>((r) => fb.listen(0, "127.0.0.1", r));
const FRIENDBOT_URL = `http://127.0.0.1:${(fb.address() as AddressInfo).port}/`;

const server = spawn("npx", ["tsx", "playground/server.ts"], {
  cwd: new URL("../sdk/", import.meta.url),
  env: { ...process.env, PORT: String(PORT), FRIENDBOT_URL },
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise<void>((resolve, reject) => {
  server.stdout!.on("data", (d) => String(d).includes("playground:") && resolve());
  server.on("exit", (c) => reject(new Error(`server exited ${c}`)));
});

const channel = process.env.E2E_CHANNEL ?? "chrome";
const browser = await chromium.launch(channel ? { channel } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const posts: string[] = [];
page.on("request", (r) => { if (r.method() !== "GET") posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
const result: Record<string, unknown> = {};
const fail = (m: string) => { throw new Error(m); };

try {
  // 1. Recorded run.
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.click("#b-recorded");
  await page.waitForSelector("#recorded-body table.rec");
  const links = await page.locator('#recorded a[href^="https://stellar.expert/explorer/testnet/tx/"]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  const runs = await page.locator("#recorded-body h3").allInnerTexts();
  await page.screenshot({ path: new URL("offline-1-recorded-run.png", OUT).pathname, fullPage: true });
  result.recorded = { runs, tx_links: links.length, posts_while_viewing: [...posts] };
  console.error(`[e2e] recorded: ${runs.length} runs, ${links.length} tx links, ${posts.length} POST requests`);
  if (links.length < 15 || posts.length) fail("recorded view: too few links, or the page sent a POST");

  // 2. Funding failure.
  await page.click("#b-recorded-close");
  await page.click("#b-setup");
  await page.waitForSelector("#alert.on", { timeout: 120_000 });
  const alertText = (await page.locator("#alert").innerText()).replace(/\s+/g, " ").trim();
  const state = await page.evaluate(async () => {
    const w = sessionStorage.getItem("codepin-world");
    return (await fetch(`/api/world/${w}/state`)).json();
  });
  const createEnabled = await page.locator("#b-setup").isEnabled();
  await page.screenshot({ path: new URL("offline-2-funding-failed.png", OUT).pathname, fullPage: true });
  await page.locator("#alert [data-open-recorded]").click();
  await page.waitForSelector("#recorded.on");
  result.funding_failure = { alert: alertText, friendbot_hits: fbHits, world_ready: state.ready, contracts_created: Object.keys(state.contracts ?? {}).length, create_button_enabled_again: createEnabled, recorded_link_works: true };
  console.error(`[e2e] funding failure: "${alertText.slice(0, 140)}" | friendbot hits ${fbHits}, ready=${state.ready}, create enabled=${createEnabled}`);
  if (!/rate-limiting/.test(alertText) || state.ready || !createEnabled) fail("funding failure not handled as expected");
} finally {
  writeFileSync(new URL("offline-run.json", OUT), JSON.stringify({ at: new Date().toISOString(), ...result }, null, 2));
  await browser.close();
  server.kill();
  fb.close();
}
