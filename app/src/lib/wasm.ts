/** Reads contract metadata and interface from Wasm bytes. */
import { contract, type xdr } from "@stellar/stellar-sdk";

/** Contents of every custom section called `name`. */
export function customSections(wasm: Uint8Array, name: string): Uint8Array[] {
  const out: Uint8Array[] = [];
  let i = 8; // magic + version
  const leb = () => {
    let v = 0, shift = 0, b: number;
    do { b = wasm[i++]; v += (b & 0x7f) * 2 ** shift; shift += 7; } while (b & 0x80);
    return v;
  };
  while (i < wasm.length) {
    const id = wasm[i++];
    const end = leb() + i;
    if (id === 0) {
      const n = leb();
      const label = new TextDecoder().decode(wasm.subarray(i, i + n));
      if (label === name) out.push(wasm.subarray(i + n, end));
    }
    i = end;
  }
  return out;
}

/** SEP-46 contract metadata: XDR `SCMetaEntry` values (kind 0: key string, value string). */
export function readMeta(wasm: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of customSections(wasm, "contractmetav0")) {
    const v = new DataView(s.buffer, s.byteOffset, s.byteLength);
    let i = 0;
    const str = () => {
      const n = v.getUint32(i);
      const t = new TextDecoder().decode(s.subarray(i + 4, i + 4 + n));
      i += 4 + n + ((4 - (n % 4)) % 4);
      return t;
    };
    while (i + 4 <= s.length) {
      if (v.getUint32(i) !== 0) break;
      i += 4;
      const key = str();
      out[key] = str();
    }
  }
  return out;
}

export interface FnInput { name: string; type: FieldType }
export interface FnInfo { name: string; inputs: FnInput[]; supported: boolean }
/** Argument types the proposal form can edit. */
export type FieldType = "address" | "i128" | "u128" | "i64" | "u64" | "i32" | "u32" | "bool" | "symbol" | "string" | "bytes" | "unsupported";

const TYPES: Record<string, FieldType> = {
  scSpecTypeAddress: "address", scSpecTypeI128: "i128", scSpecTypeU128: "u128", scSpecTypeI64: "i64", scSpecTypeU64: "u64",
  scSpecTypeI32: "i32", scSpecTypeU32: "u32", scSpecTypeBool: "bool", scSpecTypeSymbol: "symbol", scSpecTypeString: "string",
  scSpecTypeBytes: "bytes", scSpecTypeBytesN: "bytes",
};

export function readFunctions(wasm: Uint8Array): FnInfo[] {
  const spec = contract.Spec.fromWasm(Buffer.from(wasm));
  return spec.funcs()
    .map((f: xdr.ScSpecFunctionV0) => {
      const inputs = f.inputs.map((i) => ({ name: i.name.toString(), type: TYPES[i.type.type] ?? ("unsupported" as const) }));
      return { name: f.name.toString(), inputs, supported: inputs.every((i) => i.type !== "unsupported") };
    })
    .filter((f) => !f.name.startsWith("__"));
}
