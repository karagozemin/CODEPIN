/**
 * Ledger reads used by the checker and the playground: contract executables,
 * instance storage values and an OZ account's context rules.
 */
import { Address, scValToNative, xdr, type Keypair } from "@stellar/stellar-sdk";
import { Net, SimulationError, field } from "./net.js";
import type { AccountSnapshot, PinTarget, RuleInfo, RuleType } from "./session.js";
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

/** "wasm:<hex>" | "stellar_asset" | null (missing). Reads the ledger, no simulation. */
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

/**
 * Reads every context rule of an OZ smart account (ids 0..NextId, skipping
 * removed ones), the Wasm hash of every policy on them, the CODEPIN pin config
 * of rules whose policy has `pinWasm`, and the recipient_guard allowlist of
 * rules whose policy has `recipientGuardWasm`.
 */
export async function fetchAccountSnapshot(
  net: Net,
  source: Source,
  account: string,
  pinWasm: string[],
  recipientGuardWasm: string[],
): Promise<AccountSnapshot> {
  const nextIdVal = await instanceValue(net, account, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("NextId")]));
  const nextId = nextIdVal ? Number(scValToNative(nextIdVal)) : 0;
  const rules: RuleInfo[] = [];
  for (let id = 0; id < nextId; id++) {
    let raw: any;
    try {
      raw = scValToNative(await net.read(source, account, "get_context_rule", [xdr.ScVal.scvU32(id)]));
    } catch (e) {
      if (e instanceof SimulationError) continue; // removed rule (ContextRuleNotFound)
      throw e;
    }
    rules.push({
      id,
      type: ruleType(raw.context_type),
      signers: (raw.signers as any[]).map(signerId),
      policies: (raw.policies as any[]).map(String),
    });
  }
  const policies = [...new Set(rules.flatMap((r) => r.policies))];
  const inst = await instances(net, policies);
  const policyWasm: Record<string, string | null> = {};
  for (const p of policies) {
    const d = inst.has(p) ? describeExecutable(field(inst.get(p), "executable")) : null;
    policyWasm[p] = d?.startsWith("wasm:") ? d.slice(5) : null;
  }
  const pinConfig: Record<number, PinTarget[]> = {};
  const recipients: Record<number, string[]> = {};
  const acct = Address.fromString(account).toScVal();
  for (const r of rules) {
    for (const p of r.policies) {
      const w = policyWasm[p] ?? "";
      if (pinWasm.includes(w)) {
        const v = await net.read(source, p, "config", [acct, xdr.ScVal.scvU32(r.id)]);
        pinConfig[r.id] = pinTargetsFromScVal(v);
      } else if (recipientGuardWasm.includes(w)) {
        const v = await net.read(source, p, "get_recipients", [xdr.ScVal.scvU32(r.id), acct]);
        recipients[r.id] = (scValToNative(v) as any[]).map(String);
      }
    }
  }
  // Address-typed arguments of every pinned function, from the target's on-chain spec.
  const fnAddressArgs: Record<string, Record<string, AddressArg[] | null>> = {};
  for (const cfg of Object.values(pinConfig)) {
    for (const t of cfg) {
      let wasm: Uint8Array | null = null;
      try {
        wasm = await net.server.getContractWasmByContractId(t.contract);
      } catch {
        wasm = null;
      }
      const per = (fnAddressArgs[t.contract] ??= {});
      for (const fn of t.fns) per[fn] = wasm ? addressArgs(wasm, fn) : null;
    }
  }
  return { account, rules, policyWasm, pinConfig, recipients, fnAddressArgs };
}

function pinTargetsFromScVal(v: xdr.ScVal): PinTarget[] {
  // Option<Map<Address, PinTarget>>: None is void; Address keys become strings.
  const m = scValToNative(v) as Record<string, { executables: Uint8Array[]; fns: string[] }> | null | undefined;
  if (!m) return [];
  return Object.entries(m).map(([contract, t]) => ({ contract, wasmHashes: t.executables.map(hex), fns: t.fns.map(String) }));
}
