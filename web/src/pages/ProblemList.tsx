import { PROBLEMS } from "../problems";

/** The problem library, easiest first. */
export function ProblemList({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  return (
    <aside className="problem-list" aria-label="Problems">
      <h2>Problems</h2>
      {PROBLEMS.map((p) => (
        <button key={p.id} className={p.id === selected ? "on" : ""} onClick={() => onSelect(p.id)}>
          <span className="pl-title">{p.title}</span>
          <span className="pl-meta">
            <span className={`diff d-${p.difficulty}`}>{p.difficulty}</span>
            {p.tags.slice(0, 2).join(" · ")}
          </span>
        </button>
      ))}
    </aside>
  );
}
