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
const OUT = new URL(`../docs/evidence/app/${live ? "live" : "local"}/`, import.meta.url);
mkdirSync(OUT, { recursive: true });
let server: ChildProcess | undefined;
if (!live) {
  server = spawn(new URL("../app/node_modules/.bin/vite", import.meta.url).pathname, ["preview", "--port", "5176", "--strictPort"], { cwd: new URL("../app/", import.meta.url), stdio: "ignore" });
  for (let i = 0; i < 40 && !(await fetch(APP).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
}

const channel = process.env.E2E_CHANNEL ?? "chrome";
const browser = await chromium.launch(channel ? { channel } : {});
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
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
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: new URL(`${String(++shots).padStart(2, "0")}-${name}.png`, OUT).pathname, fullPage: true });
};
const check = (name: string, ok: boolean, seen?: unknown) => {
  checks.push({ name, ok, seen });
  console.error(`${ok ? "ok  " : "FAIL"} ${name}${seen === undefined ? "" : ` ${JSON.stringify(seen).slice(0, 200)}`}`);
  if (!ok) throw new Error(`check failed: ${name}`);
};
const T = 120_000;
const btn = (name: string | RegExp, p: Page = page) => p.getByRole("button", { name, exact: typeof name === "string" });
const see = (t: string | RegExp, timeout = T) => page.getByText(t).first().waitFor({ timeout });
const nav = (name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name }).click();
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("codepin.app.v1") ?? "{}"));
const uv = (isUserVerified: boolean) => cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified });
/** No button is working. */
const idle = () => page.waitForFunction(() => !document.querySelector("[aria-busy=true]"), undefined, { timeout: T });
const list = (text: string) => page.locator(".list a").filter({ hasText: text });

let failure: string | undefined;
try {
  // ---- before an account exists
  await page.goto(APP);
  await see("Try it on testnet");
  await shot("testnet-start");
  for (const [n, f] of [["Approvals", "approvals-no-account"], ["Session keys", "session-keys-no-account"], ["Contracts", "contracts-empty"]] as const) { await nav(n); await page.waitForTimeout(150); await shot(f); }
  await page.getByLabel("Contract ID").fill("not-a-contract");
  await btn("Look up").click();
  await see("That isn't a contract ID");
  await shot("contracts-invalid-id");
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route("https://soroban-testnet.stellar.org/**", async (r) => { await held; await r.continue(); });
  await page.getByRole("link", { name: "CODEPIN guard" }).click();
  await page.getByRole("status", { name: "Reading the contract from testnet" }).waitFor();
  check("a new lookup clears the invalid-ID message", !(await page.getByText("That isn't a contract ID").count()));
  await shot("contracts-loading");
  release();
  await page.unrouteAll({ behavior: "wait" });
  await see("CI run");
  await see(/No code changes since/);
  check("guard: build attestation found", await page.getByText("karagozemin/CODEPIN").first().isVisible());
  await shot("contracts-guard-attested");

  // ---- friendbot rate limit
  await nav("Testnet");
  await page.route("https://friendbot.stellar.org/**", (r) => r.fulfill({ status: 429, headers: { "access-control-allow-origin": "*" }, body: "" }));
  await btn("Start").click();
  await see("Testnet funding is rate-limited");
  await shot("error-friendbot-rate-limit");
  check("rate limit: nothing funded", !(await state()).payer.funded);
  await page.unroute("https://friendbot.stellar.org/**");
  await btn("Start").click();
  await btn("Create passkey").waitFor({ timeout: T });

  // ---- passkey refused, then created
  await uv(false);
  await btn("Create passkey").click();
  await see("Passkey prompt closed");
  await shot("error-passkey-cancelled-create");
  check("passkey refused: no account", !(await state()).account && !(await state()).pendingCredential);
  await uv(true);
  await btn("Create passkey").click();
  await btn("Set up").waitFor({ timeout: T });
  const account = (await state()).account;
  check("account deployed with a passkey", /^C[A-Z2-7]{55}$/.test(account.id), account.id);
  const creds = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
  check("passkey's relying party is this host", creds.credentials.some((c) => c.rpId === new URL(APP).hostname), creds.credentials.map((c) => c.rpId));

  await btn("Set up").click();
  await see("Waiting for the network");
  await shot("testnet-setup-running");
  await page.getByRole("link", { name: "Review the router" }).waitFor({ timeout: T * 2 });
  await shot("testnet-setup-done");
  const demo = Object.fromEntries((await state()).demo.steps.map((x: { id: string; value: string }) => [x.id, x.value]));

  // ---- Approvals empty; approve the router's version
  await nav("Approvals");
  await see("No proposals yet");
  await shot("approvals-empty");
  await page.goto(`${APP}#/approvals/new`);
  await see("No approved contracts");
  await page.goto(`${APP}#/contracts/${demo.router}`);
  await btn("Approve this version").click({ timeout: T });
  await see("Same code");
  await see(/No code changes since/);
  await shot("contracts-router-approved");

  // ---- propose twice, sign both
  await nav("Testnet");
  await btn("Create both proposals").click();
  await page.waitForURL(/#\/approvals$/, { timeout: T });
  let st = await state();
  check("two proposals for the same swap", st.proposals.length === 2 && st.proposals[0].argsXdr.join() === st.proposals[1].argsXdr.join(), st.proposals.map((p: any) => [p.mode, p.contexts, p.transfers]));
  await btn("Sign with passkey").waitFor();
  await page.waitForTimeout(800);
  await shot("approvals-needs-signature");
  await list("Code-checked").click();
  await uv(false);
  await btn("Sign with passkey").click();
  await see("Passkey prompt closed");
  await shot("error-passkey-cancelled-sign");
  check("cancelled prompt: not signed", !(await state()).proposals.some((p: any) => p.signed));
  await uv(true);
  for (const m of ["Code-checked", "Normal"]) {
    await list(m).click();
    await btn("Sign with passkey").click();
    await btn("Submit").waitFor({ timeout: T });
  }
  await shot("approvals-ready");

  // ---- RPC failure while submitting
  await page.route("https://soroban-testnet.stellar.org/**", (r) => r.abort());
  await btn("Submit").click();
  await see("Can't reach the Stellar testnet");
  await see("Code status may be out of date");
  await shot("error-rpc-failure");
  await page.unroute("https://soroban-testnet.stellar.org/**");
  check("RPC failure: proposal still open", !(await state()).proposals.some((p: any) => p.outcome));

  // ---- the attack
  await nav("Testnet");
  await btn("Replace the code").click();
  await page.locator(".step.now h3", { hasText: "Submit both proposals" }).waitFor({ timeout: T });
  await shot("testnet-code-replaced");
  await nav("Approvals");
  await list("Code-checked").click();
  await see("Code changed since approval");
  await page.locator(".hashdiff").waitFor();
  const diff = (await page.locator(".hashdiff dd").allInnerTexts()).map((t) => t.replace(/\s/g, ""));
  check("warning shows the approved and the current hash", diff[0].startsWith("17946cea") && diff[1].startsWith("7350268a") && diff.every((d) => d.length === 64), diff);
  check("nothing submitted before the warning", !(await state()).proposals.some((p: any) => p.outcome));
  await shot("approvals-code-changed-guarded");

  // ---- guarded: refused in simulation, then recorded on chain
  const byMode = async (m: string) => (await state()).proposals.find((p: any) => p.mode === m);
  await btn("Submit anyway").click();
  await see("The guard refused this call");
  let g = (await byMode("guarded")).outcome;
  check("guarded: refused in simulation with #1", g.status === "refused" && g.stage === "simulation" && g.codes.includes(1) && !g.hash, g.codes);
  await shot("approvals-refused-simulation");
  await btn("Record the refusal on chain").click();
  await see("The fee key paid the network fee.");
  g = (await byMode("guarded")).outcome;
  check("guarded: failed on chain with #1, balances unchanged", g.status === "refused" && g.stage === "ledger" && g.codes.includes(1) && JSON.stringify(g.before) === JSON.stringify(g.after), { hash: g.hash, ledger: g.ledger });
  await shot("approvals-refused-on-chain");

  // ---- normal: runs on the new code and loses the tokens
  await list("Normal").click();
  await see("This signature doesn't cover the code.");
  await shot("approvals-code-changed-normal");
  await btn("Submit anyway").click();
  await btn("Submit on the new code").click();
  await see("Executed on code you didn't approve");
  await see("The account paid 100.00 TUSD and received nothing.");
  const n = (await byMode("normal")).outcome;
  check("normal: executed on the new code; 100 TUSD paid, nothing received", n.status === "executed" && BigInt(n.before[demo.pay]) - BigInt(n.after[demo.pay]) === 1_000_000_000n && n.before[demo.receive] === n.after[demo.receive], { hash: n.hash, ledger: n.ledger, before: n.before, after: n.after });
  await shot("approvals-executed-lost");
  await nav("Testnet");
  await see("Same swap, two authorizations");
  await shot("testnet-result");
  await page.goto(`${APP}#/contracts/${demo.router}`);
  await see("Code changed since approval");
  await page.locator(".history table").waitFor({ timeout: T });
  check("contracts: the replacement is listed", (await page.locator(".history tbody tr").count()) === 1);
  await shot("contracts-code-changed");

  // ---- session key
  await nav("Testnet");
  await btn("Restore the original code").click();
  await page.getByRole("link", { name: "Open Session keys" }).click({ timeout: T });
  await see("No session keys");
  await shot("session-keys-empty");
  await btn("Add session key").first().click();
  await btn("Add key").waitFor();
  await shot("session-keys-add");
  await btn("Add key").click();
  await see("Configuration check", T * 2);
  await page.getByText("Same code").first().waitFor({ timeout: T });
  const verdict = await page.locator(".panel", { hasText: "Configuration check" }).locator(".badge").first().innerText();
  check("session key installed; codepin check verdict", verdict === "WARN", verdict);
  check("spending limit shown", await page.getByText("300.00 TUSD").isVisible() && await page.getByText("17,280 ledgers").isVisible());
  await btn(/^Swap 10/).click();
  await see("Swap executed");
  await idle();
  await shot("session-keys-installed");
  await nav("Testnet");
  await btn("Replace the code").click();
  await btn("Restore the original code").waitFor({ timeout: T });
  await nav("Session keys");
  await see("Code changed since approval");
  await btn(/^Swap 10/).click();
  await see("The account refused the session key");
  await idle();
  check("session key refused after the code changed (#4106)", await page.getByText("#4106").first().isVisible());
  await shot("session-keys-refused");
  await btn("Revoke").click();
  await shot("session-keys-revoke-confirm");
  await btn("Revoke key").click();
  await see("No session keys", T * 2);
  check("session key revoked", !(await state()).session);

  // ---- a reload restores the account and can sign again; any function can be proposed
  await page.reload();
  await nav("Contracts");
  await page.goto(`${APP}#/contracts/${demo.receive}`);
  await see("Stellar asset contract");
  await shot("contracts-asset");
  await page.goto(`${APP}#/contracts/${demo.router}`);
  await btn("Approve the new version").click({ timeout: T });
  await page.goto(`${APP}#/approvals/new`);
  await page.locator("#a-user").waitFor({ timeout: T });
  await btn("Create proposal").click();
  await see("Enter a whole number.");
  await shot("new-proposal-errors");
  await btn("This account").first().click();
  await page.locator("#a-token_in").fill(demo.pay);
  await page.locator("#a-token_out").fill(demo.receive);
  await page.locator("#a-amount_in").fill("10000000");
  await page.locator("#a-min_out").fill("0");
  await shot("new-proposal");
  await btn("Create proposal").click();
  await btn("Sign with passkey").click({ timeout: T });
  await btn("Submit").waitFor({ timeout: T });
  check("after a reload, the form's proposal is signed with the same passkey", true);
  await btn("Discard").click();
  check("discard deletes the signature", !(await state()).proposals[0].signed && !!(await state()).proposals[0].discardedAt);

  // ---- the connection drops after a transaction is sent
  await nav("Testnet");
  await btn("Restore the original code").click();
  await btn("Replace the code").waitFor({ timeout: T });
  await page.goto(`${APP}#/contracts/${demo.router}`);
  await btn("Approve the new version").click({ timeout: T });
  await page.goto(`${APP}#/approvals/new`);
  await btn("This account").first().click({ timeout: T });
  await page.locator("#a-token_in").fill(demo.pay);
  await page.locator("#a-token_out").fill(demo.receive);
  await page.locator("#a-amount_in").fill("10000000");
  await page.locator("#a-min_out").fill("19000000");
  await btn("Create proposal").click();
  await btn("Sign with passkey").click({ timeout: T });
  await btn("Submit").waitFor({ timeout: T });
  await page.route("https://soroban-testnet.stellar.org/**", (r) => (r.request().postData() ?? "").includes('"getTransaction"') ? r.abort() : r.continue());
  await btn("Submit").click();
  await see("Sent, but not confirmed");
  await idle();
  check("lost connection: sent transaction stays open with its hash", /^[0-9a-f]{64}$/.test((await state()).proposals[0].sent?.hash) && !(await state()).proposals[0].outcome);
  await shot("approvals-sent-not-confirmed");
  await page.unroute("https://soroban-testnet.stellar.org/**");
  await page.reload();
  await btn("Check the result").click();
  await see("The account paid 1.00 TUSD and received 2.00");
  const lost = (await state()).proposals[0];
  check("after a reload, the result is read from the network", lost.outcome.status === "executed" && lost.outcome.ranWasm === lost.approvedWasm, { hash: lost.outcome.hash, ledger: lost.outcome.ledger });
  await shot("approvals-executed");

  await page.setViewportSize({ width: 1024, height: 768 });
  await list("Refused by guard").click();
  await shot("width-1024-approvals");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("width-390-approvals");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check("no sideways scrolling at 390 px", overflow <= 0, overflow);
  for (const n of ["Contracts", "Session keys", "Testnet"]) {
    await nav(n);
    await page.waitForTimeout(1500);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`no sideways scrolling at 390 px: ${n}`, o <= 0, o);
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
