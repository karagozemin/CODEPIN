import { Treasury } from "./Treasury";
import { useState } from "react";
import record from "../../../docs/review/fleet.json";
import { fleetView, movement } from "../../../sdk/review/fleet-view";
import { go } from "../ui/route";
import { observeCodes } from "@codepin/executable";
import { net } from "../lib/chain";
import { REPO_URL, EVIDENCE_URL } from "../lib/constants";
import { shortId } from "../lib/format";
import { Logo } from "../ui/Logo";
import { Address, Copy, Hash, Tx } from "../ui/parts";
import "./review.css";
import "./fleet.css";

const { terms, reference, tag, before, after, wasm, direct, baseline, update, stale, fresh, unchanged } =
  record;
const titles = ["Original code", "One update", "Held approval", "Fresh approval"];
const paths = ["/fleet", "/fleet/update", "/fleet/held", "/fleet/fresh"];
const view = fleetView(record);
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

export default function Fleet({ scene }: { scene?: string }) {
  if (!view)
    return (
      <main className="review">
        <p role="alert">
          Fleet receipts are missing or inconsistent. <a href={proof}>Inspect the archive</a>
        </p>
      </main>
    );
  if (scene === "treasury") return <Treasury />;
  const step = Math.max(0, paths.indexOf("/fleet/" + scene));
  const setStep = (i: number) => go(paths[i]);
  const observation = step ? after : before;
  const version = step ? "H2" : "H1";
  const receipt = [baseline.receipt, update, stale.receipt, fresh.receipt][step];
  const headings = [
    view.original,
    `Five quotes rise to ${stale.before.quote}`,
    view.refusal,
    view.settlement,
  ];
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
      <p>Which approval still works? Follow pool 1.</p>
      <nav aria-label="Replay steps">
        {titles.map((title, i) => (
          <button key={title} aria-pressed={step === i} onClick={() => setStep(i)}>
            {i + 1} · {title}
          </button>
        ))}
        <a href="#/fleet/treasury">Optional · Treasury →</a>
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
            <span>H1 · {unchanged.before.quote} OUT</span>
          </div>
          <div className="fleet-line">
            Router <Address id={terms.router} />
          </div>
          <small>
            Client reads · ledgers {observation.ledger}–{observation.through} · base units
          </small>
        </section>
        <section className="fleet-story" aria-live="polite">
          <div className="kicker">
            Replay {step + 1} / 4 · {step === 3 ? "Wallet balances" : "Pool 1 only"}
          </div>
          <h2>{headings[step]}</h2>
          {step < 2 && (
            <>
              <p>
                {step === 0
                  ? "The first swap settled. A separate approval for pool 1 still names H1."
                  : "One publication changed the shared tag. The held approval still requires H1."}
              </p>
              <p>
                <b>Signed H1</b> · Spend at most {terms.maxDebit} IN
                <br />
                Receive at least {terms.minCredit} OUT
              </p>
            </>
          )}
          {step === 2 && (
            <>
              <div className="comparison">
                <div>{view.comparison}</div>
                <strong>Pool 1 · Signed H1 → Observed H2</strong>
              </div>
              <p>{view.reason}</p>
              <p>No swap tokens moved. The network fee was paid.</p>
            </>
          )}
          {step === 3 && (
            <>
              <p>{view.renewal}</p>
              <p className="wallet-move">{view.limits}</p>
              <div className="comparison">
                <Tx hash={unchanged.receipt.hash} label={`Control · ledger ${unchanged.receipt.ledger} ↗`} />
                <div>Direct H1 pool · Separate approval</div>
                <strong>{movement(unchanged)}</strong>
              </div>
            </>
          )}
          {swap && (
            <p className="wallet-move">
              {step === 3 ? "Fresh swap" : "Wallet"} · Fee {swap.receipt.feeStroops} stroops
              <br />
              <strong>{movement(swap)}</strong>
            </p>
          )}
          <Tx
            hash={receipt.hash}
            label={`${step === 1 ? "Publication" : "Receipt"} · ledger ${receipt.ledger} ↗`}
          />
          {step === 3 && <a className="btn gold" href="#/fleet/treasury">Review the queue →</a>}
          <button className={step === 3 ? "btn" : "btn gold"} onClick={() => setStep((step + 1) % 4)}>
            {step === 3 ? "Replay from start" : "Next · " + titles[step + 1]}
          </button>
        </section>
      </div>
      <section className="paper">
        <h2>One signed route</h2>
        <p>The four pins cover the router, pool 1 and two asset contracts. Pools 2–5 were observed only.</p>
        <p>
          A script signed for a disposable OZ account. A new signature does not revoke an earlier approval.
        </p>
        {step === 3 && (
          <p>
            <a href="#/live">Try a separate V2 swap with a passkey</a>
            <br />
            This single-pool Testnet trial requires setup. It can send public transactions only after you
            start it.
          </p>
        )}
        <p>
          <a href="#/review/short">Same code, payout below the minimum? See the local rollback.</a>
        </p>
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
          <b>Receipts in ledger order</b>
          {view.rows.map(({ receipt: r, approval: a, before: b, after: e }, i) => (
            <p key={r.hash}>
              <Tx hash={r.hash} label={["Baseline", "Held", "Control", "Fresh"][i] + " · " + r.ledger} /> ·
              Fee {r.feeStroops} stroops
              <br />
              Pool {b.poolInput} → {e.poolInput} IN · {b.poolOutput} → {e.poolOutput} OUT
              <br />
              Nonce {a.nonce} · expires {a.expiry}
              {i === 0 && (
                <>
                  <br />
                  <Tx hash={update.hash} label={`Tag publication · ${update.ledger}`} />
                </>
              )}
            </p>
          ))}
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
