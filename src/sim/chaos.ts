import { KINDS, type Design } from "./model.js";
import { simulate } from "./simulate.js";

export interface ChaosCase {
  nodeId: string;
  label: string;
  /** What was lost: one replica of a pool, or the only copy. */
  lost: string;
  successRate: number;
}

export interface ChaosReport {
  cases: ChaosCase[];
  /** The worst success rate across every single failure. */
  worst: number;
}

/**
 * Lose one copy of each block, one at a time, and run the design again. A block with several
 * replicas drops to one fewer (the pool shrinks); a block with one replica goes down entirely.
 * This is the "what if any one machine dies" question every interviewer asks.
 */
export function chaosTest(design: Design): ChaosReport {
  const cases: ChaosCase[] = [];
  for (const n of design.nodes) {
    if (n.kind === "client" || n.down) continue;
    const variant: Design = {
      ...design,
      nodes: design.nodes.map((m) => (m.id !== n.id ? m : n.replicas > 1 ? { ...m, replicas: m.replicas - 1 } : { ...m, down: true })),
    };
    const r = simulate(variant);
    if (r.totals.rps === 0) continue;
    cases.push({ nodeId: n.id, label: n.label, lost: n.replicas > 1 ? `1 of ${n.replicas} ${KINDS[n.kind].title.toLowerCase()} replicas` : "the only copy", successRate: r.totals.successRate });
  }
  cases.sort((a, b) => a.successRate - b.successRate);
  return { cases, worst: cases.length ? cases[0]!.successRate : 1 };
}
