import { chromium } from "playwright";
import assert from "node:assert/strict";
import fleet from "../docs/review/fleet.json" with { type: "json" };

const base = process.env.APP_URL ?? "http://localhost:4177/";
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
try {
  for (const width of [320, 390, 820, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 320 ? 640 : 900 },
      reducedMotion: "reduce",
    });
    const errors: string[] = [];
    page.setDefaultTimeout(8000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => {
      const r = route.request();
      if (r.method() === "GET" && r.url().startsWith(base)) return route.continue();
      errors.push(r.url());
      return route.abort();
    });
    await page.addInitScript(() => {
      for (const method of ["get", "create"])
        Object.defineProperty(navigator.credentials, method, {
          value() {
            sessionStorage.setItem("credential", method);
            throw Error("Unexpected wallet prompt");
          },
        });
    });
    const fits = async () =>
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        "overflow " + width,
      );
    const capture = async (name: string) => {
      await fits();
      if (process.env.SCREENSHOTS)
        await page.screenshot({
          path: process.env.SCREENSHOTS + "/" + width + "-" + name + ".png",
          fullPage: true,
        });
    };
    await page.goto(base + "#/fleet");
    await page.locator(".fleet-map").waitFor();
    for (const step of ["One update", "Held approval", "Fresh approval"]) {
      await page.getByRole("button", { name: "Next · " + step }).press("Enter");
    }
    await page.getByRole("link", { name: /Review the queue/ }).press("Enter");
    await page.waitForURL(base + "#/fleet/treasury");
    await page.reload();
    await page.getByRole("heading", { name: "Which orders need review?" }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator(".pins-match").count(), 6);
    await capture("before");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Apply shared update");
    await page.keyboard.press("Space");
    await page.getByText("5 of 6 need review").waitFor();
    assert.equal(await page.locator(".owner-review").count(), 5);
    assert.equal(await page.locator(".pins-match").count(), 1);
    assert.match(await page.locator("tbody tr").last().innerText(), /Direct.*pins-match/s);
    assert.deepEqual(
      await page.locator(".queue-links a").evaluateAll((links) => links.map((a) => a.getAttribute("href"))),
      [fleet.stale, fleet.unchanged, fleet.fresh].map(
        (row) => "https://stellar.expert/explorer/testnet/tx/" + row.receipt.hash,
      ),
    );
    await capture("after");
    await page.keyboard.press("Enter");
    await page.getByText("0 of 6 need review").waitFor();
    assert.equal(await page.locator(".pins-match").count(), 6);
    for (const [id, message, total] of [
      [203, /Hold. This invoice/, 0],
      [202, /Allocated to INV-202/, 1],
      [202, /Already allocated/, 1],
      [203, /Hold. This invoice/, 1],
    ] as const) {
      await page.getByRole("button", { name: "INV-" + id }).press("Enter");
      await page.getByText(message).waitFor();
      await page.getByText("Credits allocated · " + total).waitFor();
      if (width === 1440 && process.env.SCREENSHOTS)
        await capture(
          "claim-" + id + "-" + total + "-" + (message.source.startsWith("Already") ? "retry" : "request"),
        );
      await fits();
    }
    assert.equal(await page.evaluate(() => sessionStorage.getItem("credential")), null);
    assert.deepEqual(errors, []);
    console.log(width, "offline queue, receipts, reset, invoice illustration and keyboard OK");
    await page.close();
  }
} finally {
  await browser.close();
}
