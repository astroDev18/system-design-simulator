import { useState } from "react";
import { PHASE_TITLES, type Problem } from "../../../src/problems/schema";
import type { Grade, TranscriptLine } from "../api";

const SCORE_WORDS = ["Not reached", "Weak", "OK", "Good", "Excellent"];

/** The graded round: overall call, then each phase with what landed, what was missed and one tip. */
export function GradeView({ grade, problem, seconds, transcript, onAgain, onTutor }: { grade: Grade; problem: Problem; seconds: number; transcript: TranscriptLine[]; onAgain: () => void; onTutor: () => void }) {
  const [showTranscript, setShowTranscript] = useState(false);
  const tone = grade.overall >= 8 ? "good" : grade.overall >= 6 ? "warn" : "bad";
  return (
    <section className="grade" aria-label="Your grade">
      <header className="grade-head">
        <div className={`grade-score t-${tone}`}>
          <span className="n">{grade.overall}</span>
          <span className="d">/10</span>
        </div>
        <div>
          <p className="grade-level">{grade.level}</p>
          <p className="grade-meta">{problem.title} · {Math.round(seconds / 60)} min</p>
        </div>
      </header>
      <p className="grade-summary">{grade.summary}</p>

      <h2>By phase</h2>
      <ol className="grade-phases">
        {grade.phases.map((p) => (
          <li key={p.phase} className={`gp s-${p.score}`}>
            <div className="gp-head">
              <span className="gp-name">{PHASE_TITLES[p.phase]}</span>
              <span className="gp-dots" aria-label={`${p.score} of 4: ${SCORE_WORDS[p.score]}`}>
                {[1, 2, 3, 4].map((n) => <span key={n} className={n <= p.score ? "on" : ""} />)}
              </span>
              <span className="gp-word">{SCORE_WORDS[p.score]}</span>
            </div>
            {p.covered.length > 0 && <ul className="gp-list covered">{p.covered.map((x) => <li key={x}>{x}</li>)}</ul>}
            {p.missed.length > 0 && <ul className="gp-list missed">{p.missed.map((x) => <li key={x}>{x}</li>)}</ul>}
            {p.tip && <p className="gp-tip"><strong>Next time:</strong> {p.tip}</p>}
          </li>
        ))}
      </ol>

      <div className="grade-two">
        <div>
          <h2>Design: worked</h2>
          <ul className="gp-list covered">{grade.design.strengths.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        <div>
          <h2>Design: issues</h2>
          <ul className="gp-list missed">{grade.design.issues.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </div>

      <h2>Communication</h2>
      <p>{grade.communication}</p>

      <h2>Practise next</h2>
      <ol className="next">{grade.next.map((x) => <li key={x}>{x}</li>)}</ol>

      <div className="grade-actions">
        <button className="primary" onClick={onAgain}>Back to problems</button>
        <button onClick={onTutor}>Walk through the reference</button>
        <button className="ghost" onClick={() => setShowTranscript((s) => !s)}>{showTranscript ? "Hide transcript" : "Show transcript"}</button>
      </div>
      {showTranscript && (
        <div className="grade-transcript">
          {transcript.map((l, i) => (
            <p key={i}><strong>{l.who === "me" ? "You" : "Interviewer"}:</strong> {l.text}</p>
          ))}
        </div>
      )}
    </section>
  );
}
