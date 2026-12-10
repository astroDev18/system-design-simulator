import type { BankCard } from "./schema.js";

// Finds the bank card for what the interviewer just asked. Embeddings when the model is loaded
// (meaning, not wording), with a word-overlap score as a fallback and a tie-breaker.

export interface Match {
  card: BankCard;
  score: number;
  /** The trigger that matched best. */
  via: string;
}

export interface Embedder {
  embedQuery(text: string): Promise<Float32Array>;
  embedDocuments(texts: string[]): Promise<Float32Array[]>;
}

const STOP = new Set("a an the and or of to in on for with is are was be do does did you your we our it its this that how what why when would could should can i me my they them there their about at as by from if into not no so than then too very just like".split(" "));
export const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9/ ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));

/** Share of the trigger's words that appear in the question (0..1). */
export function overlap(question: string, trigger: string): number {
  const q = new Set(words(question));
  const t = words(trigger);
  if (!t.length) return 0;
  return t.filter((w) => q.has(w)).length / t.length;
}

const dot = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

export class CardMatcher {
  private triggers: { card: BankCard; text: string; vec?: Float32Array }[];
  private ready?: Promise<void>;

  constructor(cards: BankCard[], private readonly embedder?: Embedder) {
    this.triggers = cards.flatMap((card) => [card.title, ...card.triggers].map((text) => ({ card, text })));
  }

  /** Embed every trigger once (a few seconds at startup). */
  warm(): Promise<void> {
    if (!this.embedder) return Promise.resolve();
    this.ready ??= this.embedder.embedDocuments(this.triggers.map((t) => t.text)).then((vecs) => {
      vecs.forEach((v, i) => (this.triggers[i]!.vec = v));
    });
    return this.ready;
  }

  /**
   * Best cards for a question, one entry per card. `prefer` boosts cards for the problem being
   * discussed, since "how do you handle ordering?" means different things in chat and in odds.
   */
  async match(question: string, opts: { limit?: number; prefer?: string } = {}): Promise<Match[]> {
    const limit = opts.limit ?? 3;
    let qv: Float32Array | undefined;
    if (this.embedder && this.ready) {
      await this.ready;
      qv = await this.embedder.embedQuery(question);
    }
    const best = new Map<string, Match>();
    for (const t of this.triggers) {
      if (t.card.scope && t.card.scope !== opts.prefer) continue;
      const lex = overlap(question, t.text);
      // bge cosine for related sentences sits around 0.6-0.9; blend in word overlap.
      let score = qv && t.vec ? 0.8 * dot(qv, t.vec) + 0.2 * lex : lex;
      if (opts.prefer && t.card.related.includes(opts.prefer)) score += 0.04;
      const cur = best.get(t.card.id);
      if (!cur || score > cur.score) best.set(t.card.id, { card: t.card, score, via: t.text });
    }
    return [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit);
  }

  /** True when the matcher uses embeddings (scores are on that scale). */
  get semantic() {
    return !!this.embedder;
  }
}

/** Score above which a match is shown as "the answer" rather than "nearest". */
// Measured with npm run eval:bank: right answers score 0.62+ with bge-small, wrong ones mostly below.
export const strongMatch = (m: Match | undefined, semantic: boolean) => !!m && m.score >= (semantic ? 0.62 : 0.6);
