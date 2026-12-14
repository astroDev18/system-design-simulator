import { useEffect, useMemo, useState } from "react";
import { api, HOSTED, type Check } from "../api";
import { COURSE, MODULES, NOTES, QUESTIONS, loadRead, loadTests, mastery, saveRead, saveTest, type Diagram, type Module, type Question } from "../course";

// Learn: the nine-module course. Each module has a diagram, short lessons, and a graded test.

type View = "overview" | "designs" | string;

export function LearnPage({ moduleId, onPractice }: { moduleId?: string; onPractice: (problemId: string) => void }) {
  const [view, setView] = useState<View>(() => moduleId ?? localStorage.getItem("sds.learn.view") ?? "overview");
  const [read, setRead] = useState(loadRead);
  const [tests, setTests] = useState(loadTests);
  useEffect(() => { if (moduleId) setView(moduleId); }, [moduleId]);
  useEffect(() => { localStorage.setItem("sds.learn.view", view); document.querySelector(".learn-main")?.scrollTo(0, 0); }, [view]);
  const mod = MODULES.find((m) => m.id === view);
  const toggle = (k: string) => { const r = { ...read }; if (r[k]) delete r[k]; else r[k] = new Date().toISOString(); saveRead(r); setRead(r); };
  const total = MODULES.reduce((s, m) => s + m.topics.length, 0);

  return (
    <div className="learn">
      <aside className="learn-side">
        <button className={view === "overview" ? "on" : ""} onClick={() => setView("overview")}><span>Overview</span><small>{Object.keys(read).length}/{total} read</small></button>
        {MODULES.map((m) => (
          <button key={m.id} className={view === m.id ? "on" : ""} onClick={() => setView(m.id)}>
            <span>{m.n}. {m.short}</span>
            <small>{m.topics.filter((_, i) => read[`${m.id}:${i}`]).length}/{m.topics.length} read · {Math.round(mastery(m.id, tests) * 100)}% tested</small>
          </button>
        ))}
        <button className={view === "designs" ? "on" : ""} onClick={() => setView("designs")}><span>10. The ten designs</span><small>what each one tests</small></button>
      </aside>
      <main className="learn-main">
        {view === "overview" && <Overview onOpen={setView} />}
        {view === "designs" && <Designs onPractice={onPractice} />}
        {mod && <ModuleView key={mod.id} m={mod} read={read} onToggle={toggle} tests={tests} onTested={() => setTests(loadTests())} onNext={(id) => setView(id)} />}
      </main>
    </div>
  );
}

function Overview({ onOpen }: { onOpen: (v: View) => void }) {
  const P = COURSE.plan;
  return (
    <div className="learn-body">
      <p className="phase-pill">The course</p>
      <h1>System design, in order</h1>
      <p className="lede">{P.verdict}</p>
      <div className="learn-points">{P.points.map(([h, b]) => <div key={h}><h3>{h}</h3><p>{b}</p></div>)}</div>
      <h2>Modules</h2>
      <div className="learn-mods">{MODULES.map((m) => (
        <button key={m.id} onClick={() => onOpen(m.id)}><b>{m.n}</b><span>{m.title}</span><small>{m.time} · {m.topics.length} lessons</small></button>
      ))}</div>
      <div className="learn-points">
        <div><h3>Move fast through</h3><p>{NOTES["plan:fast"] ?? P.fast}</p></div>
        <div><h3>Spend the time on</h3><p>{NOTES["plan:slow"] ?? P.slow}</p></div>
      </div>
      <h2>Using roadmap.sh too?</h2>
      <p className="muted">Use it as a checklist. Every topic it lists is covered here.</p>
      <table className="learn-table"><thead><tr><th>roadmap.sh section</th><th>Where it is here</th></tr></thead>
        <tbody>{P.roadmap.map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table>
      <div className="learn-points">{P.cloud.map(([h, b]) => <div key={h}><h3>Cloud patterns: {h.toLowerCase()}</h3><p>{b}</p></div>)}</div>
    </div>
  );
}

function Designs({ onPractice }: { onPractice: (id: string) => void }) {
  const F = COURSE.framework;
  return (
    <div className="learn-body">
      <p className="phase-pill">Practice</p>
      <h1>The ten designs</h1>
      <p className="lede">{F.intro}</p>
      <div className="learn-clock">{F.steps.map(([m, h, b]) => <div key={h} style={{ flexGrow: m }}><b>{h}</b><span>{m} min · {b}</span></div>)}</div>
      {COURSE.designs.map((d, i) => {
        const pid = d.sim.split(" ")[0]!;
        return (
          <section key={d.name} className="learn-design">
            <h2>{i + 1}. {d.name}</h2>
            <p className="muted">{d.uses.join(" · ")}</p>
            <div className="learn-cols">
              <div><h4>Requirements and numbers</h4><ul>{d.req.map((x) => <li key={x}>{x}</li>)}</ul></div>
              <div><h4>Shape of the design</h4><ul>{d.shape.map((x) => <li key={x}>{x}</li>)}</ul></div>
              <div><h4>Deep dives they push on</h4><ul>{d.deep.map((x) => <li key={x}>{x}</li>)}</ul></div>
            </div>
            <p className="learn-trap"><b>Trap.</b> {d.trap}</p>
            {NOTES[`design:${i}`] && <p className="learn-yours"><b>You've done this.</b> {NOTES[`design:${i}`]}</p>}
            <button className="primary" onClick={() => onPractice(pid)}>Practise it now, timed, on the canvas</button>
          </section>
        );
      })}
      <p className="muted">{F.sim}</p>
    </div>
  );
}

function ModuleView({ m, read, onToggle, tests, onTested, onNext }: { m: Module; read: Record<string, string>; onToggle: (k: string) => void; tests: ReturnType<typeof loadTests>; onTested: () => void; onNext: (id: string) => void }) {
  const qs = QUESTIONS.filter((q) => q.moduleId === m.id);
  const next = MODULES[MODULES.indexOf(m) + 1];
  return (
    <div className="learn-body">
      <p className="phase-pill">Module {m.n} · {m.time}</p>
      <h1>{m.title}</h1>
      <p className="lede">{m.why}</p>
      <figure className="learn-fig"><DiagramView d={m.diagram} /><figcaption>{m.diagram.cap}</figcaption></figure>
      {m.topics.map((t, i) => {
        const k = `${m.id}:${i}`;
        return (
          <article key={k} className={`lesson${read[k] ? " read" : ""}`}>
            <header><h3>{t.t}</h3><button className={read[k] ? "primary" : ""} onClick={() => onToggle(k)}>{read[k] ? "✓ Read" : "Mark read"}</button></header>
            <div className="lesson-cols">
              <div>{t.what.map((p, j) => <p key={j}>{p}</p>)}{t.trap && <p className="learn-trap"><b>Trap.</b> {t.trap}</p>}</div>
              <div><h4>Remember</h4><ul>{t.facts.map((f) => <li key={f}>{f}</li>)}</ul>{NOTES[k] && <p className="learn-yours"><b>You've done this.</b> {NOTES[k]}</p>}</div>
            </div>
          </article>
        );
      })}
      <section className="learn-test" id="test">
        <h2>Test: {Math.round(mastery(m.id, tests) * 100)}% ready</h2>
        <p className="muted">Answer from memory, then get graded 0 to 3. Missed points show what to reread.</p>
        {qs.map((q) => <QuestionCard key={q.id} q={q} prev={tests[q.id]} onTested={onTested} />)}
      </section>
      {next && <button className="primary" onClick={() => onNext(next.id)}>Next: {next.n}. {next.short} →</button>}
    </div>
  );
}

const LABEL = ["Missed", "Partial", "Good", "Interview-ready"];

export function QuestionCard({ q, prev, onTested }: { q: Question; prev?: ReturnType<typeof loadTests>[string]; onTested: () => void }) {
  const [answer, setAnswer] = useState(prev?.answer ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [self, setSelf] = useState(false);
  const save = (c: Check) => {
    saveTest(q.id, { score: c.score, at: new Date().toISOString(), answer, hit: c.hit, missed: c.missed, better: c.better, tries: (prev?.tries ?? 0) + 1, best: Math.max(prev?.best ?? 0, c.score) });
    onTested();
  };
  const grade = async () => {
    if (!answer.trim()) return setErr("Write an answer first, even a rough one.");
    setBusy(true); setErr("");
    try { save(await api.quiz(q.id, answer)); }
    catch (e) { setErr(`${(e as Error).message} You can grade yourself against the model answer instead.`); setSelf(true); }
    finally { setBusy(false); }
  };
  return (
    <div className="qcard">
      <header><p>{q.exercise ? <b>Exercise. </b> : null}{q.q}</p>{prev && <span className={`qs s${prev.score}`}>{prev.score}/3 · {LABEL[prev.score]}</span>}</header>
      <textarea rows={q.exercise ? 6 : 3} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Say it as you would in the interview." />
      <div className="qrow">
        {!HOSTED && <button className="primary" disabled={busy} onClick={grade}>{busy ? "Grading…" : "Grade my answer"}</button>}
        <button className={HOSTED ? "primary" : "ghost"} onClick={() => setSelf((s) => !s)}>{self ? "Hide model answer" : "Grade myself"}</button>
        {prev && <span className="muted">{prev.tries} tr{prev.tries > 1 ? "ies" : "y"}, best {prev.best}/3</span>}
      </div>
      {err && <p className="muted">{err}</p>}
      {self && (
        <div className="qfb">
          <h4>Model answer</h4>
          {q.points.length ? <ul>{q.points.map((p) => <li key={p}>{p}</li>)}</ul> : <p>{q.a}</p>}
          <div className="qrow">{[0, 1, 2, 3].map((s) => <button key={s} onClick={() => { if (answer.trim()) save({ score: s, hit: [], missed: [], better: "" }); setSelf(false); }}>{s} · {LABEL[s]}</button>)}</div>
        </div>
      )}
      {prev && !self && (prev.hit.length > 0 || prev.missed.length > 0 || prev.better) && (
        <div className="qfb">
          {prev.hit.length > 0 && <><h4>Covered</h4><ul>{prev.hit.map((x) => <li key={x}>{x}</li>)}</ul></>}
          {prev.missed.length > 0 && <><h4 className="bad">Missed</h4><ul>{prev.missed.map((x) => <li key={x}>{x}</li>)}</ul></>}
          {prev.better && <><h4>A tighter way to say it</h4><p>{prev.better}</p></>}
        </div>
      )}
    </div>
  );
}

export function DiagramView({ d }: { d: Diagram }) {
  const { lines, labels } = useMemo(() => {
    const box = (id: string) => { const n = d.nodes.find((x) => x.id === id)!; const w = n.w ?? 150, h = 54; return { l: n.x - w / 2, r: n.x + w / 2, t: n.y - h / 2, b: n.y + h / 2, cx: n.x, cy: n.y }; };
    const clip = (b: ReturnType<typeof box>, fx: number, fy: number): [number, number] => {
      const dx = fx - b.cx, dy = fy - b.cy;
      const sx = dx ? ((dx > 0 ? b.r : b.l) - b.cx) / dx : Infinity, sy = dy ? ((dy > 0 ? b.b : b.t) - b.cy) / dy : Infinity;
      const s = Math.min(Math.abs(sx), Math.abs(sy));
      return [b.cx + dx * s, b.cy + dy * s];
    };
    const lines: { x1: number; y1: number; x2: number; y2: number; dash: boolean }[] = [];
    const labels: { x: number; y: number; t: string }[] = [];
    for (const [a, b, t, o = {}] of d.edges) {
      const A = box(a), B = box(b);
      const p0 = clip(A, B.cx, B.cy), p1 = clip(B, A.cx, A.cy);
      lines.push({ x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], dash: !!o.dash });
      const p = o.p ?? 0.5;
      if (t) labels.push({ x: p0[0] + (p1[0] - p0[0]) * p + (o.dx ?? 0), y: p0[1] + (p1[1] - p0[1]) * p + (o.dy ?? 0) + 4, t });
    }
    return { lines, labels };
  }, [d]);
  return (
    <div className="learn-dg-wrap">
      <svg className="learn-dg" viewBox={`0 0 ${d.w} ${d.h}`} role="img" aria-label={d.cap}>
        <defs><marker id="learn-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" /></marker></defs>
        {lines.map((l, i) => <line key={i} className={`e${l.dash ? " dash" : ""}`} {...l} markerEnd="url(#learn-ar)" />)}
        {d.nodes.map((n) => { const w = n.w ?? 150; return (
          <g key={n.id} className={`n ${n.k ?? ""}`}>
            <rect x={n.x - w / 2} y={n.y - 27} width={w} height={54} rx={9} />
            <text className="t" x={n.x} y={n.s ? n.y - 3 : n.y + 5} textAnchor="middle">{n.t}</text>
            {n.s && <text className="s" x={n.x} y={n.y + 15} textAnchor="middle">{n.s}</text>}
          </g>); })}
        {labels.map((l, i) => <text key={i} className="l" x={l.x} y={l.y} textAnchor="middle">{l.t}</text>)}
      </svg>
    </div>
  );
}
