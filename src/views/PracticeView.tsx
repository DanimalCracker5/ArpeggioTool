import { AudioSettings } from "../components/practice/AudioSettings";
import { SessionPage } from "../components/practice/ExerciseRunner";
import { Metronome } from "../components/practice/Metronome";
import { PracticeHome } from "../components/practice/PracticeHome";
import { Tuner } from "../components/practice/Tuner";
import { JamStudio } from "../components/jam/JamStudio";
import { SubNav } from "../components/shell/Nav";
import { useApp } from "../state/store";

export const PRACTICE_PAGES = [
  { id: "home", label: "Practice home" },
  { id: "session", label: "Session" },
  { id: "jam", label: "Jam Studio" },
  { id: "metronome", label: "Metronome" },
  { id: "tuner", label: "Tuner" },
  { id: "audio", label: "Audio setup" },
];

export function PracticeView({ wide }: { wide: boolean }) {
  const sub = useApp((s) => s.route.sub);
  const page = PRACTICE_PAGES.some((p) => p.id === sub) ? sub : "home";
  return (
    <div className="section-practice">
      <SubNav section="practice" pages={PRACTICE_PAGES} label="Practice pages" />
      {page === "home" && <PracticeHome />}
      {page === "session" && <SessionPage />}
      {page === "jam" && <JamStudio wide={wide} />}
      {page === "metronome" && <Metronome />}
      {page === "tuner" && <Tuner />}
      {page === "audio" && <AudioSettings />}
    </div>
  );
}
