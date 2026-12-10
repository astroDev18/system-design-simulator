import { useLayoutEffect, useRef, useState } from "react";
import type { Kind } from "../../../src/sim/model";

// Whiteboard shapes, so a block's kind reads at a glance: databases are cylinders, queues are pipes,
// load balancers are hexagons, and so on. Paths are drawn at the block's real pixel size so curves don't stretch.

/** Extra room each shape needs around its text (top, right, bottom, left), in px. */
export const SHAPE_PAD: Record<Kind, [number, number, number, number]> = {
  client: [8, 18, 8, 18],
  cdn: [14, 12, 8, 12],
  load_balancer: [8, 20, 8, 20],
  service: [8, 11, 9, 11],
  cache: [9, 13, 9, 13],
  database: [20, 11, 12, 11],
  read_replica: [20, 11, 12, 11],
  queue: [8, 40, 8, 18],
  worker: [13, 16, 9, 11],
  object_storage: [21, 18, 12, 18],
};

/** The outline (and any inner detail lines) for a kind at w×h. The first path is the filled body. */
export function shapePaths(kind: Kind, w: number, h: number): string[] {
  const ry = Math.min(9, h / 6); // ellipse depth for cylinders and buckets
  switch (kind) {
    case "client": {
      const r = Math.min(h / 2, 22);
      return [roundRect(0, 0, w, h, r)];
    }
    case "cdn": {
      // A cloud: scalloped top edge, flat rounded bottom.
      const n = Math.max(3, Math.round(w / 34));
      const seg = w / n;
      let d = `M0,${h - 8} V10`;
      for (let i = 0; i < n; i++) d += ` Q${seg * i + seg / 2},-4 ${seg * (i + 1)},10`;
      return [`${d} V${h - 8} Q${w},${h} ${w - 8},${h} H8 Q0,${h} 0,${h - 8} Z`];
    }
    case "load_balancer": {
      const p = Math.min(16, h / 2);
      return [`M${p},0 H${w - p} L${w},${h / 2} L${w - p},${h} H${p} L0,${h / 2} Z`];
    }
    case "cache": {
      // Cut corners: fast, in-memory, not the store of record.
      const c = 10;
      return [`M${c},0 H${w - c} L${w},${c} V${h - c} L${w - c},${h} H${c} L0,${h - c} V${c} Z`];
    }
    case "database":
    case "read_replica":
      return [
        `M0,${ry} A${w / 2},${ry} 0 0 1 ${w},${ry} V${h - ry} A${w / 2},${ry} 0 0 1 0,${h - ry} Z`,
        `M0,${ry} A${w / 2},${ry} 0 0 0 ${w},${ry}`,
      ];
    case "queue": {
      // A pipe lying on its side, with message slots near the open end.
      const rx = 9;
      const slots = [0, 1, 2].map((i) => `M${w - rx - 10 - i * 7},3 V${h - 3}`).join(" ");
      return [
        `M${rx},0 H${w - rx} A${rx},${h / 2} 0 0 1 ${w - rx},${h} H${rx} A${rx},${h / 2} 0 0 1 ${rx},0 Z`,
        `M${w - rx},0 A${rx},${h / 2} 0 0 0 ${w - rx},${h}`,
        slots,
      ];
    }
    case "worker": {
      // A stack of cards: many copies pulling jobs.
      const o = 5;
      return [roundRect(0, o, w - o, h - o, 7), `M${o + 7},${o} V${o / 2} Q${o},0 ${o + 7},0 H${w - 7} Q${w},0 ${w},7 V${h - o - 7} Q${w},${h - o} ${w - o},${h - o}`];
    }
    case "object_storage": {
      // A bucket: tapered sides under an open top.
      const t = 10;
      return [
        `M0,${ry} A${w / 2},${ry} 0 0 1 ${w},${ry} L${w - t},${h - ry} A${w / 2 - t},${ry} 0 0 1 ${t},${h - ry} Z`,
        `M0,${ry} A${w / 2},${ry} 0 0 0 ${w},${ry}`,
      ];
    }
    case "service":
    default:
      return [roundRect(0, 0, w, h, 8)];
  }
}

function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x + r},${y} H${x + w - r} A${r},${r} 0 0 1 ${x + w},${y + r} V${y + h - r} A${r},${r} 0 0 1 ${x + w - r},${y + h} H${x + r} A${r},${r} 0 0 1 ${x},${y + h - r} V${y + r} A${r},${r} 0 0 1 ${x + r},${y} Z`;
}

/** Draws the kind's shape behind its parent, sized to it. The parent must be position: relative. */
export function BlockShape({ kind }: { kind: Kind }) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 176, h: 64 });
  useLayoutEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    const measure = () => setSize({ w: parent.offsetWidth, h: parent.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);
  // Inset by half the stroke so the outline isn't clipped at the edges.
  const s = 1;
  const [body, ...detail] = shapePaths(kind, size.w - 2 * s, size.h - 2 * s);
  return (
    <svg ref={ref} className="block-shape" width={size.w} height={size.h} aria-hidden>
      <g transform={`translate(${s},${s})`}>
        <path className="shape-body" d={body} />
        {detail.map((d, i) => <path key={i} className="shape-line" d={d} />)}
      </g>
    </svg>
  );
}

/** A small version of the shape, for the palette and lists. */
export function ShapeIcon({ kind }: { kind: Kind }) {
  const w = 22, h = 14;
  // Tiny sizes need shallower curves, so draw big and scale down.
  const [body, ...detail] = shapePaths(kind, w * 4, h * 4);
  return (
    <svg className="shape-icon" width={w} height={h} viewBox={`-4 -4 ${w * 4 + 8} ${h * 4 + 8}`} aria-hidden>
      <path className="shape-body" d={body} />
      {detail.map((d, i) => <path key={i} className="shape-line" d={d} />)}
    </svg>
  );
}
