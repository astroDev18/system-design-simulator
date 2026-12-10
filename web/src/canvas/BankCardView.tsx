import { useEffect, useState } from "react";
import type { BankCard } from "../../../src/bank/schema";
import { BANK, cardById } from "../bank";

const KIND_LABEL = { pattern: "Pattern", tech: "Technology", concept: "Concept", problem: "Problem" } as const;
/** The one-liner without its "In one line:" prefix, which is a writing aid, not something to say. */
export const leadLine = (c: BankCard) => c.answer[0]!.replace(/^In one line:\s*/, "");

/**
 * One answer card, laid out with the line to say first in large type,
 * detail lines under it, numbered follow-ups (press 1-9 to open one) and things never to say.
 */
export function BankCardView({ card, keys = false, onOpen }: { card: BankCard; keys?: boolean; onOpen?: (id: string) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => setOpen(null), [card.id]);
  useEffect(() => {
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      const n = Number(e.key);
      if (n >= 1 && n <= card.followups.length) setOpen((o) => (o === n - 1 ? null : n - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keys, card]);

  const related = card.related.map((id) => cardById(id)).filter((c): c is BankCard => !!c && c.kind !== "problem");
  return (
    <article className="bank-card">
      <header>
        <span className={`kind-chip k-${card.kind}`}>{KIND_LABEL[card.kind]}</span>
        <h3>{card.title}</h3>
      </header>
      <p className="bank-lead">{leadLine(card)}</p>
      {card.answer.length > 1 && <ol className="bank-lines">{card.answer.slice(1).map((l) => <li key={l}>{l}</li>)}</ol>}
      {card.numbers.length > 0 && <div className="hint-nums">{card.numbers.map((n) => <span key={n}>{n}</span>)}</div>}
      {card.never_say.length > 0 && <p className="bank-never"><strong>Never say:</strong> {card.never_say.join(" · ")}</p>}
      {card.followups.length > 0 && (
        <div className="bank-followups">
          <h4>Likely follow-ups{keys ? " (press the number)" : ""}</h4>
          {card.followups.map((f, i) => (
            <div key={f.q} className={`fu${open === i ? " open" : ""}`}>
              <button className="fu-q" onClick={() => setOpen(open === i ? null : i)}>
                <span className="fu-n">{i + 1}</span>{f.q}
              </button>
              {open === i && <p className="fu-a">{f.a}</p>}
            </div>
          ))}
        </div>
      )}
      {onOpen && related.length > 0 && (
        <p className="bank-related">
          See also: {related.map((r) => <button key={r.id} className="chip" onClick={() => onOpen(r.id)}>{r.title}</button>)}
        </p>
      )}
    </article>
  );
}

export const handWritten = BANK.filter((c) => c.kind !== "problem");
