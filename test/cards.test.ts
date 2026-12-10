import { describe, it, expect } from "vitest";
import { dueCards, review, type Card } from "../src/drills/cards.js";

const card = (id: string): Card => ({ id, problemId: "p", problem: "P", title: id, question: "q", answer: "a", points: [] });

describe("spaced repetition", () => {
  it("nailing a card pushes it further out each time; missing resets it", () => {
    let s = review(undefined, "nailed", 100);
    expect(s).toEqual({ box: 1, due: 101 });
    s = review(s, "nailed", 101);
    expect(s).toEqual({ box: 2, due: 104 });
    s = review(s, "missed", 104);
    expect(s).toEqual({ box: 1, due: 105 });
    expect(review(s, "partly", 105).box).toBe(1);
  });

  it("serves overdue cards before new ones and skips ones not yet due", () => {
    const cards = [card("a"), card("b"), card("c"), card("d")];
    const states = { a: { box: 2, due: 12 }, b: { box: 1, due: 9 }, c: { box: 3, due: 30 } };
    expect(dueCards(cards, states, 10, 12).map((c) => c.id)).toEqual(["b", "a", "d"]);
  });
});
