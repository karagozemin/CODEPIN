import { useState } from "react";
import { PAY, ROUTER } from "../lib/constants";
import { replaceRouterCode } from "../lib/demo";
import { describeCodes } from "../lib/errors";
import { formatUnits, ledgersAsTime, parseUnits, shortId } from "../lib/format";
import { installKey, leftoverRules, readSessions, revokeKey, rulesOf, useKey as swapWithKey, type SessionView } from "../lib/sessions";
import { demoOf, useApp, type AppState } from "../lib/store";
import { refreshCodes, useCodes, useLoad, useTask } from "../ui/hooks";
import { Address, Badge, Button, Code, Doing, Empty, More, Notice, PageHead, ProblemNotice, Row, Skeleton, Tx, type Tone } from "../ui/parts";
import { nameOf } from "./Approvals";

const VERDICT: Record<string, [Tone, string]> = {
  PASS: ["ok", "No issues found in the recognized rules."],
  WARN: ["warn", "Review the warnings below before using this key."],
  INCOMPLETE: ["warn", "The checker could not verify a complete set of pinned rules."],
  FAIL: ["bad", "The configuration is unsafe. Fix or revoke it."],
};
const INTRO = "A session key lets an app make small payments without asking for your passkey each time. Session Pin checks the router during authorization. A separate token rule can still allow direct transfers.";

export function SessionKeys() {
  const s = useApp();
  const view = useLoad(s.account ? `sessions:${s.account.id}` : null, () => readSessions(s.account!.id));
  const [adding, setAdding] = useState(false);
  const v = view.data, leftover = v ? leftoverRules(v) : [], installed = !!v?.check.sessionRules.length;
  if (!s.account) return <><PageHead title="Session keys" /><Empty title="No wallet yet" action={<a className="btn big gold" href="#/play">Make a wallet</a>}>{INTRO}</Empty></>;
  return (
    <>
      <PageHead title="Session keys" />
      {view.problem && <ProblemNotice problem={view.problem} retry={view.reload} />}
      {!v && !view.problem && <section className="card"><Skeleton label="Reading the account's rules" rows={4} /></section>}
      {leftover.length > 0 && <Unfinished rules={leftover} reload={view.reload} />}
      {adding && <AddKey s={s} refresh={view.reload} done={() => { setAdding(false); view.reload(); }} cancel={() => setAdding(false)} />}
      {v && installed && <Installed v={v} s={s} reload={view.reload} refreshing={view.loading} />}
      {v && !installed && !adding && !leftover.length && <Empty title="No session keys" action={demoOf(s) ? <Button kind="gold" className="big" onClick={() => setAdding(true)}>Add session key</Button> : <a className="btn big gold" href="#/play">Finish your wallet</a>}>{INTRO}</Empty>}
    </>
  );
}

function Unfinished({ rules, reload }: { rules: number[]; reload: () => void }) {
  const task = useTask();
  return (
    <>
      <Notice tone="warn" title="A session key is only partly installed or removed" actions={<Button busy={!!task.busy} onClick={() => task.run("Removing", async (say) => { try { await revokeKey([], rules, say); } finally { reload(); } })}>Remove {rules.length === 1 ? "the leftover rule" : "the leftover rules"}</Button>}>
        A key can still send tokens to the allowed recipients under rule {rules.join(", ")}, but it has no pinned rule. Remove what is left before adding another key.
      </Notice>
      <Doing text={task.busy} />
      {task.problem && <ProblemNotice problem={task.problem} />}
    </>
  );
}

function Installed({ v, s, reload, refreshing }: { v: SessionView; s: AppState; reload: () => void; refreshing: boolean }) {
  const { check, snapshot } = v;
  const task = useTask();
  const [confirm, setConfirm] = useState(false);
  const [used, setUsed] = useState<Awaited<ReturnType<typeof swapWithKey>> | null>(null);
  const targetsOf = (rules: number[]) => rules.flatMap((r) => snapshot.pinConfig[r] ?? []);
  const { code } = useCodes(targetsOf(check.sessionRules).map((t) => t.contract));
  const [tone, meaning] = VERDICT[check.verdict];
  const notes = [...check.findings, ...check.gaps, ...check.warnings];
  const busy = !!task.busy, router = demoOf(s)?.router;
  const revoke = (key: string) => task.run("Revoking", async (say) => {
    setConfirm(false);
    const r = rulesOf(key, v);
    try { await revokeKey(r.pinned, r.tokens.map((t) => t.ruleId), say); } finally { reload(); }
  });
  const use = () => task.run("Swapping with the session key", async () => { setUsed(null); setUsed(await swapWithKey(10n * 10n ** BigInt(PAY.decimals))); await refreshCodes(); });
  const replace = (to: string) => task.run(to === ROUTER.honest ? "Putting the original code back" : "Replacing the code", async () => { setUsed(null); await replaceRouterCode(to); await refreshCodes(); });
  return (
    <>
      {check.sessionKeys.map((k) => {
        const hex = k.split(":")[2] ?? k, rules = rulesOf(k, v), targets = targetsOf(rules.pinned);
        const mine = s.session?.sessionRule !== undefined && rules.pinned.includes(s.session.sessionRule);
        return (
          <section className="card keycard" key={k} aria-label={`Session key ${hex.slice(0, 8)}`}>
            {targets.map((t) => {
              const now = code(t.contract), changed = now !== undefined && !(now && t.wasmHashes.includes(now)), name = nameOf(s, t.contract);
              return (
                <div className="hero" key={t.contract}>
                  <div>
                    <p className="muted">Session key <span className="mono">{hex.slice(0, 8)}</span>{mine && ", held in this browser"}</p>
                    <h2>Can call {t.fns.join(", ")} on {name ?? shortId(t.contract)}</h2>
                    {rules.tokens.map((x) => {
                      const tk = s.tokens[x.token];
                      return <p className="lede" key={x.ruleId}>{x.spendingLimit ? <>Up to <strong>{formatUnits(x.spendingLimit.limit, tk?.decimals ?? 0)} {tk?.symbol ?? "tokens"}</strong> every {x.spendingLimit.periodLedgers.toLocaleString("en-US")} ledgers ({ledgersAsTime(x.spendingLimit.periodLedgers)}), paid only to {x.recipients ? x.recipients.map((r) => nameOf(s, r) ?? shortId(r)).join(", ") : "any address"}.</> : <><Badge tone="warn">No limit</Badge> on {tk?.symbol ?? shortId(x.token)}.</>}</p>;
                    })}
                    {changed && <div className="say bad" role="alert"><strong>Code changed since approval</strong><p>The pinned rule rejects this version of {name ?? shortId(t.contract)}. Review the new code and any remaining token permissions.</p></div>}
                    <div className="row">
                      {mine && <Button kind="gold" onClick={use} disabled={busy}>Swap 10 {PAY.code} with this key</Button>}
                      {mine && router === t.contract && now !== undefined && <Button kind={changed ? "" : "red"} onClick={() => replace(changed ? ROUTER.honest : ROUTER.malicious)} disabled={busy}>{changed ? "Put the code back" : "Replace the code"}</Button>}
                    </div>
                    <Doing text={task.busy} />
                    {used && !busy && (used.ok
                      ? <div className="say" role="status"><strong>Swap executed</strong><p>The session key signed it, with no passkey prompt. {used.hash && <Tx hash={used.hash} />}</p></div>
                      : <div className="say" role="status"><strong>Session swap unconfirmed or refused</strong><p>{describeCodes(used.errorCodes) || "The wallet could not confirm success."} Check the transaction status before trying again.</p></div>)}
                  </div>
                  <div className={`pairing ${changed ? "jam" : "fit"}`}><Code title="The code it's pinned to" hash={t.wasmHashes[0]} tone="gold" /><Code title="Running now" hash={now} tone={changed ? "red" : "ink"}>{now !== undefined && <span className={changed ? "bad" : "muted"}>{changed ? "Different" : "Same code"}</span>}</Code></div>
                </div>
              );
            })}
            <footer className="row">{!confirm ? <Button kind="text" onClick={() => setConfirm(true)} disabled={busy}>Revoke</Button> : <><p className="ask">Removes the key's {rules.pinned.length + rules.tokens.length} rules, with one passkey prompt each.</p><Button kind="red" onClick={() => revoke(k)}>Revoke key</Button><Button kind="text" onClick={() => setConfirm(false)}>Cancel</Button></>}</footer>
            {task.problem && <ProblemNotice problem={task.problem} />}
          </section>
        );
      })}
      <section className="card check" aria-labelledby="check-title">
        <header><h2 id="check-title">Configuration check</h2><Badge tone={tone}>{check.verdict}</Badge></header>
        <p>{meaning}</p>
        {notes.length > 0 && <More title={`${notes.length} ${notes.length === 1 ? "note" : "notes"}`}><ul className="notes">{notes.map((n, i) => <li key={i}><span className="mono">{n.code}</span><span>{n.message}</span></li>)}</ul></More>}
        <div className="row"><Button onClick={reload} busy={refreshing}>Check again</Button>{snapshot.ledgers && <span className="muted">Read at ledger {snapshot.ledgers.to.toLocaleString("en-US")}. The check doesn't judge whether the pinned code is safe.</span>}</div>
      </section>
    </>
  );
}

const PERIODS = [["17280", "day"], ["120960", "7 days"], ["518400", "30 days"]] as const;

function AddKey({ s, done, cancel, refresh }: { s: AppState; done: () => void; cancel: () => void; refresh: () => void }) {
  const d = demoOf(s)!;
  const task = useTask();
  const [limit, setLimit] = useState("300");
  const [period, setPeriod] = useState("17280");
  const { code } = useCodes([d.router]);
  const version = s.versions.find((v) => v.contract === d.router), now = code(d.router), raw = parseUnits(limit, PAY.decimals);
  if (!version || (now !== undefined && now !== version.wasm)) {
    const restore = version?.wasm === ROUTER.honest;
    return (
      <section className="card"><h2>{version ? "The router's code was replaced" : "The router isn't pinned"}</h2>
        <p className="lede">{version ? "A key for the code you pinned couldn't be used right now. Put the original code back first." : "A session key is tied to code you have checked. Pin the router's code first."}</p>
        <div className="row">{restore ? <Button kind="gold" className="big" busy={!!task.busy} onClick={() => task.run("Putting the original code back", async () => { await replaceRouterCode(ROUTER.honest); await refreshCodes([d.router]); })}>Put the original code back</Button> : <a className="btn big gold" href={`#/contracts/${d.router}`}>Review the router</a>}<Button kind="text" onClick={cancel}>Cancel</Button></div>
        <Doing text={task.busy} />{task.problem && <ProblemNotice problem={task.problem} />}
      </section>
    );
  }
  return (
    <form className="card form wide" aria-labelledby="add-title" noValidate onSubmit={(e) => { e.preventDefault(); if (raw) void task.run("Preparing", async (say) => { await installKey({ target: d.router, wasm: version.wasm, fn: "swap", token: d.pay, limit: raw, periodLedgers: Number(period) }, say); done(); }).then((ok) => { if (!ok) refresh(); }); }}>
      <h2 id="add-title">Let an app swap for you</h2>
      <div className="sentence"><span>Up to</span><label><span className="sr">Spending limit in {PAY.code}</span><input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} aria-invalid={!raw} aria-describedby={raw ? undefined : "lim-err"} /></label><span>{PAY.code} per</span><label><span className="sr">Period</span><select value={period} onChange={(e) => setPeriod(e.target.value)}>{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label><span>on the test router.</span></div>
      {!raw && <p className="err" id="lim-err">Enter an amount above 0 with at most {PAY.decimals} decimals.</p>}
      <p className="muted">The key is made and stored in this browser. It chooses swap arguments and can pay the router directly. The limit caps input spending. Two passkey prompts, one per rule.</p>
      <div className="row"><Button kind="gold" className="big" type="submit" busy={!!task.busy} disabled={!raw}>Add key</Button><Button kind="text" onClick={cancel} disabled={!!task.busy}>Cancel</Button></div>
      <Doing text={task.busy} />
      {task.problem && <ProblemNotice problem={task.problem} />}
      <More title="What this key will be allowed to do"><dl><Row k="Call"><span className="mono">swap</span> on <Address id={d.router} name="Test router" /></Row><Row k="Pay">{PAY.code}, only to the router</Row></dl></More>
    </form>
  );
}
