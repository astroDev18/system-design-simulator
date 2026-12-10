import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  ReactFlow,
  useNodesInitialized,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  MarkerType,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type NodeChangeset,
} from "@xyflow/react";
import { makeNode, type Design, type Kind } from "../../../src/sim/model";
import type { SimResult } from "../../../src/sim/simulate";
import { BlockNode, type BlockFlowNode } from "./BlockNode";

const nodeTypes = { block: BlockNode };

type Props = {
  design: Design;
  onChange?: (d: Design) => void;
  result?: SimResult;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** Ids to pulse (tutor: what was just added). */
  highlight?: string[];
  readOnly?: boolean;
  /** Read-only views: zoom to these blocks instead of the whole diagram (the fit button still shows all). */
  focus?: string[];
  /** Diagram only (study articles): no capacity line on blocks, longer arrow labels, no minimap. */
  bare?: boolean;
};

let seq = 0;
export const newId = (kind: Kind) => `${kind}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** The design as an editable diagram. The Design object stays the source of truth. */
export function DesignCanvas({ design, onChange, result, selected, onSelect, highlight = [], readOnly, focus = [], bare }: Props) {
  const flow = useReactFlow();
  const box = useRef<HTMLDivElement>(null);

  // Read-only views (tutor, review) keep the whole diagram in view as blocks appear or the panel resizes.
  const idKey = design.nodes.map((n) => n.id).join(",");
  const focusKey = focus.filter((id) => design.nodes.some((n) => n.id === id)).join(",");
  const measured = useNodesInitialized();
  useEffect(() => {
    if (!readOnly || !box.current) return;
    let t: ReturnType<typeof setTimeout>;
    const fit = () => {
      clearTimeout(t);
      const nodes = focusKey ? focusKey.split(",").map((id) => ({ id })) : undefined;
      t = setTimeout(() => flow.fitView({ padding: "48px", maxZoom: 1.1, nodes }), 60);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box.current);
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [idKey, focusKey, readOnly, flow, measured]);

  const nodes: BlockFlowNode[] = useMemo(
    () =>
      design.nodes.map((n) => ({
        id: n.id,
        type: "block",
        position: { x: n.x ?? 0, y: n.y ?? 0 },
        // Known block size, so fitting the view is right before the browser measures them.
        initialWidth: 176,
        initialHeight: 104,
        selected: selected === n.id,
        data: { node: n, result: result?.nodes[n.id], bottleneck: result?.bottleneck === n.id && (result.nodes[n.id]?.utilization ?? 0) >= 0.8, highlight: highlight.includes(n.id), bare },
      })),
    [design.nodes, result, selected, highlight, bare],
  );

  const edges: Edge[] = useMemo(
    () =>
      design.edges.map((e) => {
        const src = result?.nodes[e.source];
        const flowing = !!src && (src.readsIn + src.writesIn > 0 || design.nodes.find((n) => n.id === e.source)?.kind === "client");
        // The label says what flows (protocol + payload); fall back to the reads/writes split.
        const full = e.label?.trim() || (e.carries && e.carries !== "all" ? e.carries : "");
        // Short on the canvas; the full label shows when the arrow is clicked.
        const max = bare ? 44 : 30;
        const label = full.length > max ? `${full.slice(0, max - 2)}…` : full;
        const push = e.carries === "push";
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          selected: selected === e.id,
          animated: flowing || push,
          label: label || undefined,
          labelBgPadding: [4, 2] as [number, number],
          // Above the blocks, so a label between two close blocks isn't hidden under them.
          zIndex: label ? 1000 : 0,
          labelBgBorderRadius: 4,
          markerEnd: { type: MarkerType.ArrowClosed },
          className: [e.carries && e.carries !== "all" ? `carries-${e.carries}` : "", e.label ? "labelled" : ""].filter(Boolean).join(" ") || undefined,
        };
      }),
    [design.edges, design.nodes, result, selected, bare],
  );

  // The library reports drags, selection and deletes as a changeset; fold them into the Design.
  const onNodesChange = useCallback(
    (changeset: NodeChangeset<BlockFlowNode>) => {
      const changes = changeset.toArray();
      const sel = changes.find((c) => c.type === "select" && c.selected);
      if (sel && "id" in sel) onSelect?.(sel.id);
      if (!onChange) return;
      const removed = new Set(changes.flatMap((c) => (c.type === "remove" ? [c.id] : [])));
      const moved = new Map(changes.flatMap((c) => (c.type === "position" && c.position ? [[c.id, c.position] as const] : [])));
      if (!removed.size && !moved.size) return;
      onChange({
        nodes: design.nodes.filter((n) => !removed.has(n.id)).map((n) => (moved.has(n.id) ? { ...n, x: moved.get(n.id)!.x, y: moved.get(n.id)!.y } : n)),
        edges: design.edges.filter((e) => !removed.has(e.source) && !removed.has(e.target)),
      });
    },
    [design, onChange, onSelect],
  );

  const onEdgesChange = useCallback(
    (changeset: EdgeChangeset<Edge>) => {
      const changes = changeset.toArray();
      const sel = changes.find((c) => c.type === "select" && c.selected);
      if (sel && "id" in sel) onSelect?.(sel.id);
      if (!onChange) return;
      const removed = new Set(changes.flatMap((c) => (c.type === "remove" ? [c.id] : [])));
      if (removed.size) onChange({ ...design, edges: design.edges.filter((e) => !removed.has(e.id)) });
    },
    [design, onChange, onSelect],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (!onChange || !c.source || !c.target || c.source === c.target) return;
      if (design.edges.some((e) => e.source === c.source && e.target === c.target)) return;
      onChange({ ...design, edges: [...design.edges, { id: `${c.source}->${c.target}`, source: c.source, target: c.target }] });
    },
    [design, onChange],
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      const kind = e.dataTransfer.getData("application/x-kind") as Kind;
      if (!kind || !onChange) return;
      e.preventDefault();
      const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const n = makeNode(kind, newId(kind), p.x - 80, p.y - 30);
      onChange({ ...design, nodes: [...design.nodes, n] });
      onSelect?.(n.id);
    },
    [design, flow, onChange, onSelect],
  );

  return (
    <div className="canvas" ref={box} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }} onDrop={onDrop}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onPaneClick={() => onSelect?.(null)}
        // Clicks select even on read-only views (the tutor shows how to defend what you click).
        onNodeClick={(_, n) => onSelect?.(n.id)}
        onEdgeClick={(_, e) => onSelect?.(e.id)}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        elementsSelectable={!readOnly}
        deleteKeyCode={readOnly ? null : ["Backspace", "Delete"]}
        fitView
        fitViewOptions={{ padding: "48px", maxZoom: 1.1 }}
        minZoom={0.2}
        proOptions={{ hideAttribution: true }}
      >
        {/* Grid paper: fine lines every 20 px, heavier every 100 px. */}
        <Background id="minor" variant={BackgroundVariant.Lines} gap={20} lineWidth={1} color="var(--grid)" />
        <Background id="major" variant={BackgroundVariant.Lines} gap={100} lineWidth={1} color="var(--grid-major)" />
        <Controls showInteractive={false} />
        {!bare && <MiniMap pannable zoomable nodeStrokeWidth={2} style={{ width: 140, height: 90 }} nodeColor="var(--border-strong)" maskColor="rgba(3,10,20,0.55)" />}
      </ReactFlow>
    </div>
  );
}
