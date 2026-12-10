import { useMemo, useState } from "react";
import { BANK, cardById } from "../bank";
import { api } from "../api";
import { BankCardView, handWritten } from "../canvas/BankCardView";

const GROUPS = [
  { kind: "pattern", title: "Patterns" },
  { kind: "tech", title: "Key technologies" },
  { kind: "concept", title: "Core concepts" },
] as const;

/** The answer bank: browse it, or type a question the way an interviewer would and get the card. */
export function AnswersPage() {
  const [id, setId] = useState(() => localStorage.getItem("sds.answers.card") ?? handWritten[0]!.id);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; score: number }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const card = cardById(id) ?? handWritten[0]!;
  const pick = (next: string) => { setId(next); localStorage.setItem("sds.answers.card", next); };

  const ask = async () => {
    if (!q.trim()) return;
    setBusy(true); setError(null);
    try {
      const r = await api.match(q);
      setResults(r.matches);
      if (r.matches[0]) pick(r.matches[0].id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const counts = useMemo(() => ({ problem: BANK.filter((c) => c.kind === "problem").length }), []);
  return (
    <div className="answers">
      <aside className="answers-list">
        <form onSubmit={(e) => { e.preventDefault(); void ask(); }} className="answers-search">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask it like an interviewer would…" aria-label="Question" />
          <button className="primary" type="submit" disabled={busy || !q.trim()}>{busy ? "…" : "Find"}</button>
        </form>
        {error && <p className="notice">{error}</p>}
        {results && (
          <div className="answers-group">
            <h3>Best matches</h3>
            {results.map((r) => (
              <button key={r.id} className={r.id === id ? "on" : ""} onClick={() => pick(r.id)}>
                {cardById(r.id)?.title}<span className="score">{r.score.toFixed(2)}</span>
              </button>
            ))}
          </div>
        )}
        {GROUPS.map((g) => (
          <div key={g.kind} className="answers-group">
            <h3>{g.title}</h3>
            {handWritten.filter((c) => c.kind === g.kind).map((c) => (
              <button key={c.id} className={c.id === id ? "on" : ""} onClick={() => pick(c.id)}>{c.title}</button>
            ))}
          </div>
        ))}
        <p className="muted small-text">Plus {counts.problem} answers from the problems' deep dives and diagram follow-ups, found by search and in Live.</p>
      </aside>
      <div className="answers-main">
        <BankCardView card={card} keys onOpen={pick} />
      </div>
    </div>
  );
}
