import { makeNode, type Carries, type Design, type DesignNode, type Kind } from "./model.js";

/** One block in compact form: [id, kind, x, y, settings]. */
export type Spec = [id: string, kind: Kind, x: number, y: number, over?: Partial<DesignNode>];

/** Build a design from a compact list of blocks and arrows. */
/** One arrow in compact form: [from, to, carries?, label?]. */
export type ArrowSpec = [source: string, target: string, carries?: Exclude<Carries, "all">, label?: string];

/** Build a design from a compact list of blocks and arrows. */
export function build(blocks: Spec[], arrows: ArrowSpec[]): Design {
  return {
    nodes: blocks.map(([id, kind, x, y, over]) => ({ ...makeNode(kind, id, x, y), ...over })),
    edges: arrows.map(([s, t, carries, label]) => ({ id: `${s}->${t}`, source: s, target: t, ...(carries ? { carries } : {}), ...(label ? { label } : {}) })),
  };
}

export const TEMPLATES: { id: string; title: string; design: () => Design }[] = [
  { id: "blank", title: "Blank canvas", design: () => ({ nodes: [], edges: [] }) },
  {
    id: "web-app",
    title: "Starter: read-heavy web app",
    design: () =>
      build(
        [
          ["users", "client", 0, 120, { label: "Users", rps: 5000, readRatio: 0.9 }],
          ["lb", "load_balancer", 240, 120, { label: "Load balancer" }],
          ["api", "service", 480, 120, { label: "API", replicas: 8 }],
          ["cache", "cache", 740, 0, { label: "Redis", replicas: 2 }],
          ["db", "database", 740, 220, { label: "Postgres primary" }],
        ],
        [["users", "lb"], ["lb", "api"], ["api", "cache"], ["api", "db"]],
      ),
  },
  {
    id: "async-writes",
    title: "Starter: async processing with a queue",
    design: () =>
      build(
        [
          ["users", "client", 0, 120, { label: "Users", rps: 3000, readRatio: 0.2 }],
          ["lb", "load_balancer", 240, 120, { label: "Load balancer" }],
          ["api", "service", 480, 120, { label: "API", replicas: 4 }],
          ["db", "database", 740, 0, { label: "Postgres" }],
          ["kafka", "queue", 740, 220, { label: "Kafka" }],
          ["workers", "worker", 1000, 220, { label: "Workers", replicas: 4 }],
        ],
        [["users", "lb"], ["lb", "api"], ["api", "db"], ["api", "kafka", "writes"], ["kafka", "workers"]],
      ),
  },
];
