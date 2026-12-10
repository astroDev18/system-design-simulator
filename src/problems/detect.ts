import type { Problem } from "./schema.js";

/** Guess the problem from what the interviewer said: the entry with the most keyword hits (at least 2). */
export function detectProblem(text: string, problems: Problem[]): Problem | undefined {
  const words = new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
  const KEYS: Record<string, string[]> = {
    "url-shortener": ["url", "shortener", "bitly", "tinyurl", "short", "link"],
    "rate-limiter": ["rate", "limiter", "throttle", "throttling", "quota"],
    "news-feed": ["feed", "timeline", "follow", "followers", "posts"],
    notifications: ["notification", "notifications", "push", "sms", "email"],
    chat: ["chat", "messaging", "whatsapp", "slack", "messages", "message"],
    "payments-ledger": ["payment", "payments", "wallet", "ledger", "deposit", "withdraw", "balance"],
    "live-odds": ["odds", "betting", "bets", "bet", "sportsbook", "in-play", "live"],
  };
  const lower = text.toLowerCase();
  // Speech-to-text splits names ("ticket master"), so names also match with spaces and punctuation removed.
  const squashed = lower.replace(/[^a-z0-9]/g, "");
  let best: { p: Problem; n: number } | undefined;
  for (const p of problems) {
    // A product name ("ticketmaster", "uber") is enough by itself; plain keywords need two.
    const named = p.names.filter((n) => lower.includes(n.toLowerCase()) || squashed.includes(n.toLowerCase().replace(/[^a-z0-9]/g, ""))).length;
    const keys = new Set([...(KEYS[p.id] ?? []), ...p.keywords.map((k) => k.toLowerCase())]);
    const n = named * 2 + [...keys].filter((k) => words.has(k)).length;
    if (n > (best?.n ?? 0)) best = { p, n };
  }
  return best && best.n >= 2 ? best.p : undefined;
}
