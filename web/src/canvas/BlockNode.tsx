import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { KINDS, type DesignNode } from "../../../src/sim/model";
import type { NodeResult } from "../../../src/sim/simulate";
import { fmtRate, fmtMs } from "../format";
import { BlockShape, SHAPE_PAD } from "./BlockShape";

export type BlockData = { node: DesignNode; result?: NodeResult; bottleneck: boolean; highlight?: boolean; bare?: boolean };
export type BlockFlowNode = Node<BlockData, "block">;

/** One building block on the canvas, with its live load from the simulator. */
export function BlockNode({ data, selected }: NodeProps<BlockFlowNode>) {
  const { node, result, bottleneck, highlight, bare } = data;
  const status = node.down ? "down" : result?.status ?? "idle";
  const util = result && Number.isFinite(result.utilization) ? Math.min(1, result.utilization) : 0;
  const isClient = node.kind === "client";
  return (
    <div className={`block k-${node.kind} s-${status}${selected ? " selected" : ""}${bottleneck ? " bottleneck" : ""}${highlight ? " highlight" : ""}`} style={{ padding: SHAPE_PAD[node.kind].map((n) => `${n}px`).join(" ") }}>
      <BlockShape kind={node.kind} />
      {!isClient && <Handle type="target" position={Position.Left} />}
      <div className="block-head">
        <span className="block-kind">{KINDS[node.kind].title}</span>
        {bottleneck && <span className="block-flag">Bottleneck</span>}
        {node.down && <span className="block-flag down">Down</span>}
      </div>
      <div className="block-label">{node.label}</div>
      {node.tech && <div className="block-tech" title={node.note ?? node.tech}>{node.tech}</div>}
      {!bare && <div className="block-spec">
        {isClient
          ? `${fmtRate(node.rps ?? 0)} · ${Math.round((node.readRatio ?? 0) * 100)}% reads`
          : `${node.replicas} × ${fmtRate(node.capacity)}${node.hitRate !== undefined ? ` · ${Math.round(node.hitRate * 100)}% hits` : ""}`}
      </div>}
      {!isClient && result && result.load > 0 && !node.down && (
        <div className="block-load">
          <div className="bar" aria-label={`${Math.round(result.utilization * 100)}% of capacity`}>
            <span style={{ width: `${util * 100}%` }} />
          </div>
          <div className="block-stats">
            <span>{fmtRate(result.load)} in</span>
            <span>{Number.isFinite(result.utilization) ? `${Math.round(result.utilization * 100)}%` : "∞"}</span>
            <span>{fmtMs(result.latencyMs)}</span>
          </div>
          {result.errors > 0 && <div className="block-err">{fmtRate(result.errors)} failing</div>}
          {result.backlogGrowth > 0 && <div className="block-err">backlog +{fmtRate(result.backlogGrowth)}</div>}
          {result.pushIn > 0 && result.errors === 0 && result.utilization > 1 && <div className="block-err">pushes dropping</div>}
        </div>
      )}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
