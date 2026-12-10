import { useEffect, useState } from "react";
import type { Design } from "../../../src/sim/model";
import { TEMPLATES } from "../../../src/sim/templates";
import { DesignEditor } from "../canvas/DesignEditor";

const KEY = "sds.sandbox.v1";
/** Put a design on the sandbox canvas (used by the tutor and practice before switching tabs). */
export const sendToSandbox = (d: Design) => localStorage.setItem(KEY, JSON.stringify(d));
const load = (): Design => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Design;
  } catch {
    /* fall through to the starter */
  }
  return TEMPLATES[1]!.design();
};

const FACTORS = [0.5, 1, 2, 3, 5, 10, 20, 50, 100];

export function SandboxPage() {
  const [design, setDesign] = useState<Design>(load);
  const [factor, setFactor] = useState(1);
  // The editor remounts per template so a stale selection never points at a missing block.
  const [version, setVersion] = useState(0);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(design)), [design]);

  return (
    <div className="workspace">
      <div className="toolbar">
        <label>
          Start from{" "}
          <select value="" onChange={(e) => { const t = TEMPLATES.find((x) => x.id === e.target.value); if (t) { setDesign(t.design()); setFactor(1); setVersion((v) => v + 1); } }}>
            <option value="" disabled>Pick a template…</option>
            {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
        <label className="load">
          Traffic ×{factor}
          <input type="range" min={0} max={FACTORS.length - 1} step={1} value={FACTORS.indexOf(factor)} onChange={(e) => setFactor(FACTORS[Number(e.target.value)]!)} aria-label="Traffic multiplier" />
        </label>
        <button className="ghost" onClick={() => setFactor(1)} disabled={factor === 1}>Reset traffic</button>
        <span className="spacer" />
        <button className="ghost" onClick={() => navigator.clipboard?.writeText(JSON.stringify(design, null, 2))}>Copy as JSON</button>
      </div>
      <DesignEditor key={version} design={design} onChange={setDesign} factor={factor} />
    </div>
  );
}
