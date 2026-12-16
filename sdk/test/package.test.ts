import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as sdk from "../src/index.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("the deployments in the package are those in deployments/testnet.json", () => {
  assert.deepEqual(sdk.loadDeployments(), JSON.parse(read("../../deployments/testnet.json")));
});

test("the package README shows the tested snippet, and its imports exist", () => {
  const readme = read("../README.md");
  const pkg = JSON.parse(read("../package.json"));
  const blocks = [...readme.matchAll(/```ts\n([\s\S]*?)```/g)].map((m) => m[1].trim());
  assert.equal(blocks[1], read("../../README.md").match(/```ts\n([\s\S]*?)```/)![1].trim());
  const [, names, from] = blocks[0].match(/import \{ (.*?) \} from "(.*?)"/)!;
  assert.equal(from, pkg.name);
  for (const n of names.split(", ")) assert.equal(typeof (sdk as Record<string, unknown>)[n], "function", n);
});
