import type { Problem } from "../problems/schema.js";

// Deep-dive flashcards with Leitner-style spacing: get it right and the card comes back later,
// miss it and it comes back tomorrow.

export interface Card {
  id: string;
  problemId: string;
  problem: string;
  title: string;
  question: string;
  answer: string;
  points: string[];
}

export interface CardState {
  /** 0 = new; 1..5 = how well you know it. */
  box: number;
  /** Day number (days since epoch) when it's next due. */
  due: number;
}

/** Days until a card in each box comes back. */
const INTERVALS = [0, 1, 3, 7, 16, 35];
export const MASTERED_BOX = 4;

export const today = (now = Date.now()) => Math.floor(now / 86_400_000);

export function cardsFrom(problems: Problem[]): Card[] {
  return problems.flatMap((p) => p.deep_dives.map((d) => ({ id: `${p.id}/${d.id}`, problemId: p.id, problem: p.title, title: d.title, question: d.question, answer: d.answer, points: d.points })));
}

export type Rating = "missed" | "partly" | "nailed";

/** Move a card after you rate yourself on it. */
export function review(state: CardState | undefined, rating: Rating, day = today()): CardState {
  const box = state?.box ?? 0;
  const next = rating === "missed" ? 1 : rating === "partly" ? Math.max(1, box) : Math.min(INTERVALS.length - 1, box + 1);
  return { box: next, due: day + INTERVALS[next]! };
}

/** Due cards first (most overdue first), then new ones, up to `limit`. */
export function dueCards(cards: Card[], states: Record<string, CardState>, limit = 10, day = today()): Card[] {
  const due = cards.filter((c) => states[c.id] && states[c.id]!.due <= day).sort((a, b) => states[a.id]!.due - states[b.id]!.due);
  const fresh = cards.filter((c) => !states[c.id]);
  return [...due, ...fresh].slice(0, limit);
}
