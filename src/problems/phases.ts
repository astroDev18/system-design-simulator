import type { Phase } from "./schema.js";

/** How interviewers usually move a round into each phase. The first is what the solo mock reads. */
export const PHASE_QUESTIONS: Record<Phase, string[]> = {
  requirements: ["What would you want to clarify first?", "What are the functional and non-functional requirements?", "What's in scope?", "Who are the users and what do they need to do?"],
  estimation: ["Can you give me a rough sense of the scale we're designing for?", "Can you do some back-of-the-envelope estimates?", "How much traffic and storage are we talking about?"],
  api: ["What would the API look like?", "What endpoints would you expose?", "Walk me through the API."],
  data_model: ["What are the core entities, and how would you store them?", "What does the data model look like?", "Which database would you use and what's the schema?"],
  high_level: ["Walk me through the high-level design.", "Can you draw the main components?", "How does a request flow through the system?"],
  deep_dive: ["What would you want to go deeper on?", "Where do you think the hard parts are?", "Let's dig into the bottlenecks."],
  tradeoffs: ["What are the main trade-offs you made, and what would you change with more time?", "What would you do differently at ten times the scale?", "What are the weaknesses of this design?"],
};

/** Rough phase from what the interviewer just said, for drawing the diagram as the round moves. */
export function phaseFromText(text: string): Phase | undefined {
  const t = text.toLowerCase();
  if (/trade.?offs?|differently|with more time|weakness/.test(t)) return "tradeoffs";
  if (/deep.?dive|dig into|go deeper|bottleneck|what happens (if|when)/.test(t)) return "deep_dive";
  if (/high.?level|architecture|components|draw|request flow|walk me through the (design|system)/.test(t)) return "high_level";
  if (/data model|schema|entities|tables|which database/.test(t)) return "data_model";
  if (/\bapi\b|endpoints?|interface/.test(t)) return "api";
  if (/estimat|scale|qps|how many (users|requests)|storage|back.of/.test(t)) return "estimation";
  if (/requirement|clarify|in scope|functional/.test(t)) return "requirements";
  return undefined;
}
