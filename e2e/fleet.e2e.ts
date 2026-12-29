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
    // No network or wallet access is needed, even when opening the trial.
    await p.route("**/*", (route) => {
      const req = route.request();
      if (req.method() === "GET" && req.url().startsWith(base)) return route.continue();
      errors.push(req.url());
      return route.abort();
    });
    await p.addInitScript(() => {
      for (const action of ["get", "create"]) {
        Object.defineProperty(navigator.credentials, action, {
          value() {
            sessionStorage.setItem("wallet-prompt", action);
            throw Error("Unexpected credential request");
          },
        });
      }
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
    const story = p.locator(".fleet-story");
    await p.goBack();
    await p.waitForURL(base + "#/fleet/held");
    await p.reload();
    await story.getByText("Refused · #4204").waitFor();
    const held = await story.innerText();
    for (const text of [
      "Minimum 200 OUT · Quote 201 OUT",
      "Signed H1 → Observed H2",
      "stopped before routing",
      "No swap tokens moved",
      "Fee 17820 stroops",
      "900 IN / 200 OUT → 900 IN / 200 OUT",
    ])
      assert(held.includes(text), text);
    await story.getByRole("button", { name: "Next · Fresh approval" }).press("Enter");
    await p.waitForURL(base + "#/fleet/fresh");
    await p.reload();
    await story.getByText("100 IN → 201 OUT").waitFor();
    const fresh = await story.innerText();
    const control = "900 IN / 200 OUT → 800 IN / 400 OUT";
    const settlement = "800 IN / 400 OUT → 700 IN / 601 OUT";
    assert(fresh.includes(control) && fresh.indexOf(control) < fresh.indexOf(settlement));
    assert(fresh.includes("expired at ledger 6504752") && fresh.includes("new nonce and expiry"));
    assert(fresh.includes("Same receiver · Max 100 IN · Min 200 OUT"));
    assert.equal(
      await story.getByRole("link", { name: /Control · ledger 6504726/ }).getAttribute("href"),
      "https://stellar.expert/explorer/testnet/tx/" + f.unchanged.receipt.hash,
    );
    const scope = await p.locator(".paper").first().innerText();
    assert(
      scope.includes("router, pool 1 and two asset contracts") &&
        scope.includes("Pools 2–5 were observed only"),
    );
    assert(scope.includes("does not revoke") && scope.includes("requires setup"));
    await p.locator(".fleet summary").click();
    const details = p.locator(".fleet details");
    for (const hash of [f.wasm.pool, f.wasm.replacement]) assert((await details.innerText()).includes(hash));
    const links = await details
      .locator("a")
      .evaluateAll((as) => as.map((a) => a.getAttribute("href")!.split("/").pop()));
    assert.deepEqual(
      links,
      [f.baseline.receipt, f.update, f.stale.receipt, f.unchanged.receipt, f.fresh.receipt].map(
        (r) => r.hash,
      ),
    );
    assert.equal(await p.locator('a[href$="docs/review/fleet.json"]').count(), 1);
    assert.equal(await p.locator('a[href="#/review"]').count(), 1);
    await fits();
    await p.getByRole("link", { name: /local rollback/ }).press("Enter");
    await p.waitForURL(base + "#/review/short");
    const sheet = p.locator(".sheet");
    await sheet.getByText(/#4207/).waitFor();
    const short = await sheet.innerText();
    assert.match(short, /Local host/i);
    assert.match(short, /≥ 200[\s\S]*199 quoted/);
    assert.match(short, /Rolled back[\s\S]*0 → 0/);
    await p.getByRole("link", { name: /Exact match/ }).click();
    await sheet.getByText("Settled locally").waitFor();
    assert.match(await sheet.innerText(), /0 → 200/);
    await p.goBack();
    await p.goBack();
    await p.getByRole("link", { name: "Try a separate V2 swap with a passkey" }).click();
    await p.waitForURL(base + "#/live");
    await p.getByRole("button", { name: "Set up Testnet wallet" }).waitFor();
    assert(await p.evaluate(() => !sessionStorage.getItem("wallet-prompt") && !localStorage.length));
    await p.goBack();
    await story.getByText("100 IN → 201 OUT").waitFor();
    await fits();
    await p.route("https://soroban-testnet.stellar.org/**", (r) => r.abort());
    await p.getByRole("button", { name: "Check current state" }).click();
    await p.getByText(/Current state unavailable/).waitFor();
    assert.deepEqual(errors, []);
    await p.close();
    const html = await browser.newPage({ viewport, javaScriptEnabled: false });
    await html.goto(pages);
    await html.getByText(/Held swap refused/).waitFor();
    const staticText = await html.locator("main").innerText();
    assert(staticText.includes("Signed H1 → Observed H2") && staticText.includes("No swap tokens moved"));
    assert(staticText.includes(control) && staticText.indexOf(control) < staticText.indexOf(settlement));
    assert(staticText.includes("expired at ledger 6504752"));
    assert.equal(await html.locator("script").count(), 0);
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
