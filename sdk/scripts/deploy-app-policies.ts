/**
 * Deploys one shared copy of OZ's recipient_guard and spending_limit example policies
 * (CI-built, attested Wasm already on testnet) for the web app. Both keep their state
 * per (account, rule) and have no admin, so every visitor's account can use the same copy.
 * Uses a throwaway friendbot key.
 *
 * Usage (from sdk/): npx tsx scripts/deploy-app-policies.ts > ../deployments/testnet-app.json
 */
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { Net, friendbot } from "../src/net.js";
import { Ops } from "../src/ops.js";
import { KNOWN_RG_WASM, KNOWN_SL_WASM } from "../src/session.js";
import { executableOf } from "../src/chain.js";

const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
const payer = Keypair.random();
await friendbot(payer.publicKey());
const ops = new Ops(net, payer);
const deploy = async (wasm: string, label: string) => {
  const id = await ops.deploy(wasm, [], label);
  if ((await executableOf(net, id)) !== `wasm:${wasm}`) throw new Error(`${label}: unexpected code`);
  return { id, wasm, deployTx: ops.txLog[ops.txLog.length - 1].hash };
};
console.log(JSON.stringify({
  network: net.passphrase,
  note: "Shared testnet contracts used by the web app (app/). The guard and pin are in testnet.json.",
  recipientGuard: await deploy(KNOWN_RG_WASM[0], "deploy OZ recipient_guard"),
  spendingLimit: await deploy(KNOWN_SL_WASM[0], "deploy OZ spending_limit"),
}, null, 2));
