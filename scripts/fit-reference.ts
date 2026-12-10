import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseProblem, referenceDesign } from "../src/problems/schema.js";
import { simulate } from "../src/sim/simulate.js";
import { boardQuestions } from "../src/sim/review.js";

// Authoring aid: size each reference block's replicas so nothing runs above ~60% busy, then
// report anything the problem tests would still reject. npm run fit -- ticketmaster uber ...
const TARGET = 0.6;
for (const id of process.argv.slice(2)) {
  const file = join(import.meta.dirname, "..", "problems", `${id}.yaml`);
  let text = readFileSync(file, "utf8");
  for (let pass = 0; pass < 6; pass++) {
    const r = simulate(referenceDesign(parseProblem(text, file)));
    let changed = false;
    text = text.replace(/^(    - )(\[".*\])$/gm, (line, pre: string, json: string) => {
      const b = JSON.parse(json) as [string, string, number, number, Record<string, number>];
      // Arrow lines share this shape but carry no settings object; only blocks are resized.
      if (typeof b[4] !== "object" || b[4] === null) return line;
      const n = r.nodes[b[0]];
      if (!n || b[1] === "client" || n.utilization <= 0.7 || !Number.isFinite(n.utilization)) return line;
      const per = n.capacity / Math.max(1, b[4].replicas ?? 1);
      b[4].replicas = Math.ceil(n.load / (per * TARGET));
      changed = true;
      return pre + JSON.stringify(b);
    });
    if (!changed) break;
  }
  writeFileSync(file, text);
  const p = parseProblem(text, file);
  const r = simulate(referenceDesign(p));
  const issues = [
    ...r.warnings.filter((w) => w.level === "error" || /backlog|overloaded|no traffic/.test(w.text)).map((w) => w.text),
    ...Object.values(r.nodes).filter((n) => n.utilization >= 0.8).map((n) => `hot: ${n.id}`),
    ...boardQuestions(referenceDesign(p)).map((q) => q.question),
    ...p.reference.blocks.filter((b) => b[1] !== "client" && !p.defend[b[0] as string]).map((b) => `no defend: ${b[0]}`),
    ...(r.totals.successRate < 1 ? [`success ${r.totals.successRate}`] : []),
  ];
  console.log(issues.length ? `✗ ${id}\n  ${issues.join("\n  ")}` : `✓ ${id}`);
}
