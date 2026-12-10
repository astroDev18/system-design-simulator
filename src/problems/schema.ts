import { z } from "zod";
import { parse } from "yaml";
import { build, type ArrowSpec } from "../sim/templates.js";
import type { Design, Kind } from "../sim/model.js";

// A problem is everything a round needs: the prompt, what a strong answer covers in each phase,
// a reference design the simulator can run, and the deep dives an interviewer pushes on.

export const PHASES = ["requirements", "estimation", "api", "data_model", "high_level", "deep_dive", "tradeoffs"] as const;
export type Phase = (typeof PHASES)[number];
export const PHASE_TITLES: Record<Phase, string> = {
  requirements: "Requirements",
  estimation: "Estimation",
  api: "API",
  data_model: "Data model",
  high_level: "High-level design",
  deep_dive: "Deep dives",
  tradeoffs: "Trade-offs",
};
/** Rough minutes for each phase in a 45-minute round. */
export const PHASE_MINUTES: Record<Phase, number> = { requirements: 5, estimation: 4, api: 4, data_model: 5, high_level: 10, deep_dive: 12, tradeoffs: 5 };

const KIND = z.enum(["client", "cdn", "load_balancer", "service", "cache", "database", "read_replica", "queue", "worker", "object_storage"]);
const Block = z.tuple([z.string(), KIND, z.number(), z.number()]).rest(z.any());

const Step = z.object({
  phase: z.enum(PHASES),
  title: z.string(),
  /** What the tutor says out loud. */
  say: z.string(),
  /** Key points shown on screen. */
  points: z.array(z.string()).default([]),
  /** Reference blocks that appear on the diagram at this step. */
  reveal: z.array(z.string()).default([]),
});

const DeepDive = z.object({
  id: z.string(),
  title: z.string(),
  /** How an interviewer asks it. */
  question: z.string(),
  /** Other ways interviewers ask it; each becomes a trigger for the local matcher in Live. */
  asks: z.array(z.string()).default([]),
  /** The answer, said in a few sentences. */
  answer: z.string(),
  points: z.array(z.string()).default([]),
  /** A sim experiment that shows it, e.g. "Take the cache down and watch the database". */
  try: z.string().optional(),
  /** Approaches from weakest to strongest, so you can say why the obvious one falls short. */
  options: z.array(z.object({ level: z.enum(["bad", "good", "great"]), idea: z.string(), why: z.string() })).default([]),
});

const CARRIES = ["reads", "writes", "push"] as const;
/**
 * An arrow in YAML: [from, to] plus optional "reads" / "writes" / "push" and a label, in any order,
 * e.g. [fanout, ws, push, "gRPC stream: odds deltas for subscribed markets"].
 */
const Arrow = z
  .tuple([z.string(), z.string()])
  .rest(z.string())
  .transform(([s, t, ...rest]): ArrowSpec => {
    const carries = rest.find((x) => (CARRIES as readonly string[]).includes(x)) as ArrowSpec[2];
    const label = rest.find((x) => !(CARRIES as readonly string[]).includes(x));
    return [s, t, carries, label];
  });

/** How to defend one block when the interviewer points at it. */
const Defend = z.object({
  /** Why this block, and why this product. */
  why: z.string(),
  /** What else you could use, and when you would. */
  alternatives: z.array(z.string()).default([]),
  /** Follow-ups an interviewer asks about this block, with a short spoken answer. */
  questions: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
});
export type Defend = z.infer<typeof Defend>;

/** One beat of a guided mock: the interviewer's line, what a strong answer says, and what to draw now. */
const Beat = z.object({
  phase: z.enum(PHASES),
  title: z.string(),
  /** Time budget for this beat, in minutes. */
  minutes: z.number().positive(),
  /** What the interviewer says. */
  ask: z.string(),
  /** Stage direction for you, e.g. "Don't draw yet". */
  cue: z.string().optional(),
  /** A strong spoken answer. */
  say: z.string(),
  /** Points the answer should hit. */
  hit: z.array(z.string()).default([]),
  /** Reference blocks to add to the board at this beat. */
  draw: z.array(z.string()).default([]),
  /** Text to write on the board when this beat isn't boxes and arrows (requirements, numbers, a sketch). */
  board: z.array(z.string()).default([]),
  /** Where the interviewer pushes next, with a short answer. */
  pushback: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
  /** Things not to say here. */
  avoid: z.array(z.string()).default([]),
});
export type Beat = z.infer<typeof Beat>;

export const ProblemSchema = z.object({
  id: z.string(),
  title: z.string(),
  difficulty: z.enum(["easy", "medium", "hard"]),
  tags: z.array(z.string()).default([]),
  prompt: z.string(),
  /** Product names that identify the problem on their own ("ticketmaster"), for detecting it in Live. */
  names: z.array(z.string()).default([]),
  /** Other words that suggest it ("seats", "concert"); two hits detect it. */
  keywords: z.array(z.string()).default([]),
  /** The nouns of the problem, before the data model. */
  core_entities: z.array(z.string()).default([]),
  /** Bank card ids for the patterns this problem exercises. */
  patterns: z.array(z.string()).default([]),
  /** What a passing answer looks like at each level. */
  levels: z.object({ mid: z.string(), senior: z.string(), staff: z.string() }).optional(),
  requirements: z.object({ functional: z.array(z.string()), non_functional: z.array(z.string()), out_of_scope: z.array(z.string()).default([]) }),
  estimates: z.array(z.object({ label: z.string(), value: z.string() })),
  api: z.array(z.string()),
  data_model: z.array(z.string()),
  steps: z.array(Step).min(1),
  deep_dives: z.array(DeepDive),
  /** What a grader looks for in each phase. */
  rubric: z.record(z.enum(PHASES), z.array(z.string())),
  /** Common ways candidates lose points on this one. */
  pitfalls: z.array(z.string()).default([]),
  reference: z.object({
    blocks: z.array(Block),
    arrows: z.array(Arrow),
  }),
  /** Per reference block: how to defend it. Keyed by block id. */
  defend: z.record(z.string(), Defend).default({}),
  /** A hand-written guided mock. Without one, the beats are built from the steps and deep dives. */
  interview: z.object({ minutes: z.number().positive(), beats: z.array(Beat).min(1) }).optional(),
});

export type Problem = z.infer<typeof ProblemSchema>;
export type Step = z.infer<typeof Step>;
export type DeepDive = z.infer<typeof DeepDive>;

export function parseProblem(text: string, file = "problem"): Problem {
  const r = ProblemSchema.safeParse(parse(text));
  if (!r.success) throw new Error(`${file}: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const p = r.data;
  const ids = new Set(p.reference.blocks.map((b) => b[0] as string));
  for (const [s, t] of p.reference.arrows) if (!ids.has(s) || !ids.has(t)) throw new Error(`${file}: arrow ${s} -> ${t} names a block that doesn't exist`);
  for (const id of Object.keys(p.defend)) if (!ids.has(id)) throw new Error(`${file}: defend names unknown block ${id}`);
  for (const st of p.steps) for (const r of st.reveal) if (!ids.has(r)) throw new Error(`${file}: step "${st.title}" reveals unknown block ${r}`);
  for (const b of p.interview?.beats ?? []) for (const r of b.draw) if (!ids.has(r)) throw new Error(`${file}: beat "${b.title}" draws unknown block ${r}`);
  return p;
}

/** The reference design, ready for the simulator and the canvas. */
export function referenceDesign(p: Problem, only?: Set<string>): Design {
  const blocks = p.reference.blocks.filter((b) => !only || only.has(b[0] as string)) as Parameters<typeof build>[0];
  const arrows = p.reference.arrows.filter(([s, t]) => !only || (only.has(s) && only.has(t)));
  return build(blocks, arrows);
}

export type { Kind };
