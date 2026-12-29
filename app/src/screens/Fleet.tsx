import { useState } from "react";
import record from "../../../docs/review/fleet.json";
import { observeCodes } from "@codepin/executable";
import { net } from "../lib/chain";
import { EXPLORER, REPO_URL, EVIDENCE_URL } from "../lib/constants";
import { shortId } from "../lib/format";
import { Logo } from "../ui/Logo";
import { Address, Copy, Hash, Tx } from "../ui/parts";
import "./review.css";
import "./fleet.css";

const { terms, reference, tag, before, after, wasm, direct, baseline, update, stale, fresh, unchanged } =
  record;
const titles = ["Original code", "One update", "Held approval", "Fresh approval"];
const steps = [
  ["100 IN → 200 OUT", "The first swap settled. A separate approval for pool 1 still names H1."],
  [
    "Five quotes rise to 201",
    "One publication changed the shared tag. No pool moved. The held approval still requires H1.",
  ],
  [
    "Refused · #4204",
    "SwapGuard stopped before the router ran. The better quote meets the floor, but H2 was never approved.",
  ],
  [
    "100 IN → 201 OUT",
    "After the held entry expired, the script reviewed H2 and signed again. Same receiver, same limits.",
  ],
];
const sources = [baseline.receipt, update, stale.receipt, fresh.receipt];
const guide = REPO_URL + "/blob/main/docs/fleet.md";
const proof = REPO_URL + "/blob/main/docs/review/fleet.json";

function Current() {
  const [reading, setReading] = useState(false);
  const [text, setText] = useState("Read only. Replay works even after a Testnet reset.");
  async function check() {
    setReading(true);
    setText("Reading Testnet…");
    try {
      if ((await net.server.getNetwork()).passphrase !== net.passphrase) throw Error();
      const { ledger, codes } = await observeCodes(net.server, [
        ...after.pools.map((p) => p.id),
        terms.router,
        terms.guard,
        reference,
      ]);
      const expected = [
        ...after.pools,
        { hash: wasm.router },
        { hash: wasm.guard },
        { hash: wasm.publisher },
      ];
      const missing = codes.some((c) => !("hash" in c));
      const matches = codes.every(
        (c, i) =>
          "hash" in c &&
          c.hash === expected[i].hash &&
          (i < 5 ? c.kind === "shared" && c.owner === reference && c.tag === tag : c.kind === "direct"),
      );
      setText(
        `Ledger ${ledger} · ` +
          (missing
            ? "Unavailable or archived."
            : matches
              ? "All six pool identities, publisher, guard and router match the final record."
              : "Drift detected. Current code differs from the recording."),
      );
    } catch {
      setText("Current state unavailable. The recording remains available.");
    } finally {
      setReading(false);
    }
  }
  return (
    <section className="paper">
      <button className="btn ink" disabled={reading} onClick={check}>
        Check current state
      </button>
      <p role="status">{text}</p>
      <small>Checks executable identities only. No quote calls or submissions.</small>
    </section>
  );
}

export default function Fleet() {
  const [step, setStep] = useState(0);
  const observation = step ? after : before;
  const version = step ? "H2" : "H1";
  const receipt = sources[step];
  const swap = [baseline, null, stale, fresh][step];
  return (
    <main className="review fleet">
      <header>
        <Logo />
        <a href={EVIDENCE_URL + "fleet/"}>Static replay</a>
        <a href={guide}>Verify</a>
      </header>
      <p className="kicker">Recorded Testnet · Unaudited · No wallet</p>
      <h1>One update. Five unchanged addresses.</h1>
      <p>Which approval still works? Follow pool 1 through a shared code change.</p>
      <nav aria-label="Replay steps">
        {titles.map((title, i) => (
          <button key={title} aria-pressed={step === i} onClick={() => setStep(i)}>
            {i + 1} · {title}
          </button>
        ))}
      </nav>
      <div className="fleet-grid">
        <section className="fleet-map">
          <div className="fleet-line">
            <b>Publisher</b>
            <Address id={reference} />
          </div>
          <div className="fleet-line spine">
            <span>
              ↳ Tag “{tag}” → {version}
            </span>
            <Hash hash={step ? wasm.replacement : wasm.pool} />
          </div>
          {observation.pools.slice(0, 5).map((p, i) => (
            <div key={p.id} className={"fleet-line branch " + (i ? "" : "selected")}>
              <a href={`#/contracts/${p.id}`} title={p.id}>
                {i + 1} · {shortId(p.id)}
                {!i && " ✓"}
              </a>
              <span>
                {version} · {p.quote} OUT
              </span>
            </div>
          ))}
          <div className="fleet-line control">
            <div>
              <b>Direct control</b>
              <br />
              <a href={`#/contracts/${direct}`}>{shortId(direct)}</a>
            </div>
            <span>H1 · 200 OUT</span>
          </div>
          <small>
            Client reads · ledgers {observation.ledger}–{observation.through} · base units
          </small>
        </section>
        <section className="fleet-story" aria-live="polite">
          <div className="kicker">Replay {step + 1} / 4 · pool 1 only</div>
          <h2>{steps[step][0]}</h2>
          <p>{steps[step][1]}</p>
          <p>
            <b>Signed {step === 3 ? "H2" : "H1"}</b> · Spend at most 100 IN
            <br />
            Receive at least 200 OUT
          </p>
          <p>
            Router <Address id={terms.router} />
          </p>
          {swap && (
            <p>
              Wallet {swap.before.input} → {swap.after.input} IN
              <br />
              {swap.before.output} → {swap.after.output} OUT · Fee {swap.receipt.feeStroops} stroops
            </p>
          )}
          <Tx
            hash={receipt.hash}
            label={`${step === 1 ? "Publication" : "Receipt"} · ledger ${receipt.ledger} ↗`}
          />
          <button className="btn gold" onClick={() => setStep((step + 1) % 4)}>
            {step === 3 ? "Replay from start" : "Next · " + titles[step + 1]}
          </button>
        </section>
      </div>
      <section className="paper">
        <h2>One signed route</h2>
        <p>
          The four pins cover the router, pool 1 and two asset contracts. Pools 2–5 were observed only. The
          direct pool settled a separate <Tx hash={unchanged.receipt.hash} label="100 → 200 control swap" />.
        </p>
        <p>Consent was scripted with a disposable OZ account. A new signature cannot cancel a held entry.</p>
        <details>
          <summary>Full IDs, signed terms and receipts</summary>
          {Object.entries({
            Publisher: reference,
            ...Object.fromEntries(record.members.map((m, i) => ["Pool " + (i + 1), m.id])),
            Control: direct,
            Router: terms.router,
            "Owner and receiver": terms.owner,
            Guard: terms.guard,
            IN: terms.input,
            OUT: terms.output,
            H1: wasm.pool,
            H2: wasm.replacement,
          }).map(([name, id]) => (
            <p key={name}>
              <b>{name}</b>
              <br />
              <code>{id}</code>
              <Copy text={id} what={name} />
            </p>
          ))}
          {[baseline, stale, fresh, unchanged].map(({ receipt: r, approval: a, before: b, after: e }, i) => (
            <p key={r.hash}>
              <Tx hash={r.hash} label={["Baseline", "Held", "Fresh", "Control"][i] + " · " + r.ledger} /> ·
              Fee {r.feeStroops} stroops
              <br />
              Pool {b.poolInput} → {e.poolInput} IN · {b.poolOutput} → {e.poolOutput} OUT
              <br />
              Nonce {a.nonce} · expires {a.expiry}
            </p>
          ))}
          <a href={EXPLORER + "/tx/" + update.hash}>Tag publication</a>
        </details>
        <p>
          <a href={proof}>Archived XDR and observations</a> · <a href={guide}>Verification guide</a> ·{" "}
          <a href="#/review">Earlier V2 replay</a>
        </p>
      </section>
      <Current />
    </main>
  );
}
