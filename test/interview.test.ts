import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadProblems } from "../src/problems/library.js";
import { boardAt, boardCheck, beatMinutes, interviewBeats, pointHit, referenceAt } from "../src/problems/interview.js";
import { build } from "../src/sim/templates.js";

const dir = join(import.meta.dirname, "..", "problems");
const problems = loadProblems(Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".yaml")).map((f) => [f, readFileSync(join(dir, f), "utf8")])));

describe("guided mock beats", () => {
  for (const p of problems)
    it(`${p.id}: starts with requirements, ends on trade-offs, draws every block by the end`, () => {
      const beats = interviewBeats(p);
      expect(beats[0]!.phase).toBe("requirements");
      expect(beats.at(-1)!.phase).toBe("tradeoffs");
      for (const b of beats) expect(b.say.length, `${p.id}: ${b.title}`).toBeGreaterThan(20);
      // The finished board is the whole reference: nothing in the answer is left undrawn.
      const drawn = boardAt(beats, beats.length - 1);
      expect(p.reference.blocks.map((b) => b[0] as string).filter((id) => !drawn.has(id)), p.id).toEqual([]);
    });
});

describe("pointHit", () => {
  it("counts a point covered when most of its words show up, stems included", () => {
    expect(pointHit("Snapshots tagged with seq", "we take a snapshot of the engine, tagged with the sequence number")).toBe(true);
    expect(pointHit("Zero lost acknowledged orders", "I'd ask about order types and instruments")).toBe(false);
  });
  it("never counts an empty point", () => {
    expect(pointHit("", "anything")).toBe(false);
  });
});

describe("boardCheck", () => {
  const expected = build(
    [["gw", "service", 0, 0, { label: "Order gateways" }], ["me", "worker", 0, 0, { label: "Matching engines" }], ["risk", "worker", 0, 0, { label: "Pre-trade risk" }], ["db", "database", 0, 0, { label: "Trade ledger" }]],
    [],
  );
  it("pairs by kind, preferring a block whose label shares a word", () => {
    const mine = build([["a", "worker", 0, 0, { label: "Risk checks" }], ["b", "worker", 0, 0, { label: "Matching" }], ["c", "read_replica", 0, 0, { label: "Ledger replica" }]], []);
    const r = Object.fromEntries(boardCheck(expected, mine).map((m) => [m.expected.id, m.mine?.id]));
    expect(r).toEqual({ gw: undefined, me: "b", risk: "a", db: "c" });
  });
  it("uses each of your blocks once", () => {
    const mine = build([["a", "worker", 0, 0, { label: "Engine" }]], []);
    expect(boardCheck(expected, mine).filter((m) => m.mine).length).toBe(1);
  });
});
