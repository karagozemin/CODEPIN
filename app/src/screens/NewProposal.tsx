import { useEffect, useState } from "react";
import { HINT, parseArg } from "../lib/args";
import { lookup } from "../lib/contracts";
import { shortHash, shortId } from "../lib/format";
import { createProposal, type Draft } from "../lib/proposals";
import { useApp } from "../lib/store";
import { Button, Empty, Hash, PageHead, ProblemNotice, Skeleton } from "../ui/parts";
import { go, useLoad, useTask } from "../ui/hooks";
import { nameOf } from "./Approvals";

export function NewProposal() {
  const s = useApp();
  const task = useTask();
  const [contract, setContract] = useState(s.versions[0]?.contract ?? "");
  const [fn, setFn] = useState("");
  const [mode, setMode] = useState<Draft["mode"]>("guarded");
  const [vals, setVals] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);
  const info = useLoad(contract || null, () => lookup(contract));
  const version = s.versions.find((v) => v.contract === contract);
  const fns = info.data?.functions ?? [];
  const f = fns.find((x) => x.name === fn);
  useEffect(() => { const first = fns.find((x) => x.supported && x.inputs.length) ?? fns[0]; setFn((c) => (fns.some((x) => x.name === c) ? c : first?.name ?? "")); }, [info.data]);
  useEffect(() => { setVals({}); setTried(false); }, [contract, fn]);

  if (!s.versions.length) {
    return (
      <>
        <PageHead title="New proposal" />
        <Empty title="No approved contracts" action={<a className="btn primary" href="#/contracts">Look up a contract</a>}>A proposal names the code it was approved for. Look up the contract and approve its current version first.</Empty>
      </>
    );
  }
  const changed = !!info.data && info.data.wasm !== version?.wasm;
  const parsed = f?.inputs.map((i) => ({ i, r: parseArg(i.type, vals[i.name] ?? "") })) ?? [];
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!f || !version || changed || parsed.some((x) => "error" in x.r)) return;
    void task.run("Checking the call with the network", async () => {
      const p = await createProposal({ mode, target: contract, fn, approvedWasm: version.wasm, args: parsed.map(({ i, r }) => ({ name: i.name, type: i.type, val: (r as { val: never }).val })) });
      go(`/approvals/${p.id}`);
    });
  };
  return (
    <>
      <PageHead title="New proposal" />
      <form className="form" onSubmit={submit} noValidate>
        <label className="field"><span>Contract</span>
          <select value={contract} onChange={(e) => setContract(e.target.value)}>{s.versions.map((v) => <option key={v.contract} value={v.contract}>{nameOf(s, v.contract) ?? "Contract"} {shortId(v.contract)}, approved code {shortHash(v.wasm)}</option>)}</select>
        </label>
        {info.problem && <ProblemNotice problem={info.problem} retry={info.reload} />}
        {info.loading && !info.data && <Skeleton label="Reading the contract" rows={2} />}
        {changed && <ProblemNotice problem={{ kind: "other", title: "Code changed since approval", detail: "This contract no longer runs the version you approved. Review the new code in Contracts before proposing a call." }} />}
        {info.data && !changed && (
          <>
            <label className="field"><span>Function</span>
              <select value={fn} onChange={(e) => setFn(e.target.value)} className="mono">{fns.map((x) => <option key={x.name}>{x.name}</option>)}</select>
            </label>
            {f && !f.supported && <p className="muted">This function takes an argument type that this form can't edit.</p>}
            {f?.supported && parsed.map(({ i, r }) => {
              const err = tried && "error" in r ? r.error : undefined;
              return (
                <div className="field" key={i.name}>
                  <label htmlFor={`a-${i.name}`}><span className="mono">{i.name}</span> <span className="muted">{i.type}</span></label>
                  <div className="inputrow">
                    <input id={`a-${i.name}`} className="mono" value={vals[i.name] ?? ""} placeholder={HINT[i.type]} aria-invalid={!!err} aria-describedby={err ? `e-${i.name}` : undefined} spellCheck={false} autoComplete="off" onChange={(e) => setVals({ ...vals, [i.name]: e.target.value })} />
                    {i.type === "address" && <Button onClick={() => setVals({ ...vals, [i.name]: s.account!.id })}>This account</Button>}
                  </div>
                  {err && <p className="err" id={`e-${i.name}`}>{err}</p>}
                </div>
              );
            })}
            <fieldset className="field"><legend>Authorization</legend>
              <label className="radio"><input type="radio" name="mode" checked={mode === "guarded"} onChange={() => setMode("guarded")} /><span><strong>Code-checked</strong><small>Runs only if the contract still has the approved code. {version && <Hash hash={version.wasm} />}</small></span></label>
              <label className="radio"><input type="radio" name="mode" checked={mode === "normal"} onChange={() => setMode("normal")} /><span><strong>Normal</strong><small>Runs on whatever code the contract has at that moment.</small></span></label>
            </fieldset>
            {task.problem && <ProblemNotice problem={task.problem} />}
            <div className="actions"><Button kind="primary" type="submit" busy={!!task.busy} disabled={!f?.supported}>Create proposal</Button><a className="btn secondary" href="#/approvals">Cancel</a><span className="muted" role="status">{task.busy}</span></div>
          </>
        )}
      </form>
    </>
  );
}
