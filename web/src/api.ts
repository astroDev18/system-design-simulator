import type { Design } from "../../src/sim/model";
import type { Check, Grade } from "../../src/grade/coach";
import type { TranscriptLine } from "../../src/grade/describe";
import type { Phase } from "../../src/problems/schema";

export type { Check, Grade, TranscriptLine };

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: `server returned ${res.status}` }));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `server returned ${res.status}`);
  return data as T;
}

export const api = {
  status: () => fetch("/api/status").then((r) => r.json() as Promise<{ claude: boolean }>),
  grade: (problemId: string, transcript: TranscriptLine[], design: Design) => post<Grade>("/api/grade", { problemId, transcript, design }),
  interviewer: (problemId: string, transcript: TranscriptLine[], design: Design, phase: Phase, minutes: number) =>
    post<{ say: string }>("/api/interviewer", { problemId, transcript, design, phase, minutes }).then((r) => r.say),
  match: (question: string, problemId?: string) => post<{ matches: { id: string; score: number; via: string }[]; strong: boolean }>("/api/match", { question, problemId }),
  check: (cardId: string, answer: string) => post<Check>("/api/check", { cardId, answer }),
};
