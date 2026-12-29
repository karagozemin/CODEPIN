import { useEffect, useRef, useState } from "react";
import { Keypair, type Transaction } from "@stellar/stellar-sdk";
import { friendbot, invokeOp } from "@codepin/net";
import { relayDecision } from "@codepin/decision";
import { reviewPoolReplacement } from "@codepin/swap";
import { bytes, control, createRoute, inspect, snapshot } from "../../../sdk/validation/route";
import d from "../../../deployments/testnet-v2-attested.json";
import { codeOf, net, ops } from "../lib/chain";
import { EXPLORER, GUARD } from "../lib/config";
import { getState } from "../lib/store";
import {
  fundPayer,
  createPasskey,
  deployAccount,
  signInvocation,
} from "../lib/wallet";
import { Logo } from "../ui/Logo";
import "./review.css";

type Review = Awaited<ReturnType<typeof inspect>>;
type Balances = Awaited<ReturnType<typeof snapshot>>;
type Trial = {
  terms: Awaited<ReturnType<typeof createRoute>>;
  initial: Review;
  balances: Balances;
  relayer: Keypair;
};
const short = (s: string) => s.slice(0, 6) + "…" + s.slice(-4);
const buttons = [
  "Set up Testnet wallet",
  "Approve with passkey",
  "Change pool code",
  "Submit held swap",
  "Approve replacement & send",
];
const headings = [
  "Start with a passkey",
  "Review your swap",
  "Approval held",
  "Pool code changed",
  "Swap refused · #4204",
  "Swap complete",
];
export default function LiveSwap() {
  const [trial, setTrial] = useState<Trial>();
  const [next, setNext] = useState<Review>();
  const [observed, setObserved] = useState<Balances>();
  const [step, advance] = useState(0);
  const [busy, status] = useState("");
  const [error, fail] = useState("");
  const [confirmed, consent] = useState(false);
  const [links, link] = useState<{ name: string; hash: string }[]>([]);
  const held = useRef<Transaction | undefined>(undefined);
  const locked = useRef(false);
  const [uncertain, stop] = useState(false);
  useEffect(() => {
    document.title = "Live swap · CODEPIN";
  }, []);
  const t = trial?.terms;
  const current = observed ?? trial?.balances;
  const supported = window.isSecureContext && !!window.PublicKeyCredential;
  async function sign(review: Review, trial: Trial) {
    if (getState().account?.id !== trial.terms.owner) throw Error("Wallet changed. Start a new trial.");
    const { call } = review;
    const { entry } = await signInvocation(call.invocation, call.contexts);
    if (entry.rootInvocation.toXDR("base64") !== call.invocation.toXDR("base64"))
      throw Error("Wallet returned a different call.");
    status("Checking the signed swap…");
    return (await net.prepare(trial.relayer, invokeOp(call.contract, call.fn, call.args, [entry]))).tx;
  }
  async function submit(tx: Transaction, fresh: boolean, trial: Trial) {
    const hash = Buffer.from(tx.hash()).toString("hex");
    link((l) => [...l, { name: fresh ? "Replacement" : "Held swap", hash }]);
    stop(true);
    status("Waiting for the ledger…");
    const sent = await net.send(tx);
    if (sent.hash !== hash || !sent.ledger) throw Error("Settlement unknown.");
    const after = await snapshot(ops(), trial.terms);
    setObserved(after);
    const diff =
      sent.status === "FAILED"
        ? relayDecision("failed", sent.diagnostics, GUARD.id, undefined, d.guard)
        : undefined;
    const start = trial.balances;
    if (fresh) {
      if (
        sent.status !== "SUCCESS" ||
        BigInt(start.input) - BigInt(after.input) !== BigInt(trial.terms.amount) ||
        BigInt(after.output) - BigInt(start.output) < BigInt(trial.terms.minCredit)
      )
        throw Error("Unexpected replacement outcome.");
    } else if (
      sent.status !== "FAILED" ||
      diff?.code !== 4204 ||
      diff.emitter !== d.guard ||
      after.input !== start.input ||
      after.output !== start.output
    )
      throw Error("Unexpected held swap outcome.");
    stop(false);
  }
  async function act() {
    if (locked.current || uncertain) return;
    locked.current = true;
    fail("");
    status("Preparing…");
    try {
      if (!trial) {
        if ((await net.server.getNetwork()).passphrase !== net.passphrase) throw Error("Unexpected Testnet RPC");
        status("Funding disposable Testnet keys…");
        await fundPayer();
        if (!getState().account) {
          if (!getState().pendingCredential) {
            status("Create your passkey…");
            await createPasskey();
          }
          status("Deploying the smart account…");
          await deployAccount();
        }
        const relayer = Keypair.random();
        await friendbot(relayer.publicKey());
        status("Creating a router, pool and two test assets. This can take a few minutes…");
        const o = ops(),
          terms = await createRoute(o, d, getState().account!.id);
        const initial = await inspect(o, d, terms);
        const balances = await snapshot(o, terms);
        setTrial({ terms, initial, balances, relayer });
      } else if (step === 1) {
        held.current = await sign(trial.initial, trial);
      } else if (step === 2) {
        const o = ops();
        status("Upgrading only this trial’s pool…");
        // A successful change can outlive a failed readback. Do not send it twice.
        const code = await codeOf(trial.terms.pool);
        if (code === d.wasm.pool) {
          const { hash } = await control(o, trial.terms.pool, "upgrade", [bytes(d.wasm.replacement)]);
          if (hash) link((l) => [...l, { name: "Pool change", hash }]);
        } else if (code !== d.wasm.replacement) throw Error("Unexpected pool version. Start a new trial.");
        const proposal = await inspect(o, d, trial.terms, true);
        reviewPoolReplacement(trial.initial.call, proposal.call, trial.terms, d.wasm.replacement);
        const state = await snapshot(o, trial.terms);
        setNext(proposal);
        setObserved(state);
      } else if (step === 3 && held.current) {
        await submit(held.current, false, trial);
        held.current = undefined;
      } else if (step === 4 && next && confirmed) {
        const checked = await inspect(ops(), d, trial.terms, true);
        reviewPoolReplacement(trial.initial.call, checked.call, trial.terms, d.wasm.replacement);
        await submit(await sign(next, trial), true, trial);
      } else throw Error("Review the request first.");
      advance(step + 1);
    } catch (e) {
      fail(e instanceof Error ? e.message.slice(0, 220) : "Testnet unavailable. Check your connection.");
    } finally {
      locked.current = false;
      status("");
    }
  }
  const changed = !!next;
  return (
    <main className="review live-swap">
      <header>
        <Logo />
        <a className="btn ink" href="#/review">
          Watch replay
        </a>
      </header>
      <h1>One swap. Two approvals.</h1>
      <div className="kicker">V2 experiment · Stellar Testnet · CI-attested SwapGuard</div>
      <div className="sheet">
        <section className="terms">
          <h2>{headings[step]}</h2>
          {!t ? (
            <>
              <p>
                Use a passkey to hold a swap, change the pool’s code, then decide whether to sign again. Starting the trial
                sends public Testnet transactions and uses disposable assets. Failed transactions can cost fees.
              </p>
              <p>
                {getState().account
                  ? "Use this browser’s CODEPIN Testnet account."
                  : "Create an OpenZeppelin account with Smart Account Kit."}{" "}
                This browser stores the fee key locally. Leaving clears the held transaction. A signed
                approval can remain valid until expiry even if you sign again.
              </p>
              <p className="note">
                Public test fixtures allow anyone to change the pool. Never send other assets here.
              </p>
              {!supported && (
                <p role="alert">
                  Passkeys require a supported browser on HTTPS or localhost. Use the recorded walkthrough
                  above.
                </p>
              )}
            </>
          ) : (
            <>
              <p>Swap {t.amount} IN for OUT, paid to your wallet. All amounts are base units.</p>
              <table className="matrix">
                <thead>
                  <tr>
                    <th>Selection</th>
                    <th>{changed ? "Original" : "Reviewed"}</th>
                    {changed && <th>Replacement</th>}
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["Spend at most", t.maxDebit, t.maxDebit],
                    ["Receive at least", t.minCredit, t.minCredit],
                    ["Router", short(d.wasm.router), short(d.wasm.router)],
                    ["Pool", short(d.wasm.pool), short(changed ? d.wasm.replacement : d.wasm.pool)],
                    ["Quote¹", trial!.balances.quote, current!.quote],
                  ].map(([k, a, b]) => (
                    <tr key={k} className={changed && a !== b ? "delta" : ""}>
                      <th scope="row">{k}</th>
                      <td>{a}</td>
                      {changed && <td>{b}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="note">
                ¹ The quote is an observation. Your signature binds the limits and four selected contracts.
              </p>
              <details>
                <summary>Full addresses and versions · ledger {(next ?? trial!.initial).ledger}</summary>
                <dl>
                  <dt>Owner and receiver</dt>
                  <dd>{t.owner}</dd>
                  <dt>Guard</dt>
                  <dd>
                    {d.guard}
                    <br />
                    {d.wasm.guard}
                  </dd>
                  {trial!.initial.call.selected.map((p) => (
                    <div key={p.address}>
                      <dt>
                        {p.address === t.input
                          ? "IN"
                          : p.address === t.output
                            ? "OUT"
                            : p.address === t.pool
                              ? "Pool"
                              : "Router"}
                      </dt>
                      <dd>
                        {p.address}
                        <br />
                        {p.code}
                        {changed && p.address === t.pool && (
                          <>
                            <br />
                            New · {d.wasm.replacement}
                          </>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
              <p>
                Wallet · {trial!.balances.input} → {current!.input} IN · {trial!.balances.output} →{" "}
                {current!.output} OUT
              </p>
            </>
          )}
        </section>
        <aside>
          <div className="kicker">Step {step + 1} / 6</div>
          <div className={changed ? "route-mark split" : "route-mark"} aria-hidden="true">
            <b>IN</b>
            <i />
            <b>R</b>
            <i />
            <b>P</b>
          </div>
          <p>
            {
              [
                "Allow a few minutes for Testnet setup.",
                "Approve with your passkey. This page holds the transaction signed by the separate fee payer.",
                "Only the pool changes. The router and token addresses stay the same.",
                "Send the original approval to see the ledger decision. Testnet fees apply.",
                "The pool version no longer matched your approval. Neither swap token moved. Compare the highlighted changes before signing again.",
                "The replacement settled. Check both transactions and the balance changes.",
              ][step]
            }
          </p>
          {step === 4 && (
            <label>
              <input type="checkbox" checked={confirmed} onChange={(e) => consent(e.target.checked)} /> I
              reviewed the new pool and unchanged limits.
            </label>
          )}
          {step < 5 && !uncertain && (
            <button
              className="btn gold"
              disabled={!supported || !!busy || (step === 4 && !confirmed)}
              onClick={act}
            >
              {buttons[step]}
            </button>
          )}
          <p role="status">{busy}</p>
          {error && (
            <p role="alert">
              {error} {uncertain && "Check the transaction below before doing anything else."}
            </p>
          )}
          {links.map((l) => (
            <p key={l.hash}>
              <a href={EXPLORER + "/tx/" + l.hash} target="_blank" rel="noreferrer">
                {l.name} · {short(l.hash)}
              </a>
            </p>
          ))}
          {(step === 5 || error) && !uncertain && (
            <button className="btn gold" onClick={() => location.reload()}>
              Start another trial
            </button>
          )}
        </aside>
      </div>
    </main>
  );
}
