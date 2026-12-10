import { describe, it, expect } from "vitest";
import { makeNode, type Design, type DesignNode, type Kind } from "../src/sim/model.js";
import { simulate } from "../src/sim/simulate.js";

let n = 0;
const node = (kind: Kind, over: Partial<DesignNode> = {}): DesignNode => ({ ...makeNode(kind, `${kind}-${++n}`), ...over });
const edge = (a: DesignNode, b: DesignNode, carries?: "reads" | "writes") => ({ id: `${a.id}->${b.id}`, source: a.id, target: b.id, ...(carries ? { carries } : {}) });

/** clients -> LB -> service -> db */
function basic(rps = 1000, readRatio = 0.9) {
  const c = node("client", { rps, readRatio });
  const lb = node("load_balancer");
  const svc = node("service", { replicas: 2, capacity: 1000 });
  const db = node("database", { capacity: 5000 });
  return { c, lb, svc, db, design: { nodes: [c, lb, svc, db], edges: [edge(c, lb), edge(lb, svc), edge(svc, db)] } as Design };
}

describe("simulate", () => {
  it("passes traffic through a healthy chain with no errors", () => {
    const { svc, db, design } = basic();
    const r = simulate(design);
    expect(r.totals.rps).toBe(1000);
    expect(r.totals.successRate).toBe(1);
    expect(r.nodes[svc.id]!.utilization).toBeCloseTo(0.5);
    // 900 reads + 100 writes x3 = 1200 read-equivalents on the primary
    expect(r.nodes[db.id]!.load).toBeCloseTo(1200);
    expect(r.totals.readLatencyMs).toBeGreaterThan(25);
  });

  it("drops what an overloaded block can't serve and names it the bottleneck", () => {
    const { svc, design } = basic(4000);
    const r = simulate(design);
    expect(r.nodes[svc.id]!.status).toBe("overloaded");
    expect(r.nodes[svc.id]!.errors).toBeCloseTo(2000);
    expect(r.totals.successRate).toBeCloseTo(0.5);
    expect(r.bottleneck).toBe(svc.id);
    expect(r.warnings[0]!.text).toMatch(/overloaded/);
  });

  it("cache-aside: every read checks the cache, only misses reach the database", () => {
    const { svc, db, design } = basic(1000, 1);
    const cache = node("cache", { hitRate: 0.9 });
    design.nodes.push(cache);
    design.edges.push(edge(svc, cache));
    const r = simulate(design);
    expect(r.nodes[cache.id]!.readsIn).toBeCloseTo(1000);
    expect(r.nodes[db.id]!.readsIn).toBeCloseTo(100);
  });

  it("a dead cache-aside cache sends every read to the database", () => {
    const { svc, db, design } = basic(1000, 1);
    const cache = node("cache", { hitRate: 0.9, down: true });
    design.nodes.push(cache);
    design.edges.push(edge(svc, cache));
    const r = simulate(design);
    expect(r.nodes[cache.id]!.load).toBe(0);
    expect(r.nodes[db.id]!.readsIn).toBeCloseTo(1000);
  });

  it("sends reads to replicas and writes to the primary", () => {
    const { svc, db, design } = basic(1000, 0.8);
    const rep = node("read_replica");
    design.nodes.push(rep);
    design.edges.push(edge(svc, rep));
    const r = simulate(design);
    expect(r.nodes[rep.id]!.readsIn).toBeCloseTo(800);
    expect(r.nodes[db.id]!.readsIn).toBe(0);
    expect(r.nodes[db.id]!.writesIn).toBeCloseTo(200);
  });

  it("a load balancer routes around a downed target; without one, it fails", () => {
    const c = node("client", { rps: 1000 });
    const lb = node("load_balancer");
    const a = node("service");
    const b = node("service", { down: true });
    const r = simulate({ nodes: [c, lb, a, b], edges: [edge(c, lb), edge(lb, a), edge(lb, b)] });
    expect(r.nodes[a.id]!.load).toBeCloseTo(1000);
    expect(r.nodes[b.id]!.load).toBe(0);

    const direct = simulate({ nodes: [c, a, b], edges: [edge(c, a), edge(c, b)] });
    expect(direct.nodes[b.id]!.errors).toBeCloseTo(500);
    expect(direct.warnings.some((w) => w.level === "error" && /down/.test(w.text))).toBe(true);
  });

  it("a queue makes writes async: the caller doesn't wait on slow consumers, and backlog shows", () => {
    const c = node("client", { rps: 2000, readRatio: 0 });
    const svc = node("service", { replicas: 4 });
    const q = node("queue");
    const w = node("worker", { replicas: 2, capacity: 500, latencyMs: 500 });
    const r = simulate({ nodes: [c, svc, q, w], edges: [edge(c, svc), edge(svc, q), edge(q, w)] });
    expect(r.nodes[w.id]!.backlogGrowth).toBeCloseTo(1000);
    expect(r.totals.writeLatencyMs).toBeLessThan(50);
    expect(r.totals.successRate).toBe(1);
    expect(r.warnings.some((x) => /backlog grows/.test(x.text))).toBe(true);
  });

  it("a service calls every store it points to; a load balancer splits across its pool", () => {
    const c = node("client", { rps: 100, readRatio: 0 });
    const svc = node("service");
    const db = node("database");
    const q = node("queue");
    const r = simulate({ nodes: [c, svc, db, q], edges: [edge(c, svc), edge(svc, db), edge(svc, q)] });
    expect(r.nodes[db.id]!.writesIn).toBeCloseTo(100);
    expect(r.nodes[q.id]!.writesIn).toBeCloseTo(100);

    // Two different stores of the same kind (sessions + messages): each gets every read.
    const c2 = node("client", { rps: 100, readRatio: 1 });
    const s2 = node("service");
    const a = node("database");
    const b = node("database");
    const r2 = simulate({ nodes: [c2, s2, a, b], edges: [edge(c2, s2), edge(s2, a), edge(s2, b)] });
    expect(r2.nodes[a.id]!.readsIn).toBeCloseTo(100);
    expect(r2.nodes[b.id]!.readsIn).toBeCloseTo(100);
  });

  it("reads spread across several read replicas", () => {
    const c = node("client", { rps: 1000, readRatio: 1 });
    const svc = node("service");
    const db = node("database");
    const r1 = node("read_replica");
    const r2 = node("read_replica");
    const r = simulate({ nodes: [c, svc, db, r1, r2], edges: [edge(c, svc), edge(svc, db), edge(svc, r1), edge(svc, r2)] });
    expect(r.nodes[r1.id]!.readsIn).toBeCloseTo(500);
    expect(r.nodes[r2.id]!.readsIn).toBeCloseTo(500);
  });

  it("flags single points of failure, idle blocks, cycles and a read-heavy design with no cache", () => {
    const c = node("client");
    const svc = node("service", { replicas: 1 });
    const db = node("database");
    const lonely = node("object_storage");
    const r = simulate({ nodes: [c, svc, db, lonely], edges: [edge(c, svc), edge(svc, db)] });
    const text = r.warnings.map((w) => w.text).join("\n");
    expect(text).toMatch(/runs one copy/);
    expect(text).toMatch(/single point of failure: one primary/);
    expect(text).toMatch(/gets no traffic/);
    expect(text).toMatch(/no cache/);

    const a = node("service");
    const b = node("service");
    const loop = simulate({ nodes: [c, a, b], edges: [edge(c, a), edge(a, b), edge(b, a)] });
    expect(loop.warnings.some((w) => /loop/.test(w.text))).toBe(true);
  });

  it("latency climbs as a block fills up", () => {
    const light = simulate(basic(200).design).totals.readLatencyMs;
    const heavy = simulate(basic(1800).design).totals.readLatencyMs;
    expect(heavy).toBeGreaterThan(light * 2);
  });
});
