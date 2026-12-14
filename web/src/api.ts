import type { Design } from "../../src/sim/model";
import type { Check, Grade } from "../../src/grade/coach";
import type { TranscriptLine } from "../../src/grade/describe";
import type { Phase } from "../../src/problems/schema";
import { CardMatcher, strongMatch } from "../../src/bank/match";
import { BANK } from "./bank";

export type { Check, Grade, TranscriptLine };

/** The static copy on GitHub Pages has no server: Claude and voice are off, search runs in the browser. */
export const HOSTED = import.meta.env.VITE_HOSTED === "1";
export const REPO = "https://github.com/astroDev18/system-design-simulator";
export const HOSTED_MSG = "AI grading runs when you use the app on your own machine with a Claude key.";

let wordMatcher: CardMatcher | undefined;
async function matchLocally(question: string, problemId?: string) {
  wordMatcher ??= new CardMatcher(BANK);
  const matches = await wordMatcher.match(question, { limit: 4, prefer: problemId });
  return { matches: matches.map((x) => ({ id: x.card.id, score: x.score, via: x.via })), strong: strongMatch(matches[0], false) };
}

async function post<T>(path: string, body: unknown): Promise<T> {
  if (HOSTED) throw new Error(HOSTED_MSG);
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: `server returned ${res.status}` }));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `server returned ${res.status}`);
  return data as T;
}

export const api = {
  status: () => HOSTED ? Promise.resolve({ claude: false }) : fetch("/api/status").then((r) => r.json() as Promise<{ claude: boolean }>),
  grade: (problemId: string, transcript: TranscriptLine[], design: Design) => post<Grade>("/api/grade", { problemId, transcript, design }),
  interviewer: (problemId: string, transcript: TranscriptLine[], design: Design, phase: Phase, minutes: number) =>
    post<{ say: string }>("/api/interviewer", { problemId, transcript, design, phase, minutes }).then((r) => r.say),
  match: (question: string, problemId?: string) => HOSTED ? matchLocally(question, problemId) : post<{ matches: { id: string; score: number; via: string }[]; strong: boolean }>("/api/match", { question, problemId }),
  check: (cardId: string, answer: string) => post<Check>("/api/check", { cardId, answer }),
  quiz: (questionId: string, answer: string) => post<Check>("/api/quiz", { questionId, answer }),
};
