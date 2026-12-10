import { describe, it, expect } from "vitest";
import { chaosTest } from "../src/sim/chaos.js";
import { designCost, simulate } from "../src/sim/simulate.js";
import { build } from "../src/sim/templates.js";

const design = (dbReplicas: number, apiReplicas: number) =>
  build(
    [["u", "client", 0, 0, { rps: 1000, readRatio: 0.9 }], ["lb", "load_balancer", 0, 0, { replicas: 2 }], ["api", "service", 0, 0, { replicas: apiReplicas }], ["db", "database", 0, 0, { replicas: dbReplicas }]],
    [["u", "lb"], ["lb", "api"], ["api", "db"]],
  );

describe("cost", () => {
  it("adds replicas × per-replica cost and shows in the totals", () => {
    const d = design(1, 2);
    expect(designCost(d)).toBe(2 * 30 + 2 * 80 + 500);
    expect(simulate(d).totals.costPerMonth).toBe(designCost(d));
  });
});

describe("chaosTest", () => {
  it("finds the single database as the failure that takes everything down", () => {
    const r = chaosTest(design(1, 3));
    expect(r.cases[0]!.label).toMatch(/Database/);
    expect(r.cases[0]!.lost).toBe("the only copy");
    expect(r.worst).toBe(0);
  });

  it("passes when every block has a spare with enough headroom", () => {
    const r = chaosTest(design(2, 3));
    expect(r.worst).toBe(1);
  });

  it("catches a pool that survives a loss but runs out of capacity", () => {
    // 1000 rps on 2 × 1000 api: losing one leaves exactly 1000, fine; at 1500 it drops requests.
    const d = design(2, 2);
    d.nodes[0]!.rps = 1500;
    expect(chaosTest(d).worst).toBeLessThan(1);
  });
});
