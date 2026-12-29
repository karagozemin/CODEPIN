/** The wallet: navigation, account menu and the three pages. */
import { useEffect, useState } from "react";
import { EVIDENCE_URL } from "../lib/constants";
import { shortId } from "../lib/format";
import { isOpen, statusOf } from "../lib/proposals";
import { demoOf, resetState, useApp } from "../lib/store";
import { STEPS, nextStep, progressOf } from "../lib/walkthrough";
import { Logo } from "../ui/Logo";
import { Address, Button, Row } from "../ui/parts";
import { go } from "../ui/route";
import { Approvals } from "./Approvals";
import { Contracts } from "./Contracts";
import { SessionKeys } from "./SessionKeys";

const NAV = [["approvals", "Approvals"], ["contracts", "Contracts"], ["session-keys", "Session keys"]] as const;

export function Wallet({ page, rest }: { page: string; rest: string[] }) {
  const s = useApp();
  const open = s.proposals.filter((p) => isOpen(statusOf(p, undefined))).length;
  const next = nextStep(progressOf(s));
  return (
    <div className="wallet">
      <header className="topbar">
        <Logo />
        <nav aria-label="Main">{NAV.map(([id, label]) => <a key={id} href={`#/${id}`} aria-current={page === id ? "page" : undefined}>{label}{id === "approvals" && open > 0 && <span className="count" aria-label={`${open} open`}>{open}</span>}</a>)}</nav>
        {s.account ? <Account /> : <a className="btn gold" href="#/play">Make a wallet</a>}
      </header>
      <main className="page" key={page}>
        {s.account && next < STEPS.length && <a className="resume" href="#/play"><span><strong>{demoOf(s) ? "You left the walkthrough halfway." : "Your wallet isn't ready yet."}</strong> Next: {STEPS[next].label.toLowerCase()}.</span><span className="btn ink">Continue</span></a>}
        {page === "contracts" ? <Contracts id={rest[0]} /> : page === "session-keys" ? <SessionKeys /> : <Approvals sub={rest[0]} />}
      </main>
    </div>
  );
}

function Account() {
  const s = useApp();
  const [open, setOpen] = useState(false), [sure, setSure] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element).closest(".account")) { setOpen(false); setSure(false); } };
    addEventListener("keydown", close); addEventListener("pointerdown", close);
    return () => { removeEventListener("keydown", close); removeEventListener("pointerdown", close); };
  }, [open]);
  return (
    <div className="account">
      <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}><span className="mono">{shortId(s.account!.id)}</span><span className="net">Testnet</span></button>
      {open && <div className="menu">
        <dl><Row k="Wallet"><Address id={s.account!.id} /></Row>{s.payer && <Row k="Fee key"><Address id={s.payer.publicKey} /></Row>}<Row k="Passkey for">{location.hostname}</Row></dl>
        <p className="muted">Approvals, pinned versions and testnet-only keys are stored in this browser. Your authenticator manages the passkey.</p>
        <div className="row"><a href="#/play">Walkthrough</a><a href={EVIDENCE_URL}>Recorded evidence</a></div>
        {!sure ? <Button onClick={() => setSure(true)}>Start over</Button> : <><p>This clears the wallet and approvals from this browser. It does not revoke signed entries or on-chain session rules.</p><div className="row"><Button kind="red" onClick={() => { resetState(); go("/play"); }}>Forget and start over</Button><Button kind="text" onClick={() => setSure(false)}>Cancel</Button></div></>}
      </div>}
    </div>
  );
}
