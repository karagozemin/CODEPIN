import { chromium } from "playwright";
import assert from "node:assert/strict";
import f from "../docs/review/fleet.json" with { type: "json" };

const base = process.env.APP_URL ?? "http://localhost:4177/";
const pages = process.env.FLEET_PAGES ?? "http://localhost:4178/fleet/";
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
try {
  for (const width of [320, 390, 1024, 1440]) {
    const viewport = { width, height: 900 };
    const p = await browser.newPage({ viewport, reducedMotion: "reduce" });
    p.setDefaultTimeout(20000);
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (
        r.method() !== "GET" &&
        r.method() !== "OPTIONS" &&
        (!r.url().includes("soroban-testnet.stellar.org") ||
          !["getNetwork", "getLedgerEntries", "getLatestLedger"].includes(r.postDataJSON()?.method))
      )
        errors.push(r.url());
    });
    const fits = async () =>
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "overflow " + width);
    await p.goto(base);
    await p.getByRole("link", { name: "Replay five pools" }).click();
    await p.locator(".fleet-map").waitFor();
    await p.reload();
    await p.locator(".fleet-map").waitFor();
    for (const [i, tx] of [f.baseline.receipt, f.update, f.stale.receipt, f.fresh.receipt].entries()) {
      const button = p.locator(".fleet nav button").nth(i);
      await button.focus();
      await p.keyboard.press("Enter");
      await p.locator(`.fleet-story a[href$="${tx.hash}"]`).waitFor();
      assert.match(await p.locator(".control").innerText(), /H1 · 200 OUT/);
      assert.equal(
        await p
          .locator(".branch")
          .filter({ hasText: i ? "201 OUT" : "200 OUT" })
          .count(),
        5,
      );
      await fits();
    }
    await p.locator(".fleet summary").click();
    await fits();
    await p.route("https://soroban-testnet.stellar.org/**", (r) => r.abort());
    await p.getByRole("button", { name: "Check current state" }).click();
    await p.getByText(/Current state unavailable/).waitFor();
    assert.deepEqual(errors, []);
    await p.close();
    const html = await browser.newPage({ viewport, javaScriptEnabled: false });
    await html.goto(pages);
    await html.getByText(/Held swap refused/).waitFor();
    for (const tx of [f.baseline.receipt, f.update, f.stale.receipt, f.unchanged.receipt, f.fresh.receipt])
      assert.equal(await html.locator(`a[href$="${tx.hash}"]`).count(), 1);
    assert(await html.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await html.close();
    console.log("Replay, offline fallback and script-free Pages", width);
  }
  const page = await browser.newPage();
  await page.goto(base + "#/fleet");
  await page.getByRole("button", { name: "Check current state" }).click();
  await page.getByText(/All six pool identities/).waitFor();
  console.log(await page.getByRole("status").innerText());
  for (const [id, label, hash] of [
    [f.terms.pool, "Shared ExternalRef", f.wasm.replacement],
    [f.direct, "Direct Wasm", f.wasm.pool],
  ]) {
    await page.goto(base + "#/contracts/" + id);
    await page.getByText(new RegExp(label)).waitFor();
    const card = page.locator(".card.contract");
    assert((await card.innerText()).includes("Testnet ledger"));
    assert.equal(
      (await card.locator(".digits").first().textContent())?.replace(/\s/g, "").toLowerCase(),
      hash,
    );
    if (id === f.terms.pool) assert((await card.innerText()).includes(f.reference));
    console.log(label, id);
  }
} finally {
  await browser.close();
}
