// Use the production build. Only the explicit live check may leave the app origin.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import archive from "../docs/review/attested.json" with { type: "json" };

const base = process.env.APP_URL ?? "http://localhost:4177/";
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
const ids = ["before", "exact", "post", "over", "short", "fresh"] as const;
try {
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
    [320, 640],
    [820, 900],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
    const errors: string[] = [];
    let allowed = "";
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(15000);
    await p.route("**/*", (route) => {
      const req = route.request();
      if (req.method() === "GET" && (req.url().startsWith(base) || req.url() === allowed))
        return route.continue();
      errors.push(req.url());
      return route.abort();
    });
    await p.addInitScript(() => {
      for (const name of ["get", "create"])
        Object.defineProperty(navigator.credentials, name, {
          value() {
            sessionStorage.setItem("credential", name);
            throw Error("Unexpected wallet request");
          },
        });
    });
    const fits = async () =>
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "overflow " + width);
    await p.goto(base);
    await p.getByRole("link", { name: "Interactive demo" }).click();
    await p.getByRole("heading", { name: "Would you approve this swap?" }).waitFor();
    await p.getByRole("button", { name: "Approve" }).waitFor();
    await p.evaluate(() => document.fonts.ready);
    if (process.env.SCREENSHOTS)
      await p.screenshot({ path: process.env.SCREENSHOTS + "/jury-" + width + ".png", fullPage: true });
    const bottom = await p.locator(".votes").evaluate((el) => el.getBoundingClientRect().bottom);
    console.log(width, "choices end at", Math.round(bottom));
    assert(bottom <= height);
    await fits();
    assert.deepEqual(await p.locator("tbody td").allTextContents(), [
      "100 IN",
      "100 IN",
      "200 OUT",
      "201 OUT",
      "Same",
      "Same",
      "H1",
      "H2",
    ]);
    for (const [i, id] of ids.entries()) {
      const r = archive.receipts[id];
      if (i) await p.locator(".judge nav button").nth(i).press("Enter");
      assert.equal(await p.locator(".proof-links").count(), 0);
      assert.doesNotMatch(await p.locator(".decision").innerText(), /BLOCKED|SUCCESS|#420/);
      for (const vote of ["Approve", "Reject"]) {
        await p.getByRole("button", { name: vote, exact: true }).click();
        const result = r.firstContractError ? "BLOCKED · #" + r.firstContractError.code : "SUCCESS";
        await p.getByRole("heading", { name: result }).waitFor();
        assert.equal(
          await p.locator(".proof-links a").getAttribute("href"),
          "https://stellar.expert/explorer/testnet/tx/" + r.hash,
        );
        if (vote === "Approve") {
          await p.getByText("Try again").click();
          continue;
        }
        await p.getByText("Inspect evidence").click();
        assert((await p.locator(".choice").innerText()).includes(r.hash));
        await fits();
        if (width === 1366 && process.env.LIVE === "1") {
          allowed = "https://horizon-testnet.stellar.org/transactions/" + r.hash;
          await p.getByRole("button", { name: "Check Horizon" }).click();
          await p.getByText(/Horizon matched/).waitFor({ timeout: 18000 });
          allowed = "";
        }
      }
    }
    assert.deepEqual(
      await p.locator(".experiments a").evaluateAll((links) => links.map((a) => a.getAttribute("href"))),
      [
        "#/fleet",
        "#/soroswap",
        "https://github.com/karagozemin/CODEPIN/blob/main/docs/review/invoice-relay.md#invoice-202",
      ],
    );
    assert.equal(await p.evaluate(() => sessionStorage.getItem("credential")), null);
    assert.deepEqual(errors, []);
    await p.close();
    console.log(width, "six scenarios, both decisions checked");
  }
} finally {
  await browser.close();
}
