import { useEffect, useState } from "react";
import { balances } from "../lib/chain";
import { GUARD } from "../lib/config";
import { describeCodes } from "../lib/errors";
import { formatUnits, ledgersAsTime, shortId, utc } from "../lib/format";
import { balanceChanges, checkSent, isOpen, ranOtherCode, recordRefusal, signProposal, statusOf, submitProposal, type ProposalStatus } from "../lib/proposals";
import { demoOf, updateProposal, useApp, type AppState, type Proposal } from "../lib/store";
import { Count } from "../ui/Count";
import { Print } from "../ui/Print";
import { refreshCodes, useCodes, useLedger, useLoad, useTask } from "../ui/hooks";
import { Address, Back, Badge, Button, Code, Doing, Empty, More, Notice, PageHead, ProblemNotice, Row, Tx, type Tone } from "../ui/parts";
import { NewProposal } from "./NewProposal";

const STATUS: Record<ProposalStatus, [string, Tone]> = {
  awaiting: ["Needs your signature", "accent"],
  ready: ["Ready to send", "accent"],
  changed: ["Code changed", "bad"],
  expired: ["Signature expired", "warn"],
  sent: ["Not confirmed", "warn"],
  executed: ["Done", "neutral"],
  "executed-changed": ["Ran changed code", "bad"],
  refused: ["Refused by guard", "ok"],
  failed: ["Failed", "bad"],
  discarded: ["Discarded", "neutral"],
};

export const nameOf = (s: AppState, id: string) => {
  const d = demoOf(s);
  return id === d?.router ? "Test router" : id === GUARD.id ? "CODEPIN guard" : s.tokens[id]?.symbol;
};
const amountText = (s: AppState, t: { token: string; amount: string }) => {
  const k = s.tokens[t.token];
  return k ? `${formatUnits(t.amount, k.decimals)} ${k.symbol}` : `${t.amount} of ${shortId(t.token)}`;
};
const titleOf = (s: AppState, p: Proposal) => (p.transfers.length ? `Pay ${p.transfers.map((t) => amountText(s, t)).join(" and ")}` : `Call ${p.fn}`);
/** "The wallet paid 100.00 TUSD and received nothing." */
function changeText(s: AppState, p: Proposal): string {
  const c = balanceChanges(p.outcome!);
  const list = (sign: 1 | -1) => c.filter((x) => (x.change > 0n) === (sign > 0)).map((x) => amountText(s, { token: x.token, amount: (x.change < 0n ? -x.change : x.change).toString() })).join(", ");
  const paid = list(-1), got = list(1);
  return paid || got ? `The wallet paid ${paid || "nothing"} and received ${got || "nothing"}.` : "The wallet's balances didn't change.";
}

export function Approvals({ sub }: { sub?: string }) {
  const s = useApp();
  const { code, stale } = useCodes(s.proposals.filter((p) => !p.outcome && !p.discardedAt).map((p) => p.target));
  const ledger = useLedger(s.proposals.some((p) => p.signed && !p.outcome));
  if (!s.account) {
    return <><PageHead title="Approvals" /><Empty title="No wallet yet" action={<a className="btn big gold" href="#/play">Make a wallet</a>}>Make one with a passkey. Payments you approve here can name the exact code a contract must be running.</Empty></>;
  }
  if (sub === "new") return <NewProposal />;
  const items = s.proposals.map((p) => ({ p, st: statusOf(p, code(p.target), ledger) }));
  const one = items.find((x) => x.p.id === sub);
  const warn = stale && <Notice tone="warn" title="Code status may be out of date">The testnet RPC server didn't answer the last check. Retrying every few seconds.</Notice>;
  if (one) return <>{warn}<Detail key={one.p.id} p={one.p} status={one.st} now={code(one.p.target)} ledger={ledger} s={s} /></>;
  const open = items.filter((x) => isOpen(x.st)), closed = items.filter((x) => !isOpen(x.st));
  return (
    <>
      <PageHead title="Approvals"><a className="btn gold" href="#/approvals/new">New approval</a></PageHead>
      <Balances s={s} />
      {warn}
      {!items.length && <Empty title="Nothing to approve" action={<a className="btn" href={demoOf(s) ? "#/approvals/new" : "#/play"}>{demoOf(s) ? "New approval" : "Finish your wallet"}</a>}>Payments and contract calls wait here until you sign and send them.</Empty>}
      <List title="Open" items={open} s={s} now={code} />
      <List title="Closed" items={closed} s={s} now={code} />
    </>
  );
}

function Balances({ s }: { s: AppState }) {
  const ids = Object.keys(s.tokens), done = s.proposals.filter((p) => p.outcome).length;
  const { data } = useLoad(ids.length && s.account ? `bal:${s.account.id}:${ids.length}:${done}` : null, () => balances(s.account!.id));
  const [last, setLast] = useState<Record<string, string>>();
  useEffect(() => { if (data) setLast(data); }, [data]);
  if (!ids.length) return null;
  return <section className="balances" aria-label="Balances">{ids.map((t) => <div key={t}>{last ? <Count raw={BigInt(last[t] ?? 0)} decimals={s.tokens[t].decimals} /> : <span className="muted">…</span>} <small>{s.tokens[t].symbol}</small></div>)}</section>;
}

function List({ title, items, s, now }: { title: string; items: { p: Proposal; st: ProposalStatus }[]; s: AppState; now: (id: string) => string | null | undefined }) {
  if (!items.length) return null;
  return (
    <section className="stack" aria-label={`${title} approvals`}>
      <h2>{title}</h2>
      <ul>{items.map(({ p, st }) => {
        const ran = p.outcome?.ranWasm ?? now(p.target) ?? p.approvedWasm, other = ran !== p.approvedWasm;
        return (
          <li key={p.id}><a className="item" href={`#/approvals/${p.id}`}>
            <span className="prints"><Print hash={ran} tone={other ? "red" : "ink"} size={52} />{p.mode === "guarded" && <Print hash={p.approvedWasm} tone="gold" size={52} />}</span>
            <span className="what"><strong>{titleOf(s, p)}</strong><span>{p.fn} on {nameOf(s, p.target) ?? shortId(p.target)}</span></span>
            <span className="kind">{p.mode === "guarded" ? "Pinned" : "Normal"}</span>
            <Badge tone={STATUS[st][1]}>{STATUS[st][0]}</Badge>
          </a></li>
        );
      })}</ul>
    </section>
  );
}

function Detail({ p, status, now, ledger, s }: { p: Proposal; status: ProposalStatus; now: string | null | undefined; ledger?: number; s: AppState }) {
  const task = useTask();
  const [confirm, setConfirm] = useState(false);
  const pinned = p.mode === "guarded", busy = !!task.busy, target = nameOf(s, p.target);
  useEffect(() => { void refreshCodes([p.target]); }, [p.target]);
  const sign = () => task.run("Waiting for your passkey", async () => { await refreshCodes([p.target]); await signProposal(p); });
  // `despiteChange` only after the warning was on screen; otherwise a last check stops the submission.
  const submit = (despiteChange: boolean) => task.run("Sending it to the network", async () => {
    setConfirm(false);
    if ((await submitProposal(p, despiteChange)) === "code-changed") await refreshCodes([p.target]);
  });
  const discard = <Button onClick={() => updateProposal(p.id, { discardedAt: new Date().toISOString(), signed: undefined })} disabled={busy}>Discard</Button>;
  const o = p.outcome, ranChanged = ranOtherCode(p);
  const shown = o ? (o.ranWasm === undefined ? p.approvedWasm : o.ranWasm) : now, other = shown !== undefined && shown !== p.approvedWasm;

  return (
    <article className="detail" aria-labelledby="p-title">
      <Back to="#/approvals">Approvals</Back>
      <div className="hero">
        <div>
          <Badge tone={STATUS[status][1]}>{STATUS[status][0]}</Badge>
          <h1 id="p-title">{titleOf(s, p)}</h1>
          <p className="lede">{pinned ? "A pinned approval. It works only with the code you checked." : "A normal approval can still work after an upgrade."}</p>

          {status === "changed" && <div className="say bad" role="alert"><strong>Code changed since approval</strong><p>{!p.signed ? "This was made for code the contract no longer runs, so it can't be signed." : pinned ? "The guard refuses this version. The approval could work again if the old code returns before expiry." : "Your signature doesn't cover the code. The new code may run with your approval."}</p></div>}
          {status === "expired" && <div className="say"><strong>The signature has expired</strong><p>This wallet uses a 17,280-ledger signing window. Check the current code before signing again.</p></div>}
          {status === "sent" && !busy && <div className="say"><strong>Sent, but not confirmed</strong><p>Its result hasn't been read yet, and it may have gone through. Check before doing anything else.</p></div>}
          {o && !p.sent && <div className={`say ${o.status === "failed" || ranChanged ? "bad" : ""}`} role="status">
            <strong>{o.status === "refused" ? "The guard refused this call" : o.status === "failed" ? "The call failed" : ranChanged ? "Executed on code you didn't approve" : "Done"}</strong>
            <p>{o.status === "refused" ? <>The contract's code isn't the code you signed for (error #1). No tokens moved. {o.stage === "ledger" ? "The fee key paid the network fee." : "The network's simulation refused it, so no transaction was sent."}</>
              : o.status === "failed" ? <>{describeCodes(o.codes) || (o.codes.length ? `Contract error #${o.codes.join(", #")}.` : "The network rejected it.")} No tokens moved.</> : changeText(s, p)}</p></div>}

          <div className="row">
            {status === "awaiting" && <><Button kind="gold" className="big" onClick={sign} busy={busy} disabled={now === undefined}>Sign with passkey</Button>{discard}</>}
            {status === "ready" && <><Button kind="gold" className="big" onClick={() => submit(false)} busy={busy} disabled={now === undefined}>Send it</Button>{discard}</>}
            {status === "expired" && <><Button kind="gold" className="big" onClick={sign} busy={busy}>Sign again</Button>{discard}</>}
            {status === "sent" && <><Button kind="gold" className="big" onClick={() => task.run("Reading the result", () => checkSent(p))} busy={busy}>Check the result</Button><Tx hash={p.sent!.hash} /></>}
            {status === "changed" && !confirm && <>{discard}<a className="btn" href={`#/contracts/${p.target}`}>Review the new code</a>{p.signed && <Button kind="text" onClick={() => (pinned ? submit(true) : setConfirm(true))} busy={busy}>Send anyway</Button>}</>}
            {confirm && <><p className="ask">The new code can take the {p.transfers.map((t) => amountText(s, t)).join(", ") || "approved amount"}.</p><Button kind="red" onClick={() => submit(true)} busy={busy}>Send to the new code</Button><Button kind="text" onClick={() => setConfirm(false)}>Cancel</Button></>}
            {o?.hash && <Tx hash={o.hash} />}
            {o?.status === "refused" && o.stage === "simulation" && p.signed && <><Button onClick={() => task.run("Recording the refusal on chain", () => recordRefusal(p))} busy={busy}>Record it on chain</Button><span className="muted">Costs a testnet fee.</span></>}
          </div>
          <Doing text={task.busy} />
          {task.problem && <ProblemNotice problem={task.problem} />}
        </div>
        <div className={`pairing ${other ? "jam" : "fit"}`}>
          <Code title={pinned ? "The code you pinned" : "The code when you approved"} hash={p.approvedWasm} tone={pinned ? "gold" : "ink"} />
          <Code title={o ? "The code it met" : "Running now"} hash={shown} tone={other ? "red" : "ink"}>{shown !== undefined && <span className={other ? "bad" : "muted"}>{other ? "Different" : "Same code"}</span>}</Code>
        </div>
      </div>
      <More title="Details">
        <dl>
          <Row k="Contract"><Address id={p.target} name={target} /></Row>
          <Row k="Function"><span className="mono">{p.fn}</span></Row>
          {p.args.map((a) => <Row key={a.name} k={a.name}>{a.note && <span>{a.note}</span>}{a.type === "address" ? <Address id={a.value} /> : <span className="mono wrap">{a.value}</span>}</Row>)}
          {p.transfers.map((t, i) => <Row key={i} k="Pays">{amountText(s, t)} to <Address id={t.to} name={nameOf(s, t.to)} /></Row>)}
          <Row k="Created">{utc(p.createdAt)} <span className="muted">(this device)</span></Row>
          {p.signed && <Row k="Signed">{utc(p.signed.at)} <span className="muted">(this device)</span></Row>}
          {p.signed && !o && ledger !== undefined && ledger <= p.signed.expirationLedger && <Row k="Valid until">ledger {p.signed.expirationLedger.toLocaleString("en-US")} <span className="muted">({ledgersAsTime(p.signed.expirationLedger - ledger)})</span></Row>}
          {p.discardedAt && <Row k="Discarded">{utc(p.discardedAt)} <span className="muted">(this device). Discarding here cannot revoke a signature shared elsewhere.</span></Row>}
          {o?.ledger && <Row k="On chain">ledger {o.ledger.toLocaleString("en-US")}{o.closedAt && <>, closed {utc(o.closedAt)}</>}</Row>}
          {o?.before && o.after && Object.keys(o.before).map((t) => <Row key={t} k={`${s.tokens[t]?.symbol ?? shortId(t)} balance`}>{formatUnits(o.before![t], s.tokens[t]?.decimals ?? 0)} before, {formatUnits(o.after![t], s.tokens[t]?.decimals ?? 0)} after</Row>)}
        </dl>
      </More>
    </article>
  );
}
