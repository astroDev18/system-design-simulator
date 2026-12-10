import { parseProblem, type Problem } from "./schema.js";

/** Load problems from {filename: yaml text}. Bad files throw with the file name, so a typo can't hide. */
export function loadProblems(files: Record<string, string>): Problem[] {
  const order = { easy: 0, medium: 1, hard: 2 } as const;
  return Object.entries(files)
    .map(([file, text]) => parseProblem(text, file))
    .sort((a, b) => order[a.difficulty] - order[b.difficulty] || a.title.localeCompare(b.title));
}
