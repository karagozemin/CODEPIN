/**
 * Runs the whole playground scenario once on testnet and prints the event log
 * (evidence for the demo; same engine the web playground drives step by step).
 * Usage (from sdk/): npx tsx playground/run-scenario.ts > ../docs/evidence/playground-testnet.json
 */
import { Playground } from "./engine.js";

const p = new Playground();
const say = (...a: unknown[]) => console.error("[pg]", ...a);
try {
  await p.setup();
  say("setup", p.c.account);
  await p.signBoth();
  await p.upgradeRouter("R2");
  say("submit stock", (await p.submit("stock")).summary);
  say("submit guarded", (await p.submit("guarded")).summary);
  await p.upgradeRouter("R1");
  await p.installSession();
  say("check", (await p.check()).verdict);
  say("session swap", (await p.sessionSwap()).summary);
  say("session steal", (await p.sessionSteal()).summary);
  await p.upgradeRouter("R2");
  say("session swap on R2", (await p.sessionSwap(50)).summary);
} catch (e) {
  say("FATAL", e);
  p.events.push({ at: new Date().toISOString(), step: "fatal", ok: false, summary: String((e as Error)?.stack ?? e) });
}
console.log(JSON.stringify({ payer: p.payer.publicKey(), contracts: p.c, wasm: p.h, events: p.events }, null, 2));
