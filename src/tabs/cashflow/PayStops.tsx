import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { api } from "../../api";
import { A } from "../../assumptions";
import { Field, Figures, NumberInput, Section, Working, fmtPct } from "../../components/ui";
import { stressKey, useStore } from "../../store";
import type { Scenario, StressEarliestResult } from "../../types";

export default function PayStops({ scenario: s }: { scenario: Scenario }) {
  const { raw, computed, run } = useStore(useShallow((st) => ({
    raw: st.stress, computed: st.stressComputedKey, run: st.runStress,
  })));
  const now = s.sim.start_year - s.profile.birth_year;
  const [age, setAge] = useState(Math.max(now, Math.round((now + s.retirement_age) / 2)));
  const [years, setYears] = useState(1);
  const wanted = stressKey(s, age, years);
  useEffect(() => { if (computed !== wanted) void run(age, years); }, [computed, wanted, run, age, years]);
  const stress = computed === wanted ? raw : null;

  // Finding the new retirement age tries every age, which takes seconds, so it waits to be asked.
  const [earliest, setEarliest] = useState<StressEarliestResult | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => { setEarliest(null); }, [wanted]);
  const search = async () => {
    setSearching(true);
    try { setEarliest(await api.stressEarliest(s, age, years)); } finally { setSearching(false); }
  };

  return (
    <Section title="If Your Pay Stopped" info={A.stressTest}>
      <div className="fields">
        <Field label="From Age">
          <NumberInput className="is-age" lazy value={age} step={1} min={now} max={s.retirement_age} onChange={(v) => setAge(Math.round(v))} />
        </Field>
        <Field label="For" info="Half years work too: 0.5 is about six months without pay.">
          <NumberInput lazy value={years} step={0.25} min={0.25} max={20} suffix="years" onChange={setYears} />
        </Field>
      </div>
      {stress ? <Figures items={[
        { label: "Success Today", value: fmtPct(stress.base_success), sub: `retiring at ${s.retirement_age}` },
        { label: "If Pay Stopped", value: fmtPct(stress.stressed_success), sub: `${stress.delta >= 0 ? "+" : ""}${fmtPct(stress.delta)} change` },
        { label: "You Could Then Retire At",
          value: earliest ? earliest.stressed_earliest_age ?? "After 70"
            : <button type="button" onClick={search} disabled={searching}>{searching ? "Searching…" : "Find Out"}</button> },
      ]} /> : <Working />}
    </Section>
  );
}
