import { useMemo } from "react";
import { currentKey, useApp } from "../state/store";
import { diatonicChords } from "../theory/keys";
import { ArpeggioExplorer } from "../components/explore/ArpeggioExplorer";
import { BarreExplorer } from "../components/explore/BarreExplorer";
import { CagedExplorer } from "../components/explore/CagedExplorer";
import { ScaleExplorer } from "../components/explore/ScaleExplorer";
import { CapoTool, PowerTool } from "../components/KeyTools";
import { KeyView } from "../components/KeyView";
import { SubNav } from "../components/shell/Nav";

export const EXPLORE_PAGES = [
  { id: "key", label: "Keys & circle" },
  { id: "barre", label: "Barre chords" },
  { id: "scales", label: "Scales" },
  { id: "caged", label: "CAGED" },
  { id: "arpeggios", label: "Arpeggios" },
  { id: "capo", label: "Capo" },
  { id: "power", label: "Power chords" },
];

export function ExploreView({ wide }: { wide: boolean }) {
  const sub = useApp((s) => s.route.sub);
  const keyId = useApp((s) => s.data.key);
  const system = useApp((s) => s.data.settings.minorSystem);
  const key = useMemo(() => currentKey(), [keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const chords = useMemo(() => diatonicChords(key, { system }), [key, system]);
  const page = EXPLORE_PAGES.some((p) => p.id === sub) ? sub : "key";
  return (
    <div className="section-explore">
      <SubNav section="explore" pages={EXPLORE_PAGES} label="Explore tools" />
      {page === "key" && <KeyView wide={wide} />}
      {page === "barre" && <BarreExplorer />}
      {page === "scales" && <ScaleExplorer />}
      {page === "caged" && <CagedExplorer />}
      {page === "arpeggios" && <ArpeggioExplorer />}
      {page === "capo" && (
        <div className="explorer card tools-body">
          <h1 className="explorer-title">Capo helper</h1>
          <CapoTool keyRef={key} chords={chords} wide={wide} />
        </div>
      )}
      {page === "power" && (
        <div className="explorer card tools-body">
          <h1 className="explorer-title">Power chords</h1>
          <PowerTool keyRef={key} chords={chords} />
        </div>
      )}
    </div>
  );
}
