import { test } from "node:test";
import { transcript } from "../review/client.js";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "node:http";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { reviewServer } from "../review/server.js";
import { fleetRecord, fleetResult } from "../review/fleet-record.js";
import { fleetModule } from "../review/fleet-bundle.js";
import archive from "../../docs/review/fleet.json" with { type: "json" };

test("Fleet preserves precise amounts, scope and receipt links in the standalone projection", async () => {
  const data = fleetRecord();
  assert(data);
  const r = data.record;
  assert.deepEqual(
    r.receipts.map((x) => x.ledger),
    [6504720, 6504724, 6504726, 6504756],
  );
  assert.equal(r.receipts[1].feeStroops, "17820");
  assert.deepEqual(r.receipts[1].error, { contract: archive.terms.guard, code: 4204 });
  assert.deepEqual(r.receipts[1].before, r.receipts[1].after);
  assert.deepEqual(r.receipts[2].after, { IN: "800", OUT: "400" });
  assert.deepEqual(r.receipts[3].after, { IN: "700", OUT: "601" });
  assert.equal(r.held.nonce, "7155816276854882593");
  assert.equal(r.fresh.nonce, "2051436347027785479");
  assert.equal(r.held.poolHash, r.update.H1);
  assert.equal(r.fresh.poolHash, r.update.H2);
  assert.equal(r.receipts[2].pool, r.direct);
  assert.equal(r.terms.pool, r.members[0]);
  assert.equal(r.pins.length, 4);
  assert(r.receipts.every((x) => x.explorer.endsWith(x.hash)));
  assert(!JSON.stringify(data).includes("envelope"));
  const load = (code: string) =>
    import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  const code = fleetModule();
  assert.equal(code, fleetModule());
  const bundle = await load(code);
  assert.deepEqual(await bundle.explainFleet({ id: "fleet" }), fleetResult());
  for (const args of [{}, { id: "unknown" }, { id: "fleet", url: "https://example.org" }])
    assert.equal((await bundle.explainFleet(args)).isError, true);
  const altered = await load(code.replace("7155816276854882593", "7155816276854882592"));
  assert.equal((await altered.explainFleet({ id: "fleet" })).isError, true);
});

test("missing files, missing receipts, reordered events or a different selected pool fail closed", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "codepin-mcp-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = pathToFileURL(join(dir, "fleet.json"));
  assert.equal(fleetResult(file).isError, true);
  for (const mutate of [
    (r: typeof archive) => Reflect.deleteProperty(r.stale, "receipt"),
    (r: typeof archive) => (r.unchanged.receipt.ledger = r.fresh.receipt.ledger),
    (r: typeof archive) => (r.terms.pool = r.members[1].id),
  ]) {
    const copy = structuredClone(archive);
    mutate(copy);
    writeFileSync(file, JSON.stringify(copy));
    assert.equal(fleetResult(file).isError, true);
  }
});

test("stateless Streamable HTTP serves the same archive and rejects extra arguments", async (t) => {
  const http = createServer(async (req, res) => {
    const server = reviewServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => void server.close());
    await server.connect(transport);
    await transport.handleRequest(req, res);
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const client = new Client({ name: "codepin-loopback", version: "1" });
  t.after(async () => {
    await client.close();
    http.close();
  });
  const addr = http.address();
  assert(addr && typeof addr === "object");
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://127.0.0.1:" + addr.port + "/api/mcp")),
  );
  const tools = (await client.listTools()).tools;
  assert.equal(tools.length, 3);
  assert(tools.every((t) => t.annotations?.readOnlyHint));
  const call = (args: Record<string, unknown>) =>
    client.callTool({ name: "explain_record", arguments: args });
  assert.deepEqual((await call({ id: "fleet" })).content, fleetResult().content);
  for (const args of [{}, { id: "unknown" }, { id: "fleet", url: "https://example.org" }])
    assert.equal((await call(args)).isError, true);
});

test("MCP client initializes, lists and calls all read-only tools over stdio", async () => {
  await transcript();
});
