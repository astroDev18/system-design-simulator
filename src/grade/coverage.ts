import { KINDS, type Design, type Kind } from "../sim/model.js";
import { referenceDesign, type Problem } from "../problems/schema.js";

export interface Coverage {
  /** Building blocks the reference uses that your design has. */
  have: { kind: Kind; as: string[] }[];
  /** Building blocks the reference uses that are missing, with what the reference calls them. */
  missing: { kind: Kind; reference: string[] }[];
}

/** Instant, free check: which kinds of building block from the reference design you've drawn. */
export function coverage(problem: Problem, design: Design): Coverage {
  const ref = referenceDesign(problem);
  const kinds = [...new Set(ref.nodes.map((n) => n.kind))];
  const out: Coverage = { have: [], missing: [] };
  for (const k of kinds) {
    // A read replica counts as having a database; any cache-like block counts for a CDN or cache.
    const mine = design.nodes.filter((n) => n.kind === k || (k === "database" && n.kind === "read_replica"));
    if (mine.length) out.have.push({ kind: k, as: mine.map((n) => n.label) });
    else out.missing.push({ kind: k, reference: ref.nodes.filter((n) => n.kind === k).map((n) => n.label) });
  }
  return out;
}

export function coverageLine(c: Coverage): string {
  if (!c.missing.length) return "Your diagram has every kind of block the reference uses.";
  return `Missing compared with the reference: ${c.missing.map((m) => `${KINDS[m.kind].title} (${m.reference.join(", ")})`).join("; ")}.`;
}
