import courseData from "../../course/course.json";
import type { CourseModule } from "../../src/course/plan";

// The course ships as JSON in /course. Personal notes ("you've done this") are optional and local:
// put them in /personal/course-notes.json, which is gitignored, keyed "module:index", "design:index" or "plan:fast".

export interface Topic { t: string; what: string[]; facts: string[]; trap?: string }
export interface Diagram { w: number; h: number; cap: string; nodes: { id: string; x: number; y: number; t: string; s?: string; k?: string; w?: number }[]; edges: [string, string, string, { p?: number; dx?: number; dy?: number; dash?: number }?][] }
export interface Module extends CourseModule { why: string; time: string; diagram: Diagram; topics: Topic[] }
export interface Design { name: string; sim: string; uses: string[]; req: string[]; shape: string[]; deep: string[]; trap: string }
export interface Course {
  modules: Module[];
  plan: { verdict: string; points: [string, string][]; weeks: string[][]; fast: string; slow: string; roadmap: [string, string][]; cloud: [string, string][] };
  framework: { intro: string; steps: [number, string, string][]; sim: string };
  designs: Design[];
}

export const COURSE = courseData as unknown as Course;
export const MODULES = COURSE.modules;

const personal = import.meta.glob("../../personal/course-notes.json", { eager: true, import: "default" }) as Record<string, Record<string, string>>;
export const NOTES: Record<string, string> = Object.values(personal)[0] ?? {};

export interface Question { id: string; moduleId: string; q: string; a: string; points: string[]; exercise: boolean }
export const QUESTIONS: Question[] = MODULES.flatMap((m) => [
  ...m.quiz.map(([q, a], i) => ({ id: `q_${m.id}_${i}`, moduleId: m.id, q, a, points: [] as string[], exercise: false })),
  { id: `x_${m.id}`, moduleId: m.id, q: m.ex.q, a: m.ex.a.join(" "), points: m.ex.a, exercise: true },
]);

// ---- saved progress (this browser) ----
const READ = "sds.learn.read.v1";
const TESTS = "sds.learn.tests.v1";
export interface TestResult { score: number; at: string; answer: string; hit: string[]; missed: string[]; better: string; tries: number; best: number }
const load = <T,>(k: string, d: T): T => { try { return (JSON.parse(localStorage.getItem(k) ?? "null") as T) ?? d; } catch { return d; } };
/** Lesson key "module:index" to the time it was marked read. */
export const loadRead = () => load<Record<string, string>>(READ, {});
export const saveRead = (r: Record<string, string>) => localStorage.setItem(READ, JSON.stringify(r));
export const loadTests = () => load<Record<string, TestResult>>(TESTS, {});
export const saveTest = (id: string, r: TestResult) => localStorage.setItem(TESTS, JSON.stringify({ ...loadTests(), [id]: r }));

/** 0..1 readiness for a module: latest score on each of its questions, out of 3. */
export function mastery(moduleId: string, tests = loadTests()): number {
  const qs = QUESTIONS.filter((q) => q.moduleId === moduleId);
  return qs.reduce((s, q) => s + (tests[q.id]?.score ?? 0), 0) / (qs.length * 3);
}
