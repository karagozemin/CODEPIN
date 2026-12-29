import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { cases, review, profile } from "./model.js";
import { compareSwap, decodeSwap } from "../src/swap.js";
import { replayEvidence } from "../scripts/review-evidence.js";

import fleet from "../../docs/review/fleet.json" with { type: "json" };
import { verifyFleet } from "../validation/fleet.js";
const server = new McpServer({ name: "codepin-review", version: "0.1.0" });
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const result = (x: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(x) }] });
server.registerTool(
  "explain_record",
  {
    description: "Inspect a local signed swap or recorded Testnet evidence, its source and outcome.",
    annotations,
    inputSchema: z.strictObject({ id: z.enum([...cases, "fleet", "invoice", "session", "stock"]) }),
  },
  ({ id }) => {
    if (id === "fleet") return result({ source: "Local Testnet archive", record: verifyFleet(fleet) });
    if (id === "invoice" || id === "session" || id === "stock")
      return result({
        source: "Archived Testnet XDR",
        record: replayEvidence()[id],
        action:
          id === "invoice"
            ? "Already settled. Do not resubmit."
            : id === "session"
              ? "Review the rule before granting a new key."
              : "Review any unconsumed approvals.",
      });
    return result(review(id));
  },
);
const snapshot = z
  .record(z.string().regex(/^C[A-Z2-7]{55}$/), z.string().regex(/^(sac|[0-9a-f]{64})$/))
  .refine((o) => Object.keys(o).length <= 8);
const amount = z.string().regex(/^(0|[1-9][0-9]{0,38})$/);
const balances = z.tuple([amount, amount]);
server.registerTool(
  "compare_swap",
  {
    description:
      "Compare supplied observations with a public local fixture approval. No live state or settlement check.",
    annotations,
    inputSchema: z.strictObject({
      id: z.enum(cases),
      ledger: z.number().int().min(1).max(0xffffffff),
      before: snapshot,
      after: snapshot.optional(),
      start: balances.optional(),
      end: balances.optional(),
    }),
  },
  ({ id, ...observation }) =>
    result({
      source: "User observations / local signed fixture",
      ...compareSwap(review(id).approval, observation),
    }),
);
server.registerTool(
  "inspect_approval",
  {
    description: "Decode a public local fixture XDR only, using the fixed local OZ account profile.",
    annotations,
    inputSchema: z.strictObject({
      entry: z
        .string()
        .max(16384)
        .regex(/^[a-zA-Z0-9+/]+=*$/),
    }),
  },
  ({ entry }) => result({ source: profile.network, approval: decodeSwap(entry, profile) }),
);
await server.connect(new StdioServerTransport(process.stdin, process.stdout, { maxBufferSize: 65536 }));
