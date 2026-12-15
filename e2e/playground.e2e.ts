/**
 * Headless-browser run of the playground against testnet, with a full-page
 * screenshot after every step. Uses the locally installed Google Chrome
 * (channel "chrome"); set E2E_CHANNEL="" to use Playwright's own Chromium.
 *
 * Usage (from e2e/): npm ci && npm run playground
 * Output: ../docs/evidence/playground-screenshots/NN-step.png and run.json
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, type Page } from "playwright";

const PORT = Number(process.env.PORT ?? 5188);
const OUT = new URL("../docs/evidence/playground-screenshots/", import.meta.url);
mkdirSync(OUT, { recursive: true });

const server = spawn("npx", ["tsx", "playground/server.ts"], {
  cwd: new URL("../sdk/", import.meta.url),
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise<void>((resolve, reject) => {
  server.stdout!.on("data", (d) => String(d).includes("playground:") && resolve());
  server.on("exit", (c) => reject(new Error(`server exited ${c}`)));
});

const channel = process.env.E2E_CHANNEL ?? "chrome";
const browser = await chromium.launch(channel ? { channel } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const log: Record<string, unknown>[] = [];
let n = 0;

async function shot(name: string) {
  n += 1;
  const file = `${String(n).padStart(2, "0")}-${name}.png`;
  await page.screenshot({ path: new URL(file, OUT).pathname, fullPage: true });
  return file;
}

/** Clicks a step button (by its data-act, nth occurrence), waits until the step finishes. */
async function step(p: Page, act: string, name: string, nth = 0) {
  const before = await p.locator("#events .event").count();
  await p.locator(`button[data-act="${act}"]`).nth(nth).click();
  await p.waitForFunction((b) => document.querySelectorAll("#events .event").length > b && !document.getElementById("busy")!.classList.contains("on"), before, { timeout: 300_000 });
  const top = p.locator("#events .event").first();
  const text = (await top.innerText()).replace(/\s+/g, " ").trim();
  const links = await top.locator('a[href^="https://stellar.expert/explorer/testnet/tx/"]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  const file = await shot(name);
  log.push({ step: name, act, event: text, tx_links: links, screenshot: file });
  console.error(`[e2e] ${name}: ${links.length} tx link(s) | ${text.slice(0, 120)}`);
}

try {
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await shot("start");
  await step(page, "setup", "setup");
  await step(page, "sign", "sign-both");
  await step(page, "upgradeR2", "router-to-R2", 0);
  await step(page, "submitStock", "submit-stock");
  await step(page, "submitGuarded", "submit-guarded");
  await step(page, "upgradeR1", "router-to-R1");
  await step(page, "installSession", "install-session");
  await step(page, "check", "codepin-check");
  await step(page, "sessionSwap", "session-swap", 0);
  await step(page, "sessionSteal", "session-steal");
  await step(page, "upgradeR2", "router-to-R2-again", 1);
  await step(page, "sessionSwap", "session-swap-on-R2", 1);
  // Let the page re-lay out at the new width before a full-page capture.
  await page.setViewportSize({ width: 420, height: 900 });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot("narrow-viewport");
} finally {
  writeFileSync(new URL("run.json", OUT), JSON.stringify({ at: new Date().toISOString(), steps: log }, null, 2));
  await browser.close();
  server.kill();
}
