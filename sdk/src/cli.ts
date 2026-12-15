#!/usr/bin/env node
/**
 * codepin check <account> [--source G...] [--rpc URL] [--passphrase P] [--pin-wasm H,..] [--rg-wasm H,..] [--json]
 *
 * Exit 0: no findings. Exit 1: findings (D is not safe on this account).
 * Warnings (WARN lines) do not change the exit code: they state what the pin
 * does not constrain, such as address arguments of a pinned function.
 * Exit 2: usage or network error. `--source` is any existing account, used
 * only as the simulation source for read-only calls (default: $CODEPIN_SOURCE).
 */
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { Net } from "./net.js";
import { fetchAccountSnapshot } from "./chain.js";
import { KNOWN_PIN_WASM, KNOWN_RG_WASM, checkSession } from "./session.js";

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

async function main(): Promise<number> {
  const [cmd, account] = process.argv.slice(2);
  if (cmd !== "check" || !account || !account.startsWith("C")) {
    console.error("usage: codepin check <C... account> [--source G...] [--rpc URL] [--passphrase P] [--pin-wasm H,..] [--rg-wasm H,..] [--json]");
    return 2;
  }
  const source = arg("source", process.env.CODEPIN_SOURCE);
  if (!source) {
    console.error("codepin: --source G... (or CODEPIN_SOURCE) is required for read-only simulation");
    return 2;
  }
  const net = new Net(arg("rpc", "https://soroban-testnet.stellar.org")!, arg("passphrase", Networks.TESTNET)!);
  // Policies are trusted by Wasm hash. Defaults: the CI-built (attested) and CLI 27 builds of the pin and the OZ recipient_guard.
  const list = (v?: string) => v?.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  const pinWasm = list(arg("pin-wasm")) ?? [...KNOWN_PIN_WASM];
  const rgWasm = list(arg("rg-wasm")) ?? [...KNOWN_RG_WASM];
  const snap = await fetchAccountSnapshot(net, Keypair.fromPublicKey(source), account, pinWasm, rgWasm);
  const res = checkSession(snap, { pinWasm, recipientGuardWasm: rgWasm });
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ account, ...res, rules: snap.rules }, null, 2));
  } else {
    console.log(`account ${account}: ${snap.rules.length} rules, session rules [${res.sessionRules.join(", ")}], pinned targets [${res.pinnedTargets.join(", ")}]`);
    if (res.sessionRules.length === 0) console.log("no CODEPIN session rules found");
    for (const f of res.findings) console.log(`FAIL ${f.code} (rule ${f.ruleId}): ${f.message}`);
    for (const w of res.warnings) console.log(`WARN ${w.code} (rule ${w.ruleId}, ${w.target}.${w.fn}): ${w.message}`);
    console.log(res.ok ? "OK" : `${res.findings.length} finding(s)`);
  }
  return res.ok ? 0 : 1;
}

main().then(
  (c) => process.exit(c),
  (e) => {
    console.error("codepin:", e?.message ?? e);
    process.exit(2);
  },
);
