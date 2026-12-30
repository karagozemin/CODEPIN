// Run with Node 24 and the SDK's tsx loader. No wallet, network or payment API.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archive, order, verifyPayment } from "../../sdk/review/allocation.ts";
import { prepare, allocate, fields, register, claim } from "./journal.mjs";

function open(path) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
  return db;
}

async function race(path, requests) {
  const workers = requests.map(() => fork(new URL(import.meta.url), ["worker", path]));
  const exits = workers.map((w) => once(w, "exit"));
  const timer = setTimeout(() => workers.forEach((w) => w.kill()), 20000);
  const listen = (w, i) =>
    Promise.race([
      once(w, "message").then(([message]) => message),
      exits[i].then(() => {
        throw Error("Worker exited before reply");
      }),
    ]);
  try {
    assert.deepEqual(await Promise.all(workers.map(listen)), ["ready", "ready"]);
    const responses = workers.map(listen);
    workers.forEach((w, i) => w.send(requests[i]));
    const results = await Promise.all(responses);
    for (const [code] of await Promise.all(exits)) assert.equal(code, 0);
    return results;
  } finally {
    clearTimeout(timer);
    for (const w of workers) if (w.exitCode === null) w.kill();
  }
}

if (process.argv[2] === "worker") {
  const db = open(process.argv[3]);
  process.once("message", (request) => {
    const result = allocate(db, request, archive("fund"));
    db.close();
    process.send(result, () => process.disconnect());
  });
  process.send("ready");
} else {
  const dir = mkdtempSync(join(tmpdir(), "codepin-invoice-"));
  const wrong = { ...order, invoice: 203 };
  const other = { ...order, funding: "a".repeat(64) };
  try {
    for (const name of ["conflict", "duplicate"]) {
      const path = join(dir, name + ".sqlite");
      let db = open(path);
      prepare(db);
      // The application commits its mapping before any receipt is consumed.
      assert.equal(allocate(db, order, null), "lookup-receipt");
      assert.equal(allocate(db, order, { status: "UNKNOWN" }), "lookup-receipt");
      for (const bad of [wrong, other]) {
        const args = Object.fromEntries(fields(bad).map((v, i) => ["$" + (i + 1), v]));
        assert.throws(() => db.prepare(register).run(args), /UNIQUE/);
        assert.equal(db.prepare(claim).get(args), undefined);
      }
      for (const field of Object.keys(order)) {
        assert.equal(allocate(db, { ...order, [field]: "changed" }, archive("fund")), "hold");
      }
      assert.equal(allocate(db, order, archive("pay")), "hold");
      assert.equal(db.prepare("SELECT count(*) AS n FROM credits").get().n, 0);
      db.close();
      const results = await race(path, [name === "conflict" ? wrong : order, order]);
      if (name === "conflict") assert.deepEqual(results, ["hold", "allocated"]);
      else assert.deepEqual(results.sort(), ["allocated", "already-allocated"]);
      db = open(path);
      assert.equal(allocate(db, order, archive("fund")), "already-allocated");
      assert.equal(allocate(db, wrong, archive("fund")), "hold");
      assert.deepEqual(
        db
          .prepare("SELECT * FROM credits")
          .all()
          .map((r) => Object.values(r)),
        [fields(order)],
      );
      db.close();
      console.log(name, results, "one credit after reopening");
    }
    console.log("Separate archived payment", verifyPayment(order, archive("pay")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
