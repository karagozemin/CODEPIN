import { useState, type ReactNode } from "react";
import { PAY, RECEIVE, ROUTER } from "../lib/config";
import { SETUP, proposeSwap, replaceRouterCode, runSetup } from "../lib/demo";
import { formatUnits } from "../lib/format";
import { statusOf } from "../lib/proposals";
import { demoOf, resetState, step, useApp, type AppState, type Proposal } from "../lib/store";
import { createPasskey, deployAccount, fundPayer } from "../lib/wallet";
import { progressOf } from "../lib/walkthrough";
import { Address, Badge, Button, PageHead, ProblemNotice, Row, Tx } from "../ui/parts";
import { go, refreshCodes, useCodes, useTask } from "../ui/hooks";

function Step({ n, title, state, children }: { n: number; title: string; state: "done" | "now" | "later"; children?: ReactNode }) {
  return (
    <li className={`step ${state}`} aria-current={state === "now" ? "step" : undefined}>
      <span className="step-n" aria-hidden="true">{n}</span>
      <div><h3>{title}{state === "done" && <Badge tone="ok">Done</Badge>}</h3>{children}</div>
    </li>
  );
}

export function Testnet() {
  const s = useApp();
  const task = useTask();
  const [running, setRunning] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const p = progressOf(s);
  const demo = demoOf(s);
  const { code } = useCodes(demo ? [demo.router] : []);
  const now = demo && code(demo.router);
  const busy = !!task.busy;

  const funded = !!s.payer?.funded;
  const hasPasskey = !!(s.pendingCredential || s.account);
  const steps = [funded, hasPasskey, !!s.account, !!demo, p.versionApproved, !!p.pair, p.signed, p.replaced, p.submitted];
  const at = steps.indexOf(false) === -1 ? steps.length : steps.indexOf(false);
  const st = (i: number) => (steps[i] && i < at ? "done" : i === at ? "now" : steps[i] ? "done" : "later") as "done" | "now" | "later";
  const say = (i: number) => i === at && (task.problem ? <ProblemNotice problem={task.problem} /> : task.busy && <p className="muted" role="status">{task.busy}</p>);

  const setup = () => task.run("Setting up the router and tokens", async () => { try { await runSetup(setRunning); } finally { setRunning(null); } });
  const propose = () => task.run("Checking both calls with the network", async () => {
    const v = s.versions.find((x) => x.contract === demo!.router)!;
    if (!p.pair && !s.proposals.some((x) => x.mode === "normal" && x.target === demo!.router && !x.discardedAt)) await proposeSwap("normal", v.wasm);
    await proposeSwap("guarded", v.wasm);
    go("/approvals");
  });
  const replace = (to: string) => task.run("Replacing the router's code", async () => { await replaceRouterCode(to); await refreshCodes(); });

  return (
    <>
      <PageHead title="Try it on testnet" />
      <p className="intro"><strong>Approve the code, not just the address.</strong> Create an account with a passkey, approve a contract's code, then see what happens when that code is replaced before your signature is used. All tokens here are test tokens.</p>
      <ol className="steps">
        <Step n={1} title="Fund a testnet fee key" state={st(0)}>
          {st(0) === "now" && <><p>Friendbot sends test XLM to a key made in this browser. It pays the network fees and can't move your account's tokens.</p><div className="actions"><Button kind="primary" busy={busy} onClick={() => task.run("Asking friendbot for test XLM", fundPayer)}>Start</Button></div>{say(0)}</>}
        </Step>
        <Step n={2} title="Create a passkey" state={st(1)}>
          {st(1) === "now" && <><p>Your device asks you to save a passkey for {location.hostname}. It will be the only key that can approve calls from your account.</p><div className="actions"><Button kind="primary" busy={busy} onClick={() => task.run("Waiting for your device", async (l) => { await createPasskey(); l("Deploying your account"); await deployAccount(); })}>Create passkey</Button></div>{say(1)}</>}
        </Step>
        <Step n={3} title="Deploy your account" state={st(2)}>
          {s.account ? <p><Address id={s.account.id} /> {s.account.hash && <Tx hash={s.account.hash} />}</p>
            : st(2) === "now" && <><p>An OpenZeppelin smart account with your passkey as its signer.</p>{!busy && <div className="actions"><Button kind="primary" onClick={() => task.run("Deploying your account", deployAccount)}>Deploy account</Button></div>}{say(2)}</>}
        </Step>
        <Step n={4} title="Set up a test router and two tokens" state={st(3)}>
          {st(3) === "now" && <><p>The router swaps 1 {PAY.code} for 2 {RECEIVE.code}. Anyone can replace its code, so you can play the attacker later.</p><div className="actions"><Button kind="primary" busy={busy} onClick={setup}>{s.demo.steps.length ? "Continue setup" : "Set up"}</Button></div></>}
          {(s.demo.steps.length > 0 || running) && !demo && <ul className="substeps">{SETUP.map((t) => { const r = step(s, t.id); return <li key={t.id}><span>{t.label}</span>{r ? (r.hash ? <Tx hash={r.hash} label="" /> : <Badge tone="ok">Done</Badge>) : running === t.id ? <span className="muted"><span className="spin" aria-hidden="true" />Waiting for the network</span> : null}</li>; })}</ul>}
          {task.problem && say(3)}
          {demo && <p><Address id={demo.router} name="Test router" /> <Address id={demo.pay} name={PAY.code} /> <Address id={demo.receive} name={RECEIVE.code} /></p>}
        </Step>
        <Step n={5} title="Approve the router's current code" state={st(4)}>
          {st(4) === "now" && <><p>Look the router up, check its code and approve that version.</p><div className="actions"><a className="btn primary" href={`#/contracts/${demo!.router}`}>Review the router</a></div></>}
        </Step>
        <Step n={6} title="Propose the same swap twice" state={st(5)}>
          {st(5) === "now" && <><p>Pay 100 {PAY.code}, receive at least 190 {RECEIVE.code}. One proposal uses a normal authorization, the other names the approved code.</p><div className="actions"><Button kind="primary" busy={busy} onClick={propose}>Create both proposals</Button></div>{say(5)}</>}
        </Step>
        <Step n={7} title="Sign both proposals" state={st(6)}>
          {st(6) === "now" && <><p>Sign them in Approvals. Don't submit them yet.</p><div className="actions"><a className="btn primary" href="#/approvals">Open Approvals</a></div></>}
        </Step>
        <Step n={8} title="Replace the router's code" state={st(7)}>
          {st(7) === "now" && <><p>Now play the attacker. The new code keeps the same address and functions, but takes the {PAY.code} and pays nothing.</p><div className="actions"><Button kind="danger" busy={busy} onClick={() => replace(ROUTER.malicious)}>Replace the code</Button></div>{say(7)}</>}
          {p.replaced && <p>{(() => { const u = s.upgrades.filter((x) => x.to === ROUTER.malicious).at(-1); return u?.hash && <Tx hash={u.hash} label="Code replaced" />; })()}</p>}
        </Step>
        <Step n={9} title="Submit both proposals" state={st(8)}>
          {st(8) === "now" && <><p>Approvals now warns about both. Submit each one anyway to see what the network does.</p><div className="actions"><a className="btn primary" href="#/approvals">Open Approvals</a></div></>}
        </Step>
      </ol>
      {p.submitted && p.pair && <Result s={s} pair={p.pair} />}
      {p.submitted && demo && (
        <section className="panel">
          <h2>Next: a session key</h2>
          <p>A session key can swap on the approved version without a passkey prompt. {now !== undefined && now !== ROUTER.honest ? "Put the original code back first, then add the key, replace the code again and try to use it." : "Add one, then replace the code and try to use it."}</p>
          <div className="actions">
            {now !== ROUTER.honest ? <Button busy={busy} disabled={now === undefined} onClick={() => replace(ROUTER.honest)}>Restore the original code</Button> : <><a className="btn primary" href="#/session-keys">Open Session keys</a><Button kind="danger" busy={busy} onClick={() => replace(ROUTER.malicious)}>Replace the code</Button></>}
            <span className="muted" role="status">{task.busy}</span>
          </div>
          {task.problem && <ProblemNotice problem={task.problem} />}
        </section>
      )}
      {s.payer && (
        <section className="panel">
          <h2>This browser</h2>
          <dl>
            <Row k="Fee key"><Address id={s.payer.publicKey} /></Row>
            {s.account && <Row k="Passkey for">{location.hostname}</Row>}
            <Row k="Stored here">Proposals, approved versions and testnet-only keys. Your passkey stays on your device.</Row>
          </dl>
          <div className="actions">{!confirmReset ? <Button onClick={() => setConfirmReset(true)} disabled={busy}>Start over</Button> : <><span>This forgets the account and its proposals in this browser. They can't be recovered here.</span><Button kind="danger" onClick={() => { resetState(); setConfirmReset(false); task.clear(); go("/testnet"); }}>Forget and start over</Button><Button kind="quiet" onClick={() => setConfirmReset(false)}>Cancel</Button></>}</div>
        </section>
      )}
    </>
  );
}

function Result({ s, pair }: { s: AppState; pair: { normal: Proposal; guarded: Proposal } }) {
  const d = demoOf(s)!;
  const cell = (p: Proposal, t: string) => `${formatUnits(p.outcome!.before![t], 7)} → ${formatUnits(p.outcome!.after![t], 7)}`;
  const row = (p: Proposal, name: string) => (
    <tr><th scope="row"><a href={`#/approvals/${p.id}`}>{name}</a></th>
      <td>{statusOf(p, undefined) === "refused" ? <Badge tone="ok">Refused by guard</Badge> : statusOf(p, undefined) === "executed-changed" ? <Badge tone="bad">Ran changed code</Badge> : <Badge>{p.outcome!.status === "executed" ? "Executed" : "Failed"}</Badge>}</td>
      <td className="num">{cell(p, d.pay)}</td><td className="num">{cell(p, d.receive)}</td>
      <td className="right">{p.outcome!.hash ? <Tx hash={p.outcome!.hash} label="" /> : <span className="muted">Not sent</span>}</td></tr>
  );
  return (
    <section className="panel" aria-labelledby="r-title">
      <h2 id="r-title">Same swap, two authorizations</h2>
      <div className="tablewrap"><table className="data">
        <thead><tr><th>Authorization</th><th>Result</th><th>{PAY.code}</th><th>{RECEIVE.code}</th><th><span className="sr">Transaction</span></th></tr></thead>
        <tbody>{row(pair.normal, "Normal")}{row(pair.guarded, "Code-checked")}</tbody>
      </table></div>
      <p className="muted">The guard checks the contract you call, for that one call. It doesn't protect tokens you leave deposited in a contract.</p>
    </section>
  );
}
