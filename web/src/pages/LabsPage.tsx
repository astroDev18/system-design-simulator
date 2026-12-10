import { useEffect, useMemo, useState } from "react";
import type { Design } from "../../../src/sim/model";
import { LABS, allGoals, checkLab, type Lab } from "../../../src/labs/labs";
import { DesignEditor } from "../canvas/DesignEditor";
import { useSpeech } from "../speech";

const DONE = "sds.labs.done";
const WORK = (id: string) => `sds.labs.work.${id}`;
export const labsDone = (): Set<string> => new Set(JSON.parse(localStorage.getItem(DONE) ?? "[]") as string[]);

/** Interactive challenges: fix a broken design until the simulator says every goal passes. */
export function LabsPage() {
  const [labId, setLabId] = useState(() => localStorage.getItem("sds.labs.current") ?? LABS[0]!.id);
  const lab = LABS.find((l) => l.id === labId) ?? LABS[0]!;
  const [done, setDone] = useState(labsDone);
  useEffect(() => localStorage.setItem("sds.labs.current", lab.id), [lab.id]);

  const markDone = (id: string) =>
    setDone((d) => {
      if (d.has(id)) return d;
      const next = new Set(d).add(id);
      localStorage.setItem(DONE, JSON.stringify([...next]));
      return next;
    });

  const i = LABS.indexOf(lab);
  return (
    <div className="workspace">
      <div className="toolbar lab-bar">
        <strong>Labs</strong>
        <div className="lab-pills">
          {LABS.map((l, n) => (
            <button key={l.id} className={`${l.id === lab.id ? "on" : ""}${done.has(l.id) ? " done" : ""}`} onClick={() => setLabId(l.id)} title={`${l.title}: ${l.concept}`}>
              <span className="lab-num">{done.has(l.id) ? "✓" : n + 1}</span>
              {l.short}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <span className="muted small-text nowrap">{done.size} of {LABS.length} done</span>
      </div>
      <LabRun key={lab.id} lab={lab} index={i} onPassed={() => markDone(lab.id)} onNext={i < LABS.length - 1 ? () => setLabId(LABS[i + 1]!.id) : undefined} />
    </div>
  );
}

function LabRun({ lab, index, onPassed, onNext }: { lab: Lab; index: number; onPassed: () => void; onNext?: () => void }) {
  const [design, setDesign] = useState<Design>(() => {
    const saved = localStorage.getItem(WORK(lab.id));
    return saved ? (JSON.parse(saved) as Design) : lab.start();
  });
  const [version, setVersion] = useState(0);
  const [hints, setHints] = useState(0);
  const [showIntro, setShowIntro] = useState(true);
  const [usedSolution, setUsedSolution] = useState(false);
  const speech = useSpeech();
  useEffect(() => localStorage.setItem(WORK(lab.id), JSON.stringify(design)), [lab.id, design]);
  // Stop reading aloud when leaving the lab (stop is stable across renders).
  const stopSpeech = speech.stop;
  useEffect(() => stopSpeech, [stopSpeech]);

  const goals = allGoals(lab);
  const result = useMemo(() => checkLab(lab, design), [lab, design]);
  const passedNow = result.all;
  useEffect(() => { if (passedNow && !usedSolution) onPassed(); }, [passedNow, usedSolution, onPassed]);

  const reset = () => { setDesign(lab.start()); setVersion((v) => v + 1); setUsedSolution(false); };
  const solve = () => { setDesign(lab.solution()); setVersion((v) => v + 1); setUsedSolution(true); };

  return (
    <div className="round-body">
      <section className="lab-panel" aria-label="Lab">
        <div className="lab-scroll">
          <p className="phase-pill">Lab {index + 1} · {lab.concept} · ~{lab.minutes} min</p>
          <h1 className="lab-title">{lab.title}</h1>
          {showIntro ? (
            <div className="lab-intro">
              {lab.intro.map((p) => <p key={p}>{p}</p>)}
              <div className="row">
                {speech.supported && <button onClick={() => (speech.speaking ? speech.stop() : speech.speak(lab.intro.join(" ")))}>{speech.speaking ? "Stop" : "Read aloud"}</button>}
                <button className="link" onClick={() => setShowIntro(false)}>Hide</button>
              </div>
            </div>
          ) : (
            <button className="link" onClick={() => setShowIntro(true)}>Show the lesson again</button>
          )}

          <h2>Goals</h2>
          <ul className="goals">
            {goals.map((g, n) => (
              <li key={g.text} className={result.passed[n] ? "pass" : "fail"}>
                <span className="mark" aria-hidden>{result.passed[n] ? "✓" : "○"}</span>
                <span>{g.text}</span>
              </li>
            ))}
          </ul>

          {passedNow ? (
            <div className="lab-win">
              <h2>{usedSolution ? "Here's a working answer" : "Solved"}</h2>
              {lab.why.map((p) => <p key={p}>{p}</p>)}
              <h3>Say it in an interview</h3>
              <blockquote>{lab.say}</blockquote>
              <div className="row">
                {onNext && <button className="primary" onClick={onNext}>Next lab →</button>}
                {usedSolution && <button onClick={reset}>Try it yourself</button>}
              </div>
            </div>
          ) : (
            <div className="lab-help">
              {lab.hints.slice(0, hints).map((h, n) => <p key={h} className="hint-line"><strong>Hint {n + 1}:</strong> {h}</p>)}
              <div className="row">
                {hints < lab.hints.length && <button onClick={() => setHints((h) => h + 1)}>{hints ? "Another hint" : "Hint"}</button>}
                {hints >= lab.hints.length && <button onClick={solve}>Show a solution</button>}
                <button className="ghost" onClick={reset}>Reset</button>
              </div>
            </div>
          )}
        </div>
      </section>
      <DesignEditor key={version} design={design} onChange={setDesign} />
    </div>
  );
}
