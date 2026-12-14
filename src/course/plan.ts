// The eight-week plan: what to do on each of 56 days. Pure data, no storage.
// Weekdays: warm-up, cards, lessons, a graded check, and one timed design on the canvas.
// Saturday: a full mock interview plus the week's test. Sunday: review and fix the weakest phase.

export interface CourseTopic { t: string }
export interface CourseModule { id: string; n: number; short: string; title: string; topics: CourseTopic[]; quiz: [string, string][]; ex: { q: string; a: string[] } }

export type TaskKind = "warmup" | "cards" | "learn" | "test" | "design" | "mock" | "review" | "reflect";
export type TaskTab = "drills" | "learn" | "practice" | "mock" | "progress" | "today";

export interface Task {
  id: string;
  kind: TaskKind;
  title: string;
  detail: string;
  minutes: number;
  tab: TaskTab;
  /** Problem id for design and mock tasks. */
  problemId?: string;
  /** Module id for learn and test tasks. */
  moduleId?: string;
  /** Lesson keys ("module:index") for learn tasks. */
  lessons?: string[];
  /** Question ids for test tasks. */
  questions?: string[];
}

export interface PlanDay { index: number; week: number; weekday: number; theme: string; light: boolean; tasks: Task[] }

export interface PlanWeek { modules: string[]; problems: string[]; mock: string; focus: string }

/** Five practice problems per week, matched to what the week teaches, and the Saturday mock. */
export const WEEKS: PlanWeek[] = [
  { modules: ["fundamentals", "requests"], problems: ["url-shortener", "rate-limiter", "notifications", "price-tracker", "news-aggregator"], mock: "notifications", focus: "Estimates out loud in under two minutes, and the six-step interview shape" },
  { modules: ["communication"], problems: ["chat", "online-chess", "fb-live-comments", "chatgpt", "live-odds"], mock: "chat", focus: "WebSockets and SSE at scale, and how a message finds a socket on another server" },
  { modules: ["storage"], problems: ["dropbox", "post-search", "yelp", "leetcode", "web-crawler"], mock: "dropbox", focus: "Picking the store from the access pattern, and modelling keys for Cassandra and DynamoDB" },
  { modules: ["scaling"], problems: ["news-feed", "instagram", "distributed-cache", "tinder", "url-shortener"], mock: "news-feed", focus: "Caching, hot keys, invalidation and choosing a shard key" },
  { modules: ["async"], problems: ["youtube", "ad-click-aggregator", "job-scheduler", "metrics-monitoring", "top-k"], mock: "youtube", focus: "Queues versus logs, stream processing and delivery guarantees" },
  { modules: ["distributed"], problems: ["google-docs", "uber", "local-delivery", "online-auction", "strava"], mock: "uber", focus: "Consistency per feature, consensus, and geospatial indexes" },
  { modules: ["patterns", "production"], problems: ["ticketmaster", "flash-sale", "robinhood", "payments-ledger", "rate-limiter"], mock: "ticketmaster", focus: "Contention, idempotency, SLOs and multi-region recovery" },
  { modules: [], problems: [], mock: "payments-ledger", focus: "Interview week: timed rounds on your weakest problems" },
];

const WEEKDAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Split items into n groups as evenly as possible, earlier groups larger. */
export function split<T>(items: T[], n: number): T[][] {
  const out: T[][] = Array.from({ length: n }, () => []);
  const base = Math.floor(items.length / n), extra = items.length % n;
  let k = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < base + (i < extra ? 1 : 0); j++) out[i]!.push(items[k++]!);
  return out;
}

export const questionIds = (m: CourseModule) => [...m.quiz.map((_, i) => `q_${m.id}_${i}`), `x_${m.id}`];

/**
 * Build the 56-day plan. `weakest` fills interview week with the problems you've scored lowest on;
 * `title` names a problem for display.
 */
export function buildPlan(modules: CourseModule[], title: (problemId: string) => string, weakest: string[] = []): PlanDay[] {
  const mod = new Map(modules.map((m) => [m.id, m]));
  const days: PlanDay[] = [];
  WEEKS.forEach((w, wi) => {
    const mods = w.modules.map((id) => mod.get(id)).filter((m): m is CourseModule => !!m);
    const lessons = split(mods.flatMap((m) => m.topics.map((t, i) => ({ m, i, t: t.t }))), 5);
    const qs = split(mods.flatMap((m) => questionIds(m).map((q) => ({ m, q }))), 5);
    const fill = [...weakest, ...WEEKS.slice(0, 7).flatMap((x) => [x.mock])].filter((p, i, a) => a.indexOf(p) === i);
    const problems = w.problems.length ? w.problems : fill.slice(0, 5);
    for (let d = 0; d < 7; d++) {
      const index = wi * 7 + d;
      const id = (k: string) => `d${index}-${k}`;
      const tasks: Task[] = [];
      const warm: Task = { id: id("warmup"), kind: "warmup", title: "Estimation warm-up", detail: "One drill of five back-of-the-envelope questions. Aim for 4 of 5 within 30%.", minutes: 10, tab: "drills" };
      const cards: Task = { id: id("cards"), kind: "cards", title: "Clear your due cards", detail: "Answer every deep-dive card that is due, out loud, before revealing it.", minutes: 10, tab: "drills" };
      const reflect: Task = { id: id("reflect"), kind: "reflect", title: "Write down what you missed", detail: "Three things the grader or the reference design had that you didn't. Below, in today's notes.", minutes: 5, tab: "today" };
      let theme: string;
      let light = false;
      if (d < 5) {
        const p = problems[d]!;
        const ls = lessons[d] ?? [];
        const q = qs[d] ?? [];
        theme = ls.length ? ls.map((l) => l.t).slice(0, 2).join(", ") + (ls.length > 2 ? " and more" : "") : `Timed round: ${title(p)}`;
        tasks.push(warm, cards);
        if (ls.length) tasks.push({ id: id("learn"), kind: "learn", title: `Learn: ${ls.map((l) => l.t).join("; ")}`, detail: `Module ${ls[0]!.m.n}, ${ls[0]!.m.short}. Read each lesson, then close it and say the main idea and its trap out loud.`, minutes: 25, tab: "learn", moduleId: ls[0]!.m.id, lessons: ls.map((l) => `${l.m.id}:${l.i}`) });
        if (q.length) tasks.push({ id: id("test"), kind: "test", title: `Graded check: ${q.length} question${q.length > 1 ? "s" : ""}`, detail: "Answer from memory in the Learn tab's test, without looking back. Aim for 2 of 3 or better.", minutes: 10, tab: "learn", moduleId: q[0]!.m.id, questions: q.map((x) => x.q) });
        tasks.push({ id: id("design"), kind: "design", title: `Timed design: ${title(p)}`, detail: "45 minutes in the Practice tab. Talk it through and draw every box and arrow on the canvas, then read the grade and the reference design.", minutes: 45, tab: "practice", problemId: p });
        tasks.push(reflect);
      } else if (d === 5) {
        theme = `Mock interview: ${title(w.mock)}`;
        tasks.push(warm, { id: id("mock"), kind: "mock", title: `Mock interview: ${title(w.mock)}`, detail: "A full mock with the interviewer asking each beat. No notes. Treat it as the real thing.", minutes: 60, tab: "mock", problemId: w.mock });
        const all = mods.flatMap((m) => questionIds(m));
        if (all.length) tasks.push({ id: id("test"), kind: "test", title: `Week test: all ${all.length} questions`, detail: "Retake every question from this week's modules. Anything under 2 goes on tomorrow's list.", minutes: 25, tab: "learn", moduleId: mods[0]!.id, questions: all });
        tasks.push(reflect);
      } else {
        light = true;
        theme = "Review and fix the weakest phase";
        tasks.push(cards, { id: id("review"), kind: "review", title: "Fix your weakest phase", detail: "Open Progress, read which interview phase scores lowest, and do the exercise it suggests.", minutes: 25, tab: "progress" }, { id: id("redo"), kind: "design", title: `Redo: ${title(problems[0]!)}`, detail: "Redo Monday's problem from a blank canvas and beat your first score.", minutes: 45, tab: "practice", problemId: problems[0]! }, reflect);
      }
      days.push({ index, week: wi, weekday: d, theme, light, tasks });
    }
  });
  return days;
}

export const weekdayName = (d: number) => WEEKDAY[d]!;
export const dayMinutes = (d: PlanDay) => d.tasks.reduce((s, t) => s + t.minutes, 0);
