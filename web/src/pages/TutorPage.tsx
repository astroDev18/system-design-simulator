import { useEffect, useMemo, useState } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import { PHASE_TITLES, referenceDesign, type Problem, type Step } from "../../../src/problems/schema";
import { simulate } from "../../../src/sim/simulate";
import { KINDS, type Design } from "../../../src/sim/model";
import { DesignCanvas } from "../canvas/DesignCanvas";
import { PROBLEMS } from "../problems";
import { useSpeech } from "../speech";
import { ProblemList } from "./ProblemList";
import { cardById } from "../bank";

type Props = { onOpenInSandbox: (d: Design) => void; onPractice: (id: string) => void; onMock: (id: string) => void; onCard: (id: string) => void };

/** A guided round: each step is said aloud, its points shown, and the reference diagram built up. */
export function TutorPage({ onOpenInSandbox, onPractice, onMock, onCard }: Props) {
  const [problemId, setProblemId] = useState(() => new URLSearchParams(location.search).get("problem") ?? localStorage.getItem("sds.tutor.problem") ?? PROBLEMS[0]!.id);
  const problem = PROBLEMS.find((p) => p.id === problemId) ?? PROBLEMS[0]!;
  useEffect(() => localStorage.setItem("sds.tutor.problem", problem.id), [problem.id]);

  return (
    <div className="tutor">
      <ProblemList selected={problem.id} onSelect={setProblemId} />
      <ReactFlowProvider>
        <Walkthrough key={problem.id} problem={problem} onOpenInSandbox={onOpenInSandbox} onPractice={onPractice} onMock={onMock} onCard={onCard} />
      </ReactFlowProvider>
    </div>
  );
}

function Walkthrough({ problem, onOpenInSandbox, onPractice, onMock, onCard }: { problem: Problem } & Props) {
  // ?step=N (1-based) opens a given step, for links and bookmarks.
  const [i, setI] = useState(() => Math.max(0, Math.min(problem.steps.length - 1, Number(new URLSearchParams(location.search).get("step") ?? 1) - 1)));
  const [auto, setAuto] = useState(false);
  const speech = useSpeech();
  const step = problem.steps[i]!;
  const last = i === problem.steps.length - 1;

  // Blocks revealed so far; the ones from this step pulse.
  const shown = useMemo(() => new Set(problem.steps.slice(0, i + 1).flatMap((s) => s.reveal)), [problem, i]);
  const design = useMemo(() => referenceDesign(problem, shown), [problem, shown]);
  const result = useMemo(() => simulate(design), [design]);
  // Clicked block or arrow: show how to defend it.
  const [picked, setPicked] = useState<string | null>(null);


  const go = (n: number) => {
    speech.stop();
    setI(Math.max(0, Math.min(problem.steps.length - 1, n)));
  };

  // Auto mode: read the step, then move on when the voice finishes.
  useEffect(() => {
    if (!auto) return;
    speech.speak(narration(problem, step, i), () => {
      if (i < problem.steps.length - 1) setI(i + 1);
      else setAuto(false);
    });
    // Re-run only when the step changes or auto is switched on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.key === "ArrowRight") go(i + 1);
      else if (e.key === "ArrowLeft") go(i - 1);
      else if (e.key === " ") {
        e.preventDefault();
        if (speech.speaking) speech.stop();
        else speech.speak(narration(problem, step, i));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="walk">
      <header className="walk-head">
        <div>
          <h1>{problem.title}</h1>
          <p className="prompt">{problem.prompt}</p>
          {problem.patterns.length > 0 && (
            <p className="pattern-chips">
              Patterns: {problem.patterns.map((id) => <button key={id} className="chip" onClick={() => onCard(id)}>{cardById(id)?.title ?? id}</button>)}
            </p>
          )}
        </div>
        <div className="walk-actions">
          <button onClick={() => onOpenInSandbox(referenceDesign(problem))}>Open design in sandbox</button>
          <button onClick={() => onPractice(problem.id)}>Graded practice</button>
          <button className="primary" onClick={() => onMock(problem.id)}>Mock interview this one</button>
        </div>
      </header>

      <ol className="phase-rail" aria-label="Steps">
        {problem.steps.map((s, n) => (
          <li key={n} className={n === i ? "on" : n < i ? "done" : ""}>
            <button onClick={() => go(n)} title={s.title}>
              <span className="phase-dot" />
              {PHASE_TITLES[s.phase]}
            </button>
          </li>
        ))}
      </ol>

      <div className="walk-body">
        <section className="step-card" aria-live="polite">
          <div className="step-meta">
            <span className="phase-pill">{PHASE_TITLES[step.phase]}</span>
            <span className="step-count">Step {i + 1} of {problem.steps.length}</span>
          </div>
          <h2>{step.title}</h2>
          <p className="say">{step.say}</p>
          {picked && design.nodes.some((n) => n.id === picked) || design.edges.some((e) => e.id === picked) ? (
            <DefendCard problem={problem} design={design} id={picked} onClose={() => setPicked(null)} speak={speech.speak} />
          ) : (
            <>
              {step.points.length > 0 && (
                <ul className="points">
                  {step.points.map((p) => <li key={p}>{p}</li>)}
                </ul>
              )}
              <PhaseDetail problem={problem} step={step} onTry={() => onOpenInSandbox(referenceDesign(problem))} />
            </>
          )}

          <div className="step-controls">
            <button onClick={() => go(i - 1)} disabled={i === 0} aria-label="Previous step">← Back</button>
            {speech.supported && (
              <button onClick={() => (speech.speaking ? speech.stop() : speech.speak(narration(problem, step, i)))}>
                {speech.speaking ? "Stop reading" : "Read aloud"}
              </button>
            )}
            {speech.supported && (
              <label className="toggle small">
                <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); if (!e.target.checked) speech.stop(); }} />
                Auto-play
              </label>
            )}
            <span className="spacer" />
            <button className="primary" onClick={() => go(i + 1)} disabled={last}>Next →</button>
          </div>
          <p className="keys">← → to move · Space to read aloud</p>
        </section>

        <div className="walk-canvas">
          {design.nodes.length ? (
            <>
              <DesignCanvas design={design} result={result} highlight={step.reveal} selected={picked} onSelect={setPicked} readOnly />
              {!picked && <p className="defend-hint">Click any block or arrow to see how to defend it.</p>}
            </>
          ) : (
            <div className="canvas-empty">
              <p>The diagram starts once requirements, numbers and the API are settled.</p>
              <p className="muted">Interviewers want those first; drawing boxes too early is a common miss.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** What the voice says: the step, plus the deep-dive answers on that step. */
function narration(p: Problem, s: Step, i: number): string {
  const intro = i === 0 ? `${p.title}. ${p.prompt} ` : "";
  const dives = s.phase === "deep_dive" ? p.deep_dives.map((d) => ` ${d.question} ${d.answer}`).join("") : "";
  return `${intro}${s.title}. ${s.say}${dives}`;
}

/** The reference material for the phase: what you'd say or write on the board. */
function PhaseDetail({ problem: p, step, onTry }: { problem: Problem; step: Step; onTry: () => void }) {
  switch (step.phase) {
    case "requirements":
      return (
        <div className="detail">
          <Block title="Functional" items={p.requirements.functional} />
          <Block title="Non-functional" items={p.requirements.non_functional} />
          {p.requirements.out_of_scope.length > 0 && <Block title="Out of scope" items={p.requirements.out_of_scope} />}
        </div>
      );
    case "estimation":
      return (
        <table className="detail estimates">
          <tbody>
            {p.estimates.map((e) => (
              <tr key={e.label}><th>{e.label}</th><td>{e.value}</td></tr>
            ))}
          </tbody>
        </table>
      );
    case "api":
      return <div className="detail"><ul className="mono">{p.api.map((a) => <li key={a}>{a}</li>)}</ul></div>;
    case "data_model":
      return (
        <div className="detail">
          {p.core_entities.length > 0 && <Block title="Core entities (say these first)" items={p.core_entities} />}
          <ul className="mono">{p.data_model.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      );
    case "deep_dive":
      return (
        <div className="detail dives">
          {p.deep_dives.map((d) => (
            <details key={d.id} className="dive">
              <summary>
                <span className="dive-title">{d.title}</span>
                <span className="dive-q">"{d.question}"</span>
              </summary>
              {d.options.length > 0 && (
                <ol className="ladder">
                  {d.options.map((o) => (
                    <li key={o.idea} className={`l-${o.level}`}>
                      <span className="ladder-level">{o.level}</span>
                      <div><strong>{o.idea}</strong><p>{o.why}</p></div>
                    </li>
                  ))}
                </ol>
              )}
              <p>{d.answer}</p>
              {d.points.length > 0 && <ul className="points">{d.points.map((x) => <li key={x}>{x}</li>)}</ul>}
              {d.try && (
                <p className="try">
                  <strong>Try it:</strong> {d.try} <button className="link" onClick={onTry}>Open in sandbox</button>
                </p>
              )}
            </details>
          ))}
        </div>
      );
    case "tradeoffs":
      return (
        <div className="detail">
          {p.pitfalls.length > 0 && <Block title="Where candidates lose points" items={p.pitfalls} tone="warn" />}
          {p.levels && (
            <div className="detail-block levels">
              <h3>What passes at each level</h3>
              <dl>
                <dt>Mid</dt><dd>{p.levels.mid}</dd>
                <dt>Senior</dt><dd>{p.levels.senior}</dd>
                <dt>Staff</dt><dd>{p.levels.staff}</dd>
              </dl>
            </div>
          )}
        </div>
      );
    default:
      return null;
  }
}

function Block({ title, items, tone }: { title: string; items: string[]; tone?: "warn" }) {
  return (
    <div className={`detail-block${tone ? ` t-${tone}` : ""}`}>
      <h3>{title}</h3>
      <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

/** Click a block or arrow on the reference diagram: what it is, why it's there, and the follow-ups you'll get. */
function DefendCard({ problem, design, id, onClose, speak }: { problem: Problem; design: Design; id: string | null; onClose: () => void; speak: (text: string) => void }) {
  const node = design.nodes.find((n) => n.id === id);
  const edge = design.edges.find((e) => e.id === id);
  if (!node && !edge) return null;
  if (edge) {
    const name = (x: string) => design.nodes.find((n) => n.id === x)?.label ?? x;
    return (
      <aside className="defend" aria-label="Arrow">
        <header><span className="phase-pill">Arrow</span><span className="spacer" /><button className="link" onClick={onClose}>Back to the step</button></header>
        <h3>{name(edge.source)} → {name(edge.target)}</h3>
        <p className="defend-label">{edge.label ?? "(no label)"}</p>
        {edge.carries === "push" && <p className="muted">A push: the source delivers to the target; it isn't a request the target makes.</p>}
      </aside>
    );
  }
  const n = node!;
  const d = problem.defend[n.id];
  return (
    <aside className="defend" aria-label={`Defend ${n.label}`}>
      <header>
        <span className="phase-pill">{KINDS[n.kind].title}</span>
        <span className="spacer" />
        {d && <button className="link" onClick={() => speak(`${n.label}. ${n.tech ? `${n.tech}. ` : ""}${d.why}`)}>Read aloud</button>}
        <button className="link" onClick={onClose}>Back to the step</button>
      </header>
      <h3>{n.label}</h3>
      {n.tech && <p className="defend-tech">{n.tech}</p>}
      {n.note && <p className="muted">{n.note}</p>}
      {d ? (
        <>
          <h4>Why it's here</h4>
          <p>{d.why}</p>
          {d.alternatives.length > 0 && (
            <>
              <h4>Instead, you could…</h4>
              <ul>{d.alternatives.map((a) => <li key={a}>{a}</li>)}</ul>
            </>
          )}
          {d.questions.length > 0 && (
            <>
              <h4>They'll ask</h4>
              {d.questions.map((q) => (
                <details key={q.q} className="defend-q">
                  <summary>“{q.q}”</summary>
                  <p>{q.a}</p>
                </details>
              ))}
            </>
          )}
        </>
      ) : (
        n.kind === "client" && <p className="muted">Where the traffic comes from.</p>
      )}
    </aside>
  );
}
