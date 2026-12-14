import { useState } from "react";
import type { Design } from "../../src/sim/model";
import { SandboxPage, sendToSandbox } from "./pages/SandboxPage";
import { TutorPage } from "./pages/TutorPage";
import { PracticePage } from "./pages/PracticePage";
import { LabsPage } from "./pages/LabsPage";
import { DrillsPage } from "./pages/DrillsPage";
import { ProgressPage } from "./pages/ProgressPage";
import { AnswersPage } from "./pages/AnswersPage";
import { MockPage } from "./pages/MockPage";
import { TodayPage } from "./pages/TodayPage";
import { LearnPage } from "./pages/LearnPage";
import type { Task } from "../../src/course/plan";

type Tab = "today" | "learn" | "progress" | "tutor" | "mock" | "answers" | "labs" | "drills" | "practice" | "sandbox";
const TABS: { id: Tab; label: string; ready: boolean }[] = [
  { id: "today", label: "Today", ready: true },
  { id: "learn", label: "Learn", ready: true },
  { id: "progress", label: "Progress", ready: true },
  { id: "tutor", label: "Tutor", ready: true },
  { id: "mock", label: "Mock interview", ready: true },
  { id: "answers", label: "Answers", ready: true },
  { id: "labs", label: "Labs", ready: true },
  { id: "drills", label: "Drills", ready: true },
  { id: "practice", label: "Practice", ready: true },
  { id: "sandbox", label: "Sandbox", ready: true },
];

export function App() {
  const [tab, setTab] = useState<Tab>(() => { const t = localStorage.getItem("sds.tab") as Tab | null; return t && TABS.some((x) => x.id === t) ? t : "today"; });
  const [learnModule, setLearnModule] = useState<string | undefined>();
  // Problem handed between tabs ("Practice this one", "Walk through the reference").
  const [handoff, setHandoff] = useState<string | undefined>();
  const open = (t: Tab, problemId?: string) => {
    if (problemId) {
      setHandoff(problemId);
      localStorage.setItem(t === "tutor" ? "sds.tutor.problem" : t === "mock" ? "sds.mock.problem" : "sds.practice.problem", problemId);
    }
    setTab(t);
    localStorage.setItem("sds.tab", t);
  };

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">
          <svg className="brand-mark" viewBox="0 0 26 26" aria-hidden>
            <rect x="1" y="1" width="24" height="24" rx="6" fill="#0a1628" stroke="#56d4f5" strokeOpacity=".5" />
            <path d="M7 9h5M14 17h5M12 9l2 8" stroke="#56d4f5" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            <rect x="4.5" y="6.5" width="5" height="5" rx="1.2" fill="#56d4f5" />
            <rect x="16.5" y="14.5" width="5" height="5" rx="1.2" fill="#ffb86b" />
          </svg>
          <span>System Design Sim<small>drafting table</small></span>
        </span>
        <nav>
          {TABS.map((t) => (
            <button key={t.id} className={`${tab === t.id ? "on" : ""}${t.id === "mock" ? " nav-feature" : ""}`} disabled={!t.ready} onClick={() => open(t.id)} title={t.ready ? undefined : "Coming next"}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      {tab === "today" && <TodayPage onGo={(t: Task) => {
        if (t.tab === "learn") { setLearnModule(t.moduleId); open("learn"); }
        else if (t.tab === "practice" || t.tab === "mock") open(t.tab, t.problemId);
        else if (t.tab === "drills" || t.tab === "progress") open(t.tab);
      }} />}
      {tab === "learn" && <LearnPage moduleId={learnModule} onPractice={(id) => open("practice", id)} />}
      {tab === "tutor" && <TutorPage onOpenInSandbox={(design: Design) => { sendToSandbox(design); open("sandbox"); }} onPractice={(id) => open("practice", id)} onMock={(id) => open("mock", id)} onCard={(id) => { localStorage.setItem("sds.answers.card", id); open("answers"); }} />}
      {tab === "mock" && <MockPage problemId={handoff} onTutor={(id) => open("tutor", id)} />}
      {tab === "practice" && <PracticePage problemId={handoff} onTutor={(id) => open("tutor", id)} />}
      {tab === "sandbox" && <SandboxPage />}
      {tab === "labs" && <LabsPage />}
      {tab === "answers" && <AnswersPage />}
      {tab === "drills" && <DrillsPage />}
      {tab === "progress" && <ProgressPage onGo={(t) => open(t)} />}
    </div>
  );
}
