import { useEffect, useRef, useState } from "react";
import { formatUnits } from "../lib/format";

/** A token amount that runs to its new value when it changes. */
export function Count({ raw, decimals }: { raw: bigint; decimals: number }) {
  const [shown, setShown] = useState(raw);
  const from = useRef(raw);
  useEffect(() => {
    const a = from.current, t0 = performance.now();
    if (a === raw) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { from.current = raw; setShown(raw); return; }
    let f = requestAnimationFrame(function tick(t) {
      const k = Math.min(1, (t - t0) / 900), e = 1 - (1 - k) ** 4;
      const v = k === 1 ? raw : a + (((raw - a) * BigInt(Math.round(e * 1000))) / 1000n / 100_000n) * 100_000n;
      from.current = v; setShown(v);
      if (k < 1) f = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(f);
  }, [raw]);
  return <span className="count-n"><span aria-hidden="true">{formatUnits(shown, decimals)}</span><span className="sr">{formatUnits(raw, decimals)}</span></span>;
}
