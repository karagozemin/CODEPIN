import { readFileSync } from "node:fs";
import { verifyFleet, verifyLive } from "./fleet.js";
import fleet from "../../docs/review/fleet.json" with { type: "json" };

const file = process.argv.find((arg) => arg.startsWith("--file="));
const data = file ? JSON.parse(readFileSync(file.slice(7), "utf8")) : fleet;
console.log("Archive consistency only", JSON.stringify(verifyFleet(data), null, 2));
if (process.argv.includes("--live"))
  console.log("RPC receipts and current identities at", await verifyLive(data));
