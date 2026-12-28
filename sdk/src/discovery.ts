import { Address, rpc, type Transaction, type xdr } from "@stellar/stellar-sdk";
import { preflight } from "./net.js";
import { swapRoute, swapV2, type SwapTerms, type VersionPin } from "./swap.js";

export interface Discovery {
  ledger: number;
  observed: (VersionPin & { shared: boolean })[];
  unresolved: string[];
  authorizationRoots: { owner: string; invocation: string }[];
  network: string;
}

export async function resolveInstances(
  keys: xdr.LedgerKey[],
  server: Pick<rpc.Server, "getContractInstance" | "getExternalRefWasmHash">,
) {
  if (keys.length > 256) throw new Error("Footprint too large");
  const ids = keys.flatMap((k) =>
    k.type === "contractData" && k.contractData.key.type === "scvLedgerKeyContractInstance"
      ? [Address.fromScAddress(k.contractData.contract).toString()]
      : [],
  );
  if (!ids.length || ids.length > 32 || new Set(ids).size !== ids.length)
    throw new Error("Empty, repeated or oversized instance set");
  const observed: Discovery["observed"] = [],
    unresolved: string[] = [];
  await Promise.all(
    ids.map(async (address) => {
      try {
        const ex = (await server.getContractInstance(address)).executable;
        if (ex.type === "contractExecutableStellarAsset") {
          observed.push({ address, code: "sac", shared: false });
          return;
        }
        const shared = ex.type === "contractExecutableExternalRef";
        const hash = shared
          ? await server.getExternalRefWasmHash(ex.externalRef)
          : ex.type === "contractExecutableWasm"
            ? ex.value.value
            : undefined;
        if (hash?.length !== 32) throw new Error("Missing executable");
        observed.push({ address, code: Buffer.from(hash).toString("hex"), shared });
      } catch {
        unresolved.push(address);
      }
    }),
  );
  observed.sort((a, b) => ids.indexOf(a.address) - ids.indexOf(b.address));
  unresolved.sort((a, b) => ids.indexOf(a) - ids.indexOf(b));
  return { observed, unresolved };
}

// Simulate an unsigned proposal. An instance in a footprint does not prove a call.
export async function discoverSwap(server: rpc.Server, tx: Transaction): Promise<Discovery> {
  const [op] = tx.operations;
  if (
    tx.operations.length !== 1 ||
    op.type !== "invokeHostFunction" ||
    !("invokeContract" in op.func) ||
    op.auth?.length
  )
    throw new Error("Expected a single unsigned route");
  const sim = await preflight(() => server.simulateTransaction(tx, undefined, "record"));
  if (!rpc.Api.isSimulationSuccess(sim) || rpc.Api.isSimulationRestore(sim) || !sim.result)
    throw new Error("Simulation incomplete. Resolve errors or archival first.");
  const auth = sim.result.auth;
  if (
    auth.length !== 1 ||
    !("contractFn" in auth[0].rootInvocation.function) ||
    auth[0].rootInvocation.function.contractFn.toXDR("base64") !== op.func.invokeContract.toXDR("base64")
  )
    throw new Error("Unexpected simulation authorization");
  // Record mode can return addressV2. Only read the identity. Signing builds
  // a new entry for the wallet's chosen credential format and digest.
  const c = auth[0].credentials;
  const identity = "address" in c ? c.address : "addressV2" in c ? c.addressV2 : undefined;
  if (!identity) throw new Error("Unexpected simulation authorization");
  const owner = Address.fromScAddress(identity.address).toString();
  const fp = sim.transactionData.build().resources.footprint;
  const result = await resolveInstances([...fp.readOnly, ...fp.readWrite], server);
  if ((await server.getLatestLedger()).sequence !== sim.latestLedger)
    throw new Error("Observation crossed a ledger. Simulate again.");
  return {
    ...result,
    ledger: sim.latestLedger,
    network: tx.networkPassphrase,
    authorizationRoots: [{ owner, invocation: auth[0].rootInvocation.toXDR("base64") }],
  };
}

// Require reviewed values, not just a set of addresses that could be re-resolved later.
export function selectSwap(t: SwapTerms, discovery: Discovery, reviewed: VersionPin[]) {
  const [root] = discovery.authorizationRoots;
  if (
    discovery.authorizationRoots.length !== 1 ||
    root.owner !== t.owner ||
    root.invocation !== swapRoute(t).invocation.toXDR("base64")
  )
    throw new Error("Route differs from simulation");
  for (const p of reviewed) {
    const matches = discovery.observed.filter((o) => o.address === p.address);
    if (matches.length !== 1 || matches[0].code !== p.code || discovery.unresolved.includes(p.address))
      throw new Error("Selected version unresolved or ambiguous");
  }
  return { ...swapV2(t, reviewed), networkPassphrase: discovery.network };
}
