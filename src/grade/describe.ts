import { KINDS, type Design } from "../sim/model.js";
import type { SimResult } from "../sim/simulate.js";
import { boardQuestions } from "../sim/review.js";

export interface TranscriptLine {
  /** Seconds since the round started. */
  t: number;
  who: "me" | "them";
  text: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const rate = (x: number) => (x >= 1000 ? `${(x / 1000).toFixed(1)}k/s` : `${Math.round(x)}/s`);

/** The diagram as plain text, with the simulator's numbers, for a prompt or a log. */
export function describeDesign(d: Design, sim?: SimResult): string {
  if (!d.nodes.length) return "(nothing drawn)";
  const name = (id: string) => d.nodes.find((n) => n.id === id)?.label ?? id;
  const lines = d.nodes.map((n) => {
    const r = sim?.nodes[n.id];
    const spec =
      n.kind === "client"
        ? `${rate(n.rps ?? 0)}, ${pct(n.readRatio ?? 0)} reads`
        : `${n.replicas} × ${rate(n.capacity)}${n.hitRate !== undefined ? `, ${pct(n.hitRate)} hit rate` : ""}${n.down ? ", DOWN" : ""}`;
    const load = r && n.kind !== "client" && r.load > 0 ? `; load ${rate(r.load)} (${Number.isFinite(r.utilization) ? pct(r.utilization) : "∞"} of capacity)` : "";
    const what = [n.tech && `product: ${n.tech}`, n.note && `role: ${n.note}`].filter(Boolean).join("; ");
    return `- ${n.label} [${KINDS[n.kind].title}]${what ? ` (${what})` : ""}: ${spec}${load}`;
  });
  const arrows = d.edges.map((e) => `- ${name(e.source)} -> ${name(e.target)}${e.carries && e.carries !== "all" ? ` (${e.carries})` : ""}${e.label ? `: ${e.label}` : ""}`);
  const out = [`Blocks:\n${lines.join("\n")}`, `Arrows:\n${arrows.join("\n") || "- (none)"}`];
  if (sim) {
    out.push(`Simulator: ${rate(sim.totals.rps)} in, ${(sim.totals.successRate * 100).toFixed(1)}% succeed, read ${Math.round(sim.totals.readLatencyMs)} ms, write ${Math.round(sim.totals.writeLatencyMs)} ms.`);
    if (sim.warnings.length) out.push(`Simulator warnings:\n${sim.warnings.map((w) => `- ${w.text}`).join("\n")}`);
  }
  const open = boardQuestions(d);
  if (open.length) out.push(`Open questions an interviewer would ask about this diagram:\n${open.map((q) => `- ${q.question}`).join("\n")}`);
  return out.join("\n");
}

/** Transcript as "[mm:ss] You: …" lines. */
export function describeTranscript(lines: TranscriptLine[], max = 400): string {
  const tail = lines.slice(-max);
  if (!tail.length) return "(nothing said yet)";
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return tail.map((l) => `[${mmss(l.t)}] ${l.who === "me" ? "Candidate" : "Interviewer"}: ${l.text}`).join("\n");
}
