import type { Problem } from "../problems/schema.js";
import { cardsFromProblems, checkBank, parseCards, type BankCard } from "./schema.js";

/** The whole bank: hand-written cards from {filename: yaml}, plus cards made from the problems. */
export function loadBank(files: Record<string, string>, problems: Problem[]): BankCard[] {
  const cards = [...Object.entries(files).flatMap(([f, t]) => parseCards(t, f)), ...cardsFromProblems(problems)];
  const errors = checkBank(cards, problems.map((p) => p.id));
  if (errors.length) throw new Error(`bank: ${errors.join("; ")}`);
  return cards;
}
