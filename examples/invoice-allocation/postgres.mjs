// Optional, disposable PostgreSQL cluster. No existing service or TCP listener.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { archive, order, verifyFunding } from "../../sdk/review/allocation.ts";
import { fields, schema, register, claim, credited } from "./journal.mjs";

const socket = mkdtempSync("/tmp/cp-pg-");
const data = socket + "/db";
const env = {
  PATH: process.env.PATH,
  LC_ALL: "C",
  PGHOST: socket,
  PGUSER: "review",
  PGDATABASE: "postgres",
  PGPORT: "5432",
};
const run = (cmd, args, input) =>
  execFileSync(cmd, args, { input, env, encoding: "utf8", timeout: 30000 }).trim();
const flags = ["-X", "-qAt", "-v", "ON_ERROR_STOP=1"];
const query = (sql) => run("psql", flags, sql);
const ctl = (action) => run("pg_ctl", ["-D", data, "-w", "-t", "15", "-l", socket + "/log", action]);
const statement = (sql, o = order) => {
  const values = fields(o)
    .map((v) => "'" + v.replaceAll("'", "''") + "'")
    .join(",");
  return "PREPARE action(text,text,text,text) AS " + sql + "; EXECUTE action(" + values + ");";
};
function client(name) {
  const child = spawn("psql", flags, { env: { ...env, PGAPPNAME: name } });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.pipe(process.stderr);
  const exit = once(child, "exit");
  return { child, exit, read: () => output.trim() };
}
async function until(predicate) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await delay(50);
  }
  throw Error("PostgreSQL synchronization timeout");
}
let running = false;
try {
  run("initdb", ["-D", data, "-U", "review", "-A", "trust", "--no-locale", "--encoding=UTF8"]);
  run("pg_ctl", [
    "-D",
    data,
    "-w",
    "-l",
    socket + "/log",
    "-o",
    "-c listen_addresses='' -k " + socket,
    "start",
  ]);
  running = true;
  query(schema + statement(register));
  verifyFunding(order, archive("fund"));
  assert.equal(query(statement(claim, { ...order, invoice: 203 })), "");
  assert.equal(query(statement(claim, { ...order, funding: "a".repeat(64) })), "");
  const first = client("writer");
  const second = client("retry");
  try {
    first.child.stdin.write("BEGIN; " + statement(claim) + "\n");
    await until(() => first.read() === order.funding);
    second.child.stdin.end("SET statement_timeout='15s'; " + statement(claim) + "\n");
    // Observe a real lock wait, without assuming a particular scheduling order.
    await until(
      () =>
        query(
          "SELECT count(*) FROM pg_stat_activity w, pg_stat_activity r WHERE w.application_name='writer' AND r.application_name='retry' AND w.pid = ANY(pg_blocking_pids(r.pid));",
        ) === "1",
    );
    first.child.kill("SIGKILL");
    assert.equal((await first.exit)[1], "SIGKILL");
    assert.equal((await second.exit)[0], 0);
    assert.equal(second.read(), order.funding);
  } finally {
    for (const { child } of [first, second]) if (child.exitCode === null && !child.signalCode) child.kill();
  }
  assert.equal(query(statement(credited)), order.funding);
  ctl("restart");
  assert.equal(query(statement(claim)), "");
  assert.equal(query(statement(credited)), order.funding);
  assert.equal(query("SELECT count(*) FROM credits;"), "1");
  console.log(
    run("pg_ctl", ["--version"]),
    "lock observed, disconnected writer rolled back, retry committed once, one credit after restart",
  );
} finally {
  if (running) ctl("stop");
  rmSync(socket, { recursive: true, force: true });
}
