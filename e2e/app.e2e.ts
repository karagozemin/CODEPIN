/**
 * The web app (app/) end to end on testnet, in headless Chrome with a virtual WebAuthn
 * authenticator: real passkey signatures (P-256, made by Chrome's authenticator and
 * checked by the on-chain WebAuthn verifier), real transactions, no mocks in the main flow.
 * Error states are provoked: friendbot 429 and RPC failure by intercepting requests,
 * a refused passkey by turning user verification off in the authenticator.
 *
 * Usage (from e2e/): npm ci && (cd ../app && npm ci && npm run build)
 *   npm run app                              serves ../app/dist on localhost and tests it
 *   APP_URL=https://… npm run app            tests a published copy
 * Output: ../docs/evidence/app/<local|live>/*.png and run.json
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, type Page } from "playwright";

const live = process.env.APP_URL;
const APP = live ?? "http://localhost:5176/";
const OUT = new URL(`${process.env.APP_EVIDENCE_DIR ?? "../docs/evidence/app"}/${live ? "live" : "local"}/`, import.meta.url);
mkdirSync(OUT, { recursive: true });
let server: ChildProcess | undefined;
if (!live) {
  server = spawn(new URL("../app/node_modules/.bin/vite", import.meta.url).pathname, ["preview", "--port", "5176", "--strictPort"], { cwd: new URL("../app/", import.meta.url), stdio: "ignore" });
  for (let i = 0; i < 40 && !(await fetch(APP).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
}

const channel = process.env.E2E_CHANNEL ?? "chrome";
const browser = await chromium.launch({ ...(channel ? { channel } : {}), args: process.platform === "darwin" ? ["--use-angle=metal"] : [] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send("WebAuthn.enable");
const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
  options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
});

const started = Date.now();
const checks: { name: string; ok: boolean; seen?: unknown }[] = [];
const hosts = new Set<string>();
const errors: string[] = [];
page.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http")) hosts.add(u.host); });
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); else if (m.type() === "warning") console.error("   app:", m.text().slice(0, 300)); });
let shots = 0;
const shot = async (name: string, p: Page = page) => {
  await p.evaluate(() => { if (!document.querySelector(".stage")) scrollTo(0, 0); return document.fonts.ready; });
  await p.screenshot({ path: new URL(`${String(++shots).padStart(2, "0")}-${name}.png`, OUT).pathname, fullPage: !(await p.locator(".stage").count()) });
};
const check = (name: string, ok: boolean, seen?: unknown) => {
  checks.push({ name, ok, seen });
  console.error(`${ok ? "ok  " : "FAIL"} ${name}${seen === undefined ? "" : ` ${JSON.stringify(seen).slice(0, 200)}`}`);
  if (!ok) throw new Error(`check failed: ${name}`);
};
const T = Number(process.env.APP_TIMEOUT_MS ?? 120_000);
const btn = (name: string | RegExp, p: Page = page) => p.getByRole("button", { name, exact: typeof name === "string" });
const see = (t: string | RegExp, timeout = T) => page.getByText(t).first().waitFor({ timeout });
const nav = (name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name }).click();
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("codepin.app.v1") ?? "{}"));
const uv = (isUserVerified: boolean) => cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified });

const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const RPC = "https://soroban-testnet.stellar.org/**";
const byMode = async (m: string) => (await state()).proposals.find((p: any) => p.mode === m);

let failure: string | undefined;
try {
  // ---- the entry page
  await page.goto(APP);
  await see("Approve the code, not just the address.");
  await btn("Press the key").waitFor();
  await page.waitForTimeout(2500);
  await shot("home");
  check("entry page loads without the Stellar SDK", !(await page.evaluate(() => performance.getEntriesByType("resource").some((r) => /stellar\.org|Wallet-|Play-/.test(r.name)))));
  await btn("Press the key").click();
  await see("It fits. The call runs.");
  await page.waitForTimeout(400);
  await shot("home-key-fits");
  await btn("Replace the code").click();
  await page.waitForTimeout(1600);
  await btn("Press the key").click();
  await see("It doesn't fit. The call is refused.");
  check("entry page: the key fits its own code and jams on the other", true);
  await page.waitForTimeout(300);
  await shot("home-key-jams");
  for (const [i, name] of [[1, "home-code-changes"], [2, "home-normal-signature"], [3, "home-pinned-signature"], [4, "home-start"]] as const) {
    await page.evaluate((n) => document.querySelectorAll(".act")[n].scrollIntoView({ block: "center" }), i);
    await page.waitForTimeout(2400);
    await shot(name);
  }

  // ---- the wallet before an account exists
  for (const [path, f] of [["approvals", "approvals-no-wallet"], ["session-keys", "session-keys-no-wallet"], ["contracts", "contracts-empty"]] as const) { await page.goto(`${APP}#/${path}`); await page.waitForTimeout(700); await shot(f); }
  await page.getByLabel("Contract ID").fill("not-a-contract");
  await btn("Look up").click();
  await see("That isn't a contract ID");
  await shot("contracts-invalid-id");
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route(RPC, async (r) => { await held; await r.continue(); });
  await page.getByRole("link", { name: "the CODEPIN guard" }).click();
  await page.getByRole("status", { name: "Reading the contract from testnet" }).waitFor();
  check("a new lookup clears the invalid-ID message", !(await page.getByText("That isn't a contract ID").count()));
  await page.waitForTimeout(500);
  await shot("contracts-loading");
  release();
  await page.unrouteAll({ behavior: "wait" });
  await see("CI run");
  await see(/None since/);
  check("guard: build attestation found", await page.getByRole("link", { name: "karagozemin/CODEPIN" }).isVisible());
  await shot("contracts-guard");

  // ---- friendbot rate limit, refused passkey, then the wallet
  await page.route("https://friendbot.stellar.org/**", (r) => r.fulfill({ status: 429, headers: { "access-control-allow-origin": "*" }, body: "" }));
  await page.goto(`${APP}#/play`);
  await page.waitForTimeout(1800);
  await shot("play-make");
  await btn("Create with passkey").click();
  await see("Testnet funding is rate-limited");
  await shot("error-friendbot-rate-limit");
  check("rate limit: nothing funded", !(await state()).payer.funded);
  await page.unroute("https://friendbot.stellar.org/**");
  await uv(false);
  await btn("Create with passkey").click();
  await see("Passkey prompt closed");
  await shot("error-passkey-cancelled-create");
  check("passkey refused: no account", !(await state()).account && !(await state()).pendingCredential);
  await uv(true);
  const t0 = Date.now();
  await btn(/Create with passkey|Continue/).click();
  await see("Deploying a test router");
  await page.waitForTimeout(900);
  await shot("play-building");
  await page.locator(".slip").first().waitFor({ timeout: T });
  await page.waitForTimeout(700);
  await shot("play-transaction-slip");
  await btn("Pin this code").waitFor({ timeout: T * 2 });
  check("one click made the wallet, router and tokens", true, { seconds: Math.round((Date.now() - t0) / 1000) });
  const account = (await state()).account;
  check("account deployed with a passkey", /^C[A-Z2-7]{55}$/.test(account.id), account.id);
  const creds = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
  check("passkey's relying party is this host", creds.credentials.some((c) => c.rpId === new URL(APP).hostname), creds.credentials.map((c) => c.rpId));
  const demo = Object.fromEntries((await state()).demo.steps.map((x: { id: string; value: string }) => [x.id, x.value]));
  await see("1,000.00");
  await page.waitForTimeout(1300);
  await shot("play-pin");

  await page.goto(`${APP}#/approvals`); await see("Nothing to approve"); await page.waitForTimeout(900); await shot("approvals-empty");
  await page.goto(`${APP}#/approvals/new`); await see("No pinned contracts");
  await page.goto(`${APP}#/play`);
  await btn("Pin this code").click();
  await page.waitForTimeout(1500);
  await shot("play-pinning");
  await see("Sign one swap, two ways");
  check("pinning stored the router's code", (await state()).versions[0].wasm.startsWith("17946cea"));

  // ---- sign both, with one cancelled prompt
  await uv(false);
  await btn("Sign").first().click();
  await see("Passkey prompt closed");
  await shot("error-passkey-cancelled-sign");
  check("cancelled prompt: not signed", !(await state()).proposals.some((p: any) => p.signed));
  await uv(true);
  await btn("Sign").first().click();
  await page.locator(".stamp").waitFor({ timeout: T });
  await page.waitForTimeout(400);
  await shot("play-sign");
  await btn("Sign").click();
  await see("Now you're the thief");
  const st = await state();
  check("two signed approvals for the same swap", st.proposals.length === 2 && st.proposals.every((p: any) => p.signed) && st.proposals[0].argsXdr.join() === st.proposals[1].argsXdr.join(), st.proposals.map((p: any) => [p.mode, p.contexts, p.transfers[0].amount]));
  await page.waitForTimeout(900);
  await shot("play-attack");
  await page.goto(`${APP}#/approvals`); await see("Ready to send"); await page.waitForTimeout(900); await shot("approvals-ready");
  await page.goto(`${APP}#/play`);

  // ---- the attack
  await btn("Replace the code").click();
  await see("Send the normal signature");
  await page.waitForTimeout(900);
  await shot("play-code-replaced");
  await page.goto(`${APP}#/approvals`);
  await page.locator("a.item", { hasText: "Pinned" }).click();
  await see("Code changed since approval");
  const diff = (await page.locator(".digits").allInnerTexts()).map((t) => t.replace(/\s/g, ""));
  check("warning shows the pinned and the running hash", diff[0].startsWith("17946cea") && diff[1].startsWith("7350268a") && diff.every((d) => d.length === 64), diff);
  check("nothing sent before the warning", !(await state()).proposals.some((p: any) => p.outcome));
  await page.waitForTimeout(900);
  await shot("approval-code-changed-pinned");
  await page.goto(`${APP}#/approvals`);
  await page.locator("a.item", { hasText: "Normal" }).click();
  await see("Your signature doesn't cover the code.");
  await btn("Send anyway").click();
  await page.waitForTimeout(900);
  await shot("approval-code-changed-normal");

  // ---- RPC failure while sending
  await page.goto(`${APP}#/play`);
  await btn("Send it").waitFor();
  await page.route(RPC, (r) => r.abort());
  await btn("Send it").click();
  await see("Can't reach the Stellar testnet");
  await page.waitForTimeout(800);
  await shot("error-rpc-failure");
  await page.unroute(RPC);
  check("RPC failure: approval still open", !(await state()).proposals.some((p: any) => p.outcome));

  // ---- normal: runs on the new code and loses the tokens. Pinned: refused.
  await btn("Send it").click();
  await see("The ordinary approval");
  const n = (await byMode("normal")).outcome;
  check("normal: executed on the new code; 100 TUSD paid, nothing received", n.status === "executed" && n.ranWasm.startsWith("7350268a") && BigInt(n.before[demo.pay]) - BigInt(n.after[demo.pay]) === 1_000_000_000n && n.before[demo.receive] === n.after[demo.receive], { hash: n.hash, ledger: n.ledger, before: n.before, after: n.after });
  await page.waitForTimeout(1200);
  await shot("play-normal-lost");
  await btn("Try the pinned one").click();
  await page.waitForTimeout(900);
  await btn("Send it").click();
  await see("The pinned approval");
  await shot("play-pinned-refused");
  await page.getByRole("link", { name: "See the transaction" }).waitFor({ timeout: T });
  const g = (await byMode("guarded")).outcome;
  check("pinned: failed on chain with #1, balances unchanged", g.status === "refused" && g.stage === "ledger" && g.codes.includes(1) && JSON.stringify(g.before) === JSON.stringify(g.after), { hash: g.hash, ledger: g.ledger });
  await btn("See both results").click();
  await see("Same swap, two endings");
  await page.waitForTimeout(1000);
  await shot("play-end");
  await btn(/^See all/).click();
  await page.waitForTimeout(1800);
  await shot("play-transactions");
  const links = await page.locator(".receipts li a").evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).href.split("/tx/")[1]));
  const end = await state();
  const sent = [end.account.hash, ...end.demo.steps.map((x: any) => x.hash), end.upgrades[0].hash, n.hash, g.hash];
  check("the list links all 9 transactions, in order", links.length === 9 && links.join() === sent.join(), links);
  await page.keyboard.press("Escape");
  await page.locator(".receipts").waitFor({ state: "detached" });
  await page.getByRole("link", { name: "Open my wallet" }).click();
  await see("Ran changed code");
  await see("900.00");
  await page.waitForTimeout(1200);
  await shot("approvals-closed");
  await page.locator("a.item", { hasText: "Pinned" }).click();
  await see("The guard refused this call");
  await page.waitForTimeout(800);
  await shot("approval-refused");
  await page.goto(`${APP}#/approvals`);
  await page.locator("a.item", { hasText: "Normal" }).click();
  await see("The wallet paid 100.00 TUSD and received nothing.");
  await page.waitForTimeout(800);
  await shot("approval-lost");
  await page.goto(`${APP}#/contracts/${demo.router}`);
  await see("Code changed since approval");
  await page.locator(".changes li").first().waitFor({ timeout: T });
  check("contracts: the replacement is listed", (await page.locator(".changes li").count()) === 1);
  await shot("contracts-code-changed");

  // ---- session key
  await nav("Session keys");
  await see("No session keys");
  await page.waitForTimeout(700);
  await shot("session-keys-empty");
  await btn("Add session key").click();
  await see("The router's code was replaced");
  await shot("session-keys-restore-first");
  await btn("Put the original code back").click();
  await btn("Add key").waitFor({ timeout: T });
  await page.waitForTimeout(500);
  await shot("session-keys-add");
  await btn("Add key").click();
  await see("Configuration check", T * 2);
  await page.getByText("Same code").first().waitFor({ timeout: T });
  const verdict = await page.locator(".check .badge").innerText();
  check("session key installed; codepin check verdict", verdict === "WARN", verdict);
  check("spending limit shown", await page.getByText("300.00 TUSD").isVisible() && await page.getByText("17,280 ledgers").isVisible());
  await btn(/^Swap 10/).click();
  await see("Swap executed");
  await page.waitForTimeout(500);
  await shot("session-keys-installed");
  await btn("Replace the code").click();
  await see("Code changed since approval");
  await btn(/^Swap 10/).click();
  await see("Session swap unconfirmed or refused");
  check("session key refused after the code changed (#4106)", await page.getByText("#4106").first().isVisible());
  await page.waitForTimeout(500);
  await shot("session-keys-refused");
  await btn("Put the code back").click();
  await btn("Replace the code").waitFor({ timeout: T });
  await btn("Revoke").click();
  await btn("Revoke key").click();
  await see("No session keys", T * 2);
  check("session key revoked", !(await state()).session);

  // ---- after a reload: any function can be proposed, signed and sent; the connection drops after sending
  await page.reload();
  await page.goto(`${APP}#/contracts/${demo.receive}`);
  await see("A Stellar asset contract");
  await page.goto(`${APP}#/approvals/new`);
  await page.locator("#a-user").waitFor({ timeout: T });
  await btn("Continue").click();
  await see("Enter a whole number.");
  await shot("approval-new-errors");
  await btn("This account").first().click();
  await page.locator("#a-token_in").fill(demo.pay);
  await page.locator("#a-token_out").fill(demo.receive);
  await page.locator("#a-amount_in").fill("10000000");
  await page.locator("#a-min_out").fill("19000000");
  await shot("approval-new");
  await btn("Continue").click();
  await btn("Sign with passkey").waitFor({ timeout: T });
  await page.waitForTimeout(900);
  await shot("approval-sign");
  await btn("Sign with passkey").click();
  await btn("Send it").waitFor({ timeout: T });
  await page.route(RPC, (r) => (r.request().postData() ?? "").includes('"getTransaction"') ? r.abort() : r.continue());
  await btn("Send it").click();
  await see("Sent, but not confirmed");
  check("lost connection: the sent transaction stays open with its hash", /^[0-9a-f]{64}$/.test((await state()).proposals[0].sent?.hash) && !(await state()).proposals[0].outcome);
  await shot("approval-not-confirmed");
  await page.unroute(RPC);
  await page.reload();
  await btn("Check the result").click();
  await see("The wallet paid 1.00 TUSD and received 2.00 TBND.");
  const lost = (await state()).proposals[0];
  check("after a reload, the result is read from the network", lost.outcome.status === "executed" && lost.outcome.ranWasm === lost.approvedWasm, { hash: lost.outcome.hash, ledger: lost.outcome.ledger });
  await page.waitForTimeout(800);
  await shot("approval-done");

  // ---- smaller windows
  for (const [w, h] of [[1024, 768], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const path of ["", "play", "approvals", `approvals/${lost.id}`, `contracts/${demo.router}`, "session-keys"]) {
      await page.goto(`${APP}#/${path}`);
      await page.waitForTimeout(2200);
      await page.locator(".skeleton").waitFor({ state: "detached", timeout: T });
      const o = await overflow();
      check(`no sideways scrolling at ${w} px: /${path.split("/")[0]}${path.includes("/") ? "/…" : ""}`, o <= 0, o);
      if (path === "play") {
        const px = await page.evaluate(() => new Promise<number>((done) => requestAnimationFrame(() => { const c = document.querySelector("canvas")!; const g = document.createElement("canvas"); g.width = 40; g.height = 40; const x = g.getContext("2d")!; x.drawImage(c, 0, 0, 40, 40); done([...x.getImageData(0, 0, 40, 40).data].filter((v, i) => i % 4 === 3 && v > 200).length); })));
        console.error(`     block pixels at ${w} px: ${px}/1600`);
      }
      await shot(`width-${w}-${path.split("/").map((x, i) => (i ? "one" : x)).join("-") || "home"}`);
    }
  }
  check("requests go only to the app, testnet, friendbot and GitHub", [...hosts].every((h) => [new URL(APP).host, "soroban-testnet.stellar.org", "horizon-testnet.stellar.org", "friendbot.stellar.org", "api.github.com"].includes(h)), [...hosts]);
  const unexpected = errors.filter((e) => !/429|ERR_FAILED|Failed to load resource/.test(e));
  check("no script errors", unexpected.length === 0, unexpected);
} catch (e) {
  failure = String((e as Error)?.message ?? e);
  console.error("FAILED:", failure);
  await shot("failure").catch(() => {});
} finally {
  const s = await state().catch(() => ({}));
  const pub = {
    account: s.account, steps: s.demo?.steps, upgrades: s.upgrades,
    proposals: s.proposals?.map((p: any) => ({ mode: p.mode, fn: p.fn, approvedWasm: p.approvedWasm, signedAt_clientTime: p.signed?.at, outcome: p.outcome })),
  };
  writeFileSync(new URL("run.json", OUT), JSON.stringify({ at: new Date(started).toISOString(), seconds: Math.round((Date.now() - started) / 1000), app: APP, browser: browser.version(), passed: !failure, failure, checks, ...pub }, null, 2));
  await browser.close();
  server?.kill();
}
console.error(failure ? "[e2e] app: FAILED" : `[e2e] app: all ${checks.length} checks passed`);
process.exit(failure ? 1 : 0);
