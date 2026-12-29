import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { reviewServer } from "./server.js";

await reviewServer().connect(
  new StdioServerTransport(process.stdin, process.stdout, { maxBufferSize: 65536 }),
);
