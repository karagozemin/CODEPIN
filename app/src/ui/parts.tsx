import { useEffect, useRef, useState, type ReactNode } from "react";
import { EXPLORER } from "../lib/config";
import type { Problem } from "../lib/errors";
import { groups, shortHash, shortId } from "../lib/format";

const PATHS = {
  copy: "M5.5 5.500V3.500a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M3.500 5.500h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z",
  check: "m3 8.500 3.200 3.200L13 5",
  out: "M9.500 2.500h4v4M13.200 2.800 7.500 8.500M11.500 9v3.500a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1H7",
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="icon" viewBox="0 0 16 16" aria-hidden="true"><path d={PATHS[name]} /></svg>
);

export function Copy({ text, what }: { text: string; what: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button type="button" className="iconbtn" aria-label={done ? "Copied" : `Copy ${what}`} title={`Copy ${what}`}
      onClick={() => void navigator.clipboard.writeText(text).then(() => setDone(true), () => undefined)}>
      <Icon name={done ? "check" : "copy"} />
    </button>
  );
}

/** Address, truncated, with copy and explorer link. */
export function Address({ id, name, full }: { id: string; name?: string; full?: boolean }) {
  const path = id.startsWith("C") ? "contract" : "account";
  return (
    <span className="ref">
      {name && <span className="refname">{name}</span>}
      <a className="mono" href={`${EXPLORER}/${path}/${id}`} target="_blank" rel="noreferrer" title={id}>{full ? id : shortId(id)}</a>
      <Copy text={id} what="address" />
    </span>
  );
}
export const Hash = ({ hash }: { hash: string }) => (
  <span className="ref"><span className="mono" title={hash}>{shortHash(hash)}</span><Copy text={hash} what="hash" /></span>
);
export const Tx = ({ hash, label }: { hash: string; label?: string }) => (
  <a className="txlink" href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer">
    {label ?? "Transaction"} <span className="mono">{hash.slice(0, 8)}…</span><Icon name="out" />
  </a>
);

export type Tone = "neutral" | "ok" | "warn" | "bad" | "accent";
export const Badge = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;

export function Button({ kind = "secondary", busy, children, ...p }: { kind?: "primary" | "secondary" | "danger" | "quiet"; busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`btn ${kind}`} disabled={p.disabled || busy} aria-busy={busy || undefined}>{busy && <span className="spin" aria-hidden="true" />}{children}</button>;
}

export function Notice({ tone, title, children, actions }: { tone: "bad" | "warn" | "ok" | "neutral"; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={`notice ${tone}`} role={tone === "bad" ? "alert" : "status"}>
      <div className="notice-title">{title}</div>
      {children && <div className="notice-body">{children}</div>}
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}
export const ProblemNotice = ({ problem, retry, retryLabel = "Try again" }: { problem: Problem; retry?: () => void; retryLabel?: string }) => (
  <Notice tone={problem.kind === "passkey" ? "warn" : "bad"} title={problem.title} actions={retry && <Button onClick={retry}>{retryLabel}</Button>}>{problem.detail}</Notice>
);

/** The approved hash and the one running now, aligned so they can be compared. */
export function HashDiff({ approved, current }: { approved: string; current: string | null }) {
  const a = groups(approved), b = current ? groups(current) : [];
  const line = (g: string[], other: string[]) => g.map((x, i) => <span key={i} className={x === other[i] ? undefined : "diff"}>{x}</span>);
  return (
    <dl className="hashdiff">
      <div><dt>Approved</dt><dd className="mono">{line(a, a)}</dd><Copy text={approved} what="approved hash" /></div>
      <div className="now"><dt>Running now</dt><dd className="mono">{current ? line(b, a) : "No contract code"}</dd>{current && <Copy text={current} what="current hash" />}</div>
    </dl>
  );
}

export const Skeleton = ({ rows = 3, label }: { rows?: number; label: string }) => (
  <div className="skeleton" role="status" aria-label={label}>{Array.from({ length: rows }, (_, i) => <div key={i} />)}</div>
);

export const Empty = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <div className="empty"><h2>{title}</h2><p>{children}</p>{action}</div>
);

/** Page heading; takes focus on navigation so keyboard and screen-reader users land here. */
export function PageHead({ title, children, focusKey }: { title: string; children?: ReactNode; focusKey?: string }) {
  const h = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    document.title = `${title} · CODEPIN`;
    if (first.current) { first.current = false; if (performance.now() < 4000) return; }
    h.current?.focus({ preventScroll: true });
  }, [title, focusKey]);
  return <header className="pagehead"><h1 ref={h} tabIndex={-1}>{title}</h1>{children && <div className="actions">{children}</div>}</header>;
}

export const Row = ({ k, children }: { k: string; children: ReactNode }) => <div className="kv"><dt>{k}</dt><dd>{children}</dd></div>;
