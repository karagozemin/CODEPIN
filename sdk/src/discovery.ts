import { Address, rpc, type Transaction, type xdr } from "@stellar/stellar-sdk";
import { swapV2, type SwapTerms, type VersionPin } from "./swap.js";

export interface Discovery {
  ledger: number;
  observed: (VersionPin & { shared: boolean })[];
  unresolved: string[];
  authorizationRoots: string[];
}

export async function resolveInstances(keys: xdr.LedgerKey[], server: Pick<rpc.Server, "getContractInstance" | "getExternalRefWasmHash">) {
  if (keys.length>256) throw new Error("Footprint too large");
  const ids = keys.flatMap(k=>k.type==="contractData" && k.contractData.key.type==="scvLedgerKeyContractInstance"
    ? [Address.fromScAddress(k.contractData.contract).toString()] : []);
  if (!ids.length || ids.length>32 || new Set(ids).size!==ids.length) throw new Error("Empty, repeated or oversized instance set");
  const observed: Discovery["observed"] = [], unresolved: string[]=[];
  for (const address of ids) {
    try {
      const ex = (await server.getContractInstance(address)).executable;
      if (ex.type==="contractExecutableStellarAsset") {
        observed.push({address,code:"sac",shared:false});
        continue;
      }
      const shared = ex.type==="contractExecutableExternalRef";
      const hash = shared ? await server.getExternalRefWasmHash(ex.externalRef)
        : ex.type==="contractExecutableWasm" ? ex.value.value : undefined;
      if (hash?.length!==32) throw new Error("Missing executable");
      observed.push({address,code:Buffer.from(hash).toString("hex"),shared});
    } catch { unresolved.push(address); }
  }
  return { observed, unresolved };
}

// Simulate an unsigned proposal. An instance in a footprint does not prove a call.
export async function discoverSwap(server: rpc.Server, tx: Transaction): Promise<Discovery> {
  const sim = await server.simulateTransaction(tx,undefined,"record");
  if (!rpc.Api.isSimulationSuccess(sim) || rpc.Api.isSimulationRestore(sim) || !sim.result)
    throw new Error("Simulation incomplete. Resolve errors or archival first.");
  const fp = sim.transactionData.build().resources.footprint;
  const result = await resolveInstances([...fp.readOnly,...fp.readWrite],server);
  if ((await server.getLatestLedger()).sequence!==sim.latestLedger)
    throw new Error("Observation crossed a ledger. Simulate again.");
  return { ...result, ledger:sim.latestLedger, authorizationRoots:sim.result.auth.map(a=>a.rootInvocation.toXDR("base64")) };
}

// Require reviewed values, not just a set of addresses that could be re-resolved later.
export function selectSwap(t: SwapTerms, discovery: Discovery, reviewed: VersionPin[]) {
  for (const p of reviewed) {
    const matches = discovery.observed.filter(o=>o.address===p.address);
    if (matches.length!==1 || matches[0].code!==p.code || discovery.unresolved.includes(p.address))
      throw new Error("Selected version unresolved or ambiguous");
  }
  return swapV2(t,reviewed);
}
