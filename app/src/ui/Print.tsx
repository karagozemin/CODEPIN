/** A code hash as a flat picture of the block: 64 digits, 64 squares, each as large as its digit. */
export function Print({ hash, tone = "ink", size = 56, label }: { hash: string | null | undefined; tone?: "ink" | "gold" | "red" | "idle"; size?: number; label?: string }) {
  return (
    <svg className={`print ${tone}`} viewBox="0 0 80 80" width={size} height={size} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {Array.from({ length: 64 }, (_, i) => (
        <rect key={i} x={(i % 8) * 10 + 0.6} y={Math.floor(i / 8) * 10 + 0.6} width="8.8" height="8.8" rx="1.2"
          style={{ transform: `scale(${hash ? 0.2 + (parseInt(hash[i], 16) / 15) * 0.8 : 0.2})`, transitionDelay: `${((i % 8) + Math.floor(i / 8)) * 14}ms` }} />
      ))}
    </svg>
  );
}
