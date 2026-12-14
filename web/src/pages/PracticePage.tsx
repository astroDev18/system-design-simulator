import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import { PHASES, PHASE_MINUTES, PHASE_TITLES, referenceDesign, type Phase, type Problem } from "../../../src/problems/schema";
import type { Design } from "../../../src/sim/model";
import { simulate } from "../../../src/sim/simulate";
import { coverage, coverageLine } from "../../../src/grade/coverage";
import { api, HOSTED, REPO, type Grade, type TranscriptLine } from "../api";
import { DesignEditor } from "../canvas/DesignEditor";
import { DesignCanvas } from "../canvas/DesignCanvas";
import { PROBLEMS } from "../problems";
import { useSpeech } from "../speech";
import { useListen } from "../listen";
import { ProblemList } from "./ProblemList";
import { GradeView } from "./GradeView";

/** A saved attempt, kept in this browser. */
export interface Attempt {
  problemId: string;
  at: string;
  grade: Grade;
  design: Design;
  transcript: TranscriptLine[];
  seconds: number;
}
const ATTEMPTS = "sds.attempts.v1";
export const loadAttempts = (): Attempt[] => {
  try {
    return JSON.parse(localStorage.getItem(ATTEMPTS) ?? "[]") as Attempt[];
  } catch {
    return [];
  }
};
const saveAttempt = (a: Attempt) => localStorage.setItem(ATTEMPTS, JSON.stringify([a, ...loadAttempts()].slice(0, 30)));

/** Seconds of quiet after you speak before the interviewer jumps in (auto mode). */
const PAUSE_S = 5;

type Props = { problemId?: string; onTutor: (id: string) => void };

export function PracticePage({ problemId: initial, onTutor }: Props) {
  const [problemId, setProblemId] = useState(initial ?? localStorage.getItem("sds.practice.problem") ?? PROBLEMS[0]!.id);
  const problem = PROBLEMS.find((p) => p.id === problemId) ?? PROBLEMS[0]!;
  const [round, setRound] = useState<{ voice: boolean; auto: boolean; sim: boolean } | null>(null);
  // ?review=last opens your most recent graded attempt.
  const [review, setReview] = useState<Attempt | null>(() => (new URLSearchParams(location.search).get("review") === "last" ? loadAttempts()[0] ?? null : null));
  useEffect(() => localStorage.setItem("sds.practice.problem", problem.id), [problem.id]);
  useEffect(() => { if (initial) setProblemId(initial); }, [initial]);

  if (review) return <ReviewScreen attempt={review} problem={problem} onAgain={() => { setReview(null); }} onTutor={() => onTutor(problem.id)} />;
  if (round) return <Round key={problem.id} problem={problem} {...round} onDone={(a) => { setRound(null); setReview(a); }} onQuit={() => setRound(null)} onTutor={() => onTutor(problem.id)} />;
  return (
    <div className="tutor">
      <ProblemList selected={problem.id} onSelect={setProblemId} />
      <StartScreen problem={problem} onStart={setRound} onReview={setReview} />
    </div>
  );
}

function StartScreen({ problem, onStart, onReview }: { problem: Problem; onStart: (o: { voice: boolean; auto: boolean; sim: boolean }) => void; onReview: (a: Attempt) => void }) {
  const [auto, setAuto] = useState(true);
  const [sim, setSim] = useState(true);
  const [claude, setClaude] = useState<boolean | null>(null);
  useEffect(() => { api.status().then((s) => setClaude(s.claude)).catch(() => setClaude(false)); }, []);
  const past = loadAttempts().filter((a) => a.problemId === problem.id);

  return (
    <div className="start">
      <div className="start-card">
        <span className={`diff d-${problem.difficulty}`}>{problem.difficulty}</span>
        <h1>{problem.title}</h1>
        <p className="prompt">{problem.prompt}</p>
        <ul className="start-how">
          <li>The interviewer reads the prompt aloud. Talk through it as you would on a call, and draw on the canvas.</li>
          <li>Go phase by phase: requirements, estimates, API, data model, high-level design, deep dives, trade-offs. A 45-minute clock keeps pace.</li>
          <li>At the end Sonnet grades each phase from what you said and drew, then you can compare with the reference design.</li>
        </ul>
        <div className="start-opts">
          {!HOSTED && <label className="toggle"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Interviewer responds when you pause ({PAUSE_S}s)</label>}
          <label className="toggle"><input type="checkbox" checked={sim} onChange={(e) => setSim(e.target.checked)} /> Show live simulator load while drawing</label>
        </div>
        {HOSTED && <p className="notice">This is the hosted copy, so the AI interviewer and grading are off. You can still run the timed round, talk it through and draw, then end the round to walk through the reference answer step by step. For the interviewer and grading, <a href={REPO} target="_blank" rel="noreferrer">run it on your own machine</a> with a Claude key.</p>}
        {claude === false && !HOSTED && <p className="notice">Claude isn't reachable, so the interviewer and grading won't work. Add ANTHROPIC_API_KEY to .env (or run `ant auth login`) and restart.</p>}
        <div className="start-actions">
          {!HOSTED && <button className="primary big" onClick={() => onStart({ voice: true, auto, sim })}>Start round with mic</button>}
          <button className={HOSTED ? "primary big" : ""} onClick={() => onStart({ voice: false, auto: false, sim })}>Start, typing only</button>
        </div>
      </div>
      {past.length > 0 && (
        <div className="history">
          <h2>Your attempts</h2>
          {past.slice(0, 8).map((a) => (
            <button key={a.at} className="history-row" onClick={() => onReview(a)}>
              <span className="h-score">{a.grade.overall}/10</span>
              <span className="h-level">{a.grade.level}</span>
              <span className="h-date">{new Date(a.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Round({ problem, voice, auto: autoInitial, sim, onDone, onQuit, onTutor }: { problem: Problem; voice: boolean; auto: boolean; sim: boolean; onDone: (a: Attempt) => void; onQuit: () => void; onTutor: () => void }) {
  const [design, setDesign] = useState<Design>({ nodes: [], edges: [] });
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [phase, setPhase] = useState<Phase>("requirements");
  const [auto, setAuto] = useState(autoInitial);
  const [asking, setAsking] = useState(false);
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [showHints, setShowHints] = useState(false);
  const startedAt = useRef(Date.now());
  const [now, setNow] = useState(Date.now());
  const speech = useSpeech();
  const elapsed = (now - startedAt.current) / 1000;
  const lastAskedAt = useRef(-1);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const designRef = useRef(design);
  designRef.current = design;

  const add = useCallback((who: "me" | "them", text: string) => {
    setLines((ls) => [...ls, { who, text, t: (Date.now() - startedAt.current) / 1000 }]);
  }, []);
  const listen = useListen((h) => add(h.who === "them" ? "them" : "me", h.text));

  // The app's own voice shouldn't be transcribed as you.
  useEffect(() => { listen.muteMe.current = speech.speaking; }, [speech.speaking, listen.muteMe]);

  const say = useCallback((text: string) => {
    add("them", text);
    speech.speak(text);
  }, [add, speech]);

  // Open the round: the interviewer gives the prompt. The ref keeps React's dev double-run from saying it twice.
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      say(`Today let's design this. ${problem.prompt} Take it from here; I'm happy to answer questions as you go.`);
    }
    if (voice) void listen.start();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(tick); speech.stop(); listen.stop(); };
    // Runs once per round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const askInterviewer = useCallback(async () => {
    if (asking) return;
    setAsking(true);
    setError(null);
    lastAskedAt.current = linesRef.current.length;
    try {
      const minutes = Math.round((Date.now() - startedAt.current) / 60000);
      say(await api.interviewer(problem.id, linesRef.current, designRef.current, phase, minutes));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAsking(false);
    }
  }, [asking, phase, problem.id, say]);

  // Auto mode: after you've said something new and then paused, the interviewer responds.
  const last = lines[lines.length - 1];
  useEffect(() => {
    if (!auto || asking || speech.speaking || listen.speaking.me || !last || last.who !== "me" || lastAskedAt.current >= lines.length) return;
    const t = setTimeout(() => void askInterviewer(), PAUSE_S * 1000);
    return () => clearTimeout(t);
  }, [auto, asking, speech.speaking, listen.speaking.me, last, lines.length, askInterviewer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !HOSTED) { e.preventDefault(); void askInterviewer(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [askInterviewer]);

  const finish = async () => {
    speech.stop();
    listen.stop();
    // Hosted copy: no grading, so the round ends on the reference walkthrough.
    if (HOSTED) return onTutor();
    setGrading(true);
    setError(null);
    try {
      const grade = await api.grade(problem.id, linesRef.current, designRef.current);
      const a: Attempt = { problemId: problem.id, at: new Date().toISOString(), grade, design: designRef.current, transcript: linesRef.current, seconds: Math.round(elapsed) };
      saveAttempt(a);
      onDone(a);
    } catch (e) {
      setError(`Grading failed: ${(e as Error).message}`);
      setGrading(false);
    }
  };

  // Where you should be by now on a 45-minute clock.
  const expected = useMemo(() => {
    let acc = 0;
    for (const ph of PHASES) {
      acc += PHASE_MINUTES[ph];
      if (elapsed / 60 < acc) return ph;
    }
    return "tradeoffs" as Phase;
  }, [elapsed]);
  const behind = PHASES.indexOf(phase) < PHASES.indexOf(expected);
  const cov = useMemo(() => coverage(problem, design), [problem, design]);
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [lines.length]);

  return (
    <div className="workspace">
      <div className="toolbar round-bar">
        <strong className="round-title">{problem.title}</strong>
        <div className="phase-chips" role="radiogroup" aria-label="Current phase">
          {PHASES.map((ph) => (
            <button key={ph} role="radio" aria-checked={phase === ph} className={`${phase === ph ? "on" : ""}${PHASES.indexOf(ph) < PHASES.indexOf(phase) ? " done" : ""}`} onClick={() => setPhase(ph)} title={`About ${PHASE_MINUTES[ph]} min`}>
              {PHASE_TITLES[ph]}
            </button>
          ))}
        </div>
        <span className={`clock${behind ? " behind" : ""}`} title={behind ? `By now most rounds are on ${PHASE_TITLES[expected]}` : "On pace"}>
          {mmss(elapsed)} / 45:00
        </span>
        <span className="spacer" />
        <button className="ghost" onClick={onQuit} disabled={grading}>Quit</button>
        <button className="primary" onClick={finish} disabled={grading}>{grading ? "Grading…" : HOSTED ? "End & see the reference" : "End & grade"}</button>
      </div>
      <div className="round-body">
        <section className="convo" aria-label="Conversation">
          <div className="convo-status">
            {voice ? <MicStatus state={listen.state} speaking={listen.speaking.me} error={listen.error} onRetry={() => void listen.start()} /> : <span className="muted">Typing only</span>}
            {!HOSTED && <label className="toggle small"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto interviewer</label>}
          </div>
          <div className="convo-lines" ref={scroller}>
            {lines.map((l, i) => (
              <div key={i} className={`line ${l.who}`}>
                <span className="who">{l.who === "me" ? "You" : "Interviewer"} · {mmss(l.t)}</span>
                <p>{l.text}</p>
              </div>
            ))}
            {asking && <div className="line them pending"><span className="who">Interviewer</span><p>…</p></div>}
          </div>
          {behind && <p className="pace">Pace check: by {mmss(elapsed)} most rounds have reached {PHASE_TITLES[expected]}.</p>}
          {error && <p className="notice">{error}</p>}
          <form className="convo-input" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { add("me", draft.trim()); setDraft(""); } }}>
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={voice ? "Or type a line…" : "Type what you'd say…"} rows={2}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
            {!HOSTED && <button type="button" onClick={() => void askInterviewer()} disabled={asking} title="⌘↵">{asking ? "Thinking…" : "Interviewer, go"}</button>}
          </form>
        </section>
        <DesignEditor
          design={design}
          onChange={setDesign}
          hideResults={!sim}
          sideTop={
            <div className="hints">
              <button className="link" onClick={() => setShowHints((s) => !s)}>{showHints ? "Hide hints" : "Stuck? Show hints"}</button>
              {showHints && (
                <>
                  <p className="hint-line">{coverageLine(cov)}</p>
                  <h3>Graders look for ({PHASE_TITLES[phase]})</h3>
                  <ul>{(problem.rubric[phase] ?? []).map((r) => <li key={r}>{r}</li>)}</ul>
                </>
              )}
            </div>
          }
        />
      </div>
    </div>
  );
}

export function MicStatus({ state, speaking, error, onRetry }: { state: string; speaking: boolean; error: string | null; onRetry: () => void }) {
  if (error) return <span className="mic err">{error} <button className="link" onClick={onRetry}>Retry</button></span>;
  if (state === "on") return <span className={`mic on${speaking ? " live" : ""}`}><span className="mic-dot" />{speaking ? "Hearing you" : "Listening"}</span>;
  if (state === "loading-model") return <span className="mic">Loading speech model…</span>;
  if (state === "starting") return <span className="mic">Starting mic…</span>;
  return <span className="mic">Mic off <button className="link" onClick={onRetry}>Start</button></span>;
}

function ReviewScreen({ attempt, problem, onAgain, onTutor }: { attempt: Attempt; problem: Problem; onAgain: () => void; onTutor: () => void }) {
  const [view, setView] = useState<"mine" | "reference">("mine");
  const design = view === "mine" ? attempt.design : referenceDesign(problem);
  const result = useMemo(() => simulate(design), [design]);
  return (
    <div className="review">
      <GradeView grade={attempt.grade} problem={problem} seconds={attempt.seconds} onAgain={onAgain} onTutor={onTutor} transcript={attempt.transcript} />
      <div className="review-canvas">
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={view === "mine"} className={view === "mine" ? "on" : ""} onClick={() => setView("mine")}>Your design</button>
          <button role="tab" aria-selected={view === "reference"} className={view === "reference" ? "on" : ""} onClick={() => setView("reference")}>Reference design</button>
        </div>
        {design.nodes.length ? (
          <ReactFlowProvider key={view}>
            <DesignCanvas design={design} result={result} readOnly />
          </ReactFlowProvider>
        ) : (
          <div className="canvas-empty"><p>Nothing was drawn in this round.</p></div>
        )}
      </div>
    </div>
  );
}
