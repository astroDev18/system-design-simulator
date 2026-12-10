import { KINDS, type Carries, type DesignEdge, type DesignNode } from "../../../src/sim/model";
import type { NodeResult } from "../../../src/sim/simulate";
import { fmtMs, fmtRate } from "../format";

type Props = {
  node?: DesignNode;
  edge?: DesignEdge;
  result?: NodeResult;
  onNode: (patch: Partial<DesignNode>) => void;
  onEdge: (patch: Partial<DesignEdge>) => void;
  onDelete: () => void;
};

/** Typical products per block, as a prompt to name one. */
const PRODUCT_HINT: Record<string, string> = {
  cdn: "CloudFront, Cloudflare, Fastly",
  load_balancer: "AWS NLB (L4), Envoy / ALB (L7)",
  service: "Go service, Spring Boot…",
  cache: "Redis, Memcached",
  database: "Postgres, DynamoDB, Cassandra",
  read_replica: "Postgres streaming replicas",
  queue: "Kafka, SQS, Redis Pub/Sub, NATS",
  worker: "Consumer group, Lambda…",
  object_storage: "S3, GCS",
};

/** Settings for the selected block or arrow. */
export function Inspector({ node, edge, result, onNode, onEdge, onDelete }: Props) {
  if (edge) {
    return (
      <section className="inspector" aria-label="Arrow settings">
        <h2>Arrow</h2>
        <label className="field">
          <span>What goes over it</span>
          <input value={edge.label ?? ""} placeholder="e.g. gRPC PlaceBet, WSS: odds deltas" onChange={(e) => onEdge({ label: e.target.value })} />
          <small>Protocol and payload. Interviewers ask about arrows more than boxes.</small>
        </label>
        <label className="field">
          <span>Carries</span>
          <select value={edge.carries ?? "all"} onChange={(e) => onEdge({ carries: e.target.value as Carries })}>
            <option value="all">All requests</option>
            <option value="reads">Reads only</option>
            <option value="writes">Writes only</option>
            <option value="push">Push (server delivers to it)</option>
          </select>
          {edge.carries === "push" && <small>A delivery, not a request: adds load to the target and can point back up the diagram.</small>}
        </label>
        <button className="danger" onClick={onDelete}>Delete arrow</button>
      </section>
    );
  }
  if (!node) return <section className="inspector empty"><p>Select a block to change its settings, or a failure to inject.</p></section>;

  const info = KINDS[node.kind];
  const num = (key: keyof DesignNode, label: string, opts: { min?: number; max?: number; step?: number; pct?: boolean; help?: string } = {}) => {
    const raw = node[key] as number | undefined;
    const value = opts.pct ? Math.round((raw ?? 0) * 100) : raw ?? 0;
    return (
      <label className="field">
        <span>{label}</span>
        <input
          type="number"
          min={opts.min ?? 0}
          max={opts.max}
          step={opts.step ?? 1}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (!Number.isNaN(v)) onNode({ [key]: opts.pct ? Math.min(1, Math.max(0, v / 100)) : v } as Partial<DesignNode>);
          }}
        />
        {opts.help && <small>{opts.help}</small>}
      </label>
    );
  };

  return (
    <section className="inspector" aria-label="Block settings">
      <h2>{info.title}</h2>
      <p className="blurb">{info.blurb}</p>
      <label className="field">
        <span>Name</span>
        <input value={node.label} onChange={(e) => onNode({ label: e.target.value })} />
      </label>
      {node.kind !== "client" && (
        <>
          <label className="field">
            <span>Product</span>
            <input value={node.tech ?? ""} placeholder={PRODUCT_HINT[node.kind]} onChange={(e) => onNode({ tech: e.target.value })} />
          </label>
          <label className="field">
            <span>What it does here</span>
            <input value={node.note ?? ""} placeholder="One line you'd say out loud" onChange={(e) => onNode({ note: e.target.value })} />
          </label>
        </>
      )}
      {node.kind === "client" ? (
        <>
          {num("rps", "Requests per second", { step: 100 })}
          {num("readRatio", "Reads (%)", { max: 100, pct: true })}
        </>
      ) : (
        <>
          {num("replicas", "Replicas", { min: 0, help: "Copies running behind this block." })}
          {num("capacity", "Capacity per replica (req/s)", { step: 100 })}
          {num("latencyMs", "Latency when idle (ms)", { step: 1 })}
          {node.hitRate !== undefined && num("hitRate", "Hit rate (%)", { max: 100, pct: true })}
          <label className="toggle">
            <input type="checkbox" checked={!!node.down} onChange={(e) => onNode({ down: e.target.checked })} />
            Take it down (failure test)
          </label>
        </>
      )}
      {result && result.load > 0 && !node.down && node.kind !== "client" && (
        <dl className="readout">
          <div><dt>In</dt><dd>{fmtRate(result.readsIn)} reads · {fmtRate(result.writesIn)} writes</dd></div>
          <div><dt>Capacity</dt><dd>{fmtRate(result.capacity)} ({Number.isFinite(result.utilization) ? Math.round(result.utilization * 100) : "∞"}% used)</dd></div>
          <div><dt>Time here</dt><dd>{fmtMs(result.latencyMs)}</dd></div>
        </dl>
      )}
      <button className="danger" onClick={onDelete}>Delete block</button>
    </section>
  );
}
