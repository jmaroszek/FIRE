import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { api } from "../../api";
import { A } from "../../assumptions";
import { NumberInput, Section, Working, fmtPct } from "../../components/ui";
import { useFresh } from "../../components/useFresh";
import { stressKey, useStore } from "../../store";
import type { Scenario, StressEarliestResult } from "../../types";
import { fmtMove, fmtRate } from "../../format";
import { verdictTone } from "../../verdict";
import Meter from "./Meter";

export default function PayStops({ scenario: s }: { scenario: Scenario }) {
  const { raw, computed, run } = useStore(useShallow((st) => ({
    raw: st.stress, computed: st.stressComputedKey, run: st.runStress,
  })));
  const now = s.sim.start_year - s.profile.birth_year;
  const [age, setAge] = useState(Math.max(now, Math.round((now + s.retirement_age) / 2)));
  const [years, setYears] = useState(1);
  const wanted = stressKey(s, age, years);
  const stress = useFresh(wanted, computed, raw, () => run(age, years));

  // Finding the new retirement age tries every age, which takes seconds, so it waits to be asked.
  const [earliest, setEarliest] = useState<StressEarliestResult | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => { setEarliest(null); }, [wanted]);
  const search = async () => {
    setSearching(true);
    try { setEarliest(await api.stressEarliest(s, age, years)); } finally { setSearching(false); }
  };

  const target = s.sim.success_threshold;
  const after = earliest && earliest.stressed_earliest_age;
  return (
    <Section title="If Your Pay Stopped For A While" info={A.stressTest}>
      <div className="detail-part cf-sentence">
        <span className="detail-word">From age</span>
        <NumberInput className="is-age" lazy value={age} step={1} min={now} max={s.retirement_age} label="Pay stops at age" onChange={(v) => setAge(Math.round(v))} />
        <span className="detail-word">for</span>
        <NumberInput lazy value={years} step={0.5} min={0.25} max={20} suffix={years === 1 ? "year" : "years"} label="Years without pay" onChange={setYears} />
      </div>
      {stress ? <>
        <div className="cf-meters">
          <Meter label="As Planned" value={stress.base_success} tone={verdictTone(stress.base_success, target)} figure={fmtRate(stress.base_success)}
            mark={{ at: target, label: `Your target ${fmtPct(target, 0)}` }} />
          <Meter label="Without That Pay" value={stress.stressed_success} tone={verdictTone(stress.stressed_success, target)}
            figure={fmtRate(stress.stressed_success)} mark={{ at: target, label: "" }} sub={fmtMove(stress.delta)} />
        </div>
        <p className="cf-follow">{earliest
          ? <>You could then retire {after == null ? "after" : "at"} <strong>{after ?? 70}</strong> and still meet your target.</>
          : <button type="button" onClick={search} disabled={searching}>{searching ? "Searching…" : "When Could I Then Retire?"}</button>}</p>
      </> : <Working />}
    </Section>
  );
}
