import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const base = `http://localhost:${Number(process.env.PREVIEW_PORT ?? 4177)}/`;
const out = new URL(process.env.REVIEW_SCREENS ?? "../docs/review/screens/", import.meta.url);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
try {
  for (const width of [1440, 390, 320, 1024]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("request", (r) => {
      if (r.method() !== "GET" || !r.url().startsWith(base)) errors.push(r.url());
    });
    page.setDefaultTimeout(5000);
    const snap = async (name: string, fullPage = false) => {
      await page.waitForTimeout(500);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, name);
      if (width === 1440 || width === 390)
        await page.screenshot({ path: new URL(name + "-" + width + ".png", out).pathname, fullPage });
    };
    await page.route("**/Review-*.js", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    });
    await page.goto(base);
    await page.getByText("Press the key", { exact: true }).waitFor();
    await page.waitForTimeout(1300);
    await snap("after");
    const replay = page.getByText("Replay without a passkey");
    await replay.focus();
    await page.keyboard.press("Enter");
    await page.locator(".loading").waitFor();
    await page.getByText("Pool code changed").waitFor();
    await page.reload();
    const story = page.getByRole("region", { name: "Recorded Testnet transactions" });
    await story.getByText("100 IN → 201 OUT").waitFor();
    await story.locator("summary").click();
    assert.equal(await story.locator('a[href^="https://stellar.expert/explorer/testnet/tx/"]').count(), 8);
    const url = await story.getByText("Receipt JSON").getAttribute("href");
    assert(url);
    const data = await page.evaluate(async path => (await fetch(path)).json(), url);
    assert.equal(Object.keys(data.receipts).length, 16);
    assert.equal(data.receipts.before.guardError, 4204);
    for (const value of [data.routerHash, data.originalHash, data.replacementHash])
      assert((await story.innerText()).includes(value));
    await snap("review", true);
    await page.getByText("Review replacement ↓").click();
    const button = page.getByText("Replay fresh approval");
    assert(await button.isDisabled());
    await page.getByRole("checkbox").focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.getByText(/201 OUT received/).waitFor();
    for (const [id, expected] of Object.entries({
      short: "Below the minimum",
      exact: "Both limits met",
      post: "Code changed during the swap",
      over: "Above the maximum",
      invoice: "Back to finance",
      session: "One standing rule",
      stock: "Two transactions",
      missing: "No verified replay",
    })) {
      await page.goto(base + "#/review/" + id);
      await page.getByText(expected, { exact: false }).first().waitFor();
      if (id === "invoice") {
        await page.getByRole("checkbox").check();
        await page.getByText("Replay the recorded decision").click();
        await page.getByText(/settled 102 once/).waitFor();
      }
      await snap(id, true);
    }
    await page.getByText("Return to the pool case").click();
    await page.getByText("Pool code changed").waitFor();
    await page.goto(base + "#/live");
    await page.reload();
    await page.getByText(/Starting the trial sends public Testnet transactions/).waitFor();
    await snap("opt-in");
    await page.getByText("Watch replay").click();
    await story.waitFor();
    await page.goto(base + "#/approvals");
    await page.getByText("No wallet yet").waitFor();
    await page.goto(base + "#/contracts");
    await page.getByText("Nothing pinned yet").waitFor();
    await page.locator("#cid").fill("bad");
    await page.locator("#cid").press("Enter");
    await page.getByText(/isn.t a contract ID/).waitFor();
    assert.deepEqual(errors, []);
    console.log(width, "OK");
    await page.close();
  }
} finally {
  await browser.close();
}
