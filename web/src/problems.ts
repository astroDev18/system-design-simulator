import { loadProblems } from "../../src/problems/library";

// Problems ship as YAML in /problems; Vite bundles the text and we validate it on load.
const files = import.meta.glob("../../problems/*.yaml", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
export const PROBLEMS = loadProblems(Object.fromEntries(Object.entries(files).map(([k, v]) => [k.split("/").pop()!, v])));
