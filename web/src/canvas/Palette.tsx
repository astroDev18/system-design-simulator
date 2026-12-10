import { KINDS, type Kind } from "../../../src/sim/model";
import { ShapeIcon } from "./BlockShape";

const ORDER: Kind[] = ["client", "cdn", "load_balancer", "service", "cache", "database", "read_replica", "queue", "worker", "object_storage"];

/** Building blocks: drag onto the canvas, or click to add. */
export function Palette({ onAdd }: { onAdd: (kind: Kind) => void }) {
  return (
    <aside className="palette" aria-label="Building blocks">
      <h2>Blocks</h2>
      {ORDER.map((k) => (
        <button
          key={k}
          className={`chip k-${k}`}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData("application/x-kind", k);
            e.dataTransfer.effectAllowed = "copy";
          }}
          onClick={() => onAdd(k)}
          title={KINDS[k].blurb}
        >
          <ShapeIcon kind={k} />
          {KINDS[k].title}
        </button>
      ))}
      <p className="hint">Drag from a block's right edge to another block to connect them.</p>
    </aside>
  );
}
