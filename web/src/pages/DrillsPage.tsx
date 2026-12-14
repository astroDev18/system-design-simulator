import { useEffect, useMemo, useRef, useState } from "react";
import { fmtNum, judge, makeDrill, parseNum, type EstimateQuestion, type Verdict } from "../../../src/drills/estimate";
import { cardsFrom, dueCards, review, today, type Card, type CardState, type Rating } from "../../../src/drills/cards";
import { api, HOSTED, type Check } from "../api";
import { PROBLEMS } from "../problems";
import { BANK } from "../bank";
import { useListen } from "../listen";

// ---- saved progress (this browser) ----
const EST = "sds.drills.estimates.v1";
const CARDS = "sds.drills.cards.v1";
export interface EstimateRun { at: string; right: number; total: number }
export const loadEstimateRuns = (): EstimateRun[] => JSON.parse(localStorage.getItem(EST) ?? "[]") as EstimateRun[];
export const loadCardStates = (): Record<string, CardState> => JSON.parse(localStorage.getItem(CARDS) ?? "{}") as Record<string, CardState>;
export const ALL_CARDS: Card[] = [
  ...cardsFrom(PROBLEMS),
  ...BANK.filter((c) => c.kind !== "problem").flatMap((c) => [
    { id: `bank/${c.id}`, problemId: c.id, problem: c.title, title: "The one-liner", question: c.triggers[0]!, answer: c.answer.join(" "), points: [] },
    ...c.followups.map((f, i) => ({ id: `bank/${c.id}/${i}`, problemId: c.id, problem: c.title, title: "Follow-up", question: f.q, answer: f.a, points: [] })),
  ]),
];

export function DrillsPage() {
  const [kind, setKind] = useState<"estimate" | "cards">(() => (localStorage.getItem("sds.drills.kind") as "estimate" | "cards") ?? "estimate");
  useEffect(() => localStorage.setItem("sds.drills.kind", kind), [kind]);
  const due = dueCards(ALL_CARDS, loadCardStates(), 999).filter((c) => loadCardStates()[c.id]).length;
  return (
    <div className="workspace">
      <div className="toolbar">
        <strong>Drills</strong>
        <div className="seg flat" role="tablist">
          <button role="tab" aria-selected={kind === "estimate"} className={kind === "estimate" ? "on" : ""} onClick={() => setKind("estimate")}>Back-of-envelope</button>
          <button role="tab" aria-selected={kind === "cards"} className={kind === "cards" ? "on" : ""} onClick={() => setKind("cards")}>Deep-dive cards{due ? ` · ${due} due` : ""}</button>
        </div>
      </div>
      <div className="drill-area">{kind === "estimate" ? <EstimateDrill /> : <CardDrill />}</div>
    </div>
  );
}

// ---------------------------------------------------------------- estimation

function EstimateDrill() {
  const [seed, setSeed] = useState(() => Math.floor(Date.now() / 1000));
  const qs = useMemo(() => makeDrill(seed, 5), [seed]);
  const [i, setI] = useState(0);
  const [input, setInput] = useState("");
  const [results, setResults] = useState<{ q: EstimateQuestion; guess: number; v: Verdict }[]>([]);
  const answered = results.length > i;
  const q = qs[i];
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), [i, seed]);

  const submit = () => {
    const guess = parseNum(input);
    if (guess === null || !q) return;
    const next = [...results, { q, guess, v: judge(guess, q.answer) }];
    setResults(next);
    if (next.length === qs.length) {
      const right = next.filter((r) => r.v !== "off").length;
      localStorage.setItem(EST, JSON.stringify([{ at: new Date().toISOString(), right, total: qs.length }, ...loadEstimateRuns()].slice(0, 50)));
    }
  };
  const restart = () => { setSeed((s) => s + 1); setI(0); setResults([]); setInput(""); };

  if (!q) {
    const right = results.filter((r) => r.v !== "off").length;
    return (
      <div className="drill-card">
        <p className="phase-pill">Drill done</p>
        <h2 className="drill-q">{right} of {results.length} within 30%</h2>
        <ul className="drill-summary">
          {results.map((r) => (
            <li key={r.q.id} className={`v-${r.v}`}><span>{r.q.skill}</span><span>you {fmtNum(r.guess)} · answer {fmtNum(r.q.answer)} {r.q.unit}</span></li>
          ))}
        </ul>
        <button className="primary" onClick={restart}>New drill</button>
      </div>
    );
  }
  const res = results[i];
  return (
    <div className="drill-card">
      <div className="drill-meta">
        <span className="phase-pill">{q.skill}</span>
        <span className="muted">{i + 1} of {qs.length}</span>
      </div>
      <h2 className="drill-q">{q.prompt}</h2>
      <form className="drill-input" onSubmit={(e) => { e.preventDefault(); if (answered) { setI(i + 1); setInput(""); } else submit(); }}>
        <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. 23k, 2.5M, 40" disabled={answered} aria-label="Your estimate" />
        <span className="unit">{q.unit}</span>
        <button className="primary" type="submit" disabled={!answered && parseNum(input) === null}>{answered ? (i < qs.length - 1 ? "Next →" : "Finish") : "Check"}</button>
      </form>
      <p className="muted small-text">Do it in your head the way you would out loud. Within 30% counts.</p>
      {res && (
        <div className={`drill-result v-${res.v}`}>
          <p className="verdict">{res.v === "spot-on" ? "Spot on." : res.v === "close" ? "Close enough for an interview." : "Off by more than 30%."} You said {fmtNum(res.guess)}; answer: <strong>{fmtNum(q.answer)} {q.unit}</strong></p>
          <ol>{q.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- deep-dive cards

function CardDrill() {
  const [states, setStates] = useState(loadCardStates);
  const [queue, setQueue] = useState<Card[]>(() => dueCards(ALL_CARDS, loadCardStates(), 10));
  const [answer, setAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listen = useListen((h) => { if (h.who === "me") setAnswer((a) => (a ? `${a} ${h.text}` : h.text)); });
  const card = queue[0];

  const rate = (r: Rating) => {
    if (!card) return;
    const next = { ...states, [card.id]: review(states[card.id], r) };
    setStates(next);
    localStorage.setItem(CARDS, JSON.stringify(next));
    setQueue((q) => (r === "missed" ? [...q.slice(1), card] : q.slice(1)));
    setAnswer(""); setRevealed(false); setCheck(null); setError(null);
    listen.stop();
  };
  const runCheck = async () => {
    if (!card || !answer.trim()) return;
    setChecking(true); setError(null);
    try { setCheck(await api.check(card.id, answer)); setRevealed(true); } catch (e) { setError((e as Error).message); } finally { setChecking(false); }
  };

  const mastered = ALL_CARDS.filter((c) => (states[c.id]?.box ?? 0) >= 4).length;
  if (!card) {
    const nextDue = Object.values(states).map((s) => s.due).filter((d) => d > today()).sort((a, b) => a - b)[0];
    return (
      <div className="drill-card">
        <p className="phase-pill">All caught up</p>
        <h2 className="drill-q">No cards due. {mastered} of {ALL_CARDS.length} mastered.</h2>
        {nextDue && <p className="muted">Next cards come back in {nextDue - today()} day{nextDue - today() > 1 ? "s" : ""}.</p>}
        <button onClick={() => setQueue(ALL_CARDS.filter((c) => !states[c.id] || states[c.id]!.box < 4).slice(0, 10))}>Practise anyway</button>
      </div>
    );
  }
  return (
    <div className="drill-card">
      <div className="drill-meta">
        <span className="phase-pill">{card.problem} · {card.title}</span>
        <span className="muted">{queue.length} left · {mastered}/{ALL_CARDS.length} mastered</span>
      </div>
      <h2 className="drill-q">“{card.question}”</h2>
      <textarea className="drill-answer" rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={HOSTED ? "Answer as you would out loud, then reveal and rate yourself." : "Answer as you would out loud: type it, or use the mic."} disabled={revealed} />
      <div className="row">
        {HOSTED ? null : listen.state === "off" ? (
          <button onClick={() => void listen.start()} disabled={revealed}>Answer by voice</button>
        ) : (
          <button onClick={listen.stop}>{listen.state === "on" ? (listen.speaking.me ? "Hearing you… stop" : "Listening… stop") : "Starting mic…"}</button>
        )}
        {!revealed && !HOSTED && <button className="primary" onClick={runCheck} disabled={!answer.trim() || checking}>{checking ? "Checking…" : "Check with Sonnet"}</button>}
        {!revealed && <button className={HOSTED ? "primary" : ""} onClick={() => { setRevealed(true); listen.stop(); }}>Reveal answer</button>}
      </div>
      {(error || listen.error) && <p className="notice">{error ?? listen.error}</p>}

      {revealed && (
        <div className="card-reveal">
          {check && (
            <div className={`check s-${check.score}`}>
              <p className="verdict">{["Missed it", "Partly there", "Good", "Complete"][check.score]}</p>
              {check.hit.length > 0 && <ul className="gp-list covered">{check.hit.map((x) => <li key={x}>{x}</li>)}</ul>}
              {check.missed.length > 0 && <ul className="gp-list missed">{check.missed.map((x) => <li key={x}>{x}</li>)}</ul>}
              <h3>Tighter</h3>
              <blockquote>{check.better}</blockquote>
            </div>
          )}
          <h3>Reference answer</h3>
          <p>{card.answer}</p>
          {card.points.length > 0 && <ul className="points">{card.points.map((p) => <li key={p}>{p}</li>)}</ul>}
          <h3>How did you do?</h3>
          <div className="row rate">
            <button onClick={() => rate("missed")}>Missed it · again soon</button>
            <button onClick={() => rate("partly")}>Partly · tomorrow</button>
            <button className="primary" onClick={() => rate("nailed")}>Nailed it · later</button>
          </div>
        </div>
      )}
    </div>
  );
}
