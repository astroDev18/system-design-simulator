import { z } from "zod";
import { parse } from "yaml";
import { PHASE_QUESTIONS } from "../problems/phases.js";
import type { Phase, Problem } from "../problems/schema.js";

// The answer bank: the ways an interviewer asks
// it, a one-line answer first, then detail lines, then the follow-ups you'll get.

export const CARD_KINDS = ["pattern", "tech", "concept", "problem"] as const;
export type CardKind = (typeof CARD_KINDS)[number];

const FollowUp = z.object({ q: z.string(), a: z.string() });

export const CardSchema = z.object({
  id: z.string().regex(/^[a-z0-9/-]+$/),
  kind: z.enum(CARD_KINDS),
  title: z.string(),
  /** How interviewers phrase it. Matching runs against these. */
  triggers: z.array(z.string()).min(1),
  /** First line is the one-liner you say first; the rest are detail, in order. */
  answer: z.array(z.string()).min(1),
  followups: z.array(FollowUp).default([]),
  /** Wrong or risky things to avoid saying. */
  never_say: z.array(z.string()).default([]),
  /** Numbers worth having ready. */
  numbers: z.array(z.string()).default([]),
  /** Other card ids or problem ids. */
  related: z.array(z.string()).default([]),
  /** Only matched while this problem is the one being discussed (its "what's the API?" card). */
  scope: z.string().optional(),
});
export type BankCard = z.infer<typeof CardSchema>;

/** One YAML file holds a list of cards. */
export function parseCards(text: string, file = "cards"): BankCard[] {
  const r = z.array(CardSchema).safeParse(parse(text));
  if (!r.success) throw new Error(`${file}: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return r.data;
}

/**
 * Cards made from the problems: every deep dive, and every follow-up on a reference block, so
 * the bank covers what each problem's interviewer asks without writing it twice.
 */
export function cardsFromProblems(problems: Problem[]): BankCard[] {
  const out: BankCard[] = [];
  for (const p of problems) {
    const base = { kind: "problem" as const, followups: [], never_say: [], numbers: [] };
    // The problem itself: what to say when the interviewer introduces it.
    const req = p.steps.find((s) => s.phase === "requirements");
    out.push({
      ...base,
      id: `${p.id}/overview`,
      title: p.title,
      triggers: [p.prompt, `Design ${p.title}`, ...p.names.map((n) => `Design ${n}`), ...p.names.map((n) => `How would you build ${n}?`)],
      answer: [...(req ? sentences(req.say) : [p.prompt]), ...p.requirements.functional.map((f) => `Functional: ${f}`), ...p.requirements.non_functional.map((f) => `Non-functional: ${f}`)],
      followups: p.requirements.out_of_scope.map((o) => ({ q: "What's out of scope?", a: o })),
      numbers: p.estimates.map((e) => `${e.label}: ${e.value}`),
      related: [p.id, ...p.patterns],
    });
    // One card per phase, only matched while this problem is in play ("what's the API?" means its API).
    const detail: Record<Phase, string[]> = {
      requirements: [...p.requirements.functional, ...p.requirements.non_functional],
      estimation: p.estimates.map((e) => `${e.label}: ${e.value}`),
      api: p.api,
      data_model: [...p.core_entities, ...p.data_model],
      high_level: [],
      deep_dive: p.deep_dives.map((d) => `${d.title}: ${d.question}`),
      tradeoffs: p.pitfalls.map((x) => `Avoid: ${x}`),
    };
    for (const s of p.steps)
      out.push({
        ...base,
        id: `${p.id}/step-${s.phase}`,
        title: `${p.title}: ${s.title}`,
        triggers: [...PHASE_QUESTIONS[s.phase], s.title],
        answer: [...sentences(s.say), ...s.points.map((x) => `Point: ${x}`), ...detail[s.phase]],
        related: [p.id],
        scope: p.id,
      });
    for (const d of p.deep_dives)
      out.push({
        id: `${p.id}/${d.id}`,
        kind: "problem",
        title: `${p.title}: ${d.title}`,
        triggers: [d.question, d.title, ...d.asks],
        // Say the first sentence; the rest are the detail, like a hand-written card.
        answer: sentences(d.answer),
        // The weaker options become the "why not X?" follow-ups.
        followups: d.options.filter((o) => o.level !== "great").map((o) => ({ q: `Why not ${o.idea.charAt(0).toLowerCase()}${o.idea.slice(1)}?`, a: o.why })),
        never_say: [],
        numbers: [],
        related: [p.id, ...p.patterns],
      });
    for (const [block, def] of Object.entries(p.defend)) {
      const node = p.reference.blocks.find((b) => b[0] === block);
      const label = (node?.[4] as { label?: string } | undefined)?.label ?? block;
      def.questions.forEach((q, i) =>
        // Scoped: a follow-up about one block of one board ("Do uploads pass through it?") only fits while that problem is in play.
        out.push({ id: `${p.id}/${block}-${i}`, kind: "problem", title: `${p.title}: ${label}`, triggers: [q.q], answer: [q.a], followups: [], never_say: [], numbers: [], related: [p.id], scope: p.id }),
      );
    }
  }
  return out;
}

/** Split a paragraph into sentences (keeps "e.g." and decimals together). */
export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+(?=[A-Z"'])/).map((x) => x.trim()).filter(Boolean);
}

/** Check ids are unique and related ids point somewhere. */
export function checkBank(cards: BankCard[], problemIds: string[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const c of cards) {
    if (ids.has(c.id)) errors.push(`duplicate card id ${c.id}`);
    ids.add(c.id);
  }
  const known = new Set([...ids, ...problemIds]);
  for (const c of cards) for (const r of c.related) if (!known.has(r)) errors.push(`${c.id}: related "${r}" isn't a card or problem`);
  return errors;
}
