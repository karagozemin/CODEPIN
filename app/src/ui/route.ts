import { useEffect, useSyncExternalStore } from "react";

// hash routes: #/approvals/ab12 → ["approvals", "ab12"]
const onHash = (f: () => void) => (window.addEventListener("hashchange", f), () => window.removeEventListener("hashchange", f));
export const go = (path: string) => { location.hash = path; };
export function useRoute(): string[] {
  const hash = useSyncExternalStore(onHash, () => location.hash);
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  useEffect(() => { scrollTo(0, 0); }, [parts[0], parts[1]]);
  return parts;
}
