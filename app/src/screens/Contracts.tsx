import { useEffect, useState } from "react";
import { GUARD, PIN } from "../lib/config";
import { attestation, codeHistory, isContractId, lookup, type ContractInfo } from "../lib/contracts";
import { shortId, utc } from "../lib/format";
import { demoOf, setState, useApp, type ApprovedVersion } from "../lib/store";
import { Print } from "../ui/Print";
import { go, useCodes, useLoad } from "../ui/hooks";
import { Address, Badge, Button, Code, Empty, Hash, More, PageHead, ProblemNotice, Row, Skeleton, Tx } from "../ui/parts";
import { nameOf } from "./Approvals";

export function Contracts({ id }: { id?: string }) {
  const s = useApp();
  const [text, setText] = useState(id ?? "");
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(id ?? ""); setBad(!!id && !isContractId(id)); }, [id]);
  const { code, stale } = useCodes(s.versions.map((v) => v.contract));
  const router = demoOf(s)?.router;
  return (
    <>
      <PageHead title="Contracts" />
      <form className="lookup" role="search" noValidate onSubmit={(e) => { e.preventDefault(); const t = text.trim(); setBad(!isContractId(t)); if (isContractId(t)) go(`/contracts/${t}`); }}>
        <label htmlFor="cid" className="sr">Contract ID</label>
        <input id="cid" className="mono" value={text} onChange={(e) => { setText(e.target.value); setBad(false); }} placeholder="Paste a contract ID" spellCheck={false} autoComplete="off" aria-invalid={bad} aria-describedby={bad ? "cid-err" : undefined} />
        <Button kind="ink" type="submit">Look up</Button>
      </form>
      {bad && <p className="err" id="cid-err" role="alert">That isn't a contract ID. It starts with C and has 56 characters.</p>}
      {!id && <p className="try">Try {router && <a href={`#/contracts/${router}`}>your test router</a>}{router && ", "}<a href={`#/contracts/${GUARD.id}`}>the CODEPIN guard</a> or <a href={`#/contracts/${PIN.id}`}>the CODEPIN pin</a>.</p>}
      {id && isContractId(id) && <ContractView key={id} id={id} />}
      <section className="stack" aria-label="Pinned contracts">
        {s.versions.length > 0 && <h2>Pinned</h2>}
        {!s.versions.length && !id && <Empty title="Nothing pinned yet">Look up a contract, check its code, then pin it. Your approvals can then require exactly that code.</Empty>}
        <ul>{s.versions.map((v) => {
          const now = code(v.contract), changed = typeof now === "string" && now !== v.wasm;
          return <li key={v.contract}><a className="item" href={`#/contracts/${v.contract}`}><span className="prints"><Print hash={now ?? v.wasm} tone={changed ? "red" : "ink"} size={52} /><Print hash={v.wasm} tone="gold" size={52} /></span><span className="what"><strong>{nameOf(s, v.contract) ?? "Contract"}</strong><span className="mono">{shortId(v.contract)}</span></span><span className="kind">{utc(v.approvedAt)}</span>{now === undefined ? <Badge>{stale ? "Unavailable" : "Checking"}</Badge> : now === null ? <Badge>Unavailable</Badge> : changed ? <Badge tone="bad">Code changed</Badge> : <Badge tone="ok">Same code</Badge>}</a></li>;
        })}</ul>
      </section>
    </>
  );
}

const approve = (v: ApprovedVersion) => setState((s) => ({ versions: [v, ...s.versions.filter((x) => x.contract !== v.contract)] }));
const unapprove = (contract: string) => setState((s) => ({ versions: s.versions.filter((x) => x.contract !== contract) }));

function ContractView({ id }: { id: string }) {
  const s = useApp();
  const { code } = useCodes([id]);
  // Look up again when the watched code changes while the page is open.
  const info = useLoad(`${id}:${code(id) ?? ""}`, () => lookup(id));
  const c = info.data;
  if (info.problem) return <ProblemNotice problem={info.problem} retry={info.problem.title === "Contract not found" ? undefined : info.reload} />;
  if (!c || info.loading) return <section className="card"><Skeleton label="Reading the contract from testnet" rows={4} /></section>;
  const pinned = s.versions.find((v) => v.contract === id), changed = !!pinned && pinned.wasm !== c.wasm;
  return (
    <section className="card contract" aria-labelledby="c-title">
      <header><h2 id="c-title">{nameOf(s, id) ?? (id === PIN.id ? "CODEPIN pin" : "Contract")}</h2><Address id={id} /></header>
      <p>Testnet ledger {c.ledger} · {c.identity.kind === "shared" ? "Shared ExternalRef" : c.wasm ? "Direct Wasm" : "Stellar Asset Contract"}</p>
      {c.identity.kind === "shared" && <div>
        <p>Reference owner <Address id={c.identity.owner} full /></p>
        <p>Tag <code>{JSON.stringify(c.identity.tag)}</code> · The owner contract publishes this hash. Its administrator is unknown from this lookup.</p>
        <p>Instance events do not track tag updates. <a href="#/fleet">Explore the fleet</a></p>
      </div>}
      <Button kind="text" onClick={info.reload}>Check again</Button>
      {!c.wasm ? <p>A Stellar asset contract uses built-in code.</p> : <>
        {changed && <div className="say bad" role="alert"><strong>Code changed since approval</strong><p>You pinned this contract on {utc(pinned.approvedAt)}. It runs different code now. Route Guard refuses this version. Updating a local pin does not revoke old signatures.</p></div>}
        <div className="codes">{changed && <Code title="The code you pinned" hash={pinned.wasm} tone="gold" />}<Code title={c.identity.kind === "shared" ? "Resolved Wasm" : changed ? "Running now" : "Its code"} hash={c.wasm} tone={changed ? "red" : pinned ? "gold" : "ink"}>{pinned && !changed && <Badge tone="ok">Pinned</Badge>}</Code></div>
        <div className="row">
          {(!pinned || changed) && <Button kind={changed ? "" : "gold"} className={changed ? "" : "big"} onClick={() => approve({ contract: id, wasm: c.wasm!, approvedAt: new Date().toISOString() })}>{changed ? "Pin the new code" : "Pin this code"}</Button>}
          {pinned && !changed && s.account && <a className="btn gold" href="#/approvals/new">New approval</a>}
          {pinned && <Button kind="text" onClick={() => unapprove(id)}>Unpin</Button>}
        </div>
        <dl>{c.metadataUnavailable ? <Row k="Build provenance">Wasm metadata unavailable. Try again.</Row> : <AttestationRow key={c.wasm} c={c} />}<History id={id} codeKey={c.wasm} pinned={pinned?.wasm} /></dl>
        {c.functions.length > 0 && <More title={`${c.functions.length} ${c.functions.length === 1 ? "function" : "functions"}`}><p className="mono fns">{c.functions.map((f) => <span key={f.name}>{f.name}</span>)}</p></More>}
      </>}
    </section>
  );
}

function AttestationRow({ c }: { c: ContractInfo }) {
  const a = useLoad(`att:${c.wasm}`, () => attestation(c.wasm!, c.meta));
  const d = a.data;
  return (
    <Row k="Who built it">
      {!d ? <span className="muted">Checking GitHub</span> : d.state === "found" ? <>
        <span><a href={`https://github.com/${d.repo}`} target="_blank" rel="noreferrer">{d.repo}</a> at commit <a className="mono" href={`https://github.com/${d.repo}/commit/${d.commit}`} target="_blank" rel="noreferrer">{d.commit.slice(0, 7)}</a>, in a <a href={d.run} target="_blank" rel="noreferrer">CI run</a>.{d.others > 0 && ` ${d.others} other attested build${d.others > 1 ? "s" : ""} gave the same code.`}</span>
        <small>From GitHub's build attestation, read but not signature-checked here. It says who built the code, not that the code is safe.</small></>
        : d.state === "none" ? <>Unknown. {d.reason}</> : <>Not checked. {d.reason} <Button kind="text" onClick={a.reload}>Try again</Button></>}
    </Row>
  );
}

function History({ id, codeKey, pinned }: { id: string; codeKey: string; pinned?: string }) {
  const h = useLoad(`${id}:${codeKey}`, () => codeHistory(id));
  const tone = (hash: string) => (!pinned ? "ink" : hash === pinned ? "gold" : "red");
  return (
    <Row k="Instance changes">
      {h.problem ? <ProblemNotice problem={h.problem} retry={h.reload} /> : !h.data ? <span className="muted">Reading the last 7 days</span> : <>
        {h.data.changes.length ? <ol className="changes">{h.data.changes.map((x) => <li key={x.tx + x.to}><Print hash={x.from} size={34} tone={tone(x.from)} /><Print hash={x.to} size={34} tone={tone(x.to)} /><span>{x.to === pinned ? "Back to the code you pinned," : "Replaced"} {utc(x.at)} <small>by <Hash hash={x.to} /></small></span><Tx hash={x.tx} /></li>)}</ol> : <>None since {utc(h.data.since)}.</>}
        <small>The testnet RPC server keeps about 7 days of events. Earlier changes aren't shown.</small></>}
    </Row>
  );
}
