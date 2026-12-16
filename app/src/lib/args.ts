/** Form text → contract argument. */
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import type { FieldType } from "./wasm";

const INT: Partial<Record<FieldType, [bigint, bigint]>> = {
  i128: [-(1n << 127n), (1n << 127n) - 1n], u128: [0n, (1n << 128n) - 1n],
  i64: [-(1n << 63n), (1n << 63n) - 1n], u64: [0n, (1n << 64n) - 1n],
  i32: [-(1n << 31n), (1n << 31n) - 1n], u32: [0n, (1n << 32n) - 1n],
};

export const HINT: Record<FieldType, string> = {
  address: "Address (C… or G…)", i128: "Whole number, in the token's smallest unit", u128: "Whole number", i64: "Whole number", u64: "Whole number",
  i32: "Whole number", u32: "Whole number", bool: "true or false", symbol: "Letters, digits and _", string: "Text", bytes: "Hex", unsupported: "Not supported",
};

/** Returns the value, or a message saying what is wrong with the text. */
export function parseArg(type: FieldType, text: string): { val: xdr.ScVal } | { error: string } {
  const t = text.trim();
  const range = INT[type];
  if (range) {
    if (!/^-?\d+$/.test(t)) return { error: "Enter a whole number." };
    const n = BigInt(t);
    if (n < range[0] || n > range[1]) return { error: `Out of range for ${type}.` };
    return { val: nativeToScVal(type === "i32" || type === "u32" ? Number(n) : n, { type: type as "i128" }) };
  }
  switch (type) {
    case "address":
      try {
        return { val: Address.fromString(t).toScVal() };
      } catch {
        return { error: "Enter a contract (C…) or account (G…) address." };
      }
    case "bool":
      return t === "true" || t === "false" ? { val: xdr.ScVal.scvBool(t === "true") } : { error: "Enter true or false." };
    case "symbol":
      return /^\w{1,32}$/.test(t) ? { val: xdr.ScVal.scvSymbol(t) } : { error: "Use up to 32 letters, digits or _." };
    case "string":
      return { val: xdr.ScVal.scvString(text) };
    case "bytes":
      return /^([0-9a-f]{2})*$/i.test(t) ? { val: xdr.ScVal.scvBytes(Buffer.from(t, "hex")) } : { error: "Enter hex bytes." };
    default:
      return { error: "This argument type isn't supported." };
  }
}
