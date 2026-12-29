import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { review } from "./model.js";
import samples from "../../docs/review/swaps.json" with { type: "json" };

export async function transcript() {
  const client = new Client({ name: "codepin-support", version: "0.1.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", "tsx", "review/mcp.ts"],
    cwd: fileURLToPath(new URL("../", import.meta.url)),
  });
  try {
    await client.connect(transport);
    const initialize = client.getServerVersion();
    assert.equal(initialize?.name, "codepin-review");
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    assert.deepEqual(tools, ["compare_swap", "explain_record", "inspect_approval"]);
    async function call(name: string, args: Record<string, unknown>) {
      const response = await client.callTool({ name, arguments: args });
      assert(!response.isError);
      assert(Array.isArray(response.content));
      const first = response.content[0];
      assert(first.type === "text");
      return JSON.parse(first.text);
    }
    const fleet = await call("explain_record", { id: "fleet" });
    assert.equal(fleet.record.members.length, 5);
    assert.equal(fleet.record.receipts[1].error.code, 4204);
    const before = await call("explain_record", { id: "before" });
    assert.equal(before.code, 4204);
    const session = await call("explain_record", { id: "session" });
    assert.equal(session.record.refusal.code, 4106);
    const args = { id: "exact", ...review("exact").observation, end: ["900", "199"] };
    const diff = await call("compare_swap", args);
    assert.equal(diff.status, "short-credit");
    const decoded = await call("inspect_approval", { entry: samples[0].entry });
    assert.equal(decoded.approval.minCredit, "200");
    for (const params of [
      { ...args, url: "https://example.org" },
      { ...args, before: {} },
      { ...args, end: [1, 2] },
    ])
      assert.equal((await client.callTool({ name: "compare_swap", arguments: params })).isError, true);
    return { initialize, "tools/list": tools, "tools/call": { fleet, before, session, args, diff, decoded } };
  } finally {
    await client.close();
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(JSON.stringify(await transcript(), null, 2));
