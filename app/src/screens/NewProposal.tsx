import { useEffect, useState } from "react";
import { HINT, parseArg } from "../lib/args";
import { lookup } from "../lib/contracts";
import { shortId } from "../lib/format";
import { createProposal, type Draft } from "../lib/proposals";
import { useApp } from "../lib/store";
import { Back, Button, Doing, Empty, Hash, PageHead, ProblemNotice, Skeleton } from "../ui/parts";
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
        <PageHead title="New approval" />
        <Empty title="No pinned contracts" action={<a className="btn big gold" href="#/contracts">Look up a contract</a>}>An approval is tied to code you have checked. Look up a contract and pin its code first.</Empty>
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
      <Back to="#/approvals">Approvals</Back>
      <PageHead title="New approval" />
      <form className="form card" onSubmit={submit} noValidate>
        <label className="field"><span>Contract</span>
          <select value={contract} onChange={(e) => setContract(e.target.value)}>{s.versions.map((v) => <option key={v.contract} value={v.contract}>{nameOf(s, v.contract) ?? "Contract"} {shortId(v.contract)}</option>)}</select>
        </label>
        {info.problem && <ProblemNotice problem={info.problem} retry={info.reload} />}
        {info.loading && !info.data && <Skeleton label="Reading the contract" rows={2} />}
        {changed && <ProblemNotice problem={{ kind: "other", title: "Code changed since approval", detail: "This contract no longer runs the code you pinned. Review the new code in Contracts first." }} />}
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
            <fieldset className="field"><legend>How should it be signed?</legend>
              <label className="radio"><input type="radio" name="mode" checked={mode === "guarded"} onChange={() => setMode("guarded")} /><span><strong>Pinned</strong><small>Runs only on the code you checked. {version && <Hash hash={version.wasm} />}</small></span></label>
              <label className="radio"><input type="radio" name="mode" checked={mode === "normal"} onChange={() => setMode("normal")} /><span><strong>Normal</strong><small>Runs on whatever code the contract has by then.</small></span></label>
            </fieldset>
            {task.problem && <ProblemNotice problem={task.problem} />}
            <div className="row"><Button kind="gold" className="big" type="submit" busy={!!task.busy} disabled={!f?.supported}>Continue</Button></div><Doing text={task.busy} />
          </>
        )}
      </form>
    </>
  );
}
