/**
 * Reads a target contract's interface spec (the `contractspecv0` section of
 * its Wasm) to find which arguments of a function can carry an address.
 *
 * The pin constrains target, function and executable, never arguments. A
 * session key chooses every argument, so any address-typed argument (a
 * recipient, a `to`, a token) can be set to any address. The checker uses
 * this to warn per pinned function. It cannot tell statically which argument
 * will be the account itself, so it lists every address-typed one.
 */
import { contract, xdr } from "@stellar/stellar-sdk";

export interface AddressArg {
  name: string;
  /** Rendered type, e.g. `Address`, `Option<Address>`, `Vec<Address>`, `MyStruct`. */
  type: string;
}

/** Address-typed arguments of `fn`, or null if the spec has no such function. */
export function addressArgs(wasm: Uint8Array, fn: string): AddressArg[] | null {
  const spec = contract.Spec.fromWasm(Buffer.from(wasm));
  let f: xdr.ScSpecFunctionV0;
  try {
    f = spec.getFunc(fn);
  } catch {
    return null;
  }
  const out: AddressArg[] = [];
  for (const input of f.inputs) {
    if (carriesAddress(spec, input.type, new Set())) out.push({ name: input.name.toString(), type: render(input.type) });
  }
  return out;
}

function carriesAddress(spec: contract.Spec, t: xdr.ScSpecTypeDef, seen: Set<string>): boolean {
  switch (t.type) {
    case "scSpecTypeAddress":
    case "scSpecTypeMuxedAddress":
      return true;
    case "scSpecTypeOption":
      return carriesAddress(spec, t.option.valueType, seen);
    case "scSpecTypeVec":
      return carriesAddress(spec, t.vec.elementType, seen);
    case "scSpecTypeMap":
      return carriesAddress(spec, t.map.keyType, seen) || carriesAddress(spec, t.map.valueType, seen);
    case "scSpecTypeTuple":
      return t.tuple.valueTypes.some((v) => carriesAddress(spec, v, seen));
    case "scSpecTypeResult":
      return carriesAddress(spec, t.result.okType, seen);
    case "scSpecTypeUdt": {
      const name = t.udt.name.toString();
      if (seen.has(name)) return false;
      seen.add(name);
      let entry: xdr.ScSpecEntry;
      try {
        entry = spec.findEntry(name);
      } catch {
        return true; // unknown type: assume it can carry an address
      }
      switch (entry.type) {
        case "scSpecEntryUdtStructV0":
          return entry.udtStructV0.fields.some((fl) => carriesAddress(spec, fl.type, seen));
        case "scSpecEntryUdtUnionV0":
          return entry.udtUnionV0.cases.some(
            (c) => c.type === "scSpecUdtUnionCaseTupleV0" && c.tupleCase.type.some((v) => carriesAddress(spec, v, seen)),
          );
        default:
          return false; // enums and error enums carry no address
      }
    }
    default:
      return false;
  }
}

function render(t: xdr.ScSpecTypeDef): string {
  switch (t.type) {
    case "scSpecTypeAddress":
      return "Address";
    case "scSpecTypeMuxedAddress":
      return "MuxedAddress";
    case "scSpecTypeOption":
      return `Option<${render(t.option.valueType)}>`;
    case "scSpecTypeVec":
      return `Vec<${render(t.vec.elementType)}>`;
    case "scSpecTypeMap":
      return `Map<${render(t.map.keyType)}, ${render(t.map.valueType)}>`;
    case "scSpecTypeTuple":
      return `(${t.tuple.valueTypes.map(render).join(", ")})`;
    case "scSpecTypeUdt":
      return t.udt.name.toString();
    default:
      return t.type.replace(/^scSpecType/, "");
  }
}
