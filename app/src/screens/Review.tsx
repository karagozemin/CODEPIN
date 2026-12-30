import { useEffect, useState, type ReactNode } from "react";
import { cases, records, review, type Scenario } from "../../../sdk/review/model";
import { EXPLORER, EVIDENCE_URL, REPO_URL } from "../lib/constants";
import { Logo } from "../ui/Logo";
import trial from "../../../docs/review/v2.json";
import evidenceUrl from "../../../docs/review/v2.json?url";
import "./review.css";

const short = (v: string) => (v.length > 19 ? v.slice(0, 7) + "…" + v.slice(-5) : v);
const labels = {
  before: "Pool upgrade",
  short: "Low payout",
  exact: "Exact match",
  post: "Mid-call change",
  over: "Overspend",
  fresh: "Fresh approval",
};
const stories = ["before", "short", "exact"] as const;
const scenes = [...cases, "invoice", "session", "stock"];
function Matrix({ headers, rows }: { headers: string[]; rows: (string | boolean)[][] }) {
  return (
    <table className="matrix">
      <thead>
        <tr>
          {headers.map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, a, b, changed]) => (
          <tr key={String(name)} className={changed ? "delta" : ""}>
            <th scope="row">
              {name}
              {changed && <span className="sr"> changed</span>}
            </th>
            {[a, b].map((v, i) => (
              <td key={i} title={String(v)}>
                {short(String(v))}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Confirm({ children, label }: { children: ReactNode; label: string }) {
  const [checked, set] = useState(false);
  const [shown, reveal] = useState(false);
  return (
    <div className="confirm">
      <label>
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => {
            set(e.target.checked);
            reveal(false);
          }}
        />{" "}
        I reviewed the new version and the payment terms.
      </label>
      <button type="button" className="btn gold" disabled={!checked || shown} onClick={() => reveal(true)}>
        {label}
      </button>
      <p className="muted">Replay only. Nothing is signed or sent.</p>
      <div role="status">{shown && children}</div>
    </div>
  );
}
const proof = (t: { hash: string; ledger: number }, label: string) => (
  <a href={EXPLORER + "/tx/" + t.hash} target="_blank" rel="noreferrer">
    {label} · {t.ledger}
  </a>
);
function renderSwap(id: Scenario) {
  const r = review(id),
    a = r.approval,
    o = r.observation;
  const signed = (key: string) => a.pins.find((p) => p.address === key)!.code;
  const replacement = review("fresh");
  const changed = id === "before";
  const explanation = {
    before: "The router stayed the same. Its pool changed. The guard refused the swap despite a better quote.",
    short: "Same code. The pool offered 199, one unit below your floor. The guard rolled back the transfers.",
    exact: "The router and pool matched before and after the swap. The owner spent 100 and the recipient received 200.",
    over: "The signed call requested 101 against a cap of 100. The guard rolled back both transfers.",
    post: "The pool updated itself during payout. The final code check reversed the upgrade and both transfers.",
    fresh: "A new signature covered the replacement pool. The recipient received 201.",
  }[id];
  return (
    <>
      <nav className="stories" aria-label="Swap scenarios">
        {stories.map((s, i) => (
          <a key={s} aria-current={id === s ? "page" : undefined} href={"#/review/" + s}>
            <span>0{i + 1}</span>
            {labels[s]}
          </a>
        ))}
      </nav>
      <div key={id} className="sheet">
        <div className="terms">
          <div className="kicker">Local host · V2 swap · 4 selected pins</div>
          <h2>{r.title}</h2>
          <p>{explanation}</p>
          <Matrix
            headers={["Condition", "Approved", "Before call"]}
            rows={[
              ["Router Wasm", signed(a.router), o.before[a.router]],
              ["Pool Wasm", signed(a.pool), o.before[a.pool], changed],
              ["Input cap", "≤ " + a.maxDebit, a.amount + " requested", id === "over"],
              ["Output floor", "≥ " + a.minCredit, r.currentQuote + " quoted", id === "short"],
            ]}
          />
          <p className="note">Base units · The pool quote is advisory. The guard checks net balances.</p>
          <details>
            <summary>Addresses, arguments and snapshots</summary>
            <dl>
              {Object.entries({
                Guard: a.guard,
                Owner: a.owner,
                Receiver: a.receiver,
                Router: a.router,
                Pool: a.pool,
                "Input SAC": a.input,
                "Output SAC": a.output,
                "Signed call":
                  "swap_v2 → swap(owner, receiver, pool, input, output, " +
                  a.amount +
                  ") → transfer(owner, pool, " +
                  a.amount +
                  ")",
                Network: a.network,
                "Valid through ledger": a.expiry,
                "Credential nonce": a.nonce,
                "Quote at review (unsigned)": r.quote,
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {a.pins.map(({ address, code }) => (
              <dl key={address}>
                <dt>{address}</dt>
                <dd>Signed · {code}</dd>
                <dd>Before · {o.before[address]}</dd>
                <dd>After · {o.after?.[address] ?? "No committed call"}</dd>
              </dl>
            ))}
            <p>
              Two asset contracts use built-in code. This fixture selects its route explicitly. Other branches and
              mutable settings remain outside these pins.
            </p>
          </details>
        </div>
        <aside>
          <div className="kicker">{r.code ? "Refused · #" + r.code : "Settled locally"}</div>
          <div className={"route-mark " + (changed ? "split" : "")} aria-hidden="true">
            <b>R</b>
            <i />
            <b>P</b>
          </div>
          <h3>{changed ? "Stopped before swap" : r.code ? "Rolled back" : "Balances updated"}</h3>
          <dl className="net-balances">
            {["Owner · IN", "Recipient · OUT"].map((k, i) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>
                  {r.start[i]} → {r.end[i]}
                </dd>
              </div>
            ))}
          </dl>
          <p>{r.action}</p>
          {changed && (
            <button className="btn gold" onClick={() => document.getElementById("replacement")?.scrollIntoView()}>
              Review replacement ↓
            </button>
          )}
          <div className="more-cases">
            More local cases
            <br />
            <a href="#/review/post">Mid-call upgrade</a> · <a href="#/review/over">Debit over cap</a>
          </div>
        </aside>
      </div>
      {changed && (
        <section id="replacement" className="paper">
          <h2>Review a fresh approval</h2>
          <p>
            The replacement pool quotes 201. Keep your maximum debit and minimum credit. Verify its code before
            signing.
          </p>
          <Matrix
            headers={["Swap", "Previous", "Replacement"]}
            rows={[
              ["Pool Wasm", signed(a.pool), replacement.observation.before[a.pool], true],
              ["Nonce", a.nonce, replacement.approval.nonce, true],
              ["Maximum", a.maxDebit, replacement.approval.maxDebit],
              ["Minimum", a.minCredit, replacement.approval.minCredit],
              ["Recipient", a.receiver, replacement.approval.receiver],
            ]}
          />
          <Confirm label="Replay fresh approval">
            <strong>
              Local host · A new signature settled the swap. {replacement.comparison.credit} OUT received.
            </strong>
          </Confirm>
        </section>
      )}
    </>
  );
}

function Archive({ id }: { id: string }) {
  const { invoice, stock, session } = records;
  const a = invoice.previous,
    b = invoice.replacement;
  return (
    <section className="paper">
      <div className="kicker">Recorded Testnet · V1</div>
      {id === "invoice" ? (
        <>
          <h2>Invoice 102 · Back to finance</h2>
          <p>
            The guard refused the held approval with #{invoice.mismatch.code}. The relay used a fresh approval for the same vendor.
          </p>
          <Matrix
            headers={["Terms", "Held", "Fresh"]}
            rows={Object.entries({
              Wasm: "wasm",
              Target: "target",
              Function: "fn",
              Vendor: "receiver",
              Token: "token",
              "BILL units": "amount",
              Expiry: "expiry",
            } as const).map(([k, v]) => [k, String(a[v]), String(b[v]), a[v] !== b[v]])}
          />
          <p>
            {proof(a, "Held approval refused")}. For uncertain outcomes, check the transaction hash and invoice
            receipt before retrying.
          </p>
          <Confirm label="Replay the recorded decision">
            {proof(b, "Fresh signature settled 102 once")}. No payment is due.
          </Confirm>
          <p className="note">
            Solicited AI-assisted test by an acquaintance.{" "}
            <a href="https://github.com/erdem-kocan/stellar-invoice-relay/blob/80aa5e33f0d42c164d0e369b6ab21ee31520560d/docs/review.md">
              Read the integration report
            </a>
            .
          </p>
          <p className="note">
            <a href={REPO_URL + "/blob/main/docs/review/invoice-relay.md#invoice-201"}>Invoice 201</a>
            {" "}and <a href={REPO_URL + "/blob/main/docs/review/invoice-relay.md#invoice-202"}>Invoice 202</a>
            {" "}were separate, requested AI-operated Testnet trials. Simulation caught each pool change before submission.
            After fresh approval, V2 funded the treasury. V1 paid the vendor separately.
          </p>
        </>
      ) : id === "session" ? (
        <>
          <h2>Session Pin · One standing rule</h2>
          <p>
            A passkey owner configured the OZ account. A session key signed execute. The rule checks router code
            and function during authorization. It does not apply the V2 pool or balance checks.
          </p>
          {session.transactions.map((t, i) => (
            <p key={t.hash}>
              {proof(
                t,
                ["Session swap succeeded", "Router upgraded", "Refused by Session Pin #" + session.refusal.code][
                  i
                ],
              )}
            </p>
          ))}
          <p>Router · {session.router}</p>
          <p>Replacement · {session.replacement}</p>
        </>
      ) : (
        <>
          <h2>Two transactions, one signed entry</h2>
          <p>
            The first transaction failed on its footprint. A separate transaction carried the same still-unused
            authorization and succeeded on replacement code.
          </p>
          {stock.transactions.map((t) => (
            <p key={t.hash}>
              {proof(t, t.success ? "New envelope succeeded" : "Original failed")} · {t.bytes} authorization entry bytes
              <br />
              <span className="mono">SHA-256 · {t.sha256}</span>
            </p>
          ))}
          <p>
            Run <code>make review-json</code> to compare the two decoded entries byte by byte.
          </p>
        </>
      )}
    </section>
  );
}

function TestnetReceipts() {
  const { exact, before, fresh, post, over, short: low } = trial.receipts;
  const link = (hash: string, label: string) => (
    <a href={EXPLORER + "/tx/" + hash} target="_blank" rel="noreferrer">{label}</a>
  );
  return (
    <section className="paper ledger-story" aria-label="Recorded Testnet transactions">
      <div className="kicker">Stellar Testnet · Recorded V2 trial · Read only</div>
      <h2>Same router. Different pool code.</h2>
      <p>The new pool offered more. Would the old approval still work?</p>
      <ol>
        <li>{link(exact.hash, "Original approval")}<strong>100 IN → 200 OUT</strong>Ledger {exact.ledger}</li>
        <li>{link(before.hash, "Old approval")}<strong>Refused · #{before.guardError}</strong>Ledger {before.ledger}</li>
        <li>{link(fresh.hash, "Fresh approval")}<strong>100 IN → 201 OUT</strong>Ledger {fresh.ledger}</li>
      </ol>
      <p>
        The {link(trial.setup.upgrade, "pool upgrade")} changed one signed version. The old approval moved
        no tokens. The replacement used a new nonce and the new pool hash. Amounts are base units.
        The relayer paid XLM fees on all three attempts. A new signature does not revoke the old one.
      </p>
      <details>
        <summary>Compare signed versions and guard diagnostics</summary>
        <dl>
          <dt>Router · same address and Wasm throughout</dt><dd>{trial.router}<br />{trial.routerHash}</dd>
          <dt>Pool · same address</dt><dd>{trial.pool}</dd>
          <dt>Original and refused approvals</dt><dd>{trial.originalHash}</dd>
          <dt>Fresh approval</dt><dd>{trial.replacementHash}</dd>
        </dl>
        <p>
          First guard errors from archived RPC diagnostic events · {link(before.hash, "#4204 before dispatch")}
          {" · "}{link(post.hash, "#4205 after dispatch")} · {link(over.hash, "#4206 debit above cap")}
          {" · "}{link(low.hash, "#4207 credit below floor")}. Horizon reports the outcome and fee.
        </p>
        <p>Controlled fixtures with selected dependencies only. The experiment used a local build.</p>
      </details>
      <p className="note">
        <a href={evidenceUrl}>Receipt JSON</a> ·{" "}
        <a href={REPO_URL + "/blob/main/docs/test-log.md#v2-disposable-testnet-receipts"}>Diagnostic archive</a>
        {" · "}No wallet, login or transaction required for replay.
      </p>
    </section>
  );
}

export default function Review({ id }: { id: string }) {
  useEffect(() => {
    document.title = "What changed since I signed? · CODEPIN";
  }, []);
  let view: ReactNode;
  try {
    if (!scenes.includes(id)) throw new Error();
    view = cases.some((c) => c === id) ? renderSwap(id as Scenario) : <Archive key={id} id={id} />;
  } catch {
    view = (
      <section role="alert" className="paper">
        No verified replay for this selection. <a href="#/review/before">Return to the pool case</a> or run{" "}
        <code>make review-json</code>.
      </section>
    );
  }
  return (
    <main className="review">
      <header>
        <Logo />
        <a href={EVIDENCE_URL + "#walkthrough"}>Treasury replay</a>
        <a className="btn ink" href="#/live">
          Try V2 on Testnet
        </a>
      </header>
      <h1>What changed since I signed?</h1>
      {id === "before" && <TestnetReceipts />}
      <nav className="archives" aria-label="Review examples">
        <a href="#/soroswap">Soroswap</a>
        {[
          ["before", "Local swap"],
          ["invoice", "Invoice 102"],
          ["session", "Session Pin"],
          ["stock", "Retry"],
        ].map(([key, name]) => (
          <a
            key={key}
            href={"#/review/" + key}
            aria-current={(key === "before" ? cases.some((c) => c === id) : id === key) ? "page" : undefined}
          >
            {name}
          </a>
        ))}
      </nav>
      {view}
      <footer>
        No wallet required · <a href={REPO_URL + "/tree/main"}>Source on main</a> · <a href="https://youtu.be/2Q-qiPggq9M">Full demo (2:55)</a> · <a href="https://codepin-mcp.niftyhome64.chatgpt.site/">Read-only MCP tools</a>
      </footer>
    </main>
  );
}
