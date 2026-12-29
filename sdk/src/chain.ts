/**
 * Ledger reads used by the checker and the playground: contract executables,
 * instance storage values and an OZ account's context rules.
 */
import { Address, scValToNative, xdr, type Keypair } from "@stellar/stellar-sdk";
import { Net, SimulationError, field } from "./net.js";
import { codesFromSim } from "./ops.js";
import { KNOWN_SL_WASM, type AccountSnapshot, type Gap, type PinTarget, type RuleInfo, type RuleType, type SpendingLimitInfo } from "./session.js";
import { addressArgs, type AddressArg } from "./spec.js";

type Source = Pick<Keypair, "publicKey">;
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

function instanceKey(contract: string): xdr.LedgerKey {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: Address.fromString(contract).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: field(xdr.ContractDataDurability, "persistent"),
    }),
  );
}

async function instances(net: Net, contracts: string[]): Promise<Map<string, any>> {
  const out = new Map<string, any>();
  for (let i = 0; i < contracts.length; i += 100) {
    const chunk = contracts.slice(i, i + 100);
    const keys = chunk.map(instanceKey);
    const r = await net.server.getLedgerEntries(...keys);
    for (const e of r.entries) {
      const idx = keys.findIndex((k) => k.toXDR("base64") === e.key.toXDR("base64"));
      out.set(chunk[idx], field(field(field(e.val, "contractData"), "val"), "instance"));
    }
  }
  return out;
}

/** Raw instance identity. Only direct Wasm yields "wasm:<hex>". Shared references retain their kind. */
export async function executableOf(net: Net, contract: string): Promise<string | null> {
  const inst = (await instances(net, [contract])).get(contract);
  return inst ? describeExecutable(field(inst, "executable")) : null;
}

function describeExecutable(ex: any): string {
  const kind = String(ex?.type?.name ?? ex?.type ?? field(ex, "switch")?.name);
  const wasm = field(ex, "wasmHash");
  if (wasm) return `wasm:${hex(wasm.value ?? wasm)}`;
  if (kind.toLowerCase().includes("stellarasset")) return "stellar_asset";
  return kind;
}

/** Value under `key` in a contract's instance storage. */
export async function instanceValue(net: Net, contract: string, key: xdr.ScVal): Promise<xdr.ScVal | undefined> {
  const inst = (await instances(net, [contract])).get(contract);
  const storage: xdr.ScMapEntry[] = field(inst, "storage") ?? [];
  const hit = storage.find((e) => field(e, "key").toXDR("base64") === key.toXDR("base64"));
  return hit ? (field(hit, "val") as xdr.ScVal) : undefined;
}

function signerId(s: any[]): string {
  if (s[0] === "External") return `ext:${s[1]}:${hex(s[2])}`;
  if (s[0] === "Delegated") return `del:${s[1]}`;
  return `other:${JSON.stringify(s)}`;
}

function ruleType(t: any[]): RuleType {
  if (t[0] === "Default") return { kind: "Default" };
  if (t[0] === "CallContract") return { kind: "CallContract", contract: String(t[1]) };
  return { kind: "Other", name: String(t[0]) };
}

/** OZ SmartAccountError::ContextRuleNotFound. */
const CONTEXT_RULE_NOT_FOUND = 3000;

/**
 * Reads every context rule of an OZ smart account (ids 0..NextId, skipping
 * removed ones), the Wasm hash of every policy on them, the CODEPIN pin config
 * of rules whose policy has `pinWasm`, the recipient_guard allowlist and the
 * spending limit of rules whose policy has a recognised Wasm hash, and the
 * specs of the pinned code.
 *
 * Whatever can't be read becomes an entry in `gaps`. A rule id is skipped as
 * removed only on the account's own ContextRuleNotFound error, and the number of
 * rules read is compared with the account's own count. Network errors are thrown.
 */
export async function fetchAccountSnapshot(
  net: Net,
  source: Source,
  account: string,
  pinWasm: readonly string[],
  recipientGuardWasm: readonly string[],
  spendingLimitWasm: readonly string[] = KNOWN_SL_WASM,
): Promise<AccountSnapshot> {
  const gaps: Gap[] = [];
  const from = await net.latestLedger();
  /** Read-only call; a failed simulation returns the error instead of throwing. */
  const tryRead = async (contract: string, fn: string, args: xdr.ScVal[] = []): Promise<{ val: xdr.ScVal } | { err: SimulationError }> => {
    try {
      return { val: await net.read(source, contract, fn, args) };
    } catch (e) {
      if (e instanceof SimulationError) return { err: e };
      throw e;
    }
  };

  const nextIdVal = await instanceValue(net, account, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("NextId")]));
  const countRes = await tryRead(account, "get_context_rules_count");
  const count = "val" in countRes ? Number(scValToNative(countRes.val)) : undefined;
  if (nextIdVal === undefined || count === undefined) {
    gaps.push({ code: "RULE_COUNT_UNREADABLE", message: `could not read how many rules ${account} has; is it an OpenZeppelin smart account?` });
  }
  const nextId = nextIdVal ? Number(scValToNative(nextIdVal)) : 0;
  const rules: RuleInfo[] = [];
  for (let id = 0; id < nextId; id++) {
    const res = await tryRead(account, "get_context_rule", [xdr.ScVal.scvU32(id)]);
    if ("err" in res) {
      if (!codesFromSim(res.err).includes(CONTEXT_RULE_NOT_FOUND)) gaps.push({ code: "RULE_UNREADABLE", ruleId: id, message: `could not read rule ${id}: ${res.err.message.slice(0, 120)}` });
      continue;
    }
    const raw = scValToNative(res.val) as any;
    rules.push({
      id,
      type: ruleType(raw.context_type),
      signers: (raw.signers as any[]).map(signerId),
      policies: (raw.policies as any[]).map(String),
    });
  }
  if (count !== undefined && rules.length !== count) {
    gaps.push({ code: "RULES_MISSING", message: `the account reports ${count} rules, but ${rules.length} were read` });
  }
  const policies = [...new Set(rules.flatMap((r) => r.policies))];
  const inst = await instances(net, policies);
  const policyWasm: Record<string, string | null> = {};
  for (const p of policies) {
    if (!inst.has(p)) gaps.push({ code: "POLICY_UNREADABLE", message: `policy contract ${p} was not found on the ledger (missing or archived)` });
    const d = inst.has(p) ? describeExecutable(field(inst.get(p), "executable")) : null;
    policyWasm[p] = d?.startsWith("wasm:") ? d.slice(5) : null;
  }
  const pinConfig: Record<number, PinTarget[]> = {};
  const recipients: Record<number, string[]> = {};
  const spendingLimits: Record<number, SpendingLimitInfo> = {};
  const acct = Address.fromString(account).toScVal();
  for (const r of rules) {
    const rid = xdr.ScVal.scvU32(r.id);
    for (const p of r.policies) {
      const w = policyWasm[p] ?? "";
      if (pinWasm.includes(w)) {
        const v = await tryRead(p, "config", [acct, rid]);
        if ("val" in v) pinConfig[r.id] = pinTargetsFromScVal(v.val);
        else gaps.push({ code: "PIN_CONFIG_UNREADABLE", ruleId: r.id, message: "could not read the pin's configuration" });
      } else if (recipientGuardWasm.includes(w)) {
        const v = await tryRead(p, "get_recipients", [rid, acct]);
        if ("val" in v) recipients[r.id] = (scValToNative(v.val) as any[]).map(String);
        else gaps.push({ code: "RECIPIENTS_UNREADABLE", ruleId: r.id, message: "could not read the recipient_guard's list" });
      } else if (spendingLimitWasm.includes(w)) {
        const v = await tryRead(p, "get_spending_limit_data", [rid, acct]);
        if ("val" in v) {
          const d = scValToNative(v.val) as { spending_limit: bigint; period_ledgers: number };
          spendingLimits[r.id] = { limit: BigInt(d.spending_limit), periodLedgers: Number(d.period_ledgers) };
        } else gaps.push({ code: "SPENDING_LIMIT_UNREADABLE", ruleId: r.id, message: "could not read the spending limit" });
      }
    }
  }
  // Address-typed arguments of every pinned function, from the spec of each *pinned*
  // Wasm (by hash), not of whatever the target runs now: only pinned code can be called.
  const byHash = new Map<string, Uint8Array | null>();
  const wasmOf = async (h: string) => {
    if (!byHash.has(h)) byHash.set(h, await net.server.getContractWasmByHash(Buffer.from(h, "hex")).catch(() => null));
    return byHash.get(h)!;
  };
  const fnAddressArgs: Record<string, Record<string, AddressArg[] | null>> = {};
  for (const cfg of Object.values(pinConfig)) {
    for (const t of cfg) {
      const per = (fnAddressArgs[t.contract] ??= {});
      for (const fn of t.fns) {
        const union = new Map<string, AddressArg>();
        let readable = per[fn] !== null;
        for (const a of per[fn] ?? []) union.set(a.name, a);
        for (const h of t.wasmHashes) {
          const w = await wasmOf(h);
          const args = w ? addressArgs(w, fn) : null;
          if (args === null) readable = false;
          for (const a of args ?? []) union.set(a.name, a);
        }
        per[fn] = readable ? [...union.values()] : null;
      }
    }
  }
  return { account, gaps, ledgers: { from, to: await net.latestLedger() }, rules, policyWasm, pinConfig, recipients, spendingLimits, fnAddressArgs };
}

function pinTargetsFromScVal(v: xdr.ScVal): PinTarget[] {
  // Option<Map<Address, PinTarget>>: None is void; Address keys become strings.
  const m = scValToNative(v) as Record<string, { executables: Uint8Array[]; fns: string[] }> | null | undefined;
  if (!m) return [];
  return Object.entries(m).map(([contract, t]) => ({ contract, wasmHashes: t.executables.map(hex), fns: t.fns.map(String) }));
}
