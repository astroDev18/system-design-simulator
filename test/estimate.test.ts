import { describe, it, expect } from "vitest";
import { fmtNum, judge, makeDrill, parseNum } from "../src/drills/estimate.js";

describe("parseNum", () => {
  it("reads the ways people type numbers", () => {
    expect(parseNum("23k")).toBe(23000);
    expect(parseNum("2.3 M")).toBe(2.3e6);
    expect(parseNum("40,000")).toBe(40000);
    expect(parseNum("1.5e4")).toBe(15000);
    expect(parseNum("3TB")).toBe(3);
    expect(parseNum("about 5")).toBeNull();
  });
});

describe("judge", () => {
  it("accepts order-of-magnitude answers", () => {
    expect(judge(23000, 23148)).toBe("spot-on");
    expect(judge(20000, 23148)).toBe("close");
    expect(judge(2300, 23148)).toBe("off");
  });
});

describe("makeDrill", () => {
  it("is repeatable per seed and every answer is a real positive number", () => {
    expect(makeDrill(42)).toEqual(makeDrill(42));
    for (let seed = 1; seed < 40; seed++)
      for (const q of makeDrill(seed, 7)) {
        expect(Number.isFinite(q.answer) && q.answer > 0, q.prompt).toBe(true);
        expect(q.steps.length).toBeGreaterThan(0);
      }
  });
  it("covers different skills in one drill", () => {
    expect(new Set(makeDrill(7, 5).map((q) => q.skill)).size).toBe(5);
  });
  it("formats like you'd say it", () => {
    expect(fmtNum(23148)).toBe("23k");
    expect(fmtNum(2_300_000)).toBe("2.3M");
  });
});
