import { useState } from "react";
import { PAY, ROUTER } from "../lib/config";
import { describeCodes } from "../lib/errors";
import { formatUnits, ledgersAsTime, parseUnits, shortId } from "../lib/format";
import { installKey, readSessions, revokeKey, useKey as swapWithKey, type SessionView } from "../lib/sessions";
import { demoOf, useApp, type AppState } from "../lib/store";
import { Address, Badge, Button, Empty, Hash, HashDiff, Notice, PageHead, ProblemNotice, Row, Skeleton, Tx, type Tone } from "../ui/parts";
import { refreshCodes, useCodes, useLoad, useTask } from "../ui/hooks";
import { nameOf } from "./Approvals";

const VERDICT: Record<string, [Tone, string]> = {
  PASS: ["ok", "Everything was read. Nothing unsafe and nothing to review."],
  WARN: ["warn", "Everything was read and nothing unsafe was found. Review the points below."],
  INCOMPLETE: ["warn", "Some of the configuration couldn't be read, so something unsafe could have been missed."],
  FAIL: ["bad", "The configuration is unsafe. Fix or revoke it."],
};

export function SessionKeys() {
  const s = useApp();
  const view = useLoad(s.account ? `sessions:${s.account.id}` : null, () => readSessions(s.account!.id));
  const [adding, setAdding] = useState(false);
  const v = view.data;
  const tokenOnly = s.session && s.session.sessionRule === undefined && s.session.tokenRule !== undefined ? s.session.tokenRule : undefined;
  const installed = !!v?.check.sessionRules.length;
  if (!s.account) {
    return <><PageHead title="Session keys" /><Empty title="No account connected" action={<a className="btn primary" href="#/testnet">Create a testnet account</a>}>A session key can call chosen functions on chosen contract versions without a passkey prompt each time.</Empty></>;
  }
  return (
    <>
      <PageHead title="Session keys">{v && !installed && !adding && tokenOnly === undefined && demoOf(s) && <Button onClick={() => setAdding(true)}>Add session key</Button>}</PageHead>
      {view.problem && <ProblemNotice problem={view.problem} retry={view.reload} />}
      {!v && !view.problem && <section className="panel"><Skeleton label="Reading the account's rules" rows={4} /></section>}
      {tokenOnly !== undefined && v && <Unfinished rule={tokenOnly} reload={view.reload} />}
      {adding && <AddKey s={s} done={() => { setAdding(false); view.reload(); }} cancel={() => setAdding(false)} />}
      {v && installed && <Installed v={v} s={s} reload={view.reload} refreshing={view.loading} />}
      {v && !installed && !adding && tokenOnly === undefined && (
        <Empty title="No session keys" action={demoOf(s) ? <Button kind="primary" onClick={() => setAdding(true)}>Add session key</Button> : <a className="btn primary" href="#/testnet">Finish the testnet setup</a>}>
          A session key can call chosen functions on chosen contract versions without a passkey prompt each time. If the contract's code changes, the key stops working for it.
        </Empty>
      )}
    </>
  );
}

function Unfinished({ rule, reload }: { rule: number; reload: () => void }) {
  const task = useTask();
  return (
    <>
      <Notice tone="warn" title="A session key is only half installed" actions={<><Button busy={!!task.busy} onClick={() => task.run("Removing", async (say) => { await revokeKey(undefined, [rule], say); reload(); })}>Remove the leftover rule</Button><span role="status" className="muted">{task.busy}</span></>}>
        Its token rule (rule {rule}) exists, but the pinned rule wasn't added. Remove the leftover rule, then add the key again.
      </Notice>
      {task.problem && <ProblemNotice problem={task.problem} />}
    </>
  );
}

function Installed({ v, s, reload, refreshing }: { v: SessionView; s: AppState; reload: () => void; refreshing: boolean }) {
  const { check, snapshot } = v;
  const task = useTask();
  const [confirm, setConfirm] = useState(false);
  const [used, setUsed] = useState<Awaited<ReturnType<typeof swapWithKey>> | null>(null);
  const targets = check.sessionRules.flatMap((r) => (snapshot.pinConfig[r] ?? []).map((t) => ({ ...t, rule: r })));
  const { code } = useCodes(targets.map((t) => t.contract));
  const [tone, meaning] = VERDICT[check.verdict];
  const notes = [...check.findings, ...check.gaps, ...check.warnings];
  const mine = s.session?.sessionRule !== undefined && check.sessionRules.includes(s.session.sessionRule);
  const revoke = () => task.run("Revoking", async (say) => { setConfirm(false); await revokeKey(check.sessionRules[0], check.tokenRules.map((t) => t.ruleId), say); reload(); });
  const use = () => task.run("Swapping with the session key", async () => { setUsed(null); setUsed(await swapWithKey(10n * 10n ** BigInt(PAY.decimals))); await refreshCodes(); });
  return (
    <>
      {check.sessionKeys.map((k) => {
        const hex = k.split(":")[2] ?? k;
        return (
          <section className="panel" key={k} aria-labelledby="k-title">
            <div className="detail-head"><h2 id="k-title">Session key <span className="mono">{hex.slice(0, 8)}…</span></h2>{mine && <span className="muted">Held in this browser</span>}</div>
            <div className="tablewrap"><table className="data">
              <caption>Can call</caption>
              <thead><tr><th>Contract</th><th>Functions</th><th>Required code</th><th>Running now</th></tr></thead>
              <tbody>{targets.map((t) => {
                const now = code(t.contract);
                return <tr key={t.contract}><td><Address id={t.contract} name={nameOf(s, t.contract)} /></td><td className="mono">{t.fns.join(", ")}</td><td>{t.wasmHashes.map((h) => <Hash key={h} hash={h} />)}</td><td>{now === undefined ? <span className="muted">Checking</span> : now && t.wasmHashes.includes(now) ? <Badge tone="ok">Same code</Badge> : <Badge tone="bad">Code changed</Badge>}</td></tr>;
              })}</tbody>
            </table></div>
            {targets.filter((t) => { const n = code(t.contract); return n !== undefined && !(n && t.wasmHashes.includes(n)); }).map((t) => (
              <div className="notice bad" role="alert" key={t.contract}><div className="notice-title">Code changed since approval</div><div className="notice-body">The account refuses this key for {nameOf(s, t.contract) ?? shortId(t.contract)} until you revoke it and add a key for the new version.</div><HashDiff approved={t.wasmHashes[0]} current={code(t.contract) ?? null} /></div>
            ))}
            <div className="tablewrap"><table className="data">
              <caption>Can spend</caption>
              <thead><tr><th>Token</th><th>Limit</th><th>Period</th><th>Only to</th></tr></thead>
              <tbody>{check.tokenRules.map((t) => {
                const k = s.tokens[t.token];
                return <tr key={t.ruleId}><td><Address id={t.token} name={k?.symbol} /></td><td>{t.spendingLimit ? `${formatUnits(t.spendingLimit.limit, k?.decimals ?? 0)} ${k?.symbol ?? ""}` : <Badge tone="warn">No limit</Badge>}</td><td>{t.spendingLimit ? <>{t.spendingLimit.periodLedgers.toLocaleString("en-US")} ledgers <span className="muted">({ledgersAsTime(t.spendingLimit.periodLedgers)})</span></> : "n/a"}</td><td>{t.recipients ? t.recipients.map((r) => <Address key={r} id={r} name={nameOf(s, r)} />) : "Any address"}</td></tr>;
              })}</tbody>
            </table></div>
            <div className="actions">
              {mine && <Button onClick={use} busy={task.busy?.startsWith("Swapping")} disabled={!!task.busy}>Swap 10 {PAY.code} with this key</Button>}
              {!confirm ? <Button kind="danger" onClick={() => setConfirm(true)} disabled={!!task.busy}>Revoke</Button>
                : <><span>Removes the key's {1 + check.tokenRules.length} rules, with one passkey prompt each.</span><Button kind="danger" onClick={revoke}>Revoke key</Button><Button kind="quiet" onClick={() => setConfirm(false)}>Cancel</Button></>}
              <span className="muted" role="status">{task.busy}</span>
            </div>
            {task.problem && <ProblemNotice problem={task.problem} />}
            {used && (used.ok
              ? <Notice tone="neutral" title="Swap executed" actions={used.hash && <Tx hash={used.hash} />}>The session key signed it. No passkey prompt was needed.</Notice>
              : <Notice tone="ok" title="The account refused the session key">{describeCodes(used.errorCodes) || "The network rejected the call."} No tokens moved and no transaction was sent.</Notice>)}
          </section>
        );
      })}
      <section className="panel" aria-labelledby="check-title">
        <div className="detail-head"><h2 id="check-title">Configuration check</h2><Badge tone={tone}>{check.verdict}</Badge></div>
        <p>{meaning}</p>
        {notes.length > 0 && <ul className="notes">{notes.map((n, i) => <li key={i}><span className="mono code">{n.code}</span><span>{n.message}</span></li>)}</ul>}
        <div className="actions"><Button onClick={reload} busy={refreshing}>Check again</Button>{snapshot.ledgers && <span className="muted">Read at ledger {snapshot.ledgers.to.toLocaleString("en-US")}. The check doesn't judge whether the pinned code is safe.</span>}</div>
      </section>
    </>
  );
}

const PERIODS = [["17280", "1 day"], ["120960", "7 days"], ["518400", "30 days"]] as const;

function AddKey({ s, done, cancel }: { s: AppState; done: () => void; cancel: () => void }) {
  const d = demoOf(s)!;
  const task = useTask();
  const [limit, setLimit] = useState("300");
  const [period, setPeriod] = useState("17280");
  const { code } = useCodes([d.router]);
  const version = s.versions.find((v) => v.contract === d.router);
  const now = code(d.router);
  const raw = parseUnits(limit, PAY.decimals);
  if (!version || (now !== undefined && now !== version.wasm)) {
    return <Notice tone="warn" title={version ? "Code changed since approval" : "The router isn't approved"} actions={<><a className="btn primary" href={version?.wasm === ROUTER.honest ? "#/testnet" : `#/contracts/${d.router}`}>{version ? "Restore the original code" : "Review the router"}</a><Button onClick={cancel}>Cancel</Button></>}>{version ? "The router doesn't run the version you approved, so a key for that version couldn't be used." : "A session key is tied to an approved code version. Approve the router's current code first."}</Notice>;
  }
  return (
    <form className="panel form" aria-labelledby="add-title" noValidate onSubmit={(e) => { e.preventDefault(); if (raw) void task.run("Preparing", async (say) => { await installKey({ target: d.router, wasm: version.wasm, fn: "swap", token: d.pay, limit: raw, periodLedgers: Number(period) }, say); done(); }); }}>
      <h2 id="add-title">Add session key</h2>
      <dl><Row k="Can call"><span className="mono">swap</span> on <Address id={d.router} name="Test router" /></Row><Row k="Required code"><Hash hash={version.wasm} /></Row><Row k="Can pay"><Address id={d.pay} name={PAY.code} /> only to the router</Row></dl>
      <div className="fieldrow">
        <div className="field"><label htmlFor="lim">Spending limit ({PAY.code})</label><input id="lim" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} aria-invalid={!raw} aria-describedby={raw ? undefined : "lim-err"} />{!raw && <p className="err" id="lim-err">Enter an amount above 0 with at most {PAY.decimals} decimals.</p>}</div>
        <label className="field"><span>Per</span><select value={period} onChange={(e) => setPeriod(e.target.value)}>{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <p className="muted">The key is created in this browser and stored here. Adding it needs two passkey prompts, one per rule. It can choose any swap arguments, so the spending limit is what caps a loss.</p>
      {task.problem && <ProblemNotice problem={task.problem} />}
      <div className="actions"><Button kind="primary" type="submit" busy={!!task.busy} disabled={!raw}>Add key</Button><Button onClick={cancel} disabled={!!task.busy}>Cancel</Button><span className="muted" role="status">{task.busy}</span></div>
    </form>
  );
}
