/**
 * Local web playground: `npm run playground` (from sdk/), then open
 * http://127.0.0.1:5173. Each browser session gets its own isolated testnet
 * world (fresh friendbot keys, account, router, tokens). Keys live only in
 * this process's memory. Binds to 127.0.0.1 only.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Playground } from "./engine.js";
import { renderSite } from "./build-site.js";

const PORT = Number(process.env.PORT ?? 5173);
const page = () => readFileSync(new URL("./index.html", import.meta.url));
const STATIC: Record<string, [URL, string]> = {
  "/recorded.json": [new URL("./recorded.json", import.meta.url), "application/json; charset=utf-8"],
  "/recorded-view.js": [new URL("./recorded-view.js", import.meta.url), "text/javascript; charset=utf-8"],
  "/logo.png": [new URL("./logo.png", import.meta.url), "image/png"],
  "/style.css": [new URL("./style.css", import.meta.url), "text/css; charset=utf-8"],
  "/deployments.json": [new URL("../../deployments/testnet.json", import.meta.url), "application/json; charset=utf-8"],
};
const worlds = new Map<string, { pg: Playground; busy: boolean }>();

const actions: Record<string, (pg: Playground) => Promise<unknown>> = {
  setup: (pg) => pg.setup(),
  sign: (pg) => pg.signBoth(),
  upgradeR2: (pg) => pg.upgradeRouter("R2"),
  upgradeR1: (pg) => pg.upgradeRouter("R1"),
  submitStock: (pg) => pg.submit("stock"),
  submitGuarded: (pg) => pg.submit("guarded"),
  installSession: (pg) => pg.installSession(),
  check: (pg) => pg.check(),
  sessionSwap: (pg) => pg.sessionSwap(),
  sessionSteal: (pg) => pg.sessionSteal(),
};

function send(res: ServerResponse, code: number, body: unknown, type = "application/json") {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
  res.end(type === "application/json" ? JSON.stringify(body) : (body as Buffer));
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "GET" && url.pathname === "/") return send(res, 200, page(), "text/html; charset=utf-8");
  // Static files (the same ones the GitHub Pages recorded-run page uses). Creates nothing.
  // The static site, pre-rendered the same way as on GitHub Pages.
  if (req.method === "GET" && url.pathname === "/recorded.html") return send(res, 200, Buffer.from(renderSite().html), "text/html; charset=utf-8");
  const file = STATIC[url.pathname];
  if (req.method === "GET" && file) return send(res, 200, readFileSync(file[0]), file[1]);
  if (req.method === "POST" && url.pathname === "/api/world") {
    const id = randomUUID();
    worlds.set(id, { pg: new Playground(), busy: false });
    return send(res, 200, { id });
  }
  const m = url.pathname.match(/^\/api\/world\/([0-9a-f-]{36})\/(state|[a-zA-Z0-9]+)$/);
  const w = m && worlds.get(m[1]);
  if (!m || !w) return send(res, 404, { error: "not found" });
  if (m[2] === "state") return send(res, 200, await w.pg.state());
  const act = actions[m[2]];
  if (req.method !== "POST" || !act) return send(res, 404, { error: "unknown action" });
  if (w.busy) return send(res, 409, { error: "a step is still running" });
  w.busy = true;
  try {
    await act(w.pg);
  } catch (e) {
    w.pg.events.push({ at: new Date().toISOString(), step: m[2], ok: false, summary: `Step failed: ${(e as Error)?.message ?? e}` });
  } finally {
    w.busy = false;
  }
  return send(res, 200, await w.pg.state());
}

createServer((req, res) => {
  handle(req, res).catch((e) => send(res, 500, { error: String(e?.message ?? e) }));
}).listen(PORT, "127.0.0.1", () => console.log(`CODEPIN playground: http://127.0.0.1:${PORT}`));
