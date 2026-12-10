import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadProblems } from "../src/problems/library.js";
import { loadBank } from "../src/bank/library.js";
import { CardMatcher } from "../src/bank/match.js";
import { mockScript } from "../src/problems/script.js";

const read = (d: string) => Object.fromEntries(readdirSync(d).filter((f) => f.endsWith(".yaml")).map((f) => [f, readFileSync(join(d, f), "utf8")]));
const root = join(import.meta.dirname, "..");
const problems = loadProblems(read(join(root, "problems")));
const bank = loadBank(read(join(root, "bank")), problems);

describe("solo mock script", () => {
  it("covers every phase in order and points at real cards", () => {
    const ids = new Set(bank.map((c) => c.id));
    for (const p of problems) {
      const s = mockScript(p);
      expect(s[0]!.phase).toBe("requirements");
      expect(s.at(-1)!.phase).toBe("tradeoffs");
      for (const l of s) if (l.expect) expect(ids.has(l.expect), `${p.id}: ${l.expect}`).toBe(true);
    }
  });

  // Read word for word, every scripted question should bring up its own card.
  it("each scripted question finds its expected card, by words alone", async () => {
    const m = new CardMatcher(bank);
    const misses: string[] = [];
    for (const p of problems)
      for (const l of mockScript(p).filter((l) => l.expect)) {
        const ids = (await m.match(l.text, { prefer: p.id })).map((x) => x.card.id);
        if (!ids.includes(l.expect!)) misses.push(`${l.expect}: ${ids.join(", ")}`);
      }
    expect(misses).toEqual([]);
  });
});

describe("pre-tagged deep dives", () => {
  // Each alternate phrasing (asks) should bring up its deep-dive card while that problem is in play, with no model call.
  it("every 'asks' phrasing finds its own card, by words alone", async () => {
    const m = new CardMatcher(bank);
    const misses: string[] = [];
    for (const p of problems)
      for (const d of p.deep_dives)
        for (const q of d.asks) {
          const ids = (await m.match(q, { prefer: p.id })).map((x) => x.card.id);
          if (!ids.includes(`${p.id}/${d.id}`)) misses.push(`${p.id}/${d.id} ← "${q}": ${ids.join(", ")}`);
        }
    expect(misses).toEqual([]);
  });
});
