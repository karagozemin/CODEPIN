import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Problem } from "../lib/errors";
import { codeOf, diagnose, net } from "../lib/chain";

/** Runs one async action at a time and keeps its readable error. */
export function useTask() {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const running = useRef(false);
  const run = useCallback(async (label: string, fn: (say: (l: string) => void) => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setProblem(null);
    setBusy(label);
    try {
      await fn(setBusy);
      return true;
    } catch (e) {
      console.warn("[codepin]", e);
      setProblem(await diagnose(e));
      return false;
    } finally {
      running.current = false;
      setBusy(null);
    }
  }, []);
  return { busy, problem, run, clear: useCallback(() => setProblem(null), []) };
}

// ---- hash routes: #/approvals/ab12 → ["approvals", "ab12"]
const onHash = (f: () => void) => (window.addEventListener("hashchange", f), () => window.removeEventListener("hashchange", f));
export const go = (path: string) => { location.hash = path; };
export function useRoute(): string[] {
  const hash = useSyncExternalStore(onHash, () => location.hash);
  return hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
}

// ---- current code of watched contracts, shared by all screens
const codes = new Map<string, string | null>();
let failed = false;
const watchers = new Map<string, number>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => { version++; listeners.forEach((f) => f()); };
const POLL_MS = 8000;

export async function refreshCodes(ids: Iterable<string> = watchers.keys()) {
  try {
    const list = [...new Set(ids)];
    const got = await Promise.all(list.map(codeOf));
    list.forEach((id, i) => codes.set(id, got[i]));
    failed = false;
  } catch {
    failed = true;
  }
  changed();
}

let timer: ReturnType<typeof setInterval> | undefined;

/** Live Wasm hash per contract; undefined until first read. `stale`: the last read failed. */
export function useCodes(ids: string[]) {
  const key = [...new Set(ids)].sort().join(",");
  useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), () => version);
  useEffect(() => {
    const list = key ? key.split(",") : [];
    list.forEach((i) => watchers.set(i, (watchers.get(i) ?? 0) + 1));
    if (list.length) void refreshCodes(list);
    timer ??= setInterval(() => { if (!document.hidden && watchers.size) void refreshCodes(); }, POLL_MS);
    return () => {
      list.forEach((i) => { const n = (watchers.get(i) ?? 1) - 1; if (n) watchers.set(i, n); else watchers.delete(i); });
      if (!watchers.size && timer) { clearInterval(timer); timer = undefined; }
    };
  }, [key]);
  return { code: (id: string) => codes.get(id), stale: failed };
}

/** Async read with loading, error and reload. Keeps old data while reloading. */
export function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [s, set] = useState<{ key: string | null; data?: T; problem?: Problem; loading: boolean }>({ key: null, loading: false });
  const [n, setN] = useState(0);
  const fn = useRef(load);
  fn.current = load;
  useEffect(() => {
    if (key === null) return;
    let live = true;
    set((p) => ({ key, data: p.key === key ? p.data : undefined, loading: true }));
    fn.current().then(
      (data) => live && set({ key, data, loading: false }),
      async (e) => { console.warn("[codepin]", e); const problem = await diagnose(e); if (live) set((p) => ({ key, data: p.data, problem, loading: false })); },
    );
    return () => { live = false; };
  }, [key, n]);
  const current = s.key === key;
  return { data: current ? s.data : undefined, problem: current ? s.problem : undefined, loading: key !== null && (!current || s.loading), reload: useCallback(() => setN((x) => x + 1), []) };
}

export function useLedger(active: boolean) {
  const { data } = useLoad(active ? "ledger" : null, () => net.latestLedger());
  return data;
}
