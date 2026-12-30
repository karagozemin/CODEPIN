import { useEffect, useRef, useState } from "react";
import {
  checkSubmission,
  poolVersions,
  readDemo,
  route,
  type Case,
  type Scenario,
} from "../../../sdk/review/demo";
import { EXPLORER, REPO_URL } from "../lib/constants";
import { Logo } from "../ui/Logo";
import "./demo.css";

const source = REPO_URL + "/blob/main/";
const stories: Record<Case, [string, string]> = {
  before: [
    "Better quote",
    "The price improved. The code changed. Your signature only authorized the previous version.",
  ],
  exact: [
    "Normal swap",
    "The pool ran the approved code. The wallet spent 100 IN and received exactly 200 OUT.",
  ],
  post: [
    "Mid-swap update",
    "The code matched at entry. The pool changed its code during the swap. The final check rolled back both the upgrade and the transfers.",
  ],
  over: [
    "Spend cap",
    "The wallet would have spent 100 IN. Even one unit above the signed cap of 99 is too much.",
  ],
  short: [
    "Minimum payout",
    "The wallet would have received 199 OUT. The signed minimum was 200, so the transfers rolled back.",
  ],
  fresh: [
    "New approval",
    "The owner reviewed H2 and signed again. This time the wallet spent 100 IN and received 201 OUT.",
  ],
};

function load() {
  try {
    return readDemo();
  } catch {
    return null;
  }
}
const scenarios = load();

function Evidence({ row }: { row: Scenario }) {
  const [check, setCheck] = useState<"idle" | "checking" | Awaited<ReturnType<typeof checkSubmission>>>(
    "idle",
  );
  const { receipt } = row;
  return (
    <>
      <div className="proof-links">
        <a href={EXPLORER + "/tx/" + receipt.hash} target="_blank" rel="noreferrer">
          View transaction ↗
        </a>
        <button
          disabled={check === "checking"}
          onClick={async () => {
            setCheck("checking");
            setCheck(await checkSubmission(row.id));
          }}
        >
          Check Horizon
        </button>
      </div>
      <div role="status">
        {check === "checking" && "Reading Stellar Testnet…"}
        {check === "matched" &&
          "Horizon matched the transaction, authorization tree, ledger, result and fee."}
        {check === "mismatch" && "Horizon disagrees with this archive."}
        {check === "unavailable" && "Horizon record unavailable. Live check incomplete."}
      </div>
      <details>
        <summary>Inspect evidence</summary>
        <p>Transaction</p>
        <code>{receipt.hash}</code>
        <p>Pool address</p>
        <code>{route.pool}</code>
        <p>H1 · Original pool Wasm</p>
        <code>{poolVersions.H1}</code>
        <p>H2 · Replacement Wasm</p>
        <code>{poolVersions.H2}</code>
        <p>SwapGuard</p>
        <code>{route.guard}</code>
        <p>
          Guard errors and their source come from{" "}
          <a href={source + "docs/review/attested.json"}>archived RPC diagnostics</a>. Horizon checks the
          submission. See the <a href={source + "sdk/validation/run.ts"}>test setup</a> for proposed amounts
          and <a href={source + "deployments/testnet-v2-attested.json"}>deployment</a> for code hashes.
        </p>
      </details>
    </>
  );
}

function Decision({ row }: { row: Scenario }) {
  const [vote, choose] = useState<"Approve" | "Reject" | null>(null);
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (vote) result.current?.focus();
  }, [vote]);
  const rows = [
    ["Maximum spend", row.cap + " IN", row.amount + " IN"],
    ["Minimum received", row.floor + " OUT", row.quote + " OUT"],
    ["Pool address", "Same", "Same"],
    ["Pool code", row.signed, row.observed],
  ];
  return (
    <section className="decision" aria-label={stories[row.id][0]}>
      <div className="terms">
        <table>
          <thead>
            <tr>
              <th scope="col">{stories[row.id][0]}</th>
              <th scope="col">Signed</th>
              <th scope="col">Observed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, signed, observed]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{signed}</td>
                <td>{signed === observed ? observed : <mark>{observed}</mark>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          H1 and H2 are code versions. Amounts show the offer in base units.
        </p>
      </div>
      <div className="choice">
        {!vote ? (
          <>
            <h2>Your call</h2>
            <p>Choose to reveal what SwapGuard did.</p>
            <div className="votes">
              {(["Approve", "Reject"] as const).map((v) => (
                <button className={v === "Approve" ? "btn gold" : "btn"} key={v} onClick={() => choose(v)}>
                  {v}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div role="status" ref={result} tabIndex={-1}>
              <small>You chose {vote} · Testnet result</small>
              <h2 className={row.code ? "blocked" : "settled"}>
                {row.code ? "BLOCKED · #" + row.code : "SUCCESS"}
              </h2>
              <p>{stories[row.id][1]}</p>
              <small>
                {row.code ? "No swap tokens moved. " : ""}Ledger {row.receipt.ledger} · Fee{" "}
                {row.receipt.feeStroops} stroops
              </small>
            </div>
            <Evidence row={row} />
            <button className="retry" onClick={() => choose(null)}>
              Try again
            </button>
          </>
        )}
      </div>
    </section>
  );
}

export default function Demo() {
  const [index, select] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = "Would you approve this swap? · CODEPIN";
  }, []);
  return (
    <main className="judge">
      <header>
        <Logo />
        <span>Stellar Testnet · Replay</span>
      </header>
      <h1 ref={title} tabIndex={-1}>Would you approve this swap?</h1>
      <p>Your choice stays here. No wallet or transaction.</p>
      {scenarios ? (
        <>
          <Decision key={index} row={scenarios[index]} />
          <h2>Six SwapGuard scenarios</h2>
          <nav aria-label="SwapGuard scenarios">
            {scenarios.map(({ id }, i) => (
              <button
                key={id}
                aria-pressed={i === index}
                onClick={() => {
                  select(i);
                  title.current?.focus({ preventScroll: true });
                  title.current?.scrollIntoView({ block: "start" });
                }}
              >
                {stories[id][0]}
              </button>
            ))}
          </nav>
        </>
      ) : (
        <p role="alert">The SwapGuard archive failed validation. Results are unavailable.</p>
      )}
      <h2>Separate experiments</h2>
      <div className="experiments">
        <a href="#/fleet">
          <b>Fleet ↗</b>Five pools share one update. Compare a blocked swap with an unchanged control.
        </a>
        <a href="#/soroswap">
          <b>Soroswap ↗</b>Trace 1 XLM → 0.3683391 USDC on Testnet. The #4206 refusal here was simulated only.
        </a>
        <a href={source + "docs/review/invoice-relay.md#invoice-202"}>
          <b>Invoice Relay ↗</b>External trial · Invoice 202. The treasury received 201 BILL and paid the vendor 200 separately.
        </a>
      </div>
      <details>
        <summary>Verify the demo yourself</summary>
        <p>
          In the <a href={REPO_URL}>CODEPIN repository</a>, run <code>make verify-demo</code> to check the
          saved evidence and invoice adapter after dependency setup. Add <code>LIVE=1</code> to read public
          Horizon records including Invoice 202. No signing or submission.
        </p>
        <p>
          <a href={source + "docs/test-log.md#matched-swap-benchmark"}>
            Compare direct, V1 and V2 execution costs
          </a>
        </p>
      </details>
      <footer>
        Testnet only · Unaudited · Checks selected contracts and net balances. Matching code can still be
        unsafe.
      </footer>
    </main>
  );
}
