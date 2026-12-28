import { readFileSync } from "node:fs";

export function archive(key: "swaps" | "wallets" | "passkey" | "browser" | "effects") {
  const log = readFileSync(new URL("../../docs/test-log.md", import.meta.url), "utf8");
  const marker = "<!-- codepin-" + key + " -->\n```json\n";
  const parts = log.split(marker);
  if (parts.length !== 2) throw Error("Missing or duplicate archive for " + key);
  return JSON.parse(parts[1].split("\n```")[0]);
}
