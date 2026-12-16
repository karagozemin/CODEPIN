import { EVIDENCE_URL, REPO_URL } from "./lib/config";
import { isOpen, statusOf } from "./lib/proposals";
import { demoOf, useApp } from "./lib/store";
import { STEPS, nextStep, progressOf, stepPath } from "./lib/walkthrough";
import { Approvals } from "./screens/Approvals";
import { Contracts } from "./screens/Contracts";
import { SessionKeys } from "./screens/SessionKeys";
import { Testnet } from "./screens/Testnet";
import { Address } from "./ui/parts";
import { useRoute } from "./ui/hooks";

const NAV = [["approvals", "Approvals"], ["contracts", "Contracts"], ["session-keys", "Session keys"], ["testnet", "Testnet"]] as const;

export function App() {
  const s = useApp();
  const [page = s.account ? "approvals" : "testnet", ...rest] = useRoute();
  const open = s.proposals.filter((p) => isOpen(statusOf(p, undefined))).length;
  const next = nextStep(progressOf(s));
  const guide = page !== "testnet" && s.account && demoOf(s) && next < STEPS.length;
  return (
    <div className="app">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>("h1")?.focus(); }}>Skip to content</a>
      <aside><div className="side">
        <div className="brand">CODEPIN<span className="net">Testnet</span></div>
        <nav aria-label="Main">
          {NAV.map(([id, label]) => (
            <a key={id} href={`#/${id}`} aria-current={page === id ? "page" : undefined}>{label}{id === "approvals" && open > 0 && <span className="count" aria-label={`${open} open`}>{open}</span>}</a>
          ))}
        </nav>
        <div className="side-foot">
          {s.account ? <div><div className="label">Account</div><Address id={s.account.id} /></div> : <div className="label">No account connected</div>}
          <div className="side-links"><a href={EVIDENCE_URL}>Recorded evidence</a><a href={REPO_URL} target="_blank" rel="noreferrer">Source code</a></div>
        </div>
      </div></aside>
      <main id="main">
        {guide && <div className="guide"><span>Walkthrough, step {next + 1} of {STEPS.length}:</span> <a href={`#${stepPath(next, demoOf(s)?.router)}`}>{STEPS[next].label}</a></div>}
        {page === "approvals" ? <Approvals sub={rest[0]} /> : page === "contracts" ? <Contracts id={rest[0]} /> : page === "session-keys" ? <SessionKeys /> : <Testnet />}
      </main>
    </div>
  );
}
