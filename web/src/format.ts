/** 1234 -> "1.2k/s", 25000 -> "25k/s". */
export function fmtRate(n: number): string {
  if (!Number.isFinite(n)) return "∞/s";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M/s`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k/s`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k/s`;
  return `${Math.round(n)}/s`;
}

export function fmtMs(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : ms >= 10 ? `${Math.round(ms)} ms` : `${ms.toFixed(1)} ms`;
}
