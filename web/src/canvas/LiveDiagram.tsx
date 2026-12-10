import { useMemo } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import { PHASES, PHASE_TITLES, referenceDesign, type Phase, type Problem } from "../../../src/problems/schema";
import { simulate } from "../../../src/sim/simulate";
import { DesignCanvas } from "./DesignCanvas";

/**
 * The reference diagram, drawn up to the phase the round has reached: blocks appear as the
 * interviewer moves from the high-level design into the deep dives. The newest blocks glow,
 * and the block the current question is about is selected.
 */
export function LiveDiagram({ problem, phase, onPhase, focus }: { problem: Problem; phase: Phase; onPhase: (p: Phase) => void; focus?: string }) {
  const at = PHASES.indexOf(phase);
  const shown = useMemo(() => new Set(problem.steps.filter((s) => PHASES.indexOf(s.phase) <= at).flatMap((s) => s.reveal)), [problem, at]);
  const design = useMemo(() => referenceDesign(problem, shown), [problem, shown]);
  const result = useMemo(() => simulate(design), [design]);
  const fresh = problem.steps.filter((s) => s.phase === phase).flatMap((s) => s.reveal);
  return (
    <div className="live-diagram">
      <div className="phase-track" role="tablist" aria-label="Interview phase">
        {PHASES.map((p, i) => (
          <button key={p} role="tab" aria-selected={p === phase} className={`${p === phase ? "on" : ""}${i < at ? " done" : ""}`} onClick={() => onPhase(p)}>
            {PHASE_TITLES[p]}
          </button>
        ))}
      </div>
      {design.nodes.length ? (
        <ReactFlowProvider>
          <DesignCanvas key={`${problem.id}-${shown.size}`} design={design} result={result} highlight={fresh} selected={focus ?? null} onSelect={() => {}} readOnly />
        </ReactFlowProvider>
      ) : (
        <p className="muted live-diagram-empty">The diagram starts drawing at the high-level design. Phase now: {PHASE_TITLES[phase]}.</p>
      )}
    </div>
  );
}
