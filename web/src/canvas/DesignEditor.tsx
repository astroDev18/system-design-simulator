import { useMemo, useState, type ReactNode } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import { makeNode, type Design, type DesignEdge, type DesignNode, type Kind } from "../../../src/sim/model";
import { simulate, type SimResult } from "../../../src/sim/simulate";
import { DesignCanvas, newId } from "./DesignCanvas";
import { Palette } from "./Palette";
import { Inspector } from "./Inspector";
import { Results } from "./Results";

/** Scale every client's traffic: what happens at 10x on game day? */
export const withLoad = (d: Design, factor: number): Design => (factor === 1 ? d : { ...d, nodes: d.nodes.map((n) => (n.kind === "client" ? { ...n, rps: (n.rps ?? 0) * factor } : n)) });

type Props = {
  design: Design;
  onChange: (d: Design | ((d: Design) => Design)) => void;
  factor?: number;
  /** Shown above the simulator results in the right-hand panel. */
  sideTop?: ReactNode;
  /** Hide the simulator results (e.g. to keep a practice round honest). */
  hideResults?: boolean;
};

/** Palette + canvas + results + settings: the drawing surface every mode shares. */
export function DesignEditor(props: Props) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}

function Editor({ design, onChange, factor = 1, sideTop, hideResults }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const result: SimResult = useMemo(() => simulate(withLoad(design, factor)), [design, factor]);
  const node = design.nodes.find((n) => n.id === selected);
  const edge = design.edges.find((e) => e.id === selected);

  const patchNode = (patch: Partial<DesignNode>) => onChange((d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === selected ? { ...n, ...patch } : n)) }));
  const patchEdge = (patch: Partial<DesignEdge>) => onChange((d) => ({ ...d, edges: d.edges.map((e) => (e.id === selected ? { ...e, ...patch } : e)) }));
  const remove = () => {
    onChange((d) => ({ nodes: d.nodes.filter((n) => n.id !== selected), edges: d.edges.filter((e) => e.id !== selected && e.source !== selected && e.target !== selected) }));
    setSelected(null);
  };
  // New blocks go to the right of the rightmost one, measured from the latest state so quick clicks don't stack.
  const add = (kind: Kind) => {
    const id = newId(kind);
    onChange((d) => {
      const right = d.nodes.reduce((m, n) => Math.max(m, n.x ?? 0), -260);
      return { ...d, nodes: [...d.nodes, makeNode(kind, id, right + 260, 120)] };
    });
    setSelected(id);
  };

  return (
    <div className="panes">
      <Palette onAdd={add} />
      <DesignCanvas design={design} onChange={onChange} result={hideResults ? undefined : result} selected={selected} onSelect={setSelected} />
      <div className="side">
        {sideTop}
        {!hideResults && <Results result={result} design={withLoad(design, factor)} onFocus={setSelected} />}
        <Inspector node={node} edge={edge} result={node && !hideResults ? result.nodes[node.id] : undefined} onNode={patchNode} onEdge={patchEdge} onDelete={remove} />
      </div>
    </div>
  );
}
