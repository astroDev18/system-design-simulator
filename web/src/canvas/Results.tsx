import { useMemo, useState } from "react";
import type { SimResult } from "../../../src/sim/simulate";
import type { Design } from "../../../src/sim/model";
import { chaosTest } from "../../../src/sim/chaos";
import { boardQuestions } from "../../../src/sim/review";
import { fmtMs, fmtRate } from "../format";

export const fmtCost = (n: number) => (n >= 10_000 ? `$${Math.round(n / 1000)}k` : n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`);
const pct = (x: number) => `${(x * 100).toFixed(x < 1 && x > 0.99 ? 1 : 0)}%`;

/** What the simulator says about the design: the numbers, the bottleneck, what to fix, and a chaos test. */
export function Results({ result, design, onFocus }: { result: SimResult; design: Design; onFocus: (id: string) => void }) {
  const t = result.totals;
  const name = (id?: string | null) => design.nodes.find((n) => n.id === id)?.label ?? "";
  const ok = t.successRate >= 0.999;
  const [chaosOn, setChaosOn] = useState(false);
  const chaos = useMemo(() => (chaosOn ? chaosTest(design) : null), [chaosOn, design]);
  return (
    <section className="results" aria-label="Simulation results">
      <div className="stats">
        <Stat label="Traffic" value={fmtRate(t.rps)} />
        <Stat label="Succeeding" value={pct(t.successRate)} tone={ok ? "good" : t.successRate > 0.95 ? "warn" : "bad"} />
        <Stat label="Read latency" value={fmtMs(t.readLatencyMs)} />
        <Stat label="Write latency" value={fmtMs(t.writeLatencyMs)} />
        <Stat label="Cost / month" value={fmtCost(t.costPerMonth)} wide />
      </div>
      {result.bottleneck && (
        <p className="bottleneck-line">
          Busiest block: <button className="link" onClick={() => onFocus(result.bottleneck!)}>{name(result.bottleneck)}</button>
        </p>
      )}
      {result.warnings.length > 0 ? (
        <ul className="warnings">
          {result.warnings.map((w, i) => (
            <li key={i} className={`w-${w.level}`}>
              {w.nodeId ? <button className="link" onClick={() => onFocus(w.nodeId!)}>{w.text}</button> : w.text}
            </li>
          ))}
        </ul>
      ) : (
        t.rps > 0 && <p className="all-clear">No problems at this load. Try a spike, or run the chaos test.</p>
      )}

      {t.rps > 0 && (
        <div className="chaos">
          <button onClick={() => setChaosOn((c) => !c)}>{chaosOn ? "Hide chaos test" : "Chaos test: lose any one machine"}</button>
          {chaos && (
            <>
              <p className={`chaos-verdict ${chaos.worst >= 0.999 ? "good" : "bad"}`}>
                {chaos.worst >= 0.999 ? "Survives losing any one machine." : `Worst case: ${pct(chaos.worst)} of requests succeed.`}
              </p>
              <ul className="chaos-list">
                {chaos.cases.filter((c) => c.successRate < 0.999).slice(0, 6).map((c) => (
                  <li key={c.nodeId}>
                    <button className="link" onClick={() => onFocus(c.nodeId)}>Lose {c.lost} of {c.label}</button>
                    <span className={c.successRate < 0.5 ? "bad" : "warn"}>{pct(c.successRate)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <BoardQuestions design={design} onFocus={onFocus} />
      <p className="footnote">Estimates from a steady-state model, for reasoning about trade-offs, not benchmarks. Costs are relative.</p>
    </section>
  );
}

function Stat({ label, value, tone, wide }: { label: string; value: string; tone?: "good" | "warn" | "bad"; wide?: boolean }) {
  return (
    <div className={`stat${tone ? ` t-${tone}` : ""}${wide ? " wide" : ""}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

/** What an interviewer will ask when they look at this board. */
function BoardQuestions({ design, onFocus }: { design: Design; onFocus: (id: string) => void }) {
  const qs = useMemo(() => boardQuestions(design), [design]);
  const [all, setAll] = useState(false);
  if (!design.nodes.length) return null;
  const shown = all ? qs : qs.slice(0, 4);
  return (
    <div className="board-qs">
      <h3>Questions you'll get on this board</h3>
      {qs.length === 0 ? (
        <p className="all-clear">Every block is named, every arrow is labelled, and every gateway has a path in.</p>
      ) : (
        <ul>
          {shown.map((q, i) => {
            const target = q.nodeId ?? q.edgeIds?.[0];
            const name = (id: string) => design.nodes.find((n) => n.id === id)?.label ?? id;
            return (
              <li key={i}>
                {target ? <button className="link" onClick={() => onFocus(target)}>{q.question}</button> : q.nodeIds ? "Which product is each of these, and why over the obvious alternative?" : q.question}
                {q.nodeIds && (
                  <span className="q-blocks">
                    {q.nodeIds.map((id) => <button key={id} className="chip" onClick={() => onFocus(id)}>{name(id)}</button>)}
                  </span>
                )}
                <small>{q.why}</small>
              </li>
            );
          })}
        </ul>
      )}
      {qs.length > 4 && <button className="link" onClick={() => setAll((a) => !a)}>{all ? "Show fewer" : `Show all ${qs.length}`}</button>}
    </div>
  );
}
