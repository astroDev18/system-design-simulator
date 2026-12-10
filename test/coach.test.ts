import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseProblem, referenceDesign } from "../src/problems/schema.js";
import { checkAnswer, gradeAttempt, gradePrompt, interviewerTurn } from "../src/grade/coach.js";
import { coverage } from "../src/grade/coverage.js";
import { describeDesign } from "../src/grade/describe.js";
import { extractJson } from "../src/llm/claude.js";
import { simulate } from "../src/sim/simulate.js";
import { build } from "../src/sim/templates.js";

const problem = parseProblem(readFileSync(join(import.meta.dirname, "..", "problems", "url-shortener.yaml"), "utf8"));
const transcript = [
  { t: 5, who: "them" as const, text: "Design a URL shortener." },
  { t: 20, who: "me" as const, text: "Let me start with requirements: create a short link and redirect." },
];
const mine = build(
  [["u", "client", 0, 0, { rps: 4000, readRatio: 0.99 }], ["api", "service", 200, 0, { replicas: 6 }], ["db", "database", 400, 0]],
  [["u", "api"], ["api", "db"]],
);

const grade = {
  overall: 6,
  level: "lean hire",
  summary: "Solid start.",
  phases: [
    { phase: "estimation", score: 1, covered: [], missed: ["numbers"], tip: "Do the math." },
    { phase: "requirements", score: 3, covered: ["create + redirect"], missed: [], tip: "Ask about expiry." },
  ],
  design: { strengths: ["simple"], issues: ["no cache"] },
  communication: "Clear.",
  next: ["caching"],
};

describe("coverage", () => {
  it("lists the reference's block kinds you haven't drawn", () => {
    const c = coverage(problem, mine);
    expect(c.missing.map((m) => m.kind)).toEqual(["load_balancer", "cache"]);
    expect(coverage(problem, referenceDesign(problem)).missing).toEqual([]);
  });
});

describe("describeDesign", () => {
  it("includes blocks, arrows and simulator numbers", () => {
    const text = describeDesign(mine, simulate(mine));
    expect(text).toMatch(/Service.*6 × 1.0k\/s/);
    expect(text).toMatch(/-> Database/);
    expect(text).toMatch(/Simulator: 4.0k\/s in/);
  });
});

describe("grade", () => {
  it("prompts with the rubric, the diagram and the transcript", () => {
    const p = gradePrompt(problem, transcript, mine);
    expect(p).toMatch(/RUBRIC/);
    expect(p).toMatch(/Missing compared with the reference: Load balancer/);
    expect(p).toMatch(/Candidate: Let me start with requirements/);
  });

  it("parses a fenced JSON reply and puts phases in round order", async () => {
    const g = await gradeAttempt(problem, transcript, mine, async () => "Here you go:\n```json\n" + JSON.stringify(grade) + "\n```");
    expect(g.overall).toBe(6);
    expect(g.phases.map((p) => p.phase)).toEqual(["requirements", "estimation"]);
  });

  it("rejects a reply that doesn't match the shape", async () => {
    await expect(gradeAttempt(problem, transcript, mine, async () => '{"overall": 11}')).rejects.toThrow();
  });
});

describe("interviewer and hint", () => {
  it("interviewer reply is cleaned to plain speech", async () => {
    const said = await interviewerTurn(problem, transcript, mine, "requirements", 2, async () => '"Interviewer: Great. Roughly how many redirects per second?"');
    expect(said).toBe("Great. Roughly how many redirects per second?");
  });

  it("extractJson finds an object inside prose", () => {
    expect(extractJson('Sure! {"a": 1} hope that helps')).toEqual({ a: 1 });
    expect(() => extractJson("no json here")).toThrow();
  });
});

describe("flashcard check", () => {
  it("parses a check and rejects an out-of-range score", async () => {
    const ok = await checkAnswer("q", "my answer", "ref", ["p1"], async () => '{"score":2,"hit":["p1"],"missed":[],"better":"Say it like this."}');
    expect(ok.score).toBe(2);
    await expect(checkAnswer("q", "a", "r", [], async () => '{"score":7,"better":"x"}')).rejects.toThrow();
  });
});
