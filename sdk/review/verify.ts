import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { replayEvidence } from "../scripts/review-evidence.js";
import { cases, costs, records, review } from "./model.js";

const file = readFileSync(new URL("../../docs/review/swaps.json", import.meta.url));
const digest = createHash("sha256").update(file).digest("hex");
assert.equal(digest, readFileSync(new URL("../../docs/review/swaps.sha256", import.meta.url), "utf8").trim());
assert.deepEqual(replayEvidence(), records);
console.log(
  JSON.stringify(
    { archive: "Recorded Testnet", ...records, local: cases.map((id) => review(id)), costs: costs() },
    null,
    2,
  ),
);
