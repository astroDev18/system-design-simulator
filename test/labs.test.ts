import { describe, it, expect } from "vitest";
import { LABS, allGoals, checkLab } from "../src/labs/labs.js";

describe("labs", () => {
  for (const lab of LABS) {
    describe(lab.id, () => {
      it("starts broken: at least one goal fails", () => {
        expect(checkLab(lab, lab.start()).all).toBe(false);
      });
      it("the solution passes every goal", () => {
        const r = checkLab(lab, lab.solution());
        const failed = allGoals(lab).filter((_, i) => !r.passed[i]).map((g) => g.text);
        expect(failed).toEqual([]);
      });
    });
  }

  it("changing the traffic fails the lab", () => {
    const lab = LABS[0]!;
    const d = lab.solution();
    d.nodes[0]!.rps = 10;
    expect(checkLab(lab, d).all).toBe(false);
  });
});
