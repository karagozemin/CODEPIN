#!/usr/bin/env node
/**
 * codepin check <account> [--source G...] [--rpc URL] [--passphrase P] [--pin-wasm H,..] [--rg-wasm H,..] [--sl-wasm H,..] [--json]
 *
 * Last line: the verdict. Exit code:
 *   PASS 0        everything was read; nothing to report
 *   WARN 0        everything was read; no unsafe configuration found, warnings to review
 *   FAIL 1        an unsafe configuration was found
 *   INCOMPLETE 3  something couldn't be read, or there is no recognised pin to check
 * Exit 2: usage or network error. `--source` is any existing account, used
 * only as the simulation source for read-only calls (default: $CODEPIN_SOURCE).
 */
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { Net } from "./net.js";
import { fetchAccountSnapshot } from "./chain.js";
import { KNOWN_PIN_WASM, KNOWN_RG_WASM, KNOWN_SL_WASM, checkSession, type SpendingLimitInfo, type Verdict } from "./session.js";

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

const EXIT: Record<Verdict, number> = { PASS: 0, WARN: 0, FAIL: 1, INCOMPLETE: 3 };

/** Ledgers close about every 5 seconds; the time is an estimate. */
function limitText(l: SpendingLimitInfo | null): string {
  if (!l) return "none recognised";
  const h = (l.periodLedgers * 5) / 3600;
  return `${l.limit} (smallest units) per ${l.periodLedgers} ledgers (about ${h >= 1 ? `${+h.toFixed(1)} h` : `${Math.round(h * 60)} min`})`;
}

async function main(): Promise<number> {
  const [cmd, account] = process.argv.slice(2);
  if (cmd !== "check" || !account || !account.startsWith("C")) {
    console.error("usage: codepin check <C... account> [--source G...] [--rpc URL] [--passphrase P] [--pin-wasm H,..] [--rg-wasm H,..] [--sl-wasm H,..] [--json]");
    console.error("Read-only V1 Session Pin check on Stellar Testnet. Supply an existing public G address via --source or CODEPIN_SOURCE. No secret key is required.");
    console.error("Exit codes: 0 PASS or WARN, 1 FAIL, 2 usage or network error, 3 INCOMPLETE. This command does not verify V2 swaps.");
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
  const slWasm = list(arg("sl-wasm")) ?? [...KNOWN_SL_WASM];
  const snap = await fetchAccountSnapshot(net, Keypair.fromPublicKey(source), account, pinWasm, rgWasm, slWasm);
  const res = checkSession(snap, { pinWasm, recipientGuardWasm: rgWasm, spendingLimitWasm: slWasm });
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ account, ledgers: snap.ledgers, ...res, rules: snap.rules }, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
  } else {
    const at = (id?: number) => (id === undefined ? "" : ` (rule ${id})`);
    console.log(`account ${account}: ${snap.rules.length} rules, session rules [${res.sessionRules.join(", ")}], pinned targets [${res.pinnedTargets.join(", ")}], read at ledgers ${snap.ledgers?.from}-${snap.ledgers?.to}`);
    for (const t of res.tokenRules) console.log(`token rule ${t.ruleId} for ${t.token}: spending limit ${limitText(t.spendingLimit)}; recipients [${(t.recipients ?? []).join(", ")}]`);
    for (const f of res.findings) console.log(`FAIL ${f.code}${at(f.ruleId)}: ${f.message}`);
    for (const g of res.gaps) console.log(`INCOMPLETE ${g.code}${at(g.ruleId)}: ${g.message}`);
    for (const w of res.warnings) console.log(`WARN ${w.code}${at(w.ruleId)}: ${w.message}`);
    console.log(`VERDICT ${res.verdict}`);
  }
  return EXIT[res.verdict];
}

main().then(
  (c) => process.exit(c),
  (e) => {
    console.error("codepin:", e?.message ?? e);
    process.exit(2);
  },
);
