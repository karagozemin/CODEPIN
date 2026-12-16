/** Transactions of the walkthrough: each one slides in as a slip, drops into the pile, and the pile opens as a list. */
import { useEffect, useRef, useState } from "react";
import { EXPLORER } from "../lib/constants";
import { shortHash } from "../lib/format";
import type { Receipt } from "../lib/receipts";
import { play } from "./sound";

const STAY = 5200, LEAVE = 380;
const link = (hash: string) => ({ href: `${EXPLORER}/tx/${hash}`, target: "_blank", rel: "noreferrer" });
const Arrow = () => <svg className="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 11 11 5M6 5h5v5" /></svg>;

/** `hold` keeps new slips back while the block is still showing what happened; `done` puts them straight on the pile. */
export function Pile({ items, hold, done, open, onOpen }: { items: Receipt[]; hold: boolean; done: boolean; open: boolean; onOpen: () => void }) {
  const [shown, setShown] = useState(() => items.map((r) => r.id));
  const [slips, setSlips] = useState<(Receipt & { leaving?: boolean })[]>([]);
  const known = useRef(new Set(shown));
  const ids = items.map((r) => r.id).join();
  useEffect(() => {
    if (hold) return;
    const fresh = items.filter((r) => !known.current.has(r.id));
    if (!fresh.length) return;
    fresh.forEach((r) => known.current.add(r.id));
    setSlips((x) => [...x, ...fresh].slice(-2));
    play("slip");
    setTimeout(() => setSlips((x) => x.map((r) => (fresh.some((f) => f.id === r.id) ? { ...r, leaving: true } : r))), STAY);
    setTimeout(() => { setSlips((x) => x.filter((r) => !fresh.some((f) => f.id === r.id))); setShown((x) => [...x, ...fresh.map((r) => r.id)]); play("tick"); }, STAY + LEAVE);
  }, [ids, hold]);
  const n = done ? items.length : shown.length;
  return <>
    <ul className="slips" aria-live="polite">{!open && !done && slips.map((r) => (
      <li key={r.id} className={`slip ${r.tone} ${r.leaving ? "leaving" : ""}`}><a {...link(r.hash)}><i aria-hidden="true" /><span><strong>{r.title}</strong><small>{r.effect}</small></span><Arrow /><span className="sr">Open in the explorer</span></a></li>
    ))}</ul>
    {n > 0 && <button className="btn pile" aria-expanded={open} onClick={onOpen}><span className="sheets" key={n} aria-hidden="true"><i /><i /><i /></span><b>{n}</b> <span className="word">{n === 1 ? "transaction" : "transactions"}</span></button>}
  </>;
}

const GROUPS = [["setup", "Getting ready"], ["attack", "The attack"], ["sent", "Your two signatures, sent"]] as const;

/** Every transaction so far, and once the walkthrough is over, what it showed. */
export function Receipts({ items, done, open, onClose }: { items: Receipt[]; done: boolean; open: boolean; onClose: () => void }) {
  const head = useRef<HTMLHeadingElement>(null), back = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement;
    head.current?.focus({ preventScroll: true });
    play("slip");
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => { removeEventListener("keydown", key); if (back.current instanceof HTMLElement && back.current.isConnected) back.current.focus({ preventScroll: true }); };
  }, [open]);
  if (!open) return null;
  let i = 0;
  return (
    <aside className="receipts" role="dialog" aria-labelledby="receipts-title">
      <header><div>{done && <span className="stamp">Done</span>}<h2 id="receipts-title" ref={head} tabIndex={-1}>{done ? "Everything that happened" : "Transactions so far"}</h2></div><button className="btn" onClick={onClose}>Close</button></header>
      <p className="muted">{items.length} real transactions on Stellar testnet.</p>
      {done && <div className="verdict"><strong>Same swap, same replaced code.</strong><p>The normal signature covered the address and the amounts, so it ran. The pinned one also covered the code, so it was refused.</p></div>}
      {GROUPS.map(([g, title]) => {
        const rows = items.filter((r) => r.group === g);
        return rows.length > 0 && <section key={g}><h3>{title}</h3><ol>{rows.map((r) => (
          <li key={r.id} className={r.tone} style={{ animationDelay: `${240 + 55 * i++}ms` }}><a {...link(r.hash)}><i aria-hidden="true" /><span><strong>{r.title}</strong><small>{r.effect}</small></span><span className="mono" title={r.hash}>{shortHash(r.hash)}</span><Arrow /></a></li>
        ))}</ol></section>;
      })}
      <p className="fine">Pinning and signing happen on your device, so they have no transaction here.{done && " The guard checks the contract you call, for that one call. It doesn't protect tokens you leave deposited in a contract."}</p>
    </aside>
  );
}
