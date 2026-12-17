import { useMemo } from "react";
import { actions, currentKey, useApp } from "../state/store";
import { diatonicChords } from "../theory/keys";
import { ArpeggioExplorer } from "../components/explore/ArpeggioExplorer";
import { BarreExplorer } from "../components/explore/BarreExplorer";
import { CagedExplorer } from "../components/explore/CagedExplorer";
import { ScaleExplorer } from "../components/explore/ScaleExplorer";
import { CapoTool, PowerTool } from "../components/KeyTools";
import { KeyView } from "../components/KeyView";
import { SubNav } from "../components/shell/Nav";

export const EXPLORE_PAGES = [
  { id: "key", label: "Chords" },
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
      <div className="explore-navigation">
        <SubNav section="explore" pages={EXPLORE_PAGES.slice(0, 3)} label="Explore tools" />
        <select aria-label="More Explore tools" className="explore-more" value={EXPLORE_PAGES.slice(3).some((p) => p.id === page) ? page : ""}
          onChange={(e) => { if (e.target.value && actions.navigate({ section: "explore", sub: e.target.value })) window.scrollTo({ top: 0 }); }}>
          <option value="" disabled>More</option>
          {EXPLORE_PAGES.slice(3).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </div>
      {page === "key" && <KeyView wide={wide} />}
      {page === "barre" && <BarreExplorer key={keyId} />}
      {page === "scales" && <ScaleExplorer key={keyId} />}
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
