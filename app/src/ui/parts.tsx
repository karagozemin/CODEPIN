import { useEffect, useRef, useState, type ReactNode } from "react";
import { EXPLORER } from "../lib/constants";
import type { Problem } from "../lib/errors";
import { groups, shortHash, shortId } from "../lib/format";
import { Print } from "./Print";

const PATHS = {
  copy: "M5.500 5.500v-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M3.500 5.500h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z",
  check: "m3 8.500 3.200 3.200L13 5",
  back: "M9.500 3.500 5 8l4.500 4.500",
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => <svg className="icon" viewBox="0 0 16 16" aria-hidden="true"><path d={PATHS[name]} /></svg>;

export function Copy({ text, what }: { text: string; what: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 1500); return () => clearTimeout(t); }, [done]);
  return <button type="button" className="copybtn" aria-label={done ? "Copied" : `Copy ${what}`} title={`Copy ${what}`} onClick={() => void navigator.clipboard.writeText(text).then(() => setDone(true), () => undefined)}><Icon name={done ? "check" : "copy"} /></button>;
}

/** Address, truncated, with copy and explorer link. */
export const Address = ({ id, name, full }: { id: string; name?: string; full?: boolean }) => (
  <span className="ref">{name && <span>{name}</span>}<a className="mono" href={`${EXPLORER}/${id.startsWith("C") ? "contract" : "account"}/${id}`} target="_blank" rel="noreferrer" title={id}>{full ? id : shortId(id)}</a><Copy text={id} what="address" /></span>
);
export const Hash = ({ hash }: { hash: string }) => <span className="ref"><span className="mono" title={hash}>{shortHash(hash)}</span><Copy text={hash} what="hash" /></span>;
export const Tx = ({ hash, label = "See the transaction" }: { hash: string; label?: string }) => <a className="txl" href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer" title={hash}>{label}</a>;

export type Tone = "neutral" | "ok" | "warn" | "bad" | "accent";
export const Badge = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;

export function Button({ kind = "", busy, children, ...p }: { kind?: "" | "gold" | "red" | "ink" | "text"; busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`btn ${kind} ${p.className ?? ""}`} disabled={p.disabled || busy} aria-busy={busy || undefined}>{children}</button>;
}
/** What is happening right now, next to the button that started it. */
export const Doing = ({ text }: { text: string | null }) => <p className="doing" role="status">{text && <><i className="dots" aria-hidden="true"><b /><b /><b /></i>{text}</>}</p>;

export function Notice({ tone, title, children, actions }: { tone: "bad" | "warn" | "ok" | "neutral"; title: string; children?: ReactNode; actions?: ReactNode }) {
  return <div className={`notice ${tone}`} role={tone === "bad" ? "alert" : "status"}><strong>{title}</strong>{children && <div>{children}</div>}{actions && <div className="row">{actions}</div>}</div>;
}
export const ProblemNotice = ({ problem, retry, retryLabel = "Try again" }: { problem: Problem; retry?: () => void; retryLabel?: string }) => (
  <Notice tone={problem.kind === "passkey" ? "warn" : "bad"} title={problem.title} actions={retry && <Button onClick={retry}>{retryLabel}</Button>}>{problem.detail}</Notice>
);

/** One hash: its picture, its name and all 64 digits. */
export function Code({ title, hash, tone, children }: { title: string; hash: string | null | undefined; tone: "ink" | "gold" | "red" | "idle"; children?: ReactNode }) {
  return (
    <figure className={`codecard ${tone}`}>
      <Print hash={hash} tone={tone} size={132} />
      <figcaption><strong>{title}</strong>{children}{hash ? <span className="digits mono">{groups(hash).map((g, i) => <span key={i}>{g}</span>)}<Copy text={hash} what={`${title} hash`} /></span> : <span className="muted">{hash === undefined ? "Reading from testnet" : "No contract code"}</span>}</figcaption>
    </figure>
  );
}

export const Skeleton = ({ rows = 3, label }: { rows?: number; label: string }) => <div className="skeleton" role="status" aria-label={label}>{Array.from({ length: rows }, (_, i) => <div key={i} />)}</div>;
export const Empty = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => <div className="empty"><Print hash={null} size={96} tone="idle" /><h2>{title}</h2><p>{children}</p>{action && <div className="row">{action}</div>}</div>;

/** Page heading; takes focus on navigation so keyboard and screen-reader users land here. */
export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  const h = useRef<HTMLHeadingElement>(null), first = useRef(true);
  useEffect(() => {
    document.title = `${title} · CODEPIN`;
    if (first.current) { first.current = false; if (performance.now() < 4000) return; }
    h.current?.focus({ preventScroll: true });
  }, [title]);
  return <header className="pagehead"><h1 ref={h} tabIndex={-1}>{title}</h1>{children && <div className="row">{children}</div>}</header>;
}
export const Back = ({ to, children }: { to: string; children: ReactNode }) => <a className="back" href={to}><Icon name="back" />{children}</a>;
export const Row = ({ k, children }: { k: string; children: ReactNode }) => <div className="kv"><dt>{k}</dt><dd>{children}</dd></div>;
export const More = ({ title, children }: { title: string; children: ReactNode }) => <details className="more"><summary>{title}</summary><div>{children}</div></details>;
