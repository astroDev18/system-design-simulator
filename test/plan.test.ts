import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildPlan, split, WEEKS } from "../src/course/plan.js";

const course = JSON.parse(readFileSync(new URL("../course/course.json", import.meta.url), "utf8"));

describe("eight-week plan", () => {
  const plan = buildPlan(course.modules, (id) => id, ["chat"]);
  it("has 56 days in 8 weeks", () => {
    expect(plan).toHaveLength(56);
    expect(new Set(plan.map((d) => d.week)).size).toBe(8);
  });
  it("covers every lesson and every question exactly once on study days", () => {
    const lessons = plan.flatMap((d) => d.tasks.filter((t) => t.kind === "learn").flatMap((t) => t.lessons ?? []));
    const total = course.modules.reduce((s: number, m: { topics: unknown[] }) => s + m.topics.length, 0);
    expect(lessons).toHaveLength(total);
    expect(new Set(lessons).size).toBe(total);
    const qs = plan.filter((d) => d.weekday < 5).flatMap((d) => d.tasks.filter((t) => t.kind === "test").flatMap((t) => t.questions ?? []));
    expect(new Set(qs).size).toBe(qs.length);
    expect(qs).toHaveLength(course.modules.length * 5);
  });
  it("gives every weekday a timed design and every Saturday a mock", () => {
    for (const d of plan) {
      if (d.weekday < 5) expect(d.tasks.some((t) => t.kind === "design" && t.problemId)).toBe(true);
      if (d.weekday === 5) expect(d.tasks.some((t) => t.kind === "mock")).toBe(true);
    }
  });
  it("fills interview week with the weakest problems first", () => {
    expect(plan[49]!.tasks.find((t) => t.kind === "design")!.problemId).toBe("chat");
  });
  it("names only problems that exist", () => {
    const ids = plan.flatMap((d) => d.tasks.map((t) => t.problemId).filter(Boolean)) as string[];
    for (const id of new Set([...ids, ...WEEKS.flatMap((w) => [...w.problems, w.mock])])) {
      expect(() => readFileSync(new URL(`../problems/${id}.yaml`, import.meta.url))).not.toThrow();
    }
  });
  it("splits evenly", () => {
    expect(split([1, 2, 3, 4, 5, 6, 7], 5).map((g) => g.length)).toEqual([2, 2, 1, 1, 1]);
  });
});
