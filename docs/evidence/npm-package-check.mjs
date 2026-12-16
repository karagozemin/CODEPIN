// Writes check.ts: the two ts blocks of the installed package's README, verbatim, with
// testnet values around them. Run in a folder where codepin-sdk was installed from npm.
import { readFileSync, writeFileSync } from "node:fs";
const readme = readFileSync("node_modules/codepin-sdk/README.md", "utf8");
const [head, snippet] = [...readme.matchAll(/```ts\n([\s\S]*?)```/g)].map((m) => m[1].trimEnd());
writeFileSync("check.ts", `${head}
import { Net, SimulationError, executableOf } from "codepin-sdk";
import { Keypair, Networks, nativeToScVal as sc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";
const w = JSON.parse(readFileSync(process.argv[2], "utf8")); // throwaway testnet world
const { account, router, tIn: tokenIn, tOut: tokenOut, verifier } = w.c;
const expectedWasm = w.h.r1, networkPassphrase = Networks.TESTNET;
const net = new Net("https://soroban-testnet.stellar.org", networkPassphrase);
const payer = Keypair.fromSecret(w.payer), relayer = Keypair.fromSecret(w.relayer);
const signers = [ed25519Signer(verifier, Keypair.fromSecret(w.owner))];
const bal = async (t: string) => Number(scValToNative(await net.read(payer, t, "balance", [sc(account, { type: "address" })])));
const balances = async () => ({ IN: await bal(tokenIn), OUT: await bal(tokenOut) });
async function signed() {
  const expirationLedger = (await net.latestLedger()) + 1000;
${snippet.replace(/^/gm, "  ")}
  return invokeOp(call.contract, call.fn, call.args, [entry]);
}
const out: Record<string, unknown> = { at: new Date().toISOString(), guard, account, router, expectedWasm, start: await balances() };
const first = await net.send((await net.prepare(relayer, await signed())).tx);
out.sameCode = { status: first.status, hash: first.hash, balances: await balances() };
const op = await signed();
const held = await net.prepare(relayer, op);
const up = (await net.invoke(payer, router, "upgrade", [xdr.ScVal.scvBytes(Buffer.from(w.h.r2, "hex"))])).res;
out.upgrade = { status: up.status, hash: up.hash, routerNow: await executableOf(net, router) };
const second = await net.send(held.tx);
let again = "accepted";
try { await net.prepare(relayer, op); } catch (e) { if (!(e instanceof SimulationError)) throw e; again = /Error\\(Contract, #\\d+\\)/.exec(e.message)?.[0] ?? e.message.slice(0, 200); }
out.changedCode = { status: second.status, hash: second.hash, sameEntrySimulatedAgain: again, balances: await balances() };
console.log(JSON.stringify(out, null, 2));
`);
