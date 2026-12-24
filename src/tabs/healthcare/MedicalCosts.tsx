import { useState } from "react";
import { A } from "../../assumptions";
import { RowName, StreamRow, type Edit } from "../../components/StreamRow";
import { Axis, Bar, Row, Timeline } from "../../components/Timeline";
import { Field, InfoTip, NumberInput, PercentInput } from "../../components/ui";
import { useDraft } from "../../components/useDraft";
import { MEDICARE_AGE } from "../../constants";
import { fmtMoney } from "../../format";
import { partnerDates } from "../../partner";
import { COVERS_MEDICARE, MEDICARE_PREMIUMS, medicarePremiums } from "../../quickPlan";
import { useStore } from "../../store";
import { lanesOf, lifeOf, phasesOf } from "../../timeline";
import type { ExpenseStream, Scenario } from "../../types";

/** Median US prices in 2024. */
const CARE_PRICES = [
  { label: "Help At Home", cost: 75_000 }, { label: "Assisted Living", cost: 70_000 },
  { label: "Nursing Home, Shared Room", cost: 95_000 }, { label: "Nursing Home, Own Room", cost: 120_000 },
];

export default function MedicalCosts({ scenario }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const axisMode = useStore((st) => st.axisMode);
  const { plan: s, preview, commit } = useDraft(scenario);
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const life = lifeOf(s);
  const scale = { ...life, phases: phasesOf(s), label: (age: number) => String(axisMode === "age" ? age : s.profile.birth_year + age) };
  const edit: Edit = { s, save: setScenario, preview, commit, open, setOpen: (key) => { setAdded(null); setOpen(key); } };
  const streams = s.medical_streams ?? [];
  const put = (medical_streams: ExpenseStream[]) => ({ ...s, medical_streams });
  const care = s.ltc ?? { enabled: false, onset_age: 84, annual_cost: 0, duration_years: 3, extra_inflation: 0.015 };
  const withCare = (patch: Partial<typeof care>) => ({ ...s, ltc: { ...care, ...patch } });
  const careEnd = care.onset_age + care.duration_years - 1;
  const earliest = Math.max(s.retirement_age, life.now);
  const covered = life.horizon < MEDICARE_AGE || [...streams, ...s.expense_streams].some((e) => COVERS_MEDICARE.test(e.name));
  const dates = partnerDates(s);

  return (
    <>
      <Timeline scale={scale}>
        <div className="tl-group">
          <div className="tl-name"><span className="tl-heading">Medical Costs
            <InfoTip text="What you pay yourself: copays, dental, prescriptions and standard Medicare premiums. Your HSA can pay for these. Leave out insurance before 65 and the Medicare surcharge, which are set below." /></span></div>
          <div className="tl-amount" />
          <div className="tl-group-actions">
            <button type="button" className="ghost add" onClick={() => {
              setScenario(put([...streams, { name: streams.length ? `Medical Cost ${streams.length + 1}` : "Out-Of-Pocket Medical", annual: 1_000,
                inflates: true, extra_inflation: 0, is_medical: false, essential: true }]));
              setAdded(`medical-${streams.length}`); setOpen(`medical-${streams.length}`);
            }}>+ Medical Cost</button>
            {!care.enabled && <button type="button" className="ghost add" onClick={() => {
              setScenario(withCare({ enabled: true, annual_cost: care.annual_cost || CARE_PRICES[0].cost })); setOpen("care");
            }}>+ Long-Term Care</button>}
          </div>
        </div>
        <Row name={null} className="tl-axis"><Axis /></Row>
        {lanesOf(streams, life).map((lane) => {
          const id = `medical-${lane.parts[0].index}`;
          const mine = new Set(lane.parts.map((p) => p.index));
          return (
            <StreamRow key={id} id={id} edit={edit} lane={lane} items={streams} put={put} color="var(--series-4)" step={250} isNew={added === id}
              copy={(x) => ({ ...x, id: null })} remove={() => setScenario(put(streams.filter((_, i) => !mine.has(i))))}
              extra={<Field label="Rises Faster Than Inflation By" info={A.cpiPlus}>
                <PercentInput value={lane.parts[0].item.extra_inflation} step={0.25}
                  onChange={(v) => setScenario(put(streams.map((x, i) => (mine.has(i) ? { ...x, extra_inflation: v } : x))))} />
              </Field>} />
          );
        })}
        {care.enabled && (
          <Row open={open === "care"} name={<RowName id="care" edit={edit}>Long-Term Care</RowName>}
            amount={<NumberInput money label="Long-term care, a year" value={care.annual_cost} step={5000} min={0} onChange={(v) => setScenario(withCare({ annual_cost: v }))} />}
            detail={<>
              <div className="detail-name">
                <Field label="Typical Prices" info={A.ltc}>
                  <select value="" onChange={(e) => { if (e.target.value) setScenario(withCare({ annual_cost: Number(e.target.value) })); }}>
                    <option value="">Choose…</option>
                    {CARE_PRICES.map((c) => <option key={c.label} value={c.cost}>{c.label}, {fmtMoney(c.cost)}</option>)}
                  </select>
                </Field>
                <Field label="From Age">
                  <NumberInput className="is-age" lazy value={care.onset_age} step={1} min={earliest} max={life.horizon} onChange={(v) => setScenario(withCare({ onset_age: Math.round(v) }))} />
                </Field>
                <Field label="For">
                  <NumberInput lazy value={care.duration_years} step={1} min={1} max={30} suffix="years" onChange={(v) => setScenario(withCare({ duration_years: Math.round(v) }))} />
                </Field>
              </div>
              <div className="detail-actions">
                <button type="button" className="ghost danger" onClick={() => { setOpen(null); setScenario(withCare({ enabled: false })); }}>Delete</button>
              </div>
            </>}>
            <Bar start={care.onset_age} end={careEnd} color="var(--series-2)" title="Long-term care" selected={open === "care"}
              onDrag={(edge, age) => preview(edge === "end" ? withCare({ duration_years: Math.max(1, age - care.onset_age + 1) })
                : withCare({ onset_age: Math.min(Math.max(age, earliest), careEnd), duration_years: careEnd - Math.min(Math.max(age, earliest), careEnd) + 1 }))}
              onMove={(age) => preview(withCare({ onset_age: Math.min(Math.max(age, earliest), life.horizon) }))}
              onDone={commit} onClick={() => edit.setOpen(open === "care" ? null : "care")} />
          </Row>
        )}
        {!streams.length && !care.enabled && <p className="hint tl-empty">Nothing here yet. Add copays, dental or prescriptions.</p>}
      </Timeline>
      {!covered && (
        <p className="note is-wide">
          There are no Medicare premiums in this plan. They cost about {fmtMoney(MEDICARE_PREMIUMS)} a year{dates ? " for each of you" : ""} from {MEDICARE_AGE}.{" "}
          <button type="button" className="link-action" onClick={() =>
            setScenario(put([...streams, medicarePremiums(), ...(dates ? [medicarePremiums(dates.offset)] : [])]))}>Add them</button>
        </p>
      )}
    </>
  );
}
