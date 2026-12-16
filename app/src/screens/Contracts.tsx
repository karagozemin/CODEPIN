import { useEffect, useState } from "react";
import { GUARD, PIN } from "../lib/config";
import { attestation, codeHistory, isContractId, lookup, type ContractInfo } from "../lib/contracts";
import { utc } from "../lib/format";
import { demoOf, setState, useApp, type ApprovedVersion } from "../lib/store";
import { Address, Badge, Button, Copy, Empty, Hash, HashDiff, Notice, PageHead, ProblemNotice, Row, Skeleton, Tx } from "../ui/parts";
import { go, useCodes, useLoad } from "../ui/hooks";
import { nameOf } from "./Approvals";

export function Contracts({ id }: { id?: string }) {
  const s = useApp();
  const [text, setText] = useState(id ?? "");
  const [bad, setBad] = useState(false);
  useEffect(() => { if (id) { setText(id); setBad(false); } }, [id]);
  const { code } = useCodes(s.versions.map((v) => v.contract));
  const router = demoOf(s)?.router;
  const valid = !!id && isContractId(id);
  return (
    <>
      <PageHead title="Contracts" />
      <form className="lookup" role="search" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); setBad(!isContractId(t)); if (isContractId(t)) go(`/contracts/${t}`); }} noValidate>
        <label htmlFor="cid">Contract ID</label>
        <div className="inputrow">
          <input id="cid" className="mono" value={text} onChange={(e) => { setText(e.target.value); setBad(false); }} placeholder="C…" spellCheck={false} autoComplete="off" aria-invalid={bad} aria-describedby={bad ? "cid-err" : undefined} />
          <Button kind="primary" type="submit">Look up</Button>
        </div>
        {bad && <p className="err" id="cid-err">That isn't a contract ID. It starts with C and has 56 characters.</p>}
        <div className="suggest">
          {router && <a href={`#/contracts/${router}`}>Test router</a>}
          <a href={`#/contracts/${GUARD.id}`}>CODEPIN guard</a>
          <a href={`#/contracts/${PIN.id}`}>CODEPIN pin</a>
        </div>
      </form>
      {id && !valid && !bad && <Notice tone="bad" title="That isn't a contract ID">It starts with C and has 56 characters.</Notice>}
      {valid && <ContractView key={id} id={id} />}
      <section className="panel">
        <h2>Approved versions</h2>
        {!s.versions.length ? (
          <Empty title="No versions approved">Look up a contract, review its code, then approve the version you want proposals and session keys to require.</Empty>
        ) : (
          <div className="tablewrap"><table className="data">
            <thead><tr><th>Contract</th><th>Approved code</th><th>Status</th><th>Approved</th><th><span className="sr">Actions</span></th></tr></thead>
            <tbody>{s.versions.map((v) => {
              const now = code(v.contract);
              return (
                <tr key={v.contract}>
                  <td><Address id={v.contract} name={nameOf(s, v.contract)} /></td>
                  <td><Hash hash={v.wasm} /></td>
                  <td>{now === undefined ? <span className="muted">Checking</span> : now === v.wasm ? <Badge tone="ok">Same code</Badge> : <Badge tone="bad">Code changed</Badge>}</td>
                  <td className="muted">{utc(v.approvedAt)}</td>
                  <td className="right"><a href={`#/contracts/${v.contract}`}>Review</a></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

const approve = (v: ApprovedVersion) => setState((s) => ({ versions: [v, ...s.versions.filter((x) => x.contract !== v.contract)] }));
const unapprove = (contract: string) => setState((s) => ({ versions: s.versions.filter((x) => x.contract !== contract) }));

function ContractView({ id }: { id: string }) {
  const s = useApp();
  const { code } = useCodes([id]);
  const live = code(id);
  // Look up again when the watched code changes while the page is open.
  const info = useLoad(`${id}:${live ?? ""}`, () => lookup(id));
  const c = info.data;
  if (info.problem && !c) return <ProblemNotice problem={info.problem} retry={info.problem.title === "Contract not found" ? undefined : info.reload} />;
  if (!c) return <section className="panel"><Skeleton label="Reading the contract from testnet" rows={5} /></section>;
  const approved = s.versions.find((v) => v.contract === id);
  const changed = !!approved && approved.wasm !== c.wasm;
  return (
    <section className="panel" aria-labelledby="c-title">
      <div className="detail-head"><h2 id="c-title">{nameOf(s, id) ?? (id === PIN.id ? "CODEPIN pin" : "Contract")}</h2>
        {approved && (changed ? <Badge tone="bad">Code changed</Badge> : <Badge tone="ok">Approved</Badge>)}</div>
      {changed && <div className="notice bad" role="alert"><div className="notice-title">Code changed since approval</div><div className="notice-body">You approved this contract on {utc(approved.approvedAt)}. It runs different code now. Code-checked proposals for the approved version will be refused.</div><HashDiff approved={approved.wasm} current={c.wasm} /></div>}
      <dl>
        <Row k="Contract ID"><Address id={id} full /></Row>
        <Row k="Current code">{c.wasm ? <span className="ref"><span className="mono wrap">{c.wasm}</span><Copy text={c.wasm} what="hash" /></span> : "Stellar asset contract. Its code is part of the network, so it has no Wasm hash."}</Row>
        {c.wasm && <AttestationRow c={c} />}
        {c.functions.length > 0 && <Row k="Functions"><span className="fnlist mono">{c.functions.map((f) => f.name).join(", ")}</span></Row>}
      </dl>
      {c.wasm && (
        <div className="actions">
          {(!approved || changed) && <Button kind={changed ? "secondary" : "primary"} onClick={() => approve({ contract: id, wasm: c.wasm!, approvedAt: new Date().toISOString() })}>{changed ? "Approve the new version" : "Approve this version"}</Button>}
          {approved && !changed && s.account && <a className="btn secondary" href="#/approvals/new">New proposal</a>}
          {approved && <Button onClick={() => unapprove(id)}>Remove approval</Button>}
          {!approved && <span className="muted">Saves this hash in your browser. New proposals for the contract will require it.</span>}
        </div>
      )}
      {c.wasm && <History id={id} codeKey={c.wasm} />}
    </section>
  );
}

function AttestationRow({ c }: { c: ContractInfo }) {
  const a = useLoad(`att:${c.wasm}`, () => attestation(c.wasm!, c.meta));
  const d = a.data;
  return (
    <Row k="Build attestation">
      {!d ? <span className="muted">Checking GitHub</span> : d.state === "found" ? (
        <><Badge tone="ok">Found</Badge> Built by <a href={`https://github.com/${d.repo}`} target="_blank" rel="noreferrer">{d.repo}</a>. Latest matching build: commit <a className="mono" href={`https://github.com/${d.repo}/commit/${d.commit}`} target="_blank" rel="noreferrer">{d.commit.slice(0, 7)}</a>, <a href={d.run} target="_blank" rel="noreferrer">CI run</a>.
          <small>GitHub's statement, read but not signature-checked here. It says who built the code, not that the code is safe.</small></>
      ) : d.state === "none" ? <><Badge>None</Badge> {d.reason}</> : <><Badge tone="warn">Not checked</Badge> {d.reason} <Button kind="quiet" onClick={a.reload}>Try again</Button></>}
    </Row>
  );
}

function History({ id, codeKey }: { id: string; codeKey: string }) {
  const h = useLoad(`${id}:${codeKey}`, () => codeHistory(id));
  return (
    <div className="history">
      <h3>Recent code changes</h3>
      {h.problem && <ProblemNotice problem={h.problem} retry={h.reload} />}
      {!h.data && !h.problem && <Skeleton label="Reading code changes" rows={2} />}
      {h.data && (h.data.changes.length ? (
        <div className="tablewrap"><table className="data">
          <thead><tr><th>Ledger closed</th><th>From</th><th>To</th><th><span className="sr">Transaction</span></th></tr></thead>
          <tbody>{h.data.changes.map((x) => <tr key={x.tx + x.to}><td>{utc(x.at)}</td><td><Hash hash={x.from} /></td><td><Hash hash={x.to} /></td><td className="right"><Tx hash={x.tx} label="" /></td></tr>)}</tbody>
        </table></div>
      ) : <p>No code changes since {utc(h.data.since)}.</p>)}
      {h.data && <p className="muted">The testnet RPC server keeps about 7 days of events. Earlier changes aren't shown.</p>}
    </div>
  );
}
