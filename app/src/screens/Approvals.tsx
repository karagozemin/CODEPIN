import { useEffect, useState } from "react";
import { GUARD } from "../lib/config";
import { describeCodes } from "../lib/errors";
import { formatUnits, ledgersAsTime, shortHash, shortId, utc } from "../lib/format";
import { balanceChanges, checkSent, isOpen, ranOtherCode, recordRefusal, signProposal, statusOf, submitProposal, type ProposalStatus } from "../lib/proposals";
import { demoOf, updateProposal, useApp, type AppState, type Proposal } from "../lib/store";
import { Address, Badge, Button, Empty, Hash, HashDiff, Notice, PageHead, ProblemNotice, Row, Tx, type Tone } from "../ui/parts";
import { refreshCodes, useCodes, useLedger, useTask } from "../ui/hooks";
import { NewProposal } from "./NewProposal";

const STATUS: Record<ProposalStatus, [string, Tone]> = {
  awaiting: ["Needs signature", "accent"],
  ready: ["Ready to submit", "accent"],
  changed: ["Code changed", "bad"],
  expired: ["Signature expired", "warn"],
  sent: ["Not confirmed", "warn"],
  executed: ["Executed", "neutral"],
  "executed-changed": ["Ran changed code", "bad"],
  refused: ["Refused by guard", "ok"],
  failed: ["Failed", "bad"],
  discarded: ["Discarded", "neutral"],
};
const MODE = { guarded: "Code-checked", normal: "Normal" } as const;

export const nameOf = (s: AppState, id: string) => {
  const d = demoOf(s);
  return id === d?.router ? "Test router" : id === GUARD.id ? "CODEPIN guard" : s.tokens[id]?.symbol;
};
const amountText = (s: AppState, t: { token: string; amount: string }) => {
  const k = s.tokens[t.token];
  return k ? `${formatUnits(t.amount, k.decimals)} ${k.symbol}` : `${t.amount} of ${shortId(t.token)}`;
};
/** "The account paid 100.00 TUSD and received nothing." */
function changeText(s: AppState, p: Proposal): string {
  const c = balanceChanges(p.outcome!);
  const list = (sign: 1 | -1) => c.filter((x) => (x.change > 0n) === (sign > 0)).map((x) => amountText(s, { token: x.token, amount: (x.change < 0n ? -x.change : x.change).toString() })).join(", ");
  const paid = list(-1), got = list(1);
  return paid || got ? `The account paid ${paid || "nothing"} and received ${got || "nothing"}.` : "The account's balances didn't change.";
}

export function Approvals({ sub }: { sub?: string }) {
  const s = useApp();
  const { code, stale } = useCodes(s.proposals.filter((p) => !p.outcome && !p.discardedAt).map((p) => p.target));
  const ledger = useLedger(s.proposals.some((p) => p.signed && !p.outcome));
  const withStatus = s.proposals.map((p) => ({ p, st: statusOf(p, code(p.target), ledger) }));
  const open = withStatus.filter((x) => isOpen(x.st)), closed = withStatus.filter((x) => !isOpen(x.st));
  const current = withStatus.find((x) => x.p.id === sub) ?? open[0] ?? closed[0];

  if (!s.account) {
    return (
      <>
        <PageHead title="Approvals" />
        <Empty title="No account connected" action={<a className="btn primary" href="#/testnet">Create a testnet account</a>}>
          Approve the code, not just the address. Proposals you sign here name the exact code a contract must be running when they execute.
        </Empty>
      </>
    );
  }
  if (sub === "new") return <NewProposal />;
  return (
    <>
      <PageHead title="Approvals"><a className="btn secondary" href="#/approvals/new">New proposal</a></PageHead>
      {stale && <Notice tone="warn" title="Code status may be out of date">The testnet RPC server didn't answer the last check. Retrying every few seconds.</Notice>}
      {!s.proposals.length ? (
        <Empty title="No proposals yet" action={<a className="btn primary" href={demoOf(s) ? "#/approvals/new" : "#/testnet"}>{demoOf(s) ? "New proposal" : "Finish the testnet setup"}</a>}>
          A proposal is one contract call for this account to authorize. It waits here until you sign and submit it.
        </Empty>
      ) : (
        <div className="split">
          <div className="list">
            <ProposalList title="Open" items={open} current={current?.p.id} s={s} />
            <ProposalList title="Closed" items={closed} current={current?.p.id} s={s} />
          </div>
          {current && <Detail key={current.p.id} p={current.p} status={current.st} now={code(current.p.target)} ledger={ledger} s={s} />}
        </div>
      )}
    </>
  );
}

function ProposalList({ title, items, current, s }: { title: string; items: { p: Proposal; st: ProposalStatus }[]; current?: string; s: AppState }) {
  if (!items.length) return null;
  return (
    <section aria-label={`${title} proposals`}>
      <h2 className="label">{title}</h2>
      <ul>
        {items.map(({ p, st }) => (
          <li key={p.id}>
            <a href={`#/approvals/${p.id}`} aria-current={p.id === current ? "true" : undefined}>
              <span className="li-top"><strong className="mono">{p.fn}</strong><Badge tone={STATUS[st][1]}>{STATUS[st][0]}</Badge></span>
              <span className="li-sub"><span>{p.transfers.length ? `Pay ${p.transfers.map((t) => amountText(s, t)).join(", ")}` : nameOf(s, p.target) ?? shortId(p.target)}</span><span>{MODE[p.mode]}</span></span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Detail({ p, status, now, ledger, s }: { p: Proposal; status: ProposalStatus; now: string | null | undefined; ledger?: number; s: AppState }) {
  const task = useTask();
  const [confirm, setConfirm] = useState(false);
  const guarded = p.mode === "guarded";
  const target = nameOf(s, p.target);
  useEffect(() => { void refreshCodes([p.target]); }, [p.target]);

  const sign = () => task.run("Waiting for your passkey", async () => { await refreshCodes([p.target]); await signProposal(p); });
  // `despiteChange` only after the warning was on screen; otherwise a last check stops the submission.
  const submit = (despiteChange: boolean) => task.run("Submitting", async () => {
    setConfirm(false);
    if ((await submitProposal(p, despiteChange)) === "code-changed") await refreshCodes([p.target]);
  });
  const recheck = () => task.run("Reading the result", () => checkSent(p));
  const record = () => task.run("Sending the transaction", () => recordRefusal(p));
  const discard = () => updateProposal(p.id, { discardedAt: new Date().toISOString(), signed: undefined });
  const busy = !!task.busy;
  const discardBtn = <Button onClick={discard} disabled={busy}>Discard</Button>;

  return (
    <article className="detail" aria-labelledby="p-title">
      <div className="detail-head">
        <div>
          <h2 id="p-title"><span className="mono">{p.fn}</span> on {target ?? shortId(p.target)}</h2>
          <p className="muted">{guarded ? "Goes through the CODEPIN guard. The signature names the approved code." : "Normal authorization. The signature doesn't name any code."}</p>
        </div>
        <Badge tone={STATUS[status][1]}>{STATUS[status][0]}</Badge>
      </div>

      {status === "changed" && (
        <div className="notice bad" role="alert">
          <div className="notice-title">Code changed since approval</div>
          <div className="notice-body">
            {!p.signed ? "This proposal was made for code the contract no longer runs. It can't be signed."
              : guarded ? "The guard will refuse this call, so it can't move tokens. Discard it, or review the new code and propose the call again."
              : "This signature doesn't cover the code. If the proposal is submitted, the new code runs with your approval."}
          </div>
          <HashDiff approved={p.approvedWasm} current={now ?? null} />
          <div className="actions">
            {discardBtn}
            {p.signed && !confirm && <Button kind={guarded ? "quiet" : "danger"} onClick={() => (guarded ? submit(true) : setConfirm(true))} busy={busy}>Submit anyway</Button>}
            {confirm && <><span>The new code can take the {p.transfers.map((t) => amountText(s, t)).join(", ") || "approved amount"}.</span><Button kind="danger" onClick={() => submit(true)} busy={busy}>Submit on the new code</Button><Button kind="quiet" onClick={() => setConfirm(false)}>Cancel</Button></>}
          </div>
        </div>
      )}
      {(status === "awaiting" || status === "ready") && (
        <div className="actions primary-actions">
          {status === "awaiting"
            ? <Button kind="primary" onClick={sign} busy={busy} disabled={now === undefined}>Sign with passkey</Button>
            : <Button kind="primary" onClick={() => submit(false)} busy={busy} disabled={now === undefined}>Submit</Button>}
          {discardBtn}
          <span className="muted" role="status">{task.busy ?? (now === undefined ? "Checking the contract's code" : "")}</span>
        </div>
      )}
      {status === "sent" && !busy && <Notice tone="warn" title="Sent, but not confirmed" actions={<><Button kind="primary" onClick={recheck}>Check the result</Button><Tx hash={p.sent!.hash} /></>}>The transaction was sent, but its result hasn't been read. It may have executed. Check before doing anything else.</Notice>}
      {status === "sent" && busy && <p className="muted" role="status">{task.busy}</p>}
      {status === "expired" && <Notice tone="warn" title="The signature has expired" actions={<><Button kind="primary" onClick={sign} busy={busy}>Sign again</Button>{discardBtn}</>}>Signatures are valid for about a day.</Notice>}
      {task.problem && <ProblemNotice problem={task.problem} />}
      {p.outcome && !p.sent && <OutcomeView p={p} s={s} onRecord={record} busy={busy} />}

      <section>
        <h3>Call</h3>
        <dl>
          <Row k="Contract"><Address id={p.target} name={target} /></Row>
          <Row k="Function"><span className="mono">{p.fn}</span></Row>
          {p.transfers.map((t, i) => <Row key={i} k="Pays"><strong>{amountText(s, t)}</strong> to <Address id={t.to} name={nameOf(s, t.to)} /></Row>)}
        </dl>
        <table className="args">
          <thead><tr><th>Argument</th><th>Value</th><th>Type</th></tr></thead>
          <tbody>{p.args.map((a) => <tr key={a.name}><td className="mono">{a.name}</td><td>{a.note && <span className="argnote">{a.note}</span>}{a.type === "address" ? <Address id={a.value} /> : <span className="mono wrap">{a.value}</span>}</td><td className="muted">{a.type}</td></tr>)}</tbody>
        </table>
      </section>
      <section>
        <h3>Approved code</h3>
        <dl>
          <Row k={guarded ? "Required code" : "Code when proposed"}><Hash hash={p.approvedWasm} /></Row>
          <Row k="In the signature">{guarded ? "Yes. The guard compares it with the running code before the call." : "No. Nothing checks the code when this runs."}</Row>
          {p.outcome?.ranWasm && p.outcome.ranWasm !== p.approvedWasm && <Row k="When submitted"><Hash hash={p.outcome.ranWasm} /> <Badge tone="bad">Different code</Badge></Row>}
          {!p.outcome && !p.discardedAt && <Row k="Running now">{now === undefined ? <span className="muted">Checking</span> : now === p.approvedWasm ? <><Badge tone="ok">Same code</Badge></> : now ? <><span className="mono">{shortHash(now)}</span> <Badge tone="bad">Different code</Badge></> : "No contract code"}</Row>}
        </dl>
      </section>
      <section>
        <h3>History</h3>
        <dl>
          <Row k="Proposed">{utc(p.createdAt)} <span className="muted">(this device)</span></Row>
          {p.signed && <Row k="Signed">{utc(p.signed.at)} <span className="muted">(this device)</span></Row>}
          {p.signed && !p.outcome && ledger !== undefined && ledger <= p.signed.expirationLedger && <Row k="Signature valid">until ledger {p.signed.expirationLedger.toLocaleString("en-US")} <span className="muted">({ledgersAsTime(p.signed.expirationLedger - ledger)})</span></Row>}
          {p.discardedAt && <Row k="Discarded">{utc(p.discardedAt)} <span className="muted">(this device). The signature was deleted from this browser.</span></Row>}
          {p.outcome?.ledger && <Row k="On chain">ledger {p.outcome.ledger.toLocaleString("en-US")}{p.outcome.closedAt && <>, closed {utc(p.outcome.closedAt)}</>}</Row>}
        </dl>
      </section>
    </article>
  );
}

function OutcomeView({ p, s, onRecord, busy }: { p: Proposal; s: AppState; onRecord: () => void; busy: boolean }) {
  const o = p.outcome!;
  const changed = ranOtherCode(p);
  const onChain = o.stage === "ledger";
  const title = o.status === "refused" ? "The guard refused this call" : o.status === "failed" ? "The call failed" : changed ? "Executed on code you didn't approve" : "Executed";
  const tone = o.status === "refused" ? "ok" : o.status === "failed" || changed ? "bad" : "neutral";
  return (
    <div className={`notice ${tone}`} role="status">
      <div className="notice-title">{title}</div>
      <div className="notice-body">
        {o.status === "refused" && <>The contract's code isn't the approved code (error #1). No tokens moved. {onChain ? "The fee key paid the network fee." : "The network's simulation refused it, so no transaction was sent."}</>}
        {o.status === "failed" && <>{describeCodes(o.codes) || (o.codes.length ? `Contract error #${o.codes.join(", #")}.` : "The network rejected it.")} No tokens moved.</>}
        {o.status === "executed" && changeText(s, p)}
      </div>
      {o.before && o.after && (
        <table className="balances">
          <thead><tr><th>Account balance</th><th>Before</th><th>After</th></tr></thead>
          <tbody>{Object.keys(o.before).map((t) => <tr key={t}><td>{s.tokens[t]?.symbol ?? shortId(t)}</td><td>{formatUnits(o.before![t], s.tokens[t]?.decimals ?? 0)}</td><td className={o.before![t] !== o.after![t] ? "moved" : undefined}>{formatUnits(o.after![t], s.tokens[t]?.decimals ?? 0)}</td></tr>)}</tbody>
        </table>
      )}
      <div className="actions">
        {o.hash && <Tx hash={o.hash} />}
        {o.status === "refused" && !onChain && p.signed && <><Button onClick={onRecord} busy={busy}>Record the refusal on chain</Button><span className="muted">Sends it without simulating. It will fail and cost a testnet fee.</span></>}
      </div>
    </div>
  );
}
