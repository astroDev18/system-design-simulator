import { PHASE_MINUTES, referenceDesign, type Beat, type Problem } from "./schema.js";
import { PHASE_QUESTIONS } from "./phases.js";
import type { Design, DesignNode, Kind } from "../sim/model.js";

// The guided mock: one beat at a time, the interviewer asks, you answer, then you see what a strong
// answer says and what should be on the board by now.

/** The problem's hand-written beats, or beats built from its steps (one per deep dive). */
export function interviewBeats(p: Problem): Beat[] {
  if (p.interview) return p.interview.beats;
  const beats: Beat[] = [];
  for (const [i, s] of p.steps.entries()) {
    if (s.phase === "deep_dive" && p.deep_dives.length) {
      // Split the phase's time across the deep dives so the round still adds up.
      const each = Math.max(1, Math.round(PHASE_MINUTES.deep_dive / p.deep_dives.length));
      // Blocks the step reveals (e.g. a waiting room) go up with the first deep dive.
      p.deep_dives.forEach((d, n) =>
        beats.push({ phase: "deep_dive", title: d.title, minutes: each, ask: d.question, say: d.answer, hit: d.points, draw: n === 0 ? s.reveal : [], board: [], pushback: [], avoid: [] }),
      );
      continue;
    }
    beats.push({
      phase: s.phase,
      title: s.title,
      minutes: PHASE_MINUTES[s.phase],
      ask: i === 0 ? `Today I'd like you to design this. ${p.prompt}` : PHASE_QUESTIONS[s.phase][0]!,
      say: s.say,
      hit: s.points,
      draw: s.reveal,
      board: boardText(p, s.phase),
      pushback: s.phase === "high_level" ? defendPushbacks(p) : [],
      avoid: s.phase === "tradeoffs" ? p.pitfalls : [],
    });
  }
  return beats;
}

/** What goes on the board for the phases that are words, not boxes. */
function boardText(p: Problem, phase: Beat["phase"]): string[] {
  if (phase === "requirements") return [...p.requirements.functional, ...p.requirements.non_functional];
  if (phase === "estimation") return p.estimates.map((e) => `${e.label}: ${e.value}`);
  if (phase === "api") return p.api;
  if (phase === "data_model") return p.data_model;
  return [];
}

/** The first follow-up on a few reference blocks: what the interviewer points at once boxes are up. */
function defendPushbacks(p: Problem): Beat["pushback"] {
  return Object.values(p.defend).filter((d) => d.questions.length).slice(0, 3).map((d) => d.questions[0]!);
}

/** Total time budget of the beats, in minutes. */
export const beatMinutes = (beats: Beat[]) => beats.reduce((s, b) => s + b.minutes, 0);

/** Reference blocks that should be on the board once beat `i` is done (everything drawn so far). */
export function boardAt(beats: Beat[], i: number): Set<string> {
  return new Set(beats.slice(0, i + 1).flatMap((b) => b.draw));
}

/** The reference board after beat `i`, ready for the canvas. Arrows appear once both ends are drawn. */
export const referenceAt = (p: Problem, beats: Beat[], i: number): Design => referenceDesign(p, boardAt(beats, i));

const STOP = new Set("about after also and any are but can each for from have into its just like more most not only our out over same say says than that the their them then there they this those through what when where which while with would your".split(" "));

/** Content words of a phrase, cut to a 5-letter stem so "replicated" matches "replicate". */
function stems(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => w.slice(0, 5));
}

/** A free, local guess at whether your answer covered a point: at least half its content words appear. */
export function pointHit(point: string, answer: string): boolean {
  const want = [...new Set(stems(point))];
  if (!want.length) return false;
  const have = new Set(stems(answer));
  return want.filter((w) => have.has(w)).length / want.length >= 0.5;
}

export interface BoardMatch {
  /** The reference block. */
  expected: DesignNode;
  /** Your block standing in for it, if any. */
  mine?: DesignNode;
}

/** A read replica can stand in for a database and vice versa; otherwise kinds must match. */
const fits = (want: Kind, have: Kind) => want === have || (want === "database" && have === "read_replica") || (want === "read_replica" && have === "database");

/**
 * Pair each expected block with one of yours, by kind. A block whose label shares a word with the
 * expected one is preferred, so "Matching engine" pairs with "Matching engines" before "Risk".
 */
export function boardCheck(expected: Design, mine: Design): BoardMatch[] {
  const used = new Set<string>();
  const out: BoardMatch[] = [];
  for (const e of expected.nodes) {
    const candidates = mine.nodes.filter((n) => !used.has(n.id) && fits(e.kind, n.kind));
    const words = new Set(stems(e.label));
    const named = candidates.find((n) => stems(n.label).some((w) => words.has(w)));
    const pick = named ?? candidates[0];
    if (pick) used.add(pick.id);
    out.push({ expected: e, mine: pick });
  }
  return out;
}
