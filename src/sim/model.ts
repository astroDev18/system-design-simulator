// The design you draw: typed building blocks with the few settings that change how they behave
// under load. Shared by the canvas, the simulator and the grader, so all three read the same thing.

export type Kind =
  | "client"
  | "cdn"
  | "load_balancer"
  | "service"
  | "cache"
  | "database"
  | "read_replica"
  | "queue"
  | "worker"
  | "object_storage";

export interface DesignNode {
  id: string;
  kind: Kind;
  label: string;
  /** Copies running behind this block (pods, shards treated as one pool). */
  replicas: number;
  /** Requests per second ONE replica can handle. */
  capacity: number;
  /** Time to handle one request when idle, in milliseconds. */
  latencyMs: number;
  /** Cache and CDN: share of reads answered without going further (0..1). */
  hitRate?: number;
  /** Client: requests per second it sends. */
  rps?: number;
  /** Client: share of requests that are reads (0..1). */
  readRatio?: number;
  /** Failure injection: this block is down. */
  down?: boolean;
  /** The real product, e.g. "Envoy (L7)", "Redis Cluster", "Kafka". Interviewers ask for it. */
  tech?: string;
  /** What this block does here, in one line. */
  note?: string;
  /** Canvas position; ignored by the simulator. */
  x?: number;
  y?: number;
}

/**
 * Which requests an arrow carries. Default "all". "push" is a server-initiated delivery (a worker
 * pushing a message to a connection gateway): it adds load to the target but isn't a request
 * path, so it may point back up the diagram without making a loop.
 */
export type Carries = "all" | "reads" | "writes" | "push";

export interface DesignEdge {
  id: string;
  source: string;
  target: string;
  carries?: Carries;
  /** Protocol and what flows, e.g. "WSS: odds deltas", "gRPC PlaceBet", "Kafka odds-updates". */
  label?: string;
}

export interface Design {
  nodes: DesignNode[];
  edges: DesignEdge[];
}

export interface KindInfo {
  title: string;
  /** One line shown in the palette and the tutor. */
  blurb: string;
  defaults: Omit<DesignNode, "id" | "kind" | "label" | "x" | "y">;
  /** Accepts read requests / write requests. */
  reads: boolean;
  writes: boolean;
  /** Rough monthly cost of one replica in USD, for trade-offs (not a price list). */
  cost: number;
}

// Costs are round monthly figures per replica (a pod, a Redis node, a managed Postgres instance)
// so a design has a price; they show relative cost, not what any cloud charges.
// Defaults are deliberately round, interview-style numbers (the kind you'd say out loud), not
// benchmarks: a service pod ~1k rps, Redis ~100k ops/s, one Postgres primary a few thousand writes/s.
export const KINDS: Record<Kind, KindInfo> = {
  client: { title: "Clients", blurb: "Users or partner apps sending traffic.", reads: false, writes: false, cost: 0, defaults: { replicas: 1, capacity: Infinity, latencyMs: 0, rps: 1000, readRatio: 0.9 } },
  cdn: { title: "CDN", blurb: "Edge cache for static and cacheable responses.", reads: true, writes: true, cost: 300, defaults: { replicas: 1, capacity: 100_000, latencyMs: 5, hitRate: 0.8 } },
  load_balancer: { title: "Load balancer", blurb: "Spreads traffic across healthy targets; skips ones that are down.", reads: true, writes: true, cost: 30, defaults: { replicas: 2, capacity: 50_000, latencyMs: 1 } },
  service: { title: "Service", blurb: "Stateless app servers (pods). Scale by adding replicas.", reads: true, writes: true, cost: 80, defaults: { replicas: 2, capacity: 1_000, latencyMs: 20 } },
  cache: { title: "Cache", blurb: "In-memory cache (Redis). With no arrow out, it's cache-aside: misses go to the database.", reads: true, writes: true, cost: 150, defaults: { replicas: 1, capacity: 100_000, latencyMs: 1, hitRate: 0.8 } },
  database: { title: "Database (primary)", blurb: "Source of truth. Takes all writes; takes reads too unless replicas exist.", reads: true, writes: true, cost: 500, defaults: { replicas: 1, capacity: 5_000, latencyMs: 5 } },
  read_replica: { title: "Read replica", blurb: "Copy of the primary for reads only; slightly behind it.", reads: true, writes: false, cost: 400, defaults: { replicas: 1, capacity: 5_000, latencyMs: 5 } },
  queue: { title: "Queue / Kafka", blurb: "Accepts work now, delivers it later. The caller doesn't wait for consumers.", reads: false, writes: true, cost: 150, defaults: { replicas: 3, capacity: 50_000, latencyMs: 2 } },
  worker: { title: "Workers", blurb: "Consumers that drain a queue. Too few and the backlog grows.", reads: true, writes: true, cost: 80, defaults: { replicas: 2, capacity: 500, latencyMs: 50 } },
  object_storage: { title: "Object storage", blurb: "Blob store (S3) for files and media.", reads: true, writes: true, cost: 60, defaults: { replicas: 1, capacity: 10_000, latencyMs: 30 } },
};

/** A new block of a kind, with that kind's defaults. */
export function makeNode(kind: Kind, id: string, x = 0, y = 0): DesignNode {
  return { id, kind, label: KINDS[kind].title, x, y, ...KINDS[kind].defaults };
}

/** A write costs the primary database this many read-equivalents (index updates, WAL, fsync). */
export const DB_WRITE_COST = 3;
