import { Address, Keypair, StrKey, scValToNative, xdr } from "@stellar/stellar-sdk";
import { authDigest, authPayloadScVal, contractFn, signaturePayload } from "./ozAuth.js";
import { i128, wasmExecutable } from "./calls.js";

export interface SwapTerms {
  owner: string;
  guard: string;
  router: string;
  pool: string;
  receiver: string;
  input: string;
  output: string;
  amount: string;
  maxDebit: string;
  minCredit: string;
}
export interface VersionPin {
  address: string;
  code: string;
} // sac or lowercase Wasm SHA-256
export interface SwapApproval extends SwapTerms {
  version: 2;
  pins: VersionPin[];
  expiry: number;
  nonce: string;
  network: string;
}
export interface ReviewAccount {
  owner: string;
  guard: string;
  network: string;
  verifier: string;
  key: string;
  rule: number;
}

const addr = (a: string) => Address.fromString(a).toScVal();
const sym = xdr.ScVal.scvSymbol;
const vec = xdr.ScVal.scvVec;
const digest = (s: string) => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
export function units(n: string) {
  if (typeof n !== "string" || !/^(0|[1-9][0-9]{0,38})$/.test(n) || BigInt(n) >= 1n << 127n)
    throw new Error("Expected nonnegative i128 base units");
  return BigInt(n);
}
const contract = (id: string) => {
  if (!StrKey.isValidContract(id)) throw new Error("Expected a Stellar contract address");
  return id;
};
export function swapRoute(t: SwapTerms) {
  const { guard, owner, receiver, pool, router, input, output, amount } = t;
  [guard, owner, pool, router, input, output].forEach(contract);
  if (!StrKey.isValidEd25519PublicKey(receiver)) contract(receiver);
  if (new Set([guard, router, pool, input, output]).size !== 5 || [owner, receiver].includes(guard))
    throw new Error("Conflicting route addresses");
  if (![amount, t.maxDebit, t.minCredit].every((n) => units(n) > 0n))
    throw new Error("Positive amounts required");
  const args = [addr(owner), addr(receiver), addr(pool), addr(input), addr(output), i128(units(amount))];
  const pull = contractFn(input, "transfer", [addr(owner), addr(pool), i128(units(amount))]);
  return { contract: router, fn: "swap", args, invocation: contractFn(router, "swap", args, [pull]) };
}

// Enforce the same address order as the host, independent of StrKey alphabet.
export function swapV2(t: SwapTerms, pins: readonly VersionPin[]) {
  const route = swapRoute(t);
  const { owner, router, pool, receiver, input, output, guard } = t;
  if (
    pins.length > 8 ||
    new Set(pins.map((p) => p.address)).size !== pins.length ||
    ![router, pool, input, output].every((a) => pins.some((p) => p.address === a))
  )
    throw new Error("Missing, duplicate or excessive pins");
  for (const p of pins) {
    if (
      contract(p.address) === guard ||
      ([input, output].includes(p.address) ? p.code !== "sac" : !digest(p.code))
    )
      throw new Error("Unsupported executable for selected contract");
  }
  const selected = [...pins].sort((a, b) => Buffer.compare(addr(a.address).toXDR(), addr(b.address).toXDR()));
  const terms = new Map<string, xdr.ScVal>([
    ["amount", i128(units(t.amount))],
    ["input", addr(input)],
    ["max_debit", i128(units(t.maxDebit))],
    ["min_credit", i128(units(t.minCredit))],
    ["output", addr(output)],
    ["pool", addr(pool)],
    ["receiver", addr(receiver)],
  ]);
  const args = [
    addr(owner),
    addr(router),
    xdr.ScVal.scvMap(Array.from(terms, ([k, val]) => new xdr.ScMapEntry({ key: sym(k), val }))),
    vec(
      selected.map((p) =>
        vec([addr(p.address), p.code === "sac" ? vec([sym("StellarAsset")]) : wasmExecutable(p.code)]),
      ),
    ),
  ];
  return {
    contract: guard,
    fn: "swap_v2",
    args,
    selected,
    contexts: 3,
    invocation: contractFn(guard, "swap_v2", args, [route.invocation]),
  };
}

// Strict decoder for the single-external-Ed25519, one-default-rule profile.
// The caller supplies trusted account configuration. Never trust a key supplied by the sender.
export function decodeSwap(encoded: string, account: ReviewAccount): SwapApproval {
  if (!encoded || encoded.length > 16384 || !account.network || !digest(account.key))
    throw new Error("Invalid credential input");
  const entry = xdr.SorobanAuthorizationEntry.fromXDR(encoded, "base64");
  const root = entry.rootInvocation;
  if (
    entry.toXDR("base64") !== encoded ||
    !("address" in entry.credentials) ||
    !("contractFn" in root.function)
  )
    throw new Error("Unsupported authorization");
  const c = entry.credentials.address;
  const call = root.function.contractFn;
  const [owner, router, m, list] = call.args.map((v) => scValToNative(v));
  const guard = Address.fromScAddress(call.contractAddress).toString();
  if (
    guard !== account.guard ||
    owner !== account.owner ||
    Address.fromScAddress(c.address).toString() !== owner
  )
    throw new Error("Unexpected account or guard");
  const pins: VersionPin[] = list.map(([address, [kind, bytes]]: [string, [string, Uint8Array]]) => ({
    address,
    code: kind === "StellarAsset" ? "sac" : Buffer.from(bytes).toString("hex"),
  }));
  const t: SwapTerms = {
    owner,
    guard,
    router,
    pool: m.pool,
    receiver: m.receiver,
    input: m.input,
    output: m.output,
    amount: String(m.amount),
    maxDebit: String(m.max_debit),
    minCredit: String(m.min_credit),
  };
  const built = swapV2(t, pins);
  if (built.invocation.toXDR("base64") !== root.toXDR("base64"))
    throw new Error("Unexpected authorized tree");
  const nonce = c.nonce.toString(),
    expiry = c.signatureExpirationLedger;
  const ids = Array<number>(built.contexts).fill(account.rule);
  const payload = signaturePayload(account.network, BigInt(nonce), expiry, root);
  const keyData = Buffer.from(account.key, "hex");
  if (!("map" in c.signature)) throw new Error("Missing OZ signature");
  const signers = c.signature.map?.[1]?.val;
  if (!signers || !("map" in signers) || !signers.map?.length) throw new Error("Missing signer");
  const signature = Buffer.from(scValToNative(signers.map[0].val));
  const signer = { verifier: contract(account.verifier), keyData, sign: () => signature };
  const expected = authPayloadScVal([{ signer, signature }], ids);
  if (
    expected.toXDR("base64") !== c.signature.toXDR("base64") ||
    !Keypair.fromPublicKey(StrKey.encodeEd25519PublicKey(keyData)).verify(
      authDigest(owner, payload, ids),
      signature,
    )
  )
    throw new Error("Invalid OZ signature or rule");
  return { ...t, version: 2, pins, expiry, nonce, network: account.network };
}

export interface Observation {
  ledger: number;
  before: Record<string, string>;
  after?: Record<string, string>;
  start?: [string, string];
  end?: [string, string];
}
export function compareSwap(approval: SwapApproval, observed: Observation) {
  const { ledger, before, after, start, end } = observed;
  if (!Number.isInteger(ledger) || ledger < 1 || ledger > 0xffffffff) throw new Error("Invalid ledger");
  const changed = (snapshot: Record<string, string>) => {
    if (
      Object.keys(snapshot).length !== approval.pins.length ||
      approval.pins.some(
        (p) =>
          !Object.hasOwn(snapshot, p.address) ||
          (snapshot[p.address] !== "sac" && !digest(snapshot[p.address])),
      )
    )
      throw new Error("Missing, ambiguous or unsupported snapshot");
    return approval.pins.filter((p) => snapshot[p.address] !== p.code).map((p) => p.address);
  };
  const pre = changed(before);
  const post = after ? changed(after) : [];
  if (start) start.forEach(units);
  if (end) end.forEach(units);
  const debit = start && end ? units(start[0]) - units(end[0]) : undefined;
  const credit = start && end ? units(end[1]) - units(start[1]) : undefined;
  const status =
    ledger > approval.expiry
      ? "expired"
      : pre.length
        ? "changed-before"
        : post.length
          ? "changed-after"
          : !after || debit === undefined || credit === undefined
            ? "incomplete"
            : debit > units(approval.maxDebit)
              ? "excess-debit"
              : credit < units(approval.minCredit)
                ? "short-credit"
                : "consistent";
  return {
    status,
    pre,
    post,
    debit: debit?.toString(),
    credit: credit?.toString(),
    action:
      status === "consistent"
        ? "Check settlement separately"
        : status === "incomplete"
          ? "Reconcile the transaction before retrying"
          : "Review terms and request a fresh signature",
  };
}

/** Wallet review helper. Allow one explicitly named pool migration only.
 * Rebuild both trees to bind the comparison to exactly what will be signed.
 * The caller separately checks the network and obtains fresh owner consent.
 */
export function reviewPoolReplacement(
  original: ReturnType<typeof swapV2>,
  next: ReturnType<typeof swapV2>,
  terms: SwapTerms,
  expectedPoolCode: string,
) {
  const old = original.selected.find((p) => p.address === terms.pool);
  if (!old || old.code === expectedPoolCode) throw new Error("Expected a new pool version");
  const proposed = original.selected.map((p) =>
    p.address === terms.pool ? { address: terms.pool, code: expectedPoolCode } : p,
  );
  const sameTree = (a: typeof original, pins: VersionPin[]) => {
    const rebuilt = swapV2(terms, pins);
    return (
      a.contract === rebuilt.contract &&
      a.fn === rebuilt.fn &&
      a.contexts === rebuilt.contexts &&
      a.args.length === rebuilt.args.length &&
      a.args.every((v, i) => v.toXDR("base64") === rebuilt.args[i].toXDR("base64")) &&
      a.invocation.toXDR("base64") === rebuilt.invocation.toXDR("base64") &&
      a.selected.length === rebuilt.selected.length &&
      a.selected.every(
        (p, i) => p.address === rebuilt.selected[i].address && p.code === rebuilt.selected[i].code,
      )
    );
  };
  if (!sameTree(original, original.selected) || !sameTree(next, proposed))
    throw new Error("Replacement changes more than the reviewed pool version");
  return { address: terms.pool, previous: old.code, replacement: expectedPoolCode };
}
