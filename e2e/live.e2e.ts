import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
const base = `http://localhost:${Number(process.env.PREVIEW_PORT ?? 4177)}/`;
const out = new URL("../dist/validation/passkey/", import.meta.url);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
const cdp = await page.context().newCDPSession(page);
await cdp.send("WebAuthn.enable");
const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
  options: {
    protocol: "ctap2",
    transport: "internal",
    hasResidentKey: true,
    hasUserVerification: true,
    isUserVerified: true,
    automaticPresenceSimulation: true,
  },
});
const count = async () =>
  (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials[0]?.signCount;
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", async (p) => {
  const r = p.request();
  if (r.method() === "POST") console.error(p.status(), r.postDataJSON()?.method);
});
const button = (name: string) => page.getByRole("button", { name, exact: true });
async function step(action: string, heading: string, index: number) {
  await button(action).click();
  await page
    .getByRole("heading", { name: heading, exact: true })
    .or(page.getByRole("alert"))
    .first()
    .waitFor({ timeout: 360000 });
  if (await page.getByRole("alert").count()) throw Error(await page.getByRole("alert").innerText());
  console.log(heading);
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 940 });
    await page.waitForTimeout(350);
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "overflow " + width,
    );
    if (width === 390 || width === 1440)
      await page.screenshot({ path: new URL(index + "-" + width + ".png", out).pathname, fullPage: true });
  }
}
try {
  await page.goto(base);
  await page.getByRole("link", { name: "Try V2 swap" }).click();
  await page.getByRole("link", { name: "Watch replay" }).waitFor();
  await step("Set up Testnet wallet", "Review your swap", 1);
  const registered = await count();
  await page.locator("summary").click();
  const terms = await page.locator("dl").innerText();
  await page.locator("summary").click();
  await step("Approve with passkey", "Approval held", 2);
  const held = await count();
  assert(held > registered);
  await step("Change pool code", "Pool code changed", 3);
  await step("Submit held swap", "Swap refused · #4204", 4);
  assert(await button("Approve replacement & send").isDisabled());
  assert.equal(await count(), held);
  await page.getByRole("checkbox").check();
  await step("Approve replacement & send", "Swap complete", 5);
  const fresh = await count();
  assert(fresh > held);
  const balance = await page.getByText(/Wallet ·/).innerText();
  assert.match(balance, /1000 → 900 IN · 0 → 201 OUT/);
  const hashes = await page
    .locator("aside a")
    .evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href.split("/").pop()));
  assert.equal(new Set(hashes).size, 3);
  assert.deepEqual(errors, []);
  const data = { terms, balance, hashes, registered, held, fresh, browser: browser.version() };
  console.log(data);
  writeFileSync(new URL("run.json", out), JSON.stringify(data, null, 2) + "\n");
} catch (e) {
  console.error(await page.locator("body").innerText());
  throw e;
} finally {
  await browser.close();
}
