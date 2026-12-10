import { z } from "zod";
import { PHASES, PHASE_TITLES, type Phase, type Problem } from "../problems/schema.js";
import type { Design } from "../sim/model.js";
import { simulate } from "../sim/simulate.js";
import { extractJson, type Generate } from "../llm/json.js";
import { coverage, coverageLine } from "./coverage.js";
import { describeDesign, describeTranscript, type TranscriptLine } from "./describe.js";

// Claude jobs, one per mode:
//   grade        Practice: score a finished (or partial) round, phase by phase.
//   interviewer  Practice: say the interviewer's next line.

/** The reference material Claude grades and coaches against. */
function problemBrief(p: Problem): string {
  const list = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");
  return [
    `PROBLEM: ${p.title} (${p.difficulty})`,
    p.prompt,
    `Functional requirements:\n${list(p.requirements.functional)}`,
    `Non-functional requirements:\n${list(p.requirements.non_functional)}`,
    `Reference estimates:\n${list(p.estimates.map((e) => `${e.label}: ${e.value}`))}`,
    `Reference API:\n${list(p.api)}`,
    `Reference data model:\n${list(p.data_model)}`,
    `Deep dives an interviewer pushes on:\n${p.deep_dives.map((d) => `- ${d.title}: "${d.question}" Strong answer: ${d.answer}`).join("\n")}`,
    `RUBRIC (what a strong candidate covers in each phase):\n${PHASES.map((ph) => `${ph}:\n${list(p.rubric[ph] ?? [])}`).join("\n")}`,
    `Common pitfalls:\n${list(p.pitfalls)}`,
  ].join("\n\n");
}

// ---------------------------------------------------------------- grade

export const GradeSchema = z.object({
  overall: z.number().min(1).max(10),
  level: z.enum(["no hire", "lean no hire", "lean hire", "hire", "strong hire"]),
  summary: z.string(),
  phases: z.array(
    z.object({
      phase: z.enum(PHASES),
      /** 0 not done, 1 weak, 2 ok, 3 good, 4 excellent. */
      score: z.number().int().min(0).max(4),
      covered: z.array(z.string()),
      missed: z.array(z.string()),
      tip: z.string(),
    }),
  ),
  design: z.object({ strengths: z.array(z.string()), issues: z.array(z.string()) }),
  communication: z.string(),
  next: z.array(z.string()),
});
export type Grade = z.infer<typeof GradeSchema>;

export function gradePrompt(p: Problem, transcript: TranscriptLine[], design: Design): string {
  const sim = simulate(design);
  return `You are a senior staff engineer grading a mock system design interview for a senior backend role. Be fair, specific and direct: credit what the candidate actually said or drew, and name what's missing. Judge against the rubric, not against a perfect answer. A candidate who never reached a phase scores 0 for it.

${problemBrief(p)}

CANDIDATE'S DIAGRAM (block-based; the simulator ran it at the candidate's own traffic numbers):
${describeDesign(design, sim)}
${coverageLine(coverage(p, design))}

TRANSCRIPT (speech-to-text, so expect small transcription errors; don't penalise wording):
${describeTranscript(transcript)}

Reply with ONLY a JSON object, no prose before or after, in this shape:
{"overall": 1-10, "level": "no hire"|"lean no hire"|"lean hire"|"hire"|"strong hire", "summary": "2-3 sentences", "phases": [{"phase": one of ${JSON.stringify(PHASES)}, "score": 0-4, "covered": ["..."], "missed": ["..."], "tip": "one concrete thing to say or do next time"}], "design": {"strengths": ["..."], "issues": ["..."]}, "communication": "one or two sentences on structure, pacing and clarity", "next": ["the 3 most valuable things to practise next"]}
Include one entry in "phases" for every phase, in order. Quote or paraphrase the candidate where it helps.`;
}

export async function gradeAttempt(p: Problem, transcript: TranscriptLine[], design: Design, generate: Generate): Promise<Grade> {
  const reply = await generate(gradePrompt(p, transcript, design), "sonnet");
  const g = GradeSchema.parse(extractJson(reply));
  // Keep phases in round order even if the model shuffled them.
  g.phases.sort((a, b) => PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase));
  return g;
}

// ---------------------------------------------------------------- interviewer

export function interviewerPrompt(p: Problem, transcript: TranscriptLine[], design: Design, phase: Phase, minutes: number): string {
  return `You are the interviewer in a 45-minute system design round for a senior backend engineer. Speak naturally, like a real interviewer on a video call: short, one or two sentences, no lists, no markdown. Never give the answer or design it for them. React to what the candidate just said, then either ask a clarifying or probing question, or nudge them to the next phase if they're overrunning. If they ask you a clarifying question, answer it briefly from the requirements and numbers below. In deep dives, ask the questions listed (one at a time) and push on weak spots. Once they've drawn a diagram, point at specific boxes and arrows like a real interviewer would: which product is that and why, what goes over this arrow, why two load balancers, how does an update reach that socket. Use the open questions listed under the diagram, one at a time, when the moment fits.

${problemBrief(p)}

Time so far: ${minutes} minutes. Phase the candidate is in: ${PHASE_TITLES[phase]}.

CANDIDATE'S DIAGRAM:
${describeDesign(design, simulate(design))}

TRANSCRIPT SO FAR:
${describeTranscript(transcript, 80)}

Reply with only what you say next, as plain spoken text.`;
}

export async function interviewerTurn(p: Problem, transcript: TranscriptLine[], design: Design, phase: Phase, minutes: number, generate: Generate): Promise<string> {
  const reply = await generate(interviewerPrompt(p, transcript, design, phase, minutes), "sonnet");
  return reply.replace(/^["'\s]+|["'\s]+$/g, "").replace(/^Interviewer:\s*/i, "");
}

// ---------------------------------------------------------------- flashcard check

export const CheckSchema = z.object({
  /** 0 missed, 1 partial, 2 good, 3 complete. */
  score: z.number().int().min(0).max(3),
  hit: z.array(z.string()).default([]),
  missed: z.array(z.string()).default([]),
  /** A tighter way to say it, in first person, under 60 words. */
  better: z.string(),
});
export type Check = z.infer<typeof CheckSchema>;

export function checkPrompt(question: string, answer: string, reference: string, points: string[]): string {
  return `You are checking a candidate's spoken answer to a system design deep-dive question. Compare it with the reference answer and key points. Credit correct ideas even if worded differently; it's speech-to-text, so ignore transcription errors. Be brief.

QUESTION: ${question}
REFERENCE ANSWER: ${reference}
KEY POINTS:
${points.map((p) => `- ${p}`).join("\n")}

CANDIDATE'S ANSWER: ${answer}

Reply with ONLY a JSON object: {"score": 0-3 (0 missed, 1 partial, 2 good, 3 complete), "hit": ["key points they covered"], "missed": ["key points they missed or got wrong"], "better": "a tighter first-person version of their answer, under 60 words"}`;
}

export async function checkAnswer(question: string, answer: string, reference: string, points: string[], generate: Generate): Promise<Check> {
  return CheckSchema.parse(extractJson(await generate(checkPrompt(question, answer, reference, points), "sonnet")));
}
