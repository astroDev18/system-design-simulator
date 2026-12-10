import type { Phase, Problem } from "./schema.js";
import { PHASE_QUESTIONS } from "./phases.js";

/** One line for you to read aloud as the interviewer in a solo mock. */
export interface ScriptLine {
  phase: Phase;
  /** What to read aloud. */
  text: string;
  /** Stage direction shown but not read, e.g. which block the interviewer points at. */
  cue?: string;
  /** The bank card Live should find for this line, when there is one. */
  expect?: string;
}

/** How many diagram follow-ups to include, so a mock stays near interview length. */
const DEFEND_LINES = 4;

/** The interviewer's side of a round, in order: prompt, each phase, deep dives, pointing at blocks, wrap-up. */
export function mockScript(p: Problem): ScriptLine[] {
  const blockLabel = (id: string) => (p.reference.blocks.find((b) => b[0] === id)?.[4] as { label?: string } | undefined)?.label ?? id;
  const defend = Object.entries(p.defend)
    .filter(([, d]) => d.questions.length > 0)
    .slice(0, DEFEND_LINES)
    .map(([block, d]): ScriptLine => ({ phase: "deep_dive", text: d.questions[0]!.q, cue: `Points at "${blockLabel(block)}" on your diagram`, expect: `${p.id}/${block}-0` }));
  return [
    { phase: "requirements", text: `Today I'd like you to design this. ${p.prompt}`, expect: `${p.id}/overview` },
    ...(["requirements", "estimation", "api", "data_model", "high_level"] as const).map((ph): ScriptLine => ({ phase: ph, text: PHASE_QUESTIONS[ph][0]!, expect: `${p.id}/step-${ph}` })),
    ...p.deep_dives.map((d): ScriptLine => ({ phase: "deep_dive", text: d.question, expect: `${p.id}/${d.id}` })),
    ...defend,
    { phase: "tradeoffs", text: PHASE_QUESTIONS.tradeoffs[0]!, expect: `${p.id}/step-tradeoffs` },
  ];
}
