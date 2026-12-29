/** The walkthrough: one thing to do at a time, with the block reacting to each real transaction. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { balances } from "../lib/chain";
import { EXPLORER, PAY, RECEIVE, ROUTER } from "../lib/constants";
import { SETUP, proposeSwap, replaceRouterCode, runSetup } from "../lib/demo";
import { effectOf, receiptsOf } from "../lib/receipts";
import { checkSent, recordRefusal, signProposal, submitProposal } from "../lib/proposals";
import { demoOf, getState, setState, useApp, type Proposal } from "../lib/store";
import { createPasskey, deployAccount, fundPayer } from "../lib/wallet";
import { progressOf } from "../lib/walkthrough";
import { useScene } from "../scene/Stage";
import { Count } from "../ui/Count";
import { Logo } from "../ui/Logo";
import { Notice } from "../ui/parts";
import { Pile, Receipts } from "../ui/Receipts";
import { useTask } from "../ui/hooks";
import { play, setSound, soundOn } from "../ui/sound";
import { side } from "./Home";

const CHAPTERS = ["Wallet", "Pin", "Sign", "Attack", "Normal", "Pinned"];
type Phase = "make" | "pin" | "sign" | "attack" | "normal" | "pinned" | "end";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pairNow = () => progressOf(getState()).pair;

export function Play() {
  const s = useApp(), scene = useScene(), task = useTask();
  const p = progressOf(s), demo = demoOf(s), busy = !!task.busy;
  const [result, setResult] = useState<"normal" | "pinned" | null>(null);
  const [bal, setBal] = useState<Record<string, string> | null>(null);
  const [loud, setLoud] = useState(soundOn());
  const [list, setList] = useState(false);
  const pair = p.pair, receipts = receiptsOf(s);

  const todo: Phase = !p.setup ? "make" : !p.versionApproved ? "pin" : !p.signed ? "sign" : !p.replaced ? "attack" : !pair!.normal.outcome ? "normal" : !pair!.guarded.outcome ? "pinned" : "end";
  const phase: Phase = result ?? todo;
  const made = [s.payer?.funded, s.pendingCredential || s.account, s.account, ...SETUP.map((t) => s.demo.steps.some((x) => x.id === t.id))].filter(Boolean).length;
  const at = phase === "end" ? CHAPTERS.length : ["make", "pin", "sign", "attack", "normal", "pinned"].indexOf(phase);

  // Test XLM for network fees, and the wallet code, are fetched while the visitor reads.
  useEffect(() => { document.title = "Walkthrough · CODEPIN"; if (!getState().account) { void fundPayer().catch(() => undefined); void import("smart-account-kit").catch(() => undefined); } }, []);
  useEffect(() => { if (s.account && demo && !bal) void balances(s.account.id).then(setBal, () => undefined); }, [s.account, !!demo, bal]);

  // ---- the block follows the state
  const acting = useRef(false);
  useEffect(() => {
    if (!scene) return;
    const place = () => { const v = side(0.66); scene.setView(list && innerWidth > 900 ? { ...v, x: v.x + 0.3 } : v); };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [scene, list]);
  useEffect(() => { scene?.setLabel(demo ? `${demo.router.slice(0, 10)}…${demo.router.slice(-8)}` : ""); }, [scene, demo?.router]);
  const sync = useRef(() => {});
  sync.current = () => {
    if (!scene || acting.current) return;
    const bad = p.replaced;
    scene.setCode(bad ? ROUTER.malicious : ROUTER.honest, bad, phase === "make" ? made : 8);
    scene.setCoins(phase === "make" ? 0 : pair?.normal.outcome ? 9 : 10);
    if (phase === "make" || phase === "pin" || phase === "normal") scene.hideKey(); else scene.showKey(ROUTER.honest);
  };
  useEffect(() => sync.current(), [scene, phase, made]);

  /** Runs a step whose block animation is driven by hand. */
  const act = (label: string, fn: (say: (l: string) => void) => Promise<void>) => task.run(label, async (say) => { acting.current = true; try { await fn(say); } finally { acting.current = false; setTimeout(() => sync.current()); } });

  const make = () => task.run("Getting test funds for network fees", async (say) => {
    await fundPayer();
    if (!getState().account) {
      if (!getState().pendingCredential) { say("Waiting for your device"); await createPasskey(); }
      say("Deploying your wallet");
      await deployAccount();
    }
    await runSetup((id) => say(SETUP.find((x) => x.id === id)!.doing));
  });
  const pin = () => act("Making your key", async () => {
    await scene?.castKey(ROUTER.honest);
    setState((x) => ({ versions: [{ contract: demo!.router, wasm: ROUTER.honest, approvedAt: new Date().toISOString() }, ...x.versions.filter((v) => v.contract !== demo!.router)] }));
  });
  const sign = (mode: Proposal["mode"]) => task.run("Waiting for your passkey", async () => {
    const find = () => getState().proposals.find((x) => x.mode === mode && x.target === demo!.router && !x.discardedAt);
    await signProposal(find() ?? (await proposeSwap(mode, ROUTER.honest)));
  });
  const attack = () => act("Replacing the code", async () => { await replaceRouterCode(ROUTER.malicious); scene?.setCode(ROUTER.malicious, true); });
  const settle = async (x: Proposal) => { if (x.sent) await checkSent(x); else await submitProposal(x, true); };

  const sendNormal = () => act("Sending it to the network", async () => {
    void scene?.offerCoin(9);
    try { await settle(pairNow()!.normal); } catch (e) { void scene?.returnCoin(9); throw e; }
    const o = pairNow()!.normal.outcome;
    if (!o) { void scene?.returnCoin(9); return; }
    await scene?.takeCoin(9);
    if (o.after) setBal(o.after);
    setResult("normal");
  });
  const sendPinned = () => act("Sending it to the network", async (say) => {
    void scene?.offerCoin(8); scene?.readyKey();
    try { await settle(pairNow()!.guarded); } catch (e) { void scene?.returnCoin(8); scene?.liftKey(); throw e; }
    const o = pairNow()!.guarded.outcome;
    if (!o) { void scene?.returnCoin(8); return; }
    await scene?.drop();
    await pause(scene?.still ? 0 : 350);
    void scene?.returnCoin(8);
    setResult("pinned");
    if (o.status === "refused" && o.stage === "simulation") { say("Recording the refusal on chain"); await recordRefusal(pairNow()!.guarded); }
  });

  const problem = task.problem && <Notice tone="bad" title={task.problem.title}>{task.problem.detail}</Notice>;
  const main = (label: string, onClick: () => void, kind = "gold") => <><div className="row"><button className={`btn big ${kind}`} onClick={onClick} disabled={busy}>{label}</button></div><p className="doing" role="status">{task.busy && <><i className="dots" aria-hidden="true"><b /><b /><b /></i>{task.busy}</>}</p></>;

  const screens: Record<Phase, () => ReactNode> = {
    make: () => <>
      <h2>{made > 1 ? "Building your wallet" : "Make your wallet"}</h2>
      <p className="lede">{made > 1 ? "Each row of the block is one finished step on testnet." : "Create a passkey to approve calls from this Testnet wallet. A separate key pays fees."}</p>
      {main(made > 1 ? "Continue" : "Create with passkey", make)}
    </>,
    pin: () => <>
      <h2>This is a contract's code</h2>
      <p className="lede">Your test router swaps 1 {PAY.code} for 2 {RECEIVE.code}. Its code has a 64-digit fingerprint, and each column is one digit. Make a key that fits it.</p>
      {main("Pin this code", pin)}
    </>,
    sign: () => {
      const signed = (m: Proposal["mode"]) => s.proposals.some((x) => x.mode === m && x.target === demo!.router && !x.discardedAt && x.signed);
      const row = (m: Proposal["mode"], title: string, text: string, ready: boolean) => (
        <li className={signed(m) ? "done" : ready ? "now" : ""}><div><h3>{title}</h3><p>{text}</p></div>{signed(m) ? <span className="stamp">Signed</span> : <button className={`btn ${m === "guarded" ? "gold" : ""}`} disabled={busy || !ready} onClick={() => void sign(m)}>Sign</button>}</li>);
      return <>
        <h2>Sign one swap, two ways</h2>
        <p className="lede">Pay 100 {PAY.code}, get at least 190 {RECEIVE.code}. Nothing is sent yet.</p>
        <ul className="sigs">{row("normal", "Normal signature", "Covers the address and the amounts", true)}{row("guarded", "Pinned signature", "Also covers the code", signed("normal"))}</ul>
        <p className="doing" role="status">{task.busy && <><i className="dots" aria-hidden="true"><b /><b /><b /></i>{task.busy}</>}</p>
      </>;
    },
    attack: () => <>
      <h2>Now you're the thief</h2>
      <p className="lede">Both signatures are waiting to be sent. Swap the router's code for one that takes the {PAY.code} and pays nothing. The address won't change.</p>
      {main("Replace the code", attack, "red")}
    </>,
    normal: () => result ? <>
      <h2 className="bad">The ordinary approval</h2>
      <p className="lede">The normal approval allows the replacement router to take 100 {PAY.code} without paying you back. Check the transaction for the outcome.</p>
      <div className="row"><button className="btn big gold" onClick={() => setResult(null)}>Try the pinned one</button><TxLink hash={pair!.normal.outcome?.hash} /></div>
    </> : <>
      <h2>Send the normal signature</h2>
      <p className="lede">You signed it while the router was still honest.</p>
      {main(pair?.normal.sent ? "Check the result" : "Send it", sendNormal, pair?.normal.sent ? "gold" : "red")}
    </>,
    pinned: () => result ? <>
      <h2>The pinned approval</h2>
      <p className="lede">Route Guard checks the router against your signature. A mismatch stops the swap. Check the receipt for the outcome.</p>
      <div className="row"><button className="btn big gold" onClick={() => { setResult(null); play("done"); }} disabled={busy}>See both results</button>{pair!.guarded.outcome?.hash && <TxLink hash={pair!.guarded.outcome.hash} />}</div>
      <p className="doing" role="status">{task.busy && <><i className="dots" aria-hidden="true"><b /><b /><b /></i>{task.busy}</>}</p>
    </> : <>
      <h2>Send the pinned signature</h2>
      <p className="lede">Same swap, same replaced code. This time your key has to fit.</p>
      {main(pair?.guarded.sent ? "Check the result" : "Send it", sendPinned)}
    </>,
    end: () => <>
      <span className="stamp big">Done</span>
      <h2>Same swap, two endings</h2>
      <ul className="ends">
        <li className="bad"><span>Normal signature</span><strong>{effectOf(s, pair!.normal).replace(", nothing back", "")}</strong><TxLink hash={pair!.normal.outcome?.hash} /></li>
        <li><span>Pinned signature</span><strong>{effectOf(s, pair!.guarded)}</strong><TxLink hash={pair!.guarded.outcome?.hash} /></li>
      </ul>
      <div className="row"><button className="btn big gold" onClick={() => setList(true)}>See all {receipts.length} transactions</button><a className="btn text" href="#/approvals">Open my wallet</a></div>
      <p className="fine">V1 checks the router alone. <a href="#/review">Replay a V2 pool change</a> or <a href="#/session-keys">give an app a limited key</a>.</p>
    </>,
  };

  return (
    <div className="play">
      <header className="playbar"><Logo />
        <ol className="chapters" aria-label={`Step ${Math.min(at + 1, CHAPTERS.length)} of ${CHAPTERS.length}`}>{CHAPTERS.map((c, i) => <li key={c} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>{c}</li>)}</ol>
        <button className="btn text" aria-pressed={loud} onClick={() => { setSound(!loud); setLoud(!loud); }}>Sound {loud ? "on" : "off"}</button>
        {s.account && <a className="btn" href="#/approvals">Wallet</a>}
      </header>
      <main className="act on"><div className="copy" key={`${phase}${result ?? ""}`}>{screens[phase]()}{problem}</div></main>
      <footer className="dock">
        {bal && demo && <div className="purse" aria-label="Wallet balance"><span><Count raw={BigInt(bal[demo.pay] ?? 0)} decimals={PAY.decimals} /> {PAY.code}</span><span><Count raw={BigInt(bal[demo.receive] ?? 0)} decimals={RECEIVE.decimals} /> {RECEIVE.code}</span></div>}
        <Pile items={receipts} hold={busy && phase !== "make"} done={phase === "end"} open={list} onOpen={() => setList(!list)} />
      </footer>
      <Receipts items={receipts} done={phase === "end"} open={list} onClose={() => setList(false)} />
    </div>
  );
}

const TxLink = ({ hash }: { hash?: string }) => hash ? <a className="txl" href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer">See the transaction</a> : null;
