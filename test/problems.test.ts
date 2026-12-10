import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadProblems } from "../src/problems/library.js";
import { PHASES, referenceDesign } from "../src/problems/schema.js";
import { boardQuestions } from "../src/sim/review.js";
import { simulate } from "../src/sim/simulate.js";

const dir = join(import.meta.dirname, "..", "problems");
const files = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".yaml")).map((f) => [f, readFileSync(join(dir, f), "utf8")]));
const problems = loadProblems(files);

describe("problem library", () => {
  it("loads every problem", () => {
    expect(problems.length).toBe(Object.keys(files).length);
    expect(problems.length).toBeGreaterThanOrEqual(7);
  });

  for (const p of problems) {
    describe(p.id, () => {
      it("has a rubric for every phase and steps that cover them", () => {
        for (const ph of PHASES) expect(p.rubric[ph]?.length, `${p.id} rubric ${ph}`).toBeGreaterThan(0);
        expect(new Set(p.steps.map((s) => s.phase)).size).toBe(PHASES.length);
        expect(p.deep_dives.length).toBeGreaterThanOrEqual(2);
      });

      it("reference design runs healthy at its stated load", () => {
        const r = simulate(referenceDesign(p));
        const problems = r.warnings.filter((w) => w.level === "error" || /backlog|overloaded/.test(w.text));
        expect(problems.map((w) => w.text), p.id).toEqual([]);
        expect(r.totals.successRate).toBe(1);
        // Every block carries traffic: no dead boxes in a reference answer.
        expect(r.warnings.filter((w) => /gets no traffic/.test(w.text)).map((w) => w.text)).toEqual([]);
        // No block runs hot in a reference answer either: it should have headroom.
        expect(Object.values(r.nodes).filter((n) => n.utilization >= 0.8).map((n) => n.id), p.id).toEqual([]);
      });

      it("reference design answers every board question (products named, arrows labelled, push paths drawn)", () => {
        expect(boardQuestions(referenceDesign(p)).map((q) => q.question), p.id).toEqual([]);
      });

      it("no list item was split on a comma inside parentheses (unbalanced brackets mean YAML split it)", () => {
        const lists = [...p.steps.map((s) => s.points), ...p.deep_dives.map((d) => d.points), ...(p.interview?.beats ?? []).map((b) => b.hit)];
        const broken = lists.flat().filter((x) => (x.match(/\(/g) ?? []).length !== (x.match(/\)/g) ?? []).length);
        expect(broken, p.id).toEqual([]);
      });

      it("every block has a defence: why, and at least one follow-up with an answer", () => {
        const blocks = p.reference.blocks.filter((b) => b[1] !== "client").map((b) => b[0] as string);
        for (const id of blocks) {
          const d = p.defend[id];
          expect(d, `${p.id}: ${id} has no defend entry`).toBeDefined();
          expect(d!.why.length).toBeGreaterThan(20);
          expect(d!.questions.length, `${p.id}: ${id}`).toBeGreaterThan(0);
        }
      });
    });
  }
});
