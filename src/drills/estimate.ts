// Back-of-envelope drills: generated questions with a numeric answer and the worked steps.
// Interviewers care that you get the order of magnitude right fast, so an answer within 30%
// counts as right.

export interface EstimateQuestion {
  id: string;
  skill: string;
  prompt: string;
  answer: number;
  unit: string;
  steps: string[];
}

/** Small deterministic random generator, so a seed gives the same drill every time. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function fmtNum(n: number): string {
  const abs = Math.abs(n);
  const f = (x: number, u: string) => `${x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(0) : x.toFixed(1).replace(/\.0$/, "")}${u}`;
  if (abs >= 1e12) return f(n / 1e12, "T");
  if (abs >= 1e9) return f(n / 1e9, "B");
  if (abs >= 1e6) return f(n / 1e6, "M");
  if (abs >= 1e3) return f(n / 1e3, "k");
  return f(n, "");
}

/** "23k", "2.3 M", "1.5e4", "40,000", "3TB" -> number. A letter run like "TB" or "MB" is a unit, not a multiplier. */
export function parseNum(text: string): number | null {
  const m = text.trim().toLowerCase().replace(/,/g, "").match(/^(-?\d*\.?\d+(?:e[+-]?\d+)?)(?:\s*(thousand|million|billion|trillion|bn|k|m|b|t)(?![a-z]))?/);
  if (!m) return null;
  const mult: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 };
  return Number(m[1]) * (m[2] ? mult[m[2]]! : 1);
}

export type Verdict = "spot-on" | "close" | "off";
/** Within 10% is spot on; within 30% is close enough for an interview. */
export function judge(guess: number, answer: number): Verdict {
  const err = Math.abs(guess - answer) / Math.abs(answer);
  return err <= 0.1 ? "spot-on" : err <= 0.3 ? "close" : "off";
}

const DAY = 86_400;
const pick = <T,>(r: () => number, xs: T[]): T => xs[Math.floor(r() * xs.length)]!;

type Gen = (r: () => number) => Omit<EstimateQuestion, "id">;

const GENS: Gen[] = [
  (r) => {
    const dau = pick(r, [10e6, 50e6, 100e6, 200e6, 500e6]);
    const per = pick(r, [2, 5, 10, 20, 50]);
    const thing = pick(r, ["feed loads", "searches", "messages sent", "page views", "API calls"]);
    const ans = (dau * per) / DAY;
    return {
      skill: "Daily volume → per second",
      prompt: `${fmtNum(dau)} daily active users each make ${per} ${thing} a day. How many per second on average?`,
      answer: ans,
      unit: "/s",
      steps: [`${fmtNum(dau)} × ${per} = ${fmtNum(dau * per)} a day.`, `A day is about 86,400 s ≈ 100k s (10^5): use 100k for speed.`, `${fmtNum(dau * per)} ÷ 86,400 ≈ ${fmtNum(ans)}/s (the 100k shortcut gives ${fmtNum((dau * per) / 1e5)}/s).`],
    };
  },
  (r) => {
    const month = pick(r, [10e6, 30e6, 100e6, 500e6, 1e9]);
    const thing = pick(r, ["new links", "orders", "uploads", "sign-ups", "payments"]);
    const ans = month / (30 * DAY);
    return {
      skill: "Monthly volume → per second",
      prompt: `${fmtNum(month)} ${thing} a month. How many per second on average?`,
      answer: ans,
      unit: "/s",
      steps: [`A month is about 30 × 86,400 ≈ 2.6M seconds.`, `${fmtNum(month)} ÷ 2.6M ≈ ${fmtNum(ans)}/s.`, "Shortcut: 1M a month ≈ 0.4/s, so 100M a month ≈ 40/s."],
    };
  },
  (r) => {
    const avg = pick(r, [2000, 5000, 12000, 40000]);
    const factor = pick(r, [2, 3, 5]);
    const perBox = pick(r, [500, 1000, 2000]);
    const peak = avg * factor;
    const ans = Math.ceil(peak / (perBox * 0.7));
    return {
      skill: "Servers for peak",
      prompt: `Average traffic is ${fmtNum(avg)}/s and peaks are ${factor}× average. One server handles ${fmtNum(perBox)}/s and you run servers at 70% busy. How many servers?`,
      answer: ans,
      unit: "servers",
      steps: [`Peak = ${fmtNum(avg)} × ${factor} = ${fmtNum(peak)}/s.`, `Usable per server = ${fmtNum(perBox)} × 0.7 = ${fmtNum(perBox * 0.7)}/s.`, `${fmtNum(peak)} ÷ ${fmtNum(perBox * 0.7)} = ${ans} servers (round up; then add one or two so losing a box is fine).`],
    };
  },
  (r) => {
    const perDay = pick(r, [1e6, 10e6, 100e6, 500e6]);
    const kb = pick(r, [0.5, 1, 2, 5, 100]);
    const years = pick(r, [1, 3, 5]);
    const bytes = perDay * kb * 1e3 * 365 * years;
    return {
      skill: "Storage over time",
      prompt: `You store ${fmtNum(perDay)} records a day at about ${kb} KB each and keep them ${years} year${years > 1 ? "s" : ""}. How much storage, in TB (before replication)?`,
      answer: bytes / 1e12,
      unit: "TB",
      steps: [`Per day: ${fmtNum(perDay)} × ${kb} KB = ${fmtNum(perDay * kb)} KB ≈ ${fmtNum((perDay * kb) / 1e6)} GB.`, `Per year: × 365 ≈ ${fmtNum((perDay * kb * 365) / 1e9)} TB.`, `× ${years} = ${fmtNum(bytes / 1e12)} TB. Mention ×3 for replication.`],
    };
  },
  (r) => {
    const rps = pick(r, [1000, 5000, 20000, 100000]);
    const kb = pick(r, [2, 10, 50, 200]);
    const ans = (rps * kb * 1e3 * 8) / 1e9;
    return {
      skill: "Bandwidth",
      prompt: `${fmtNum(rps)} responses a second, ${kb} KB each. Outbound bandwidth in Gbps?`,
      answer: ans,
      unit: "Gbps",
      steps: [`${fmtNum(rps)} × ${kb} KB = ${fmtNum(rps * kb)} KB/s = ${fmtNum((rps * kb) / 1e3)} MB/s.`, `× 8 bits per byte = ${fmtNum((rps * kb * 8) / 1e3)} Mbps ≈ ${ans.toFixed(ans < 1 ? 2 : 1)} Gbps.`],
    };
  },
  (r) => {
    const items = pick(r, [1e6, 10e6, 50e6, 200e6]);
    const kb = pick(r, [0.5, 1, 2, 10]);
    const hotPct = pick(r, [10, 20]);
    const ans = (items * (hotPct / 100) * kb * 1e3) / 1e9;
    return {
      skill: "Cache size",
      prompt: `${fmtNum(items)} items of about ${kb} KB. You cache the hottest ${hotPct}%. How much memory, in GB?`,
      answer: ans,
      unit: "GB",
      steps: [`Hot items: ${fmtNum(items)} × ${hotPct}% = ${fmtNum(items * (hotPct / 100))}.`, `× ${kb} KB = ${fmtNum(items * (hotPct / 100) * kb)} KB ≈ ${ans.toFixed(1)} GB. Fits in one Redis node if under ~50 GB; shard it otherwise.`],
    };
  },
  (r) => {
    const users = pick(r, [10e6, 50e6, 100e6]);
    const concurrentPct = pick(r, [5, 10, 20]);
    const perBox = pick(r, [10000, 50000, 100000]);
    const conns = users * (concurrentPct / 100);
    const ans = Math.ceil(conns / perBox);
    return {
      skill: "Connections",
      prompt: `${fmtNum(users)} daily users, ${concurrentPct}% connected at peak over WebSockets. Each gateway server holds ${fmtNum(perBox)} connections. How many gateway servers?`,
      answer: ans,
      unit: "servers",
      steps: [`Concurrent: ${fmtNum(users)} × ${concurrentPct}% = ${fmtNum(conns)} connections.`, `÷ ${fmtNum(perBox)} per server = ${ans} servers, plus spares so a server dying doesn't overload the rest.`],
    };
  },
];

/** A drill of `n` questions; the same seed gives the same set. */
export function makeDrill(seed: number, n = 5): EstimateQuestion[] {
  const r = rng(seed);
  const out: EstimateQuestion[] = [];
  const order = [...GENS.keys()].sort(() => r() - 0.5);
  for (let i = 0; i < n; i++) out.push({ id: `${seed}-${i}`, ...GENS[order[i % order.length]!]!(r) });
  return out;
}
