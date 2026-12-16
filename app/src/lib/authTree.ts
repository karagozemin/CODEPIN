/** Reads a SorobanAuthorizedInvocation: what exactly a signature will cover. */
import { Address, scValToNative, type xdr } from "@stellar/stellar-sdk";
import { field } from "@codepin/net";
import type { TransferView } from "./store";

export interface CallNode {
  contract: string;
  fn: string;
  args: xdr.ScVal[];
  children: CallNode[];
}

export function readTree(inv: xdr.SorobanAuthorizedInvocation): CallNode {
  const call = field(field(inv, "function"), "contractFn");
  if (!call) throw new Error("the call tree contains something other than a contract call");
  return {
    contract: Address.fromScAddress(field(call, "contractAddress")).toString(),
    fn: String(field(call, "functionName")),
    args: field(call, "args") as xdr.ScVal[],
    children: (field(inv, "subInvocations") as xdr.SorobanAuthorizedInvocation[]).map(readTree),
  };
}

export const countNodes = (n: CallNode): number => 1 + n.children.reduce((s, c) => s + countNodes(c), 0);

/** Token transfers out of `account` anywhere in the tree. */
export function transfersFrom(n: CallNode, account: string): TransferView[] {
  const own: TransferView[] = [];
  if (n.fn === "transfer" && n.args.length === 3) {
    const [from, to, amount] = n.args.map((a) => scValToNative(a));
    if (from === account && typeof amount === "bigint") own.push({ token: n.contract, to: String(to), amount: amount.toString() });
  }
  return [...own, ...n.children.flatMap((c) => transfersFrom(c, account))];
}

/** Who must sign an authorization entry; undefined for the transaction's source account. */
export function credentialAddress(e: xdr.SorobanAuthorizationEntry): string | undefined {
  const c = field(e, "credentials");
  const a = field(c, "address") ?? field(c, "addressV2") ?? field(field(c, "addressWithDelegates"), "addressCredentials");
  return a && Address.fromScAddress(field(a, "address")).toString();
}
