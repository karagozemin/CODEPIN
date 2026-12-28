import { test } from "node:test";
import { transcript } from "../review/client.js";
test("MCP client initializes, lists and calls all read-only tools over stdio", async () => {
  await transcript();
});
