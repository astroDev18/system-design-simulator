import { useMemo, useState } from "react";
import { buildPlan, dayMinutes, WEEKS, type PlanDay, type Task } from "../../../src/course/plan";
import { today as dayNumber } from "../../../src/drills/cards";
import { MODULES, loadRead, loadTests } from "../course";
import { PROBLEMS } from "../problems";
import { loadAttempts } from "./PracticePage";
import { loadCardStates, loadEstimateRuns } from "./DrillsPage";

// Today: the eight-week plan as a daily track sheet and a calendar.
// Tasks tick themselves when the work shows up in the other tabs; you can also tick them by hand.

const KEY = "sds.plan.v1";
interface DayLog { done?: Record<string, boolean>; minutes?: number; notes?: string; energy?: number }
interface PlanState { start: string | null; days: Record<number, DayLog> }
const loadState = (): PlanState => { try { return { start: null, days: {}, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<PlanState>) }; } catch { return { start: null, days: {} }; } };
const saveState = (s: PlanState) => localStorage.setItem(KEY, JSON.stringify(s));

/** Local calendar dates as YYYY-MM-DD. Never toISOString, which is UTC. */
const dk = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y!, m! - 1, d!); };
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const daysBetween = (a: Date, b: Date) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);
const localDay = (iso: string) => dk(new Date(iso));
const title = (id: string) => PROBLEMS.find((p) => p.id === id)?.title ?? id;

export type GoTask = (t: Task) => void;

export function TodayPage({ onGo }: { onGo: GoTask }) {
  const [st, setSt] = useState(loadState);
  const [pick, setPick] = useState<number | null>(null);
  const update = (f: (s: PlanState) => PlanState) => setSt((s) => { const n = f(s); saveState(n); return n; });

  // Interview week fills itself with the problems you've scored lowest on.
  const attempts = loadAttempts();
  const weakest = useMemo(() => [...attempts].sort((a, b) => a.grade.overall - b.grade.overall).map((a) => a.problemId).filter((p, i, a) => a.indexOf(p) === i), [attempts.length]);
  const plan = useMemo(() => buildPlan(MODULES, title, weakest), [weakest.join()]);

  if (!st.start) return <Setup onStart={(start) => update((s) => ({ ...s, start }))} plan={plan} />;

  const start = parse(st.start);
  const now = new Date();
  const ti = daysBetween(start, now);
  const sel = pick ?? Math.max(0, Math.min(55, ti));
  const day = plan[sel]!;

  // Evidence from the other tabs, by local date.
  const ev = evidence();
  const isDone = (d: PlanDay, t: Task) => {
    const manual = st.days[d.index]?.done?.[t.id];
    if (manual !== undefined) return manual;
    return auto(t, dk(addDays(start, d.index)), ev, st.days[d.index], d.index === ti);
  };
  const pct = (d: PlanDay) => d.tasks.filter((t) => isDone(d, t)).length / d.tasks.length;
  const past = plan.filter((d) => d.index < ti);
  const behind = past.filter((d) => pct(d) < 1);
  let streak = 0;
  for (let i = Math.min(ti, 55); i >= 0; i--) { const p = pct(plan[i]!); if (p >= 1) streak++; else if (i === ti) continue; else break; }
  const all = plan.reduce((s, d) => s + d.tasks.length, 0);
  const doneAll = plan.reduce((s, d) => s + d.tasks.filter((t) => isDone(d, t)).length, 0);
  const wk = day.week;
  const weekDays = plan.filter((d) => d.week === wk);
  const weekMin = weekDays.reduce((s, d) => s + (st.days[d.index]?.minutes ?? 0), 0);
  const log = st.days[day.index] ?? {};
  const setLog = (p: Partial<DayLog>) => update((s) => ({ ...s, days: { ...s.days, [day.index]: { ...s.days[day.index], ...p } } }));
  const toggle = (t: Task) => setLog({ done: { ...log.done, [t.id]: !isDone(day, t) } });
  const date = addDays(start, day.index);
  const mods = WEEKS[wk]!.modules.map((id) => MODULES.find((m) => m.id === id)?.short).filter(Boolean).join(" and ");

  return (
    <div className="today">
      <section className="today-head">
        <div>
          <p className="phase-pill">{ti < 0 ? `Starts in ${-ti} day${ti === -1 ? "" : "s"}` : ti > 55 ? "Plan finished" : `Day ${ti + 1} of 56`} · Week {wk + 1}{mods ? `: ${mods}` : ": interview week"}</p>
          <h1>{sel === ti ? "Today" : date.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}: {day.theme}</h1>
          <p className="muted">This week's focus: {WEEKS[wk]!.focus}.</p>
        </div>
        <div className="today-stats">
          <div><b>{streak}</b><span>day streak</span></div>
          <div><b>{Math.round((doneAll / all) * 100)}%</b><span>of the plan done</span></div>
          <div className={behind.length ? "bad" : ""}><b>{behind.length}</b><span>days behind</span></div>
          <div><b>{Math.round(weekMin / 60 * 10) / 10}h</b><span>logged this week</span></div>
        </div>
      </section>

      <div className="today-grid">
        <section className="tsheet">
          <header>
            <h2>{day.light ? "Review day" : day.weekday === 5 ? "Mock day" : "Study day"} · {dayMinutes(day)} min</h2>
            {sel !== ti && ti >= 0 && ti <= 55 && <button className="ghost" onClick={() => setPick(null)}>Back to today</button>}
          </header>
          <ol className="ttasks">
            {day.tasks.map((t) => {
              const done = isDone(day, t);
              const autoDone = st.days[day.index]?.done?.[t.id] === undefined && done;
              return (
                <li key={t.id} className={done ? "done" : ""}>
                  <button className="ttick" aria-pressed={done} aria-label={done ? "Mark not done" : "Mark done"} onClick={() => toggle(t)}>{done ? "✓" : ""}</button>
                  <div>
                    <p className="task-title">{t.title} <span className="muted">· {t.minutes} min{autoDone ? " · ticked from your activity" : ""}</span></p>
                    <p className="muted">{t.detail}</p>
                  </div>
                  {t.tab !== "today" && <button className="primary" onClick={() => onGo(t)}>Go</button>}
                </li>
              );
            })}
          </ol>
          <div className="tlog">
            <label htmlFor="notes">What you missed today, and what to fix tomorrow</label>
            <textarea id="notes" rows={4} value={log.notes ?? ""} onChange={(e) => setLog({ notes: e.target.value })} placeholder="1. Forgot to estimate storage before choosing the database&#10;2. Didn't say how the cache is invalidated&#10;3. Ran out of time before the deep dive" />
            <div className="tlog-row">
              <label>Minutes studied <input type="number" min={0} max={600} value={log.minutes ?? ""} onChange={(e) => setLog({ minutes: Math.max(0, Number(e.target.value) || 0) })} /></label>
              <span className="tenergy">Confidence {[1, 2, 3, 4, 5].map((n) => <button key={n} className={log.energy === n ? "on" : ""} onClick={() => setLog({ energy: n })}>{n}</button>)}</span>
            </div>
          </div>
        </section>

        <section className="cal">
          <h2>Eight weeks</h2>
          <div className="cal-head">{["Day 1", "2", "3", "4", "5", "Mock", "Review"].map((h) => <span key={h}>{h}</span>)}</div>
          {WEEKS.map((w, wi) => (
            <div key={wi} className="cal-week">
              <span className="cal-wk">W{wi + 1}</span>
              {plan.filter((d) => d.week === wi).map((d) => {
                const p = pct(d), dt = addDays(start, d.index);
                const state = d.index === ti ? "today" : d.index > ti ? "future" : p >= 1 ? "full" : p > 0 ? "part" : "miss";
                return (
                  <button key={d.index} className={`cal-day ${state}${d.index === sel ? " sel" : ""}`} onClick={() => setPick(d.index)} title={`${dt.toDateString()}: ${d.theme}`}>
                    <b>{dt.getDate()}</b><small>{dt.toLocaleDateString([], { month: "short" })}</small>
                    <i style={{ width: `${Math.round(p * 100)}%` }} />
                  </button>
                );
              })}
            </div>
          ))}
          <p className="cal-key"><span className="k-full" /> done <span className="k-part" /> partly <span className="k-miss" /> missed <span className="k-today" /> today</p>
          {behind.length > 0 && (
            <div className="tbehind">
              <h3>Catch up</h3>
              <ul>{behind.slice(-5).map((d) => <li key={d.index}><button className="link" onClick={() => setPick(d.index)}>Day {d.index + 1}: {d.theme}</button> <span className="muted">{Math.round(pct(d) * 100)}%</span></li>)}</ul>
            </div>
          )}
          <h3>This week</h3>
          <ul className="week-list">{weekDays.map((d) => <li key={d.index} className={d.index === sel ? "on" : ""}><button className="link" onClick={() => setPick(d.index)}>{addDays(start, d.index).toLocaleDateString([], { weekday: "short", day: "numeric" })}: {d.theme}</button></li>)}</ul>
          <button className="ghost restart" onClick={() => { if (window.confirm("Start the eight weeks again from today? Your logged notes stay, but days shift.")) update((s) => ({ ...s, start: dk(new Date()) })); }}>Restart the plan from today</button>
        </section>
      </div>
    </div>
  );
}

function Setup({ onStart, plan }: { onStart: (d: string) => void; plan: PlanDay[] }) {
  const [date, setDate] = useState(dk(new Date()));
  return (
    <div className="today">
      <section className="start-card setup">
        <p className="phase-pill">Your plan</p>
        <h1>Eight weeks, every day planned</h1>
        <p>Each study day is about {dayMinutes(plan[0]!)} minutes: an estimation warm-up, your due cards, two or three lessons, a graded check, and one 45-minute design drawn on the canvas and graded. Saturdays are a full mock interview and the week's test. Sundays are review and a redo.</p>
        <p className="muted">Tasks tick themselves when the work shows up in the other tabs. Week 8 fills with the problems you score lowest on.</p>
        <label className="setup-row">Start on <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /> <button className="primary" onClick={() => onStart(date)}>Start the plan</button></label>
        <h3>What the weeks cover</h3>
        <ol className="week-list">{WEEKS.map((w, i) => <li key={i}><b>Week {i + 1}</b>: {w.modules.length ? `${w.modules.map((id) => MODULES.find((m) => m.id === id)?.short).join(" and ")}. ` : ""}{w.focus}.</li>)}</ol>
      </section>
    </div>
  );
}

// ---- what counts as done ----
interface Evidence { started: boolean; est: Set<string>; practice: Map<string, string[]>; mock: Map<string, string[]>; tests: ReturnType<typeof loadTests>; read: Record<string, string>; due: number }
function evidence(): Evidence {
  const add = (m: Map<string, string[]>, k: string, d: string) => m.set(k, [...(m.get(k) ?? []), d]);
  const practice = new Map<string, string[]>();
  for (const a of loadAttempts()) add(practice, a.problemId, localDay(a.at));
  const mock = new Map<string, string[]>();
  try { for (const r of JSON.parse(localStorage.getItem("sds.mock.v1") ?? "[]") as { problemId: string; at: string }[]) add(mock, r.problemId, localDay(r.at)); } catch { /* none yet */ }
  return { started: Object.keys(loadCardStates()).length > 0, est: new Set(loadEstimateRuns().map((r) => localDay(r.at))), practice, mock, tests: loadTests(), read: loadRead(), due: Object.values(loadCardStates()).filter((s) => s.due <= dayNumber()).length };
}
function auto(t: Task, date: string, ev: Evidence, log: DayLog | undefined, isToday: boolean): boolean {
  switch (t.kind) {
    case "warmup": return ev.est.has(date);
    case "cards": return isToday && ev.started && ev.due === 0;
    case "learn": return (t.lessons ?? []).every((k) => !!ev.read[k]);
    case "test": return (t.questions ?? []).every((q) => { const r = ev.tests[q]; return !!r && localDay(r.at) >= date; });
    case "design": return (ev.practice.get(t.problemId!) ?? []).some((x) => x >= date);
    case "mock": return (ev.mock.get(t.problemId!) ?? []).some((x) => x >= date);
    case "reflect": return !!log?.notes?.trim();
    default: return false;
  }
}
