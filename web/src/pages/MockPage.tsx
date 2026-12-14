import { HOSTED } from "../api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ShapeIcon } from "../canvas/BlockShape";
import { ReactFlowProvider } from "@xyflow/react";
import { PHASE_TITLES, referenceDesign, type Beat, type Problem } from "../../../src/problems/schema";
import { beatMinutes, boardCheck, interviewBeats, pointHit, referenceAt } from "../../../src/problems/interview";
import { simulate } from "../../../src/sim/simulate";
import { KINDS, type Design } from "../../../src/sim/model";
import { DesignCanvas } from "../canvas/DesignCanvas";
import { DesignEditor } from "../canvas/DesignEditor";
import { PROBLEMS } from "../problems";
import { unlockSpeech, useSpeech } from "../speech";
import { useListen } from "../listen";
import { ProblemList } from "./ProblemList";
import { MicStatus } from "./PracticePage";

// The guided mock: the interviewer asks one beat at a time, you answer out loud or by typing, then
// reveal what a strong answer says, which points you hit, and what should be on the board by now.

/** What the hands-free strip says at each stage. */
function hfText(stage: Stage, micOn: boolean, heard: boolean, thinkLeft: number): string {
  if (stage === "asking") return "Interviewer is asking…";
  if (stage === "answering") return micOn ? (heard ? `Answering — go quiet for ${QUIET_S}s when you're done` : "Your turn: answer out loud") : `Think it through — the answer plays in ${thinkLeft}s`;
  if (stage === "teaching") return "Strong answer — listen and compare";
  return "Next question in a moment…";
}

/** One finished beat, kept for the summary and history. */
interface BeatResult {
  title: string;
  phase: Beat["phase"];
  hit: number;
  total: number;
  seconds: number;
  budget: number;
  /** False when you moved on without revealing it; skipped beats don't count toward the score. */
  answered: boolean;
}
interface MockRun {
  problemId: string;
  at: string;
  beats: BeatResult[];
}
const RUNS = "sds.mock.v1";
const loadRuns = (): MockRun[] => {
  try {
    return JSON.parse(localStorage.getItem(RUNS) ?? "[]") as MockRun[];
  } catch {
    return [];
  }
};
const saveRun = (r: MockRun) => localStorage.setItem(RUNS, JSON.stringify([r, ...loadRuns()].slice(0, 30)));

/** Beats whose board text goes in the corner of the whiteboard and stays there (requirements, numbers, API, entities). */
const CORNER: Beat["phase"][] = ["requirements", "estimation", "api", "data_model"];

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

type Options = { voice: boolean; speak: boolean; drawMine: boolean; handsFree: boolean };

/** Hands-free: seconds of quiet after you've spoken before the answer is revealed. */
const QUIET_S = 4;
/** Hands-free without a mic: seconds to think between the question and the answer being read. */
const THINK_S = 20;
/** Hands-free: pause between the strong answer finishing and the next question. */
const GAP_MS = 3000;
/** Where a hands-free beat is: the interviewer asking, your turn, the strong answer being read, or the pause before the next. */
type Stage = "asking" | "answering" | "teaching" | "gap";

export function MockPage({ problemId: initial, onTutor }: { problemId?: string; onTutor: (id: string) => void }) {
  const [problemId, setProblemId] = useState(initial ?? localStorage.getItem("sds.mock.problem") ?? "ticketmaster");
  const problem = PROBLEMS.find((p) => p.id === problemId) ?? PROBLEMS[0]!;
  const [run, setRun] = useState<Options | null>(null);
  const [done, setDone] = useState<MockRun | null>(null);
  useEffect(() => localStorage.setItem("sds.mock.problem", problem.id), [problem.id]);
  useEffect(() => { if (initial) setProblemId(initial); }, [initial]);

  if (done) return <Summary run={done} problem={problem} onAgain={() => setDone(null)} onTutor={() => onTutor(problem.id)} />;
  if (run) return <Session key={problem.id} problem={problem} {...run} onDone={(r) => { setRun(null); setDone(r); }} onQuit={() => setRun(null)} />;
  return (
    <div className="tutor">
      <ProblemList selected={problem.id} onSelect={setProblemId} />
      <Start problem={problem} onStart={setRun} onOpen={setDone} />
    </div>
  );
}

function Start({ problem, onStart, onOpen }: { problem: Problem; onStart: (o: Options) => void; onOpen: (r: MockRun) => void }) {
  const beats = interviewBeats(problem);
  const [speak, setSpeak] = useState(true);
  const [drawMine, setDrawMine] = useState(true);
  const [handsFree, setHandsFree] = useState(() => localStorage.getItem("sds.mock.handsfree") === "1");
  const start = (voice: boolean) => {
    // The tap that starts a run unlocks speech on iPad, so later lines can play without one.
    unlockSpeech();
    localStorage.setItem("sds.mock.handsfree", handsFree ? "1" : "0");
    onStart({ voice, speak: speak || handsFree, drawMine: drawMine && !handsFree, handsFree });
  };
  const past = loadRuns().filter((r) => r.problemId === problem.id);
  const total = beatMinutes(beats);

  return (
    <div className="start mock-start">
      <div className="start-card">
        <div className="eyebrow">
          <span className={`diff d-${problem.difficulty}`}>{problem.difficulty}</span>
          <span>{beats.length} beats · {total} min{problem.interview ? " · hand-written script" : ""}</span>
        </div>
        <h1>{problem.title}</h1>
        <p className="prompt">{problem.prompt}</p>
        <ol className="beat-preview">
          {beats.map((b, n) => (
            <li key={n} className={`ph-${b.phase}`}>
              <span className="bp-min">{b.minutes}m</span>
              <span className="bp-title">{b.title}</span>
              {b.draw.length > 0 && <span className="bp-draw">draw {b.draw.length}</span>}
            </li>
          ))}
        </ol>
        <ul className="start-how">
          <li>The interviewer asks one beat at a time. Answer out loud, as on the call.</li>
          <li>Press <kbd>R</kbd> to reveal the strong answer, the points you hit, and exactly what should be on the board now.</li>
          <li>Draw on your own board as you go and the reveal checks it against the reference, block by block.</li>
        </ul>
        <div className="start-opts">
          <label className="toggle"><input type="checkbox" checked={speak} onChange={(e) => setSpeak(e.target.checked)} /> Interviewer reads each question aloud</label>
          <label className="toggle"><input type="checkbox" checked={drawMine && !handsFree} disabled={handsFree} onChange={(e) => setDrawMine(e.target.checked)} /> I'll draw my own board (otherwise just watch the reference build)</label>
          <label className="toggle"><input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} /> <span><strong>Hands-free walkthrough.</strong> It asks, you answer out loud, and when you go quiet for {QUIET_S}s it reads the strong answer, builds the board, and moves on by itself. Without a mic it gives you {THINK_S}s to think instead.</span></label>
        </div>
        <div className="start-actions">
          {!HOSTED && <button className="primary big" onClick={() => start(true)}>Start with mic</button>}
          <button className={HOSTED ? "primary big" : ""} onClick={() => start(false)}>{handsFree ? "Start, no mic (listen along)" : "Start, typing only"}</button>
        </div>
      </div>
      {past.length > 0 && (
        <div className="history">
          <h2>Your runs</h2>
          {past.slice(0, 8).map((r) => {
            const done = r.beats.filter((b) => b.answered !== false);
            const hit = done.reduce((s, b) => s + b.hit, 0);
            const all = done.reduce((s, b) => s + b.total, 0);
            return (
              <button key={r.at} className="history-row" onClick={() => onOpen(r)}>
                <span className="h-score">{all ? Math.round((hit / all) * 100) : 0}%</span>
                <span className="h-level">{hit}/{all} points</span>
                <span className="h-date">{new Date(r.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Session({ problem, voice, speak: speakOn, drawMine, handsFree, onDone, onQuit }: { problem: Problem } & Options & { onDone: (r: MockRun) => void; onQuit: () => void }) {
  const beats = useMemo(() => interviewBeats(problem), [problem]);
  const [i, setI] = useState(0);
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const [answers, setAnswers] = useState<Record<number, string>>({});
  // Ticks per beat: pre-filled from your answer at reveal, then yours to correct.
  const [ticks, setTicks] = useState<Record<number, boolean[]>>({});
  const [spent, setSpent] = useState<Record<number, number>>({});
  const [mine, setMine] = useState<Design>({ nodes: [], edges: [] });
  const [view, setView] = useState<"mine" | "reference">(drawMine ? "mine" : "reference");
  const [openPush, setOpenPush] = useState<number | null>(null);
  // The corner notes: open while the board is all words, folded once boxes go up, unless you choose.
  const [cornerChoice, setCornerChoice] = useState<boolean | null>(null);
  const [now, setNow] = useState(Date.now());
  const startedAt = useRef(Date.now());
  const beatStartedAt = useRef(Date.now());
  const speech = useSpeech();
  const beat = beats[i]!;
  const shown = !!revealed[i];
  const iRef = useRef(i);
  iRef.current = i;

  // Hands-free: where this beat is, and whether you've paused the run.
  const [stage, setStage] = useState<Stage>("asking");
  const [paused, setPaused] = useState(false);
  const answerFrom = useRef(Date.now()); // when your turn began
  const heardAt = useRef(0); // the last time the mic heard you on this turn; 0 = not yet

  // What you say into the mic lands in the current beat's answer.
  const listen = useListen((h) => {
    if (h.who !== "me") return;
    heardAt.current = Date.now();
    const n = iRef.current;
    setAnswers((a) => ({ ...a, [n]: `${a[n] ? `${a[n]} ` : ""}${h.text}` }));
  });
  useEffect(() => { listen.muteMe.current = speech.speaking; }, [speech.speaking, listen.muteMe]);
  useEffect(() => {
    if (voice) void listen.start();
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(t); listen.stop(); speech.stop(); };
    // Once per session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Each new beat: the interviewer asks it.
  useEffect(() => {
    beatStartedAt.current = Date.now();
    setOpenPush(null);
    if (speakOn && !revealed[i] && !handsFree) speech.speak(beat.ask);
    // Only when the beat changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  const bank = useCallback(() => {
    // Add the time on this beat to its running total before leaving it.
    const s = (Date.now() - beatStartedAt.current) / 1000;
    setSpent((x) => ({ ...x, [iRef.current]: (x[iRef.current] ?? 0) + s }));
    beatStartedAt.current = Date.now();
  }, []);

  const reveal = useCallback(() => {
    if (revealed[i]) return;
    speech.stop();
    setRevealed((r) => ({ ...r, [i]: true }));
    setTicks((t) => (t[i] ? t : { ...t, [i]: beat.hit.map((p) => pointHit(p, answers[i] ?? "")) }));
  }, [revealed, i, beat, answers, speech]);

  const go = useCallback((n: number) => {
    if (n < 0 || n >= beats.length) return;
    bank();
    speech.stop();
    setI(n);
  }, [beats.length, bank, speech]);

  const finish = () => {
    bank();
    speech.stop();
    listen.stop();
    const s = { ...spent, [i]: (spent[i] ?? 0) + (Date.now() - beatStartedAt.current) / 1000 };
    const r: MockRun = {
      problemId: problem.id,
      at: new Date().toISOString(),
      beats: beats.map((b, n) => ({ title: b.title, phase: b.phase, hit: (ticks[n] ?? []).filter(Boolean).length, total: b.hit.length, seconds: Math.round(s[n] ?? 0), budget: b.minutes * 60, answered: !!revealed[n] })),
    };
    saveRun(r);
    onDone(r);
  };

  // ---- Hands-free: ask → your turn → strong answer read aloud → short pause → next beat.
  const finishRef = useRef(finish);
  finishRef.current = finish;
  // A new beat, a reveal, or resuming starts the stage over from the top.
  useEffect(() => {
    if (!handsFree || paused) return;
    if (!revealed[i]) {
      setStage("asking");
      speech.speak(beat.ask, () => { answerFrom.current = Date.now(); heardAt.current = 0; setStage("answering"); });
    } else {
      setStage("teaching");
      // On a tablet the strong answer is below the fold; bring it up so it can be read along.
      requestAnimationFrame(() => document.querySelector(".mock-left .revealed")?.scrollIntoView({ behavior: "smooth", block: "start" }));
      speech.speak(beat.say, () => setStage("gap"));
    }
    // Only on those three changes; speech and beat follow i.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handsFree, i, shown, paused]);
  useEffect(() => { if (listen.speaking.me) heardAt.current = Date.now(); }, [listen.speaking.me]);
  // Your turn ends when you've spoken and then gone quiet, when the beat's time is up, or (no mic) after the think time.
  useEffect(() => {
    if (!handsFree || paused || stage !== "answering" || shown) return;
    const micOn = voice && listen.state === "on";
    const quietFor = (Date.now() - heardAt.current) / 1000;
    const done = micOn ? heardAt.current > 0 && !listen.speaking.me && quietFor >= QUIET_S : (Date.now() - answerFrom.current) / 1000 >= THINK_S;
    if (done || onBeatRef.current > beat.minutes * 60) reveal();
  }, [handsFree, paused, stage, shown, now, voice, listen.state, listen.speaking.me, beat, reveal]);
  useEffect(() => {
    if (!handsFree || paused || stage !== "gap") return;
    const t = setTimeout(() => (iRef.current >= beats.length - 1 ? finishRef.current() : go(iRef.current + 1)), GAP_MS);
    return () => clearTimeout(t);
  }, [handsFree, paused, stage, beats.length, go]);
  const togglePause = () => setPaused((p) => { if (!p) speech.stop(); return !p; });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = !!(e.target as HTMLElement).closest("input, textarea, select, [contenteditable]");
      if (typing) {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); reveal(); }
        return;
      }
      // The drawing board takes its own keys (delete, arrows) while a block is focused.
      if ((e.target as HTMLElement).closest(".react-flow")) return;
      if (e.key === "r" || e.key === "R") reveal();
      else if (e.key === "n" || e.key === "N" || e.key === "ArrowRight") go(i + 1);
      else if (e.key === "ArrowLeft") go(i - 1);
      else if (e.key === " ") {
        e.preventDefault();
        if (handsFree) togglePause();
        else if (speech.speaking) speech.stop();
        else speech.speak(shown ? beat.say : beat.ask);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Reference board: up to the previous beat until you reveal, then this beat's blocks pulse in.
  const upTo = shown ? i : i - 1;
  const refDesign = useMemo(() => (upTo < 0 ? { nodes: [], edges: [] } : referenceAt(problem, beats, upTo)), [problem, beats, upTo]);
  const refResult = useMemo(() => simulate(refDesign), [refDesign]);
  const corner = beats.slice(0, upTo + 1).filter((b) => CORNER.includes(b.phase) && b.board.length);
  const cornerOpen = cornerChoice ?? refDesign.nodes.length === 0;
  const check = useMemo(() => boardCheck(refDesign, mine).filter((m) => m.expected.kind !== "client"), [refDesign, mine]);

  const elapsed = (now - startedAt.current) / 1000;
  const onBeat = (now - beatStartedAt.current) / 1000 + (spent[i] ?? 0);
  const onBeatRef = useRef(onBeat);
  onBeatRef.current = onBeat;
  const total = beatMinutes(beats);
  // Where the clock says you should be.
  const expectedBeat = (() => {
    let acc = 0;
    for (const [n, b] of beats.entries()) {
      acc += b.minutes;
      if (elapsed / 60 < acc) return n;
    }
    return beats.length - 1;
  })();
  const behind = expectedBeat > i;

  return (
    <div className="workspace mock">
      <div className="toolbar mock-bar">
        <strong className="round-title">{problem.title}</strong>
        <ol className="beat-track" aria-label="Beats">
          {beats.map((b, n) => (
            <li key={n} style={{ flexGrow: b.minutes }} className={`ph-${b.phase}${n === i ? " on" : ""}${revealed[n] ? " done" : ""}${n === expectedBeat ? " clock-here" : ""}`}>
              <button onClick={() => go(n)} title={`${b.title} · ${b.minutes} min`} aria-label={`Beat ${n + 1}: ${b.title}`} />
            </li>
          ))}
        </ol>
        <span className={`clock${behind ? " behind" : ""}`} title={behind ? `The clock says you should be on "${beats[expectedBeat]!.title}"` : "On pace"}>
          {mmss(elapsed)} / {total}:00
        </span>
        <button className="ghost" onClick={onQuit}>Quit</button>
        <button className="primary" onClick={finish}>End & review</button>
      </div>

      <div className="mock-body">
        <section className="mock-left" aria-live="polite">
          <div className="beat-meta">
            <span className={`phase-tag ph-${beat.phase}`}>{PHASE_TITLES[beat.phase]}</span>
            <span className="muted">Beat {i + 1} of {beats.length}</span>
            <span className="spacer" />
            <span className={`beat-clock${onBeat > beat.minutes * 60 ? " over" : ""}`}>{mmss(onBeat)} / {beat.minutes}:00</span>
          </div>
          <h2 className="beat-title">{beat.title}</h2>
          {handsFree && (
            <div className={`handsfree hf-${paused ? "paused" : stage}`} role="status">
              <span className="hf-dot" aria-hidden />
              <span className="hf-text">{paused ? "Paused" : hfText(stage, voice && listen.state === "on", heardAt.current > 0, Math.max(0, Math.ceil(THINK_S - (now - answerFrom.current) / 1000)))}</span>
              <span className="spacer" />
              {!paused && stage === "answering" && <button onClick={reveal}>I'm done</button>}
              {!paused && (stage === "teaching" || stage === "gap") && i < beats.length - 1 && <button onClick={() => go(i + 1)}>Next now</button>}
              <button className="primary" onClick={togglePause}>{paused ? "Resume" : "Pause"}</button>
            </div>
          )}

          <figure className="interviewer">
            <figcaption>
              <span className="avatar" aria-hidden>IV</span> Interviewer
              {speech.supported && (
                <button className="link" onClick={() => (speech.speaking ? speech.stop() : speech.speak(beat.ask))}>{speech.speaking ? "Stop" : "Say it again"}</button>
              )}
            </figcaption>
            <blockquote>{beat.ask}</blockquote>
          </figure>
          {beat.cue && <p className="cue"><span>Board</span>{beat.cue}</p>}

          <div className="your-answer">
            <div className="ya-head">
              <span>Your answer</span>
              {voice ? <MicStatus state={listen.state} speaking={listen.speaking.me} error={listen.error} onRetry={() => void listen.start()} /> : <span className="muted">Typing</span>}
            </div>
            <textarea
              value={answers[i] ?? ""}
              onChange={(e) => setAnswers((a) => ({ ...a, [i]: e.target.value }))}
              placeholder={voice ? "Talk; your words appear here. You can also type." : "Type what you'd say…"}
              rows={shown ? 3 : 6}
            />
          </div>

          {!shown ? (
            <div className="reveal-row">
              <button className="primary big" onClick={reveal}>Reveal answer & board <kbd>R</kbd></button>
              <button onClick={() => go(i + 1)} disabled={i === beats.length - 1}>Skip</button>
            </div>
          ) : (
            <div className="revealed">
              <section className="strong">
                <header>
                  <h3>Strong answer</h3>
                  {speech.supported && <button className="link" onClick={() => (speech.speaking ? speech.stop() : speech.speak(beat.say))}>{speech.speaking ? "Stop" : "Read aloud"}</button>}
                </header>
                <p>{beat.say}</p>
              </section>

              {beat.hit.length > 0 && (
                <section className="hits">
                  <h3>Did you hit these? <span className="muted">{(ticks[i] ?? []).filter(Boolean).length}/{beat.hit.length}</span></h3>
                  <ul>
                    {beat.hit.map((p, n) => (
                      <li key={p}>
                        <label className={ticks[i]?.[n] ? "on" : ""}>
                          <input type="checkbox" checked={!!ticks[i]?.[n]} onChange={() => setTicks((t) => ({ ...t, [i]: (t[i] ?? beat.hit.map(() => false)).map((v, k) => (k === n ? !v : v)) }))} />
                          {p}
                        </label>
                      </li>
                    ))}
                  </ul>
                  <p className="footnote">Pre-ticked from the words in your answer. Correct them honestly.</p>
                </section>
              )}

              {(beat.draw.length > 0 || beat.board.length > 0) && (
                <section className="draw-now">
                  <h3>Put on the board now</h3>
                  {beat.draw.length > 0 && (
                    <ul className="draw-list">
                      {beat.draw.map((id) => {
                        const n = refDesign.nodes.find((x) => x.id === id);
                        if (!n) return null;
                        return (
                          <li key={id} className={`k-${n.kind}`}>
                            <ShapeIcon kind={n.kind} />
                            <span className="dl-label">{n.label}</span>
                            <span className="dl-kind">{KINDS[n.kind].title}</span>
                            {n.tech && <span className="dl-tech">{n.tech}</span>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {beat.draw.length > 0 && (
                    <ul className="arrow-list">
                      {refDesign.edges.filter((e) => beat.draw.includes(e.source) || beat.draw.includes(e.target)).map((e) => (
                        <li key={e.id}>
                          <span>{refDesign.nodes.find((n) => n.id === e.source)?.label}</span>
                          <span className="arr">{e.carries === "push" ? "⇢" : "→"}</span>
                          <span>{refDesign.nodes.find((n) => n.id === e.target)?.label}</span>
                          {e.label && <em>{e.label}</em>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {beat.board.length > 0 && (
                    <pre className="whiteboard">{beat.board.join("\n")}</pre>
                  )}
                </section>
              )}

              {mine.nodes.length > 0 && check.length > 0 && (
                <section className="board-check">
                  <h3>Your board vs the reference <span className="muted">{check.filter((m) => m.mine).length}/{check.length}</span></h3>
                  <ul>
                    {check.map((m) => (
                      <li key={m.expected.id} className={m.mine ? "ok" : "miss"}>
                        <span className="mark">{m.mine ? "✓" : "✗"}</span>
                        <span>{m.expected.label}</span>
                        <span className="muted">{m.mine ? `your “${m.mine.label}”` : `missing: add a ${KINDS[m.expected.kind].title.toLowerCase()}`}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {beat.pushback.length > 0 && (
                <section className="pushback">
                  <h3>Where they push next</h3>
                  {beat.pushback.map((q, n) => (
                    <div key={q.q} className={`pb${openPush === n ? " open" : ""}`}>
                      <button className="pb-q" onClick={() => { setOpenPush(openPush === n ? null : n); if (openPush !== n && speakOn) speech.speak(q.q); }}>“{q.q}”</button>
                      {openPush === n && <p className="pb-a">{q.a}</p>}
                    </div>
                  ))}
                </section>
              )}

              {beat.avoid.length > 0 && (
                <section className="avoid">
                  <h3>Don't say</h3>
                  <ul>{beat.avoid.map((x) => <li key={x}>{x}</li>)}</ul>
                </section>
              )}
            </div>
          )}

          <div className="mock-nav">
            <button onClick={() => go(i - 1)} disabled={i === 0}>← Back</button>
            <span className="spacer" />
            {i < beats.length - 1 ? (
              <button className={shown ? "primary" : ""} onClick={() => go(i + 1)}>Next beat →</button>
            ) : (
              <button className="primary" onClick={finish}>Finish & review</button>
            )}
          </div>
          <p className="keys"><kbd>Space</kbd> {handsFree ? "pause" : "say it again"} · <kbd>R</kbd> reveal · <kbd>N</kbd>/<kbd>→</kbd> next · <kbd>←</kbd> back · <kbd>⌘↵</kbd> reveal while typing</p>
        </section>

        <section className="mock-board">
          <div className="board-head">
            <div className="seg flat" role="tablist">
              <button role="tab" aria-selected={view === "mine"} className={view === "mine" ? "on" : ""} onClick={() => setView("mine")}>My board</button>
              <button role="tab" aria-selected={view === "reference"} className={view === "reference" ? "on" : ""} onClick={() => setView("reference")}>Reference{shown && beat.draw.length ? ` +${beat.draw.length}` : ""}</button>
            </div>
            <span className="board-status">
              {view === "mine" ? (mine.nodes.length ? `${mine.nodes.length} block${mine.nodes.length > 1 ? "s" : ""} on your board` : "Drag blocks from the left; drag between edges to connect") : `${refDesign.nodes.length} blocks · ${refDesign.edges.length} arrows by this beat`}
            </span>
            {corner.length > 0 && (
              <button className="ghost small-btn" onClick={() => setCornerChoice(!cornerOpen)} aria-expanded={cornerOpen}>
                {cornerOpen ? "Hide" : "Show"} board corner ({corner.length})
              </button>
            )}
          </div>
          {view === "mine" ? (
            <DesignEditor design={mine} onChange={setMine} hideResults />
          ) : (
            <div className="walk-canvas">
              {refDesign.nodes.length ? (
                <ReactFlowProvider>
                  <DesignCanvas design={refDesign} result={refResult} highlight={shown ? beat.draw : []} focus={shown && beat.draw.length >= 3 ? beat.draw : []} readOnly />
                </ReactFlowProvider>
              ) : (
                <div className="canvas-empty">
                  <p>No boxes yet.</p>
                  <p className="muted">{i < 2 ? "Clarify and estimate first. Write those in the corner; boxes come after." : "Reveal this beat to see what goes up."}</p>
                </div>
              )}
              {!shown && beat.draw.length > 0 && <p className="board-hint">This beat adds {beat.draw.length} block{beat.draw.length > 1 ? "s" : ""}. Draw what you think, then reveal.</p>}
            </div>
          )}
          {corner.length > 0 && cornerOpen && (
            <aside className={`corner${view === "mine" ? " on-mine" : ""}`} aria-label="Board corner">
              <h4>Corner of the board</h4>
              {corner.map((b) => (
                <div key={b.title} className="corner-group">
                  <span className={`phase-tag ph-${b.phase}`}>{PHASE_TITLES[b.phase]}</span>
                  <ul>{b.board.map((l) => <li key={l}>{l}</li>)}</ul>
                </div>
              ))}
            </aside>
          )}
        </section>
      </div>
    </div>
  );
}

function Summary({ run, problem, onAgain, onTutor }: { run: MockRun; problem: Problem; onAgain: () => void; onTutor: () => void }) {
  const done = run.beats.filter((b) => b.answered !== false);
  const hit = done.reduce((s, b) => s + b.hit, 0);
  const all = done.reduce((s, b) => s + b.total, 0);
  const secs = run.beats.reduce((s, b) => s + b.seconds, 0);
  const pct = all ? Math.round((hit / all) * 100) : 0;
  // Weakest answered beats first: the share of points missed, ties broken by time overrun.
  const weak = done.filter((b) => b.total).sort((a, b) => a.hit / a.total - b.hit / b.total || b.seconds / b.budget - a.seconds / a.budget).slice(0, 3);
  const design = useMemo(() => referenceDesign(problem), [problem]);
  const result = useMemo(() => simulate(design), [design]);

  return (
    <div className="review mock-summary">
      <div className="grade">
        <div className="grade-head">
          <div className={`grade-score ${pct >= 75 ? "t-good" : pct >= 50 ? "t-warn" : "t-bad"}`}><span className="n">{pct}</span><span className="d">%</span></div>
          <div>
            <h1>{problem.title}</h1>
            <p className="muted">{hit} of {all} points on {done.length} of {run.beats.length} beats · {mmss(secs)} total · {new Date(run.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
          </div>
        </div>
        {weak.length > 0 && (
          <p className="weak-note">Work on next: {weak.map((b) => `“${b.title}” (${b.hit}/${b.total})`).join(", ")}.</p>
        )}
        <table className="beat-table">
          <thead><tr><th>Beat</th><th>Points</th><th>Time</th></tr></thead>
          <tbody>
            {run.beats.map((b, n) => (
              <tr key={n} className={b.answered === false ? "skipped" : ""}>
                <td><span className={`phase-tag ph-${b.phase}`}>{PHASE_TITLES[b.phase]}</span> {b.title}</td>
                <td>
                  <span className="mini-bar"><span style={{ width: `${b.total ? (b.hit / b.total) * 100 : 0}%` }} /></span>
                  {b.answered === false ? "skipped" : b.total ? `${b.hit}/${b.total}` : "–"}
                </td>
                <td className={b.seconds > b.budget ? "over" : ""}>{mmss(b.seconds)} <span className="muted">/ {mmss(b.budget)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="grade-actions">
          <button className="primary" onClick={onAgain}>Run it again</button>
          <button onClick={onTutor}>Study it in Tutor</button>
        </div>
      </div>
      <div className="review-canvas">
        <p className="board-caption">The full reference board</p>
        <ReactFlowProvider>
          <DesignCanvas design={design} result={result} readOnly />
        </ReactFlowProvider>
      </div>
    </div>
  );
}
