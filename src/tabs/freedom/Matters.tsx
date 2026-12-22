import { useShallow } from "zustand/react/shallow";
import { A } from "../../assumptions";
import { SurfaceHeatmap, TornadoChart } from "../../components/charts";
import { Section, Working } from "../../components/ui";
import { useFresh } from "../../components/useFresh";
import { isRetired } from "../../stage";
import { sensitivityKey, surfaceKey, useStore } from "../../store";
import type { Scenario } from "../../types";

export default function Matters({ scenario: s }: { scenario: Scenario }) {
  const st = useStore(useShallow((x) => ({
    axisMode: x.axisMode,
    surface: x.surface, surfaceKey: x.surfaceComputedKey, runSurface: x.runSurface,
    sensitivity: x.sensitivity, sensitivityKey: x.sensitivityComputedKey, runSensitivity: x.runSensitivity,
  })));
  const retired = isRetired(s);
  const surface = useFresh(retired ? null : surfaceKey(s), st.surfaceKey, st.surface, st.runSurface);
  const sensitivity = useFresh(sensitivityKey(s), st.sensitivityKey, st.sensitivity, st.runSensitivity);
  return (
    <>
      <Section title="How Much Each Input Moves The Result" info={A.tornado}>
        {sensitivity ? <TornadoChart height={360} data={retired
          ? { ...sensitivity, entries: sensitivity.entries.filter((e) => e.param !== "Retirement Age") } : sensitivity} /> : <Working />}
      </Section>
      {!retired && <Section title="Retire Earlier Or Spend More" info={A.surface}>
        {surface ? <SurfaceHeatmap data={surface} axisMode={st.axisMode} birthYear={s.profile.birth_year} currentAge={s.retirement_age} height={360} /> : <Working />}
      </Section>}
    </>
  );
}
