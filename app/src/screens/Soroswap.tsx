import { useEffect, useState } from "react";
import { checkHorizon, horizon, readSoroswap } from "../../../sdk/review/soroswap-view";
import { EXPLORER, REPO_URL } from "../lib/constants";
import { shortHash } from "../lib/format";
import { Logo } from "../ui/Logo";
import "./review.css";
import "./soroswap.css";

const proof = readSoroswap();
const log = REPO_URL + "/blob/main/docs/test-log.md#soroswap-testnet-execution";
const units = (n: bigint) => n / 10000000n + "." + (n % 10000000n).toString().padStart(7, "0");
const messages = {
  idle: "Check all three saved transactions against Stellar Testnet.",
  checking: "Reading three transactions from Horizon…",
  matched: "All three envelopes, results, ledgers and timestamps match Horizon.",
  mismatch: "A Horizon record differs from this archive. Inspect the raw transactions before relying on it.",
  unavailable: "Horizon could not return every transaction. Only the saved records are shown.",
};

export default function Soroswap() {
  const [guardedMode, setGuarded] = useState(true);
  const [status, setStatus] = useState<keyof typeof messages>("idle");
  useEffect(() => {
    const previous = document.title;
    document.title = "Soroswap receipts · CODEPIN";
    return () => {
      document.title = previous;
    };
  }, []);
  if (!proof)
    return (
      <main className="review">
        <Logo />
        <p role="alert">
          The saved Soroswap receipts could not be verified. <a href={log}>Read the test log</a>
        </p>
      </main>
    );
  const { guarded, direct, stage, order } = proof;
  const swap = guardedMode ? guarded : direct;
  const minimum = BigInt(order.minCredit);
  return (
    <main className="review soro">
      <header>
        <Logo />
        <a href="#/review">All examples</a>
        <a className="btn ink" href={log} target="_blank" rel="noreferrer">
          Test log ↗
        </a>
      </header>
      <p className="kicker">Recorded Testnet · No wallet required</p>
      <h1>One XLM through Soroswap</h1>
      <p className="soro-intro">
        Compare two trades in the same XLM / USDC pool. Each used its own quote. CODEPIN checked six contract
        identities and the final balance changes on the second trade.
      </p>
      <div className="soro-switch" role="group" aria-label="Choose a swap receipt">
        <button aria-pressed={guardedMode} onClick={() => setGuarded(true)}>
          CODEPIN protected
        </button>
        <button aria-pressed={!guardedMode} onClick={() => setGuarded(false)}>
          Direct swap
        </button>
      </div>
      <section className="soro-slip" aria-live="polite" aria-label="Recorded swap">
        <div className="soro-main">
          <div className="soro-label">
            <span className="kicker">{guardedMode ? "V2 SwapGuard" : "Soroswap router"}</span>
            <span>Ledger {swap.ledger}</span>
          </div>
          <div className="soro-flow">
            <div>
              <small>Sent</small>
              <strong>
                1 <span>XLM</span>
              </strong>
            </div>
            <b aria-hidden="true">→</b>
            <div>
              <small>Received</small>
              <strong>
                {units(swap.received)} <span>USDC</span>
              </strong>
            </div>
          </div>
          <p className="soro-limit">
            {guardedMode ? (
              <>
                The owner signed a minimum of <b>{units(minimum)} USDC</b>. The trade cleared it by{" "}
                {units(swap.received - minimum)} USDC.
              </>
            ) : (
              <>
                The owner signed the router call directly. The router enforced its own output floor without
                CODEPIN’s additional checks.
              </>
            )}
          </p>
          <table>
            <caption>Wallet balances</caption>
            <thead>
              <tr>
                <th>Test asset</th>
                <th>Before</th>
                <th>After</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>XLM</th>
                <td>{units(swap.xlm.start)}</td>
                <td>{units(swap.xlm.end)}</td>
              </tr>
              <tr>
                <th>USDC</th>
                <td>{units(swap.usdc.start)}</td>
                <td>{units(swap.usdc.end)}</td>
              </tr>
            </tbody>
          </table>
          <details>
            <summary>Pool movements and contract addresses</summary>
            <p>
              The pool gained {units(swap.paid)} XLM and sent {units(swap.received)} USDC.
            </p>
            <dl>
              {Object.entries({
                Pool: order.pool,
                Router: order.router,
                Owner: order.owner,
                ...(guardedMode
                  ? { Guard: order.guard, Adapter: order.adapter, Factory: order.factory }
                  : {}),
                XLM: order.input,
                USDC: order.output,
              }).map(([role, id]) => (
                <div key={role}>
                  <dt>{role}</dt>
                  <dd>
                    <a href={EXPLORER + "/contract/" + id} target="_blank" rel="noreferrer">
                      {id}
                    </a>
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        </div>
        <div className="soro-stub">
          <p className="kicker">Signed receipt</p>
          <h2>Swap settled</h2>
          <p>Your browser verified the signatures and checked both sides of the swap.</p>
          <dl>
            <div>
              <dt>Swap fee</dt>
              <dd>{swap.fee.toLocaleString("en-US")} stroops</dd>
            </div>
            <div>
              <dt>Authorization</dt>
              <dd>{swap.bytes.toLocaleString("en-US")} bytes</dd>
            </div>
            {guardedMode && (
              <div>
                <dt>
                  <a href={EXPLORER + "/tx/" + stage.hash} target="_blank" rel="noreferrer">
                    Quote setup ↗
                  </a>
                </dt>
                <dd>{stage.fee.toLocaleString("en-US")} stroops</dd>
              </div>
            )}
          </dl>
          <a className="btn gold" href={EXPLORER + "/tx/" + swap.hash} target="_blank" rel="noreferrer">
            View on Stellar Expert ↗
          </a>
          <a className="mono" href={horizon(swap.hash)} target="_blank" rel="noreferrer">
            Horizon · {shortHash(swap.hash)} ↗
          </a>
        </div>
      </section>
      <section className="soro-check">
        <div>
          <h3>Verify the receipts</h3>
          <p role="status">{messages[status]}</p>
        </div>
        <button
          className="btn ink"
          disabled={status === "checking"}
          onClick={async () => {
            setStatus("checking");
            setStatus(await checkHorizon());
          }}
        >
          {status === "checking" ? "Checking…" : "Check Horizon"}
        </button>
      </section>
      <section className="soro-stop">
        <div className="kicker">Simulation only · #4206</div>
        <h3>What if the limit is one stroop lower?</h3>
        <p>
          With a signed spending limit of 0.9999999 XLM, SwapGuard refused the 1 XLM trade in simulation. No
          transaction was submitted for that attempt. The owner signed again with a 1 XLM limit for the
          protected swap.
        </p>
        <a href={log} target="_blank" rel="noreferrer">
          Inspect the recorded simulation ↗
        </a>
      </section>
      <footer>
        Test tokens only · Unaudited. The direct swap created the USDC balance entry, so the fees are not
        directly comparable. <a href="#/fleet">Replay five pools</a>
      </footer>
    </main>
  );
}
