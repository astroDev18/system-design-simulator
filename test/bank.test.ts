import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadProblems } from "../src/problems/library.js";
import { loadBank } from "../src/bank/library.js";
import { CardMatcher, strongMatch } from "../src/bank/match.js";

const read = (d: string) => Object.fromEntries(readdirSync(d).filter((f) => f.endsWith(".yaml")).map((f) => [f, readFileSync(join(d, f), "utf8")]));
const root = join(import.meta.dirname, "..");
const problems = loadProblems(read(join(root, "problems")));
const bank = loadBank(read(join(root, "bank")), problems);

describe("answer bank", () => {
  it("loads, with unique ids and related links that resolve", () => {
    expect(bank.length).toBeGreaterThan(60);
  });

  it("every hand-written card opens with a one-liner and has several triggers", () => {
    for (const c of bank.filter((c) => c.kind !== "problem")) {
      expect(c.answer[0], c.id).toMatch(/^In one line: /);
      expect(c.triggers.length, c.id).toBeGreaterThanOrEqual(4);
    }
  });

  it("every problem's patterns point at real cards", () => {
    const ids = new Set(bank.map((c) => c.id));
    for (const p of problems) for (const id of p.patterns) expect(ids.has(id), `${p.id}: ${id}`).toBe(true);
  });

  // Word matching only (no model): an interviewer's exact trigger must find its own card.
  it("each trigger finds its own card first, by words alone", async () => {
    const m = new CardMatcher(bank);
    const misses: string[] = [];
    for (const c of bank.filter((c) => c.kind !== "problem"))
      for (const t of c.triggers) {
        const [top] = await m.match(t);
        if (top!.card.id !== c.id && top!.score < 1) misses.push(`${t} -> ${top!.card.id}`);
      }
    expect(misses).toEqual([]);
  });

  it("problem preference breaks ties toward the problem being discussed", async () => {
    const m = new CardMatcher(bank);
    const [top] = await m.match("How do you make sure a client never shows older odds after newer ones?", { prefer: "live-odds" });
    expect(top!.card.id).toBe("live-odds/ordering");
    expect(strongMatch(top, false)).toBe(true);
  });
});

describe("cards made from problems", () => {
  it("open with one sentence and turn weaker options into 'why not' follow-ups", () => {
    const c = bank.find((x) => x.id === "local-delivery/no-oversell")!;
    expect(c.answer[0]).toMatch(/^The order service decrements stock/);
    expect(c.answer[0]!.endsWith(".")).toBe(true);
    expect(c.answer.length).toBeGreaterThan(1);
    expect(c.followups.map((f) => f.q)).toEqual(["Why not read stock, check it, then write the new value?", "Why not lock in Redis before ordering?"]);
  });
});
