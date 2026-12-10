import { PHASES, PHASE_TITLES, type Phase } from "../../../src/problems/schema";
import { LABS } from "../../../src/labs/labs";
import { MASTERED_BOX, today } from "../../../src/drills/cards";
import { PROBLEMS } from "../problems";
import { loadAttempts } from "./PracticePage";
import { labsDone } from "./LabsPage";
import { ALL_CARDS, loadCardStates, loadEstimateRuns } from "./DrillsPage";

export type Go = (tab: "tutor" | "labs" | "drills" | "practice" | "sandbox") => void;

/** Where each phase gets practised, for "work on your weakest phase". */
const PRACTICE_FOR: Record<Phase, { text: string; tab: Parameters<Go>[0] }> = {
  requirements: { text: "Walk the Requirements step in Tutor for two problems, then say the non-functional goals out loud.", tab: "tutor" },
  estimation: { text: "Do two back-of-envelope drills: aim for 5 of 5 within 30%.", tab: "drills" },
  api: { text: "In Tutor, cover the API step and write the endpoints before revealing them.", tab: "tutor" },
  data_model: { text: "In Tutor, name the tables and keys for a problem before the Data model step.", tab: "tutor" },
  high_level: { text: "Do the Labs: each one is a high-level decision (cache, replicas, queue, sharding).", tab: "labs" },
  deep_dive: { text: "Review deep-dive cards until none are due.", tab: "drills" },
  tradeoffs: { text: "Run the chaos test and the traffic slider in the Sandbox; say what you'd trade.", tab: "sandbox" },
};

export function ProgressPage({ onGo }: { onGo: Go }) {
  const attempts = loadAttempts();
  const recent = attempts.slice(0, 5);
  const done = labsDone();
  const states = loadCardStates();
  const runs = loadEstimateRuns().slice(0, 5);
  const mastered = ALL_CARDS.filter((c) => (states[c.id]?.box ?? 0) >= MASTERED_BOX).length;
  const due = ALL_CARDS.filter((c) => states[c.id] && states[c.id]!.due <= today()).length;
  const unseen = ALL_CARDS.filter((c) => !states[c.id]).length;
  const estAcc = runs.length ? runs.reduce((s, r) => s + r.right, 0) / runs.reduce((s, r) => s + r.total, 0) : null;
  const avgScore = recent.length ? recent.reduce((s, a) => s + a.grade.overall, 0) / recent.length : null;

  // Average score per phase over recent rounds (0..4).
  const phaseAvg = PHASES.map((ph) => {
    const scores = recent.flatMap((a) => a.grade.phases.filter((p) => p.phase === ph).map((p) => p.score));
    return { ph, avg: scores.length ? scores.reduce((s, x) => s + x, 0) / scores.length : null };
  });
  const scored = phaseAvg.filter((p) => p.avg !== null) as { ph: Phase; avg: number }[];
  const weakest = scored.length ? scored.reduce((a, b) => (b.avg < a.avg ? b : a)) : null;
  const nextLab = LABS.find((l) => !done.has(l.id));

  // One clear next step, most useful first.
  const next: { text: string; tab: Parameters<Go>[0]; cta: string } =
    due > 0 ? { text: `${due} deep-dive card${due > 1 ? "s are" : " is"} due for review.`, tab: "drills", cta: "Review cards" }
    : !attempts.length && done.size < 3 ? { text: `Start with the labs: they teach the core building blocks in a few minutes each. Next: ${nextLab?.title}.`, tab: "labs", cta: "Open labs" }
    : !attempts.length ? { text: "Do your first timed practice round to get a baseline grade.", tab: "practice", cta: "Start a round" }
    : weakest && weakest.avg < 2.5 ? { text: `Your weakest phase is ${PHASE_TITLES[weakest.ph]} (${weakest.avg.toFixed(1)} of 4). ${PRACTICE_FOR[weakest.ph].text}`, tab: PRACTICE_FOR[weakest.ph].tab, cta: "Go" }
    : nextLab ? { text: `Next lab: ${nextLab.title} (${nextLab.concept}).`, tab: "labs", cta: "Open labs" }
    : { text: "Do another practice round on a problem you haven't tried.", tab: "practice", cta: "Start a round" };

  return (
    <div className="progress">
      <section className="next-up">
        <p className="phase-pill">Next up</p>
        <p className="next-text">{next.text}</p>
        <button className="primary" onClick={() => onGo(next.tab)}>{next.cta}</button>
      </section>

      <div className="tiles">
        <Tile label="Practice rounds" value={String(attempts.length)} sub={avgScore !== null ? `avg ${avgScore.toFixed(1)}/10 over the last ${recent.length}` : "none yet"} onClick={() => onGo("practice")} />
        <Tile label="Labs" value={`${done.size}/${LABS.length}`} sub={nextLab ? `next: ${nextLab.concept}` : "all done"} onClick={() => onGo("labs")} />
        <Tile label="Deep-dive cards" value={`${mastered}/${ALL_CARDS.length}`} sub={due ? `${due} due today` : unseen ? `${unseen} new to learn` : "none due"} onClick={() => onGo("drills")} />
        <Tile label="Estimation" value={estAcc !== null ? `${Math.round(estAcc * 100)}%` : "–"} sub={runs.length ? `within 30%, last ${runs.length} drills` : "no drills yet"} onClick={() => onGo("drills")} />
      </div>

      <section className="phase-strength">
        <h2>Interview phases {recent.length ? `(last ${recent.length} rounds)` : ""}</h2>
        {!recent.length ? (
          <p className="muted">Grades from practice rounds show here, phase by phase.</p>
        ) : (
          <ul>
            {phaseAvg.map(({ ph, avg }) => (
              <li key={ph} className={weakest?.ph === ph ? "weak" : ""}>
                <span className="ps-name">{PHASE_TITLES[ph]}</span>
                <span className="ps-bar" aria-label={avg === null ? "no data" : `${avg.toFixed(1)} of 4`}>
                  <span style={{ width: `${((avg ?? 0) / 4) * 100}%` }} className={avg === null ? "" : avg < 1.5 ? "bad" : avg < 2.5 ? "warn" : "good"} />
                </span>
                <span className="ps-val">{avg === null ? "–" : avg.toFixed(1)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {attempts.length > 0 && (
        <section className="recent">
          <h2>Recent rounds</h2>
          <ul>
            {attempts.slice(0, 8).map((a) => (
              <li key={a.at}>
                <span className="r-score">{a.grade.overall}/10</span>
                <span>{PROBLEMS.find((p) => p.id === a.problemId)?.title ?? a.problemId}</span>
                <span className="muted">{a.grade.level} · {new Date(a.at).toLocaleDateString([], { month: "short", day: "numeric" })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Tile({ label, value, sub, onClick }: { label: string; value: string; sub: string; onClick: () => void }) {
  return (
    <button className="tile" onClick={onClick}>
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      <span className="tile-sub">{sub}</span>
    </button>
  );
}
