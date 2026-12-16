/** The testnet walkthrough: a router this visitor controls, two test tokens, and the attack. */
import { Address, xdr } from "@stellar/stellar-sdk";
import { i128 } from "@codepin/calls";
import { PAY, RECEIVE, ROUTER } from "./config";
import { AppError, describeCodes } from "./errors";
import { formatUnits } from "./format";
import { ops, payer } from "./chain";
import { createProposal } from "./proposals";
import { demoOf, getState, setState, step } from "./store";

const addr = (a: string) => Address.fromString(a).toScVal();
export const units = (n: number) => BigInt(n) * 10n ** BigInt(PAY.decimals);

export interface SetupTask { id: string; label: string; doing: string; run: () => Promise<{ value: string; hash?: string }> }

/** Runs in order; each result is saved, so a failed setup resumes where it stopped. */
export const SETUP: SetupTask[] = [
  { id: "router", label: "Deploy a router", doing: "Deploying a test router", run: async () => { const o = ops(); return { value: await o.deploy(ROUTER.honest, [], "router"), hash: o.txLog.at(-1)?.hash }; } },
  { id: "pay", label: `Create the ${PAY.code} test token`, doing: `Creating ${PAY.code}`, run: () => asset(PAY.code) },
  { id: "receive", label: `Create the ${RECEIVE.code} test token`, doing: `Creating ${RECEIVE.code}`, run: () => asset(RECEIVE.code) },
  { id: "fundAccount", label: `Send 1,000 ${PAY.code} to your account`, doing: `Sending you 1,000 ${PAY.code}`, run: () => mint("pay", getState().account!.id, 1_000) },
  { id: "fundRouter", label: `Send 100,000 ${RECEIVE.code} to the router`, doing: `Stocking the router with ${RECEIVE.code}`, run: () => mint("receive", step(getState(), "router")!.value, 100_000) },
];

async function asset(code: string) {
  const o = ops();
  const id = await o.sac(code);
  setState((s) => ({ tokens: { ...s.tokens, [id]: { symbol: code, decimals: 7 } } }));
  return { value: id, hash: o.txLog.at(-1)?.hash };
}

async function mint(tokenStep: string, to: string, amount: number) {
  const a = await ops().sourceCall(step(getState(), tokenStep)!.value, "mint", [addr(to), i128(units(amount))]);
  if (!a.ok) throw new AppError("The tokens weren't sent", describeCodes(a.errorCodes) || a.message || `Transaction ${a.status}.`);
  return { value: String(amount), hash: a.hash };
}

export async function runSetup(onStart: (id: string) => void): Promise<void> {
  payer();
  for (const t of SETUP) {
    if (step(getState(), t.id)) continue;
    onStart(t.id);
    const r = await t.run();
    setState((s) => ({ demo: { steps: [...s.demo.steps, { id: t.id, ...r }] } }));
  }
}

/** Pay 100, receive at least 190 (the honest router pays 200). */
export async function proposeSwap(mode: "guarded" | "normal", approvedWasm: string) {
  const s = getState(), d = demoOf(s);
  if (!d || !s.account) throw new AppError("The walkthrough isn't set up", "Finish making the wallet first.");
  const pay = units(100), min = units(190);
  return createProposal({
    mode, target: d.router, fn: "swap", approvedWasm,
    args: [
      { name: "user", type: "address", val: addr(s.account.id), note: "This account" },
      { name: "token_in", type: "address", val: addr(d.pay), note: PAY.code },
      { name: "token_out", type: "address", val: addr(d.receive), note: RECEIVE.code },
      { name: "amount_in", type: "i128", val: i128(pay), note: `${formatUnits(pay, PAY.decimals)} ${PAY.code}` },
      { name: "min_out", type: "i128", val: i128(min), note: `${formatUnits(min, RECEIVE.decimals)} ${RECEIVE.code}` },
    ],
  });
}

/** Plays the attacker: replaces the router's code at the same address. */
export async function replaceRouterCode(to: string) {
  const d = demoOf(getState());
  if (!d) throw new AppError("The walkthrough isn't set up", "Finish making the wallet first.");
  const a = await ops().sourceCall(d.router, "upgrade", [xdr.ScVal.scvBytes(Buffer.from(to, "hex"))]);
  if (!a.ok) throw new AppError("The code wasn't replaced", describeCodes(a.errorCodes) || `Transaction ${a.status}.`);
  setState((s) => ({ upgrades: [...s.upgrades, { router: d.router, to, hash: a.hash, at: new Date().toISOString() }] }));
}
