// Local experiment and Testnet reads only. No keypair, signing or submission.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Networks } from "@stellar/stellar-sdk";
import { Net, soroswapOrder, swapV2 } from "../src/index.js";
import { hashes, probe } from "./soroswap-market.js";

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const dir = new URL("../../target/soroswap/", import.meta.url);

async function fetchPrograms(net: Net) {
  mkdirSync(dir, { recursive: true });
  for (const [name, sha] of Object.entries(hashes)) {
    const dest = new URL(name + ".wasm", dir);
    const bytes = await net.server.getContractWasmByHash(Buffer.from(sha, "hex"));
    assert.equal(digest(bytes), sha, name);
    writeFileSync(dest, bytes);
    console.log("Verified Testnet Wasm", name, sha);
  }
}

// Reconstruct the four signed contexts instead of reusing the three-context
// authorization for the review router. Never export this as a V2 decoder.
function compare() {
  const v = JSON.parse(readFileSync(new URL("vector.json", dir), "utf8"));
  const adapterHash = digest(readFileSync(new URL("../wasm32v1-none/release/codepin_soroswap.wasm", dir)));
  const { owner, input, output, pool, adapter, guard, amount, minimum } = v;
  const terms = {
    guard,
    owner,
    receiver: owner,
    input,
    output,
    router: adapter,
    pool,
    amount,
    maxDebit: amount,
    minCredit: minimum,
  };
  const { protectedSwap } = soroswapOrder({
    guard,
    owner,
    adapter,
    input,
    output,
    pool,
    router: v.router,
    factory: v.factory,
    amount,
    maxDebit: amount,
    minCredit: minimum,
    floor: minimum,
    deadline: v.deadline,
    hashes: { adapter: adapterHash, pool: hashes.pair, router: hashes.router, factory: hashes.factory },
  });
  assert.notEqual(swapV2(terms, protectedSwap.selected).invocation.toXDR("base64"), v.invocation);
  assert.equal(protectedSwap.invocation.toXDR("base64"), v.invocation);
  console.log("SDK and signed local Rust invocation trees agree (four contexts)");
}

const mode = process.argv[2];
if (mode === "compare") compare();
else if (mode === "fetch" || mode === "probe") {
  const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
  assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
  if (mode === "fetch") await fetchPrograms(net);
  else await probe(net);
} else throw Error("Expected fetch, probe or compare");
