import { Address, type rpc } from "@stellar/stellar-sdk";

export type Identity =
  | { kind: "direct"; hash: string }
  | { kind: "shared"; hash: string; owner: string; tag: string }
  | { kind: "asset" | "unsupported" | "missing" | "unresolved" };

type Reader = Pick<rpc.Server, "getContractInstance" | "getExternalRefWasmHash">;

function digest(bytes: Uint8Array) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) throw Error("Invalid digest");
  return Buffer.from(bytes).toString("hex");
}

// Resolution is for inspection and route pins. Deployment checks use raw executableOf.
export async function resolveCode(server: Reader, id: string): Promise<Identity> {
  let instance;
  try {
    instance = await server.getContractInstance(id);
  } catch (e) {
    const error = e as { code?: number; message?: string };
    return {
      kind:
        error?.code === 404 && error.message === "Could not obtain contract instance from server"
          ? "missing"
          : "unresolved",
    };
  }
  try {
    const ex = instance.executable;
    switch (ex.type) {
      case "contractExecutableStellarAsset":
        return { kind: "asset" };
      case "contractExecutableWasm":
        return { kind: "direct", hash: digest(ex.value.value) };
      case "contractExecutableExternalRef": {
        const ref = ex.externalRef;
        if (ref.executableOwner.type !== "scAddressTypeContract" || !(ref.tag?.bytes instanceof Uint8Array))
          return { kind: "unresolved" };
        const owner = Address.fromScAddress(ref.executableOwner).toString();
        const hash = digest(await server.getExternalRefWasmHash(ref));
        return {
          kind: "shared",
          owner,
          tag: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(ref.tag.bytes),
          hash,
        };
      }
      default:
        return { kind: "unsupported" };
    }
  } catch {
    return { kind: "unresolved" };
  }
}

export async function observeCodes(server: Reader & Pick<rpc.Server, "getLatestLedger">, ids: string[]) {
  if (!ids.length || ids.length > 32 || new Set(ids).size !== ids.length) throw Error("Invalid instance set");
  for (let i = 0; i < 4; i++) {
    const ledger = (await server.getLatestLedger()).sequence;
    if (!Number.isSafeInteger(ledger) || ledger < 1) throw Error("Invalid ledger");
    const codes = await Promise.all(ids.map((id) => resolveCode(server, id)));
    if ((await server.getLatestLedger()).sequence !== ledger) continue;
    const tags = new Map<string, string>();
    for (const code of codes) {
      if (code.kind !== "shared") continue;
      const key = code.owner + "/" + code.tag;
      if (tags.has(key) && tags.get(key) !== code.hash) throw Error("Mixed reference observations");
      tags.set(key, code.hash);
    }
    return { ledger, codes };
  }
  throw Error("Unstable observation across ledgers");
}
