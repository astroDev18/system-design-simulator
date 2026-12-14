import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { loadProblems } from "../problems/library.js";
import { PHASES, type Phase } from "../problems/schema.js";
import type { Design } from "../sim/model.js";
import { claudeAvailable, claudeClient, loadEnv } from "../llm/claude.js";
import { checkAnswer, gradeAttempt, interviewerTurn } from "../grade/coach.js";
import type { TranscriptLine } from "../grade/describe.js";
import { MoonshineStt } from "../live/stt.js";
import { loadBank } from "../bank/library.js";
import { CardMatcher, strongMatch } from "../bank/match.js";
import { BgeEmbedder } from "../bank/embed.js";
import { Segmenter } from "../live/vad.js";

// Course questions for /api/quiz, from /course/course.json.
interface CourseQ { q: string; a: string; points: string[] }

// Local server: Claude calls (key stays here) and speech-to-text for the browser.
// Binds to 127.0.0.1 only.

loadEnv();
const PORT = Number(process.env.PORT ?? 5274);
const root = new URL("../../", import.meta.url).pathname;
const problemsDir = join(root, "problems");
const problems = loadProblems(Object.fromEntries(readdirSync(problemsDir).filter((f) => f.endsWith(".yaml")).map((f) => [f, readFileSync(join(problemsDir, f), "utf8")])));
const generate = claudeClient();
// Answer bank, matched locally: embeddings once the model is loaded.
const bankDir = join(root, "bank");
const bank = loadBank(Object.fromEntries(readdirSync(bankDir).filter((f) => f.endsWith(".yaml")).map((f) => [f, readFileSync(join(bankDir, f), "utf8")])), problems);
const matcher = new CardMatcher(bank, new BgeEmbedder());
const bankReady = matcher.warm().then(() => true, (e) => { console.error(`answer bank: embeddings unavailable (${(e as Error).message}); matching by words`); return false; });
const wordMatcher = new CardMatcher(bank);
const stt = new MoonshineStt();
const courseQuestions = (() => {
  const out = new Map<string, CourseQ>();
  const file = join(root, "course", "course.json");
  if (!existsSync(file)) return out;
  const c = JSON.parse(readFileSync(file, "utf8")) as { modules: { id: string; quiz: [string, string][]; ex: { q: string; a: string[] } }[] };
  for (const m of c.modules) {
    m.quiz.forEach(([q, a], i) => out.set(`q_${m.id}_${i}`, { q, a, points: [] }));
    out.set(`x_${m.id}`, { q: m.ex.q, a: m.ex.a.join(" "), points: m.ex.a });
  }
  return out;
})();
const staticDir = join(root, "web", "dist");

const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png" };

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const readJson = async (req: IncomingMessage): Promise<Record<string, unknown>> => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
};

// Light shape checks on what the browser sends; the prompt builders do the rest.
const asTranscript = (x: unknown): TranscriptLine[] =>
  Array.isArray(x) ? x.filter((l) => l && typeof l.text === "string").map((l) => ({ t: Number(l.t) || 0, who: l.who === "them" ? "them" : "me", text: String(l.text) })) : [];
const asDesign = (x: unknown): Design => {
  const d = x as Design | undefined;
  return d && Array.isArray(d.nodes) && Array.isArray(d.edges) ? d : { nodes: [], edges: [] };
};
const asPhase = (x: unknown): Phase => (PHASES.includes(x as Phase) ? (x as Phase) : "requirements");

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;

    if (path === "/api/status") return send(res, 200, { claude: claudeAvailable() });

    if (req.method === "POST" && path.startsWith("/api/")) {
      const body = await readJson(req);
      const problem = problems.find((p) => p.id === body.problemId);
      const transcript = asTranscript(body.transcript);
      const design = asDesign(body.design);
      if (path === "/api/grade") {
        if (!problem) return send(res, 400, { error: "unknown problem" });
        return send(res, 200, await gradeAttempt(problem, transcript, design, generate));
      }
      if (path === "/api/interviewer") {
        if (!problem) return send(res, 400, { error: "unknown problem" });
        return send(res, 200, { say: await interviewerTurn(problem, transcript, design, asPhase(body.phase), Number(body.minutes) || 0, generate) });
      }
      if (path === "/api/match") {
        const question = String(body.question ?? "").trim();
        if (!question) return send(res, 400, { error: "need a question" });
        // Until the model is loaded (first seconds after start), match by words.
        const semantic = await Promise.race([bankReady, new Promise<false>((r) => setTimeout(() => r(false), 50))]);
        const m = semantic ? matcher : wordMatcher;
        const matches = await m.match(question, { limit: 4, prefer: typeof body.problemId === "string" ? body.problemId : undefined });
        return send(res, 200, { matches: matches.map((x) => ({ id: x.card.id, score: x.score, via: x.via })), strong: strongMatch(matches[0], semantic) });
      }
      if (path === "/api/quiz") {
        const q = courseQuestions.get(String(body.questionId ?? ""));
        if (!q || typeof body.answer !== "string" || !body.answer.trim()) return send(res, 400, { error: "need a question and an answer" });
        return send(res, 200, await checkAnswer(q.q, body.answer.slice(0, 6000), q.a, q.points, generate));
      }
      if (path === "/api/check") {
        // Deep-dive cards are "<problem>/<dive>"; bank cards are "bank/<card>" (the one-liner) or "bank/<card>/<n>" (a follow-up).
        const flash = [
          ...problems.flatMap((p) => p.deep_dives.map((d) => ({ id: `${p.id}/${d.id}`, q: d.question, a: d.answer, points: d.points }))),
          ...bank.filter((c) => c.kind !== "problem").flatMap((c) => [
            { id: `bank/${c.id}`, q: c.triggers[0]!, a: c.answer.join(" "), points: c.answer.slice(1) },
            ...c.followups.map((f, i) => ({ id: `bank/${c.id}/${i}`, q: f.q, a: f.a, points: [] as string[] })),
          ]),
        ];
        const card = flash.find((c) => c.id === body.cardId);
        if (!card || typeof body.answer !== "string" || !body.answer.trim()) return send(res, 400, { error: "need a card and an answer" });
        return send(res, 200, await checkAnswer(card.q, body.answer, card.a, card.points, generate));
      }
      return send(res, 404, { error: "not found" });
    }

    // Built web app (npm run app). In dev, Vite serves it instead.
    const file = normalize(join(staticDir, path === "/" ? "index.html" : path));
    const target = file.startsWith(staticDir) && existsSync(file) && statSync(file).isFile() ? file : join(staticDir, "index.html");
    if (!existsSync(target)) return send(res, 404, { error: "web app not built; run npm run app or use npm run dev" });
    res.writeHead(200, { "content-type": MIME[extname(target)] ?? "application/octet-stream" });
    res.end(readFileSync(target));
  } catch (e) {
    send(res, 500, { error: (e as Error).message });
  }
});

// ---- /api/listen: [channel byte: 0 = your mic] + 16 kHz Int16 PCM in, transcript lines out.
// Only your own microphone is transcribed; any other channel is ignored.
const wss = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) => {
  if (new URL(req.url ?? "/", "http://localhost").pathname !== "/api/listen") return socket.destroy();
  wss.handleUpgrade(req, socket, head, attachListen);
});

function attachListen(ws: WebSocket) {
  const started = Date.now();
  const out = (e: unknown) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(e));
  const seg = { me: new Segmenter() };
  const wasSpeaking = { me: false };
  // Transcribe one utterance at a time so lines arrive in order.
  let chain = Promise.resolve();
  const transcribe = (who: "me", audio: Float32Array, endedAt: number) => {
    chain = chain.then(async () => {
      try {
        const text = await stt.transcribe(audio);
        if (text && /[a-z0-9]/i.test(text)) out({ type: "line", who, text, t: Math.max(0, endedAt - audio.length / 16000) });
      } catch (e) {
        out({ type: "error", message: `Speech-to-text failed: ${(e as Error).message}` });
      }
    });
  };

  out({ type: "ready" });
  void stt.warm().then(() => out({ type: "stt-ready" })).catch((e) => out({ type: "error", message: `Speech model failed to load: ${(e as Error).message}` }));

  ws.on("message", (raw, isBinary) => {
    if (!isBinary) return;
    const buf = raw as Buffer;
    if (buf[0] !== 0) return;
    const who = "me" as const;
    const pcm = new Int16Array(buf.buffer.slice(buf.byteOffset + 1, buf.byteOffset + buf.byteLength));
    const s = seg[who];
    const now = (Date.now() - started) / 1000;
    for (const u of s.push(Float32Array.from(pcm, (x) => x / 32768))) transcribe(who, u, now);
    if (s.speaking !== wasSpeaking[who]) {
      wasSpeaking[who] = s.speaking;
      out({ type: "speaking", who, on: s.speaking });
    }
  });
  ws.on("close", () => {
    for (const who of ["me"] as const) {
      const u = seg[who].flush();
      if (u) transcribe(who, u, (Date.now() - started) / 1000);
    }
  });
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`sysdesign-sim server on http://127.0.0.1:${PORT}  (Claude: ${process.env.CLAUDE_PROXY_KEY ? "via your wrapper" : claudeAvailable() ? "ready" : "not set up, add CLAUDE_PROXY_KEY or ANTHROPIC_API_KEY to .env"})`);
});
