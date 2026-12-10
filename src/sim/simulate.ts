import { DB_WRITE_COST, KINDS, type Design, type DesignEdge, type DesignNode, type Kind } from "./model.js";

// Steady-state traffic model: requests per second flow from clients along the arrows, each block
// serves up to its capacity, and latency rises as a block fills up. It is an estimate for learning
// ("what breaks first, and why"), not a benchmark.

export type Status = "idle" | "ok" | "hot" | "overloaded" | "down";

export interface NodeResult {
  id: string;
  readsIn: number;
  writesIn: number;
  /** Work arriving, in read-equivalents (a primary database write counts as several). */
  load: number;
  capacity: number;
  /** load / capacity; above 1 means requests are being dropped (or queued, for workers). */
  utilization: number;
  /** Time spent at this block per request, including waiting, in ms. */
  latencyMs: number;
  /** Requests per second failing here. */
  errors: number;
  /** Workers: work per second added to the backlog because consumers can't keep up. */
  backlogGrowth: number;
  /** Server-initiated deliveries per second arriving over push arrows (included in load). */
  pushIn: number;
  status: Status;
}

export interface SimResult {
  nodes: Record<string, NodeResult>;
  totals: {
    rps: number;
    successRate: number;
    /** Average time a client waits, by request type, in ms. */
    readLatencyMs: number;
    writeLatencyMs: number;
    errors: number;
    /** Rough monthly cost of every block, in USD. */
    costPerMonth: number;
  };
  /** The busiest block, if anything is carrying traffic. */
  bottleneck: string | null;
  warnings: Warning[];
}

export interface Warning {
  level: "error" | "warn" | "tip";
  nodeId?: string;
  text: string;
}

type Flow = { reads: number; writes: number };
type Share = { target: string; frac: number };

/** Past this the waiting time is capped: the block is saturated and dropping work. */
const MAX_QUEUE_FACTOR = 10;
const HOT = 0.8;

const isCacheKind = (k: Kind) => k === "cache" || k === "cdn";
const fmt = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`);

/** Kahn's algorithm. Nodes left over sit on a cycle. */
function topoOrder(nodes: DesignNode[], edges: DesignEdge[]): { order: string[]; cyclic: string[] } {
  const indeg = new Map(nodes.map((n) => [n.id, 0]));
  for (const e of edges) if (indeg.has(e.source) && indeg.has(e.target)) indeg.set(e.target, indeg.get(e.target)! + 1);
  const ready = nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  const order: string[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    order.push(id);
    for (const e of edges) {
      if (e.source !== id || !indeg.has(e.target)) continue;
      const d = indeg.get(e.target)! - 1;
      indeg.set(e.target, d);
      if (d === 0) ready.push(e.target);
    }
  }
  return { order, cyclic: nodes.map((n) => n.id).filter((id) => !order.includes(id)) };
}

/** Wait grows as a block fills: roughly 1/(1-utilization), capped once saturated. */
function queueFactor(u: number): number {
  return u >= 1 ? MAX_QUEUE_FACTOR : Math.min(MAX_QUEUE_FACTOR, 1 / (1 - u));
}

export function simulate(design: Design): SimResult {
  const byId = new Map(design.nodes.map((n) => [n.id, n]));
  const valid = design.edges.filter((e) => byId.has(e.source) && byId.has(e.target) && e.source !== e.target);
  // Push arrows aren't request paths: they're applied after the main pass (see below).
  const edges = valid.filter((e) => e.carries !== "push");
  const pushEdges = valid.filter((e) => e.carries === "push");
  const out = new Map<string, DesignEdge[]>();
  for (const e of edges) out.set(e.source, [...(out.get(e.source) ?? []), e]);
  const { order, cyclic } = topoOrder(design.nodes, edges);

  const inflow = new Map<string, Flow>(design.nodes.map((n) => [n.id, { reads: 0, writes: 0 }]));
  const shares = new Map<string, { reads: Share[]; writes: Share[] }>();
  const results: Record<string, NodeResult> = {};
  const warnings: Warning[] = [];

  for (const n of design.nodes) {
    if (n.kind !== "client") continue;
    const rps = Math.max(0, n.rps ?? 0);
    const rr = Math.min(1, Math.max(0, n.readRatio ?? 0.9));
    inflow.set(n.id, { reads: rps * rr, writes: rps * (1 - rr) });
  }

  // A cache with no arrow out that carries reads is used cache-aside: the caller checks it first,
  // then reads the database itself on a miss.
  const readsOut = (id: string) => (out.get(id) ?? []).filter((e) => (e.carries ?? "all") !== "writes" && KINDS[byId.get(e.target)!.kind].reads);
  const isAsideCache = (id: string) => isCacheKind(byId.get(id)!.kind) && readsOut(id).length === 0;

  for (const id of order) {
    const n = byId.get(id)!;
    const f = inflow.get(id)!;
    const capacity = n.kind === "client" ? Infinity : Math.max(0, n.replicas) * Math.max(0, n.capacity);
    const load = n.kind === "database" ? f.reads + f.writes * DB_WRITE_COST : f.reads + f.writes;
    const res: NodeResult = { id, readsIn: f.reads, writesIn: f.writes, load, capacity, utilization: 0, latencyMs: 0, errors: 0, backlogGrowth: 0, pushIn: 0, status: "idle" };
    results[id] = res;
    shares.set(id, { reads: [], writes: [] });

    if (n.down) {
      res.status = "down";
      res.errors = f.reads + f.writes;
      continue;
    }
    if (load === 0 && n.kind !== "client") continue;

    // How much of the arriving work this block can actually serve.
    const served = capacity >= load ? 1 : capacity / load;
    res.utilization = capacity === Infinity ? 0 : capacity === 0 ? Infinity : load / capacity;
    res.latencyMs = n.latencyMs * queueFactor(res.utilization);
    if (n.kind === "worker") {
      // Consumers don't drop work: what they can't handle waits in the queue.
      res.backlogGrowth = Math.max(0, load - capacity);
    } else {
      res.errors = (1 - served) * (f.reads + f.writes);
    }
    res.status = n.kind === "client" ? "ok" : res.utilization > 1 ? "overloaded" : res.utilization >= HOT ? "hot" : "ok";

    let reads = f.reads * served;
    let writes = f.writes * served;
    // A cache or CDN answers its hits; only misses continue (read-through), so only they wait on the next hop.
    const missShare = isCacheKind(n.kind) ? 1 - (n.hitRate ?? 0) : 1;
    reads *= missShare;
    if (n.kind === "queue") {
      // Async boundary: what goes in comes out to consumers as work, whatever its type.
      writes += reads;
      reads = 0;
    }

    const sh = shares.get(id)!;
    route(reads, "reads", sh.reads, missShare);
    route(writes, "writes", sh.writes, 1);

    function route(amount: number, type: "reads" | "writes", into: Share[], scale: number) {
      let cands = (out.get(id) ?? []).filter((e) => {
        const c = e.carries ?? "all";
        const t = byId.get(e.target)!;
        return (c === "all" || c === type) && (type === "reads" ? KINDS[t.kind].reads : KINDS[t.kind].writes);
      }).map((e) => byId.get(e.target)!);
      if (n.kind === "load_balancer") {
        // Health checks: skip targets that are down while any are still up.
        const up = cands.filter((t) => !t.down);
        if (up.length) cands = up;
      }
      if (!cands.length || amount === 0) return;

      let remaining = amount;
      if (type === "reads") {
        const allAside = cands.filter((t) => isAsideCache(t.id));
        // A dead cache is skipped: the app falls back to the database for every read (thundering herd).
        const aside = allAside.filter((t) => !t.down);
        if (aside.length) {
          // Every read checks the cache; only misses go on to the rest.
          const hit = aside.reduce((s, t) => s + (t.hitRate ?? 0), 0) / aside.length;
          for (const t of aside) send(t, amount / aside.length, scale / aside.length, into);
          remaining = amount * (1 - hit);
        }
        cands = cands.filter((t) => !allAside.includes(t));
        // With read replicas available, reads go to them instead of the primary.
        if (cands.some((t) => t.kind === "read_replica")) cands = cands.filter((t) => t.kind !== "database");
      } else {
        // Writes skip a cache-aside cache (the app writes the database, then invalidates).
        const nonCache = cands.filter((t) => !isAsideCache(t.id));
        if (nonCache.length) cands = nonCache;
      }
      // Clients (DNS) and load balancers spread requests across targets of the same kind, and
      // reads spread across read replicas: those are pools, split evenly. Any other block calls
      // each target it points to (write the database AND publish to the queue), so each gets it all.
      const spreads = n.kind === "client" || n.kind === "load_balancer";
      const groups = new Map<string, DesignNode[]>();
      for (const t of cands) {
        const g = t.kind === "read_replica" ? "replicas" : spreads ? t.kind : t.id;
        groups.set(g, [...(groups.get(g) ?? []), t]);
      }
      const frac = amount ? (scale * remaining) / amount : 0;
      for (const pool of groups.values()) for (const t of pool) send(t, remaining / pool.length, frac / pool.length, into);

      function send(t: DesignNode, rps: number, share: number, list: Share[]) {
        const tf = inflow.get(t.id)!;
        tf[type] += rps;
        list.push({ target: t.id, frac: share });
      }
    }
  }

  // Push arrows: what a block finishes per second is delivered to the target as extra work.
  // Dropped pushes are lost deliveries, not failed client requests, so they warn separately.
  const pushDropped = new Map<string, number>();
  for (const e of pushEdges) {
    const s = results[e.source];
    const t = results[e.target];
    const tn = byId.get(e.target)!;
    if (!s || !t || s.status === "down") continue;
    const sent = Math.min(s.load, Number.isFinite(s.capacity) ? s.capacity : s.load);
    if (!sent) continue;
    if (tn.down) { pushDropped.set(e.target, (pushDropped.get(e.target) ?? 0) + sent); continue; }
    const before = t.load;
    t.pushIn += sent;
    t.load += sent;
    t.utilization = t.capacity === 0 ? Infinity : t.load / t.capacity;
    t.latencyMs = tn.latencyMs * queueFactor(t.utilization);
    t.status = t.utilization > 1 ? "overloaded" : t.utilization >= HOT ? "hot" : "ok";
    // Only the push share beyond capacity is dropped; request errors were counted already.
    const over = Math.max(0, t.load - Math.max(t.capacity, before));
    if (over > 0) pushDropped.set(e.target, (pushDropped.get(e.target) ?? 0) + over);
  }

  // Expected time per request from each block onward, computed from the leaves back.
  const expected = new Map<string, Flow>();
  for (const id of [...order].reverse()) {
    const n = byId.get(id)!;
    const r = results[id]!;
    const own = n.kind === "client" ? 0 : r.latencyMs;
    const sh = shares.get(id)!;
    // The caller doesn't wait for a queue's consumers.
    const down = (list: Share[], t: keyof Flow) => (n.kind === "queue" ? 0 : list.reduce((s, x) => s + x.frac * (expected.get(x.target)?.[t] ?? 0), 0));
    expected.set(id, { reads: own + down(sh.reads, "reads"), writes: own + down(sh.writes, "writes") });
  }

  const clients = design.nodes.filter((n) => n.kind === "client");
  const sum = (fn: (n: DesignNode) => number) => clients.reduce((s, n) => s + fn(n), 0);
  const totalReads = sum((n) => inflow.get(n.id)!.reads);
  const totalWrites = sum((n) => inflow.get(n.id)!.writes);
  const rps = totalReads + totalWrites;
  const errors = Object.values(results).reduce((s, r) => s + r.errors, 0);
  const avg = (t: keyof Flow, total: number) => (total ? sum((n) => inflow.get(n.id)![t] * expected.get(n.id)![t]) / total : 0);

  for (const [id, n] of pushDropped) warnings.push({ level: "error", nodeId: id, text: `${byId.get(id)!.label} can't take its pushes: ${fmt(n)}/s deliveries are dropped. Add replicas.` });
  const busy = Object.values(results).filter((r) => r.load > 0 && Number.isFinite(r.utilization) && byId.get(r.id)!.kind !== "client");
  const bottleneck = busy.length ? busy.reduce((a, b) => (b.utilization > a.utilization ? b : a)).id : null;

  // ---- Warnings, worst first ----
  if (!clients.length) warnings.push({ level: "tip", text: "Add a Clients block to send traffic through the design." });
  for (const id of cyclic) warnings.push({ level: "error", nodeId: id, text: `${byId.get(id)!.label} is on a loop of arrows; requests can't flow through a cycle.` });
  for (const r of Object.values(results)) {
    const n = byId.get(r.id)!;
    if (r.status === "down") warnings.push({ level: "error", nodeId: r.id, text: `${n.label} is down${r.errors ? `: ${fmt(r.errors)} requests/s fail here` : ""}.` });
    else if (r.backlogGrowth > 0) warnings.push({ level: "warn", nodeId: r.id, text: `${n.label} can't keep up: the backlog grows by ${fmt(r.backlogGrowth)}/s. Add consumers (replicas).` });
    else if (r.status === "overloaded" && !pushDropped.has(r.id)) warnings.push({ level: "error", nodeId: r.id, text: `${n.label} is overloaded: ${fmt(r.load)}/s against capacity ${fmt(r.capacity)}/s, so ${fmt(r.errors)}/s fail. ${fixFor(n)}` });
    else if (r.status === "hot") warnings.push({ level: "warn", nodeId: r.id, text: `${n.label} is at ${Math.round(r.utilization * 100)}% of capacity; latency climbs and a spike will tip it over.` });
  }
  for (const n of design.nodes) {
    const r = results[n.id];
    if (n.kind !== "client" && r && r.load === 0 && !n.down && !cyclic.includes(n.id) && !pushDropped.has(n.id)) warnings.push({ level: "tip", nodeId: n.id, text: `${n.label} gets no traffic. Connect it with an arrow.` });
  }
  const hasReplica = design.nodes.some((n) => n.kind === "read_replica");
  for (const n of design.nodes) {
    const r = results[n.id];
    if (!r || r.load === 0 || n.down) continue;
    const pooled = design.nodes.filter((m) => m.kind === n.kind && m.id !== n.id).length > 0;
    if (n.kind === "database" && n.replicas < 2 && !hasReplica) warnings.push({ level: "warn", nodeId: n.id, text: `${n.label} is a single point of failure: one primary, no replica to fail over to.` });
    else if (["load_balancer", "service", "cache", "queue"].includes(n.kind) && n.replicas < 2 && !pooled) warnings.push({ level: "warn", nodeId: n.id, text: `${n.label} runs one copy: a single point of failure. Use 2 or more replicas.` });
  }
  if (rps > 0 && totalReads / rps >= 0.7 && !design.nodes.some((n) => isCacheKind(n.kind))) warnings.push({ level: "tip", text: `Traffic is ${Math.round((100 * totalReads) / rps)}% reads with no cache: a cache would take most of that off the database.` });

  const order3 = { error: 0, warn: 1, tip: 2 } as const;
  warnings.sort((a, b) => order3[a.level] - order3[b.level]);

  return {
    nodes: results,
    totals: { rps, successRate: rps ? Math.max(0, Math.min(1, 1 - errors / rps)) : 1, readLatencyMs: avg("reads", totalReads), writeLatencyMs: avg("writes", totalWrites), errors, costPerMonth: designCost(design) },
    bottleneck,
    warnings,
  };
}

function fixFor(n: DesignNode): string {
  switch (n.kind) {
    case "database":
      return "Add read replicas or a cache for reads; shard if writes are the problem.";
    case "read_replica":
      return "Add more read replicas or a cache.";
    case "service":
    case "worker":
      return "Add replicas.";
    case "cache":
      return "Add cache nodes (shard the keys).";
    default:
      return "Add capacity or replicas.";
  }
}

/** Monthly cost of a design: replicas × the per-replica cost of each block. Down blocks still cost. */
export function designCost(design: Design): number {
  return design.nodes.reduce((sum, n) => sum + Math.max(0, n.replicas) * KINDS[n.kind].cost, 0);
}
