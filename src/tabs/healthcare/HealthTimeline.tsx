// Everything healthcare costs, on one scale of ages: what each year comes to, then a row for
// each cost, in the order that life brings them.

import React, { useState } from "react";
import { A } from "../../assumptions";
import { RowName, StreamRow, type Edit } from "../../components/StreamRow";
import { Axis, Bar, Row, Timeline, type Scale } from "../../components/Timeline";
import { Field, NumberInput, PercentInput, Switch, fmtAbout, fmtMoney } from "../../components/ui";
import type { useDraft } from "../../components/useDraft";
import { MEDICARE_AGE } from "../../constants";
import { fmtShort } from "../../format";
import { DEFAULT_CARE, coverOf, growthBy, isMedicare, type HealthYear } from "../../healthcare";
import { partnerDates } from "../../partner";
import { MEDICARE_PREMIUMS, TYPICAL_COSTS, medicarePremiums } from "../../quickPlan";
import { useStore } from "../../store";
import { lanesOf, lifeOf, phasesOf, type Lane } from "../../timeline";
import type { ExpenseStream, LTCConfig, Scenario } from "../../types";
import HealthChart, { type Mark } from "./HealthChart";
import { colorOf } from "./kinds";

/** Median US prices in 2024. */
const CARE_PRICES = [
  { label: "Help at home", cost: 75_000 }, { label: "Assisted living", cost: 70_000 },
  { label: "Nursing home, shared room", cost: 95_000 }, { label: "Nursing home, own room", cost: 120_000 },
];

interface RowProps { edit: Edit; scale: Scale; years: HealthYear[] }

export default function HealthTimeline({ draft, years }: { draft: ReturnType<typeof useDraft>; years: HealthYear[] }) {
  const save = useStore((st) => st.setScenario);
  const axisMode = useStore((st) => st.axisMode);
  const { plan: s, preview, commit } = draft;
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const life = lifeOf(s);
  const label = (age: number) => String(axisMode === "age" ? age : s.profile.birth_year + age);
  // the two dates that matter to healthcare, in place of the plan's own phases
  const working = life.retire > life.now && life.retire <= life.horizon;
  const medicare = life.now < MEDICARE_AGE && MEDICARE_AGE <= life.horizon;
  const phase = (start: number, name: string, kind: "retired" | "own") => ({ ...life, start, end: life.horizon, name, kind, index: null });
  const scale: Scale = { ...life, label, phases: [phasesOf(s)[0],
    ...(working ? [phase(life.retire, "Retired", "retired")] : []),
    ...(medicare && life.retire !== MEDICARE_AGE ? [phase(MEDICARE_AGE, "Medicare", "own")] : [])] };
  const marks: Mark[] = [
    ...(working ? [{ age: life.retire, label: `Retire ${label(life.retire)}` }] : []),
    ...(medicare ? [{ age: MEDICARE_AGE, label: `Medicare ${label(MEDICARE_AGE)}` }] : []),
  ].sort((a, b) => a.age - b.age);
  const both = marks.length === 2 && marks[0].age === marks[1].age
    ? [{ age: marks[0].age, label: `Retire and Medicare ${label(marks[0].age)}` }] : marks;

  const edit: Edit = { s, save, preview, commit, open, setOpen: (key) => { setAdded(null); setOpen(key); } };
  const streams = s.medical_streams ?? [];
  const put = (medical_streams: ExpenseStream[]) => ({ ...s, medical_streams });
  const lanes = lanesOf(streams, life);
  const stream = (lane: Lane<ExpenseStream>, color: string) => {
    const id = `medical-${lane.parts[0].index}`;
    const mine = new Set(lane.parts.map((p) => p.index));
    return (
      <StreamRow key={id} id={id} edit={edit} lane={lane} items={streams} put={put} color={color} step={250} isNew={added === id}
        copy={(x) => ({ ...x, id: null })} remove={() => save(put(streams.filter((_, i) => !mine.has(i))))}
        extra={<Field label="Rises faster than inflation by" info={A.cpiPlus}>
          <PercentInput value={lane.parts[0].item.extra_inflation} step={0.25}
            onChange={(v) => save(put(streams.map((x, i) => (mine.has(i) ? { ...x, extra_inflation: v } : x))))} />
        </Field>} />
    );
  };
  const covered = [...streams, ...s.expense_streams].some(isMedicare);
  const partner = partnerDates(s);

  return (
    <Timeline scale={scale} className="health-timeline" onEscape={() => edit.setOpen(null)}>
      <HealthChart years={years} marks={both} label={label} at={axisMode === "age" ? "At" : "In"} />
      <Row name={null} className="tl-axis"><Axis /></Row>
      {lanes.filter((l) => !isMedicare(l.parts[0].item)).map((l) => stream(l, colorOf("care")))}
      <OwnInsuranceRow edit={edit} scale={scale} years={years} />
      {lanes.filter((l) => isMedicare(l.parts[0].item)).map((l) => stream(l, colorOf("medicare")))}
      {!covered && life.horizon >= MEDICARE_AGE && (
        <Missing scale={scale} name="Medicare premiums" from={Math.max(MEDICARE_AGE, life.now)} to={life.horizon}
          note={`About ${fmtMoney(MEDICARE_PREMIUMS)} a year${partner ? " for each of you" : ""}`}
          onAdd={() => save(put([...streams, medicarePremiums(), ...(partner ? [medicarePremiums(partner.offset)] : [])]))} />
      )}
      {life.horizon >= MEDICARE_AGE && <SurchargeRow edit={edit} scale={scale} years={years} />}
      <LongTermCareRow edit={edit} scale={scale} years={years} />
      <div className="health-add">
        <button type="button" className="ghost add" onClick={() => {
          save(put([...streams, { name: streams.length ? `Medical cost ${streams.length + 1}` : "Out-of-pocket medical", annual: 1_000,
            inflates: true, extra_inflation: 0, is_medical: false, essential: true }]));
          setAdded(`medical-${streams.length}`); setOpen(`medical-${streams.length}`);
        }}>+ Medical cost</button>
      </div>
    </Timeline>
  );
}

const place = (scale: Scale, from: number, to: number): React.CSSProperties => {
  const all = scale.horizon + 1 - scale.now;
  return { left: `${((from - scale.now) / all) * 100}%`, width: `${((to + 1 - from) / all) * 100}%` };
};

/** Quiet words on the track, beside years that are too few to hold them. */
function Beside({ scale, age, pastAge, children }: { scale: Scale; age: number; /** Leaves room for the bar's own age. */ pastAge?: boolean; children: React.ReactNode }) {
  const left = ((age - scale.now) / (scale.horizon + 1 - scale.now)) * 100;
  return <span className="health-beside" style={{ right: `calc(${100 - left}% + ${pastAge ? 34 : 10}px)` }}>{children}</span>;
}

/** A cost most plans need and this one leaves out, shown where it would go. */
function Missing(props: { scale: Scale; name: string; from: number; to: number; note: string; onAdd: () => void }) {
  const { scale, from, to } = props;
  const wide = (to + 1 - from) / (scale.horizon + 1 - scale.now) > 0.25;
  return (
    <Row className="health-missing" name={<span className="health-missing-name">{props.name}</span>}
      amount={<button type="button" className="ghost add" aria-label={`Add ${props.name}`} onClick={props.onAdd}>+ Add</button>}>
      <span className="health-outline" style={place(scale, from, to)}>{wide && props.note}</span>
      {!wide && <Beside scale={scale} age={from}>{props.note}</Beside>}
    </Row>
  );
}

/** Insurance you buy between your last job and Medicare. */
function OwnInsuranceRow({ edit, scale, years }: RowProps) {
  const { s, save, preview } = edit;
  const { aca, conversion_rule: rule } = s;
  const { jobsEnd, from, last, longer } = coverOf(s);
  if (jobsEnd > last || jobsEnd > scale.horizon) return null;
  const to = Math.min(last, scale.horizon);
  const plan = (patch: Partial<Scenario["aca"]>) => ({ ...s, aca: { ...aca, ...patch } });
  // starting right away means following the last job if that date moves
  const startAt = (age: number) => plan({ coverage_start_age: age <= jobsEnd ? 0 : Math.min(age, last) });
  const latest = Math.max(MEDICARE_AGE, aca.coverage_end_age);
  const endAt = (age: number) => plan({ coverage_end_age: Math.min(Math.max(age + 1 - longer, from + 1 - longer), latest) });
  const partner = s.partner?.enabled;
  const typical = TYPICAL_COSTS[partner ? "two" : "one"].healthPremium;
  if (!aca.enabled) {
    return <Missing scale={scale} name="Own insurance" from={jobsEnd} to={to} note={`About ${fmtMoney(typical)} a year before any help`}
      onAdd={() => { save(plan({ enabled: true, actual_annual: aca.actual_annual || typical, benchmark_annual: aca.benchmark_annual || typical })); edit.setOpen("own"); }} />;
  }
  const helped = years.filter((y) => y.subsidy > 1);
  const help = helped.reduce((sum, y) => sum + y.subsidy, 0) / Math.max(helped.length, 1);
  const wide = (to + 1 - from) / years.length > 0.16;
  const says = helped.length ? `${fmtShort(Number(help.toPrecision(2)))} a year in help` : "No subsidy";
  const toggle = () => edit.setOpen(edit.open === "own" ? null : "own");
  return (
    <Row open={edit.open === "own"} name={<RowName id="own" edit={edit}>Own insurance</RowName>}
      amount={<NumberInput money value={aca.actual_annual} step={500} min={0} label="Your own insurance, a year before any help"
        onChange={(v) => save(plan({ actual_annual: v }))} />}
      detail={<>
        <div className="detail-name">
          <Field label="Price before help" info={`What the plan you expect to buy costs in a year.${partner ? " Enter the price for two." : ""}`}>
            <NumberInput money value={aca.actual_annual} step={500} min={0} onChange={(v) => save(plan({ actual_annual: v }))} />
          </Field>
          <Field label="Silver plan near you" info={`The yearly price of the second-cheapest Silver plan where you live, called the benchmark. It sets how much help you can get. HealthCare.gov lists it.${partner ? " Enter the price for two." : ""}`}>
            <NumberInput money value={aca.benchmark_annual} step={500} min={0} onChange={(v) => save(plan({ benchmark_annual: v }))} />
          </Field>
          <Field label="From age" info="Later than your last job if something else covers you until then.">
            <NumberInput className="is-age" lazy value={from} step={1} min={jobsEnd} max={last} onChange={(v) => save(startAt(Math.round(v)))} />
          </Field>
          <Field label="Through age" info={`Medicare takes over at 65${longer ? ", counted here for the younger of you" : ""}.`}>
            <NumberInput className="is-age" lazy value={last} step={1} min={from} max={latest - 1 + longer} onChange={(v) => save(endAt(Math.round(v)))} />
          </Field>
          <Field label="Subsidy rules" info={A.aca}>
            <select value={aca.subsidy_rules ?? "current_law"} onChange={(e) => save(plan({ subsidy_rules: e.target.value as "current_law" | "enhanced" }))}>
              <option value="current_law">Today's law</option>
              <option value="enhanced">2021 to 2025 rules return</option>
            </select>
          </Field>
        </div>
        <div className="detail-actions">
          {rule.kind !== "none" && (aca.subsidy_rules ?? "current_law") === "current_law" && (
            <Switch label="Keep Roth conversions under the subsidy's income limit" checked={rule.protect_aca_subsidy ?? false}
              onChange={(protect_aca_subsidy) => save({ ...s, conversion_rule: { ...rule, protect_aca_subsidy } })} />
          )}
          <button type="button" className="ghost danger" onClick={() => { edit.setOpen(null); save(plan({ enabled: false })); }}>Delete</button>
        </div>
      </>}>
      <Bar start={from} end={to} color={colorOf("own")} label={wide ? says : undefined} selected={edit.open === "own"}
        title={`Your own insurance: ${fmtMoney(aca.actual_annual)} a year before help, ${says.toLowerCase()}`}
        onDrag={(edge, age) => preview(edge === "start" ? startAt(age) : endAt(age))} onDone={edit.commit} onClick={toggle} />
      {!wide && <Beside scale={scale} age={from} pastAge>{says}</Beside>}
    </Row>
  );
}

/** What Medicare adds for a high income. The engine works it out, so there is nothing to type. */
function SurchargeRow({ edit, scale, years }: RowProps) {
  const { s, save } = edit;
  const on = s.irmaa.enabled;
  const paid = years.filter((y) => y.surcharge > 1);
  const most = Math.max(0, ...paid.map((y) => y.surcharge));
  // one bar for each run of years
  const runs = paid.reduce<[number, number][]>((all, y) => {
    const open = all[all.length - 1];
    if (open && open[1] === y.age - 1) open[1] = y.age; else all.push([y.age, y.age]);
    return all;
  }, []);
  const toggle = () => edit.setOpen(edit.open === "surcharge" ? null : "surcharge");
  return (
    <Row open={edit.open === "surcharge"} name={<RowName id="surcharge" edit={edit}>Income surcharge</RowName>}
      amount={<span className="tl-fixed">{!on ? "Off" : paid.length ? `up to ${fmtAbout(most)}` : "None"}</span>}
      detail={
        <div className="detail-actions">
          <Switch label="Count the surcharge" checked={on} info={A.irmaa}
            onChange={(enabled) => save({ ...s, irmaa: { ...s.irmaa, enabled } })} />
          <span className="detail-word">{!on ? "Premiums stay at the standard price, whatever your income."
            : paid.length ? "Worked out from your income two years before, in a typical future." : "In a typical future your income stays below it."}</span>
        </div>
      }>
      {runs.map(([start, end]) => (
        <Bar key={start} start={start} end={end} color={colorOf("medicare")} soft selected={edit.open === "surcharge"}
          title={`Medicare surcharge: up to ${fmtAbout(most)} a year`} onClick={toggle} />
      ))}
      {on && !paid.length && <span className="health-outline is-empty" style={place(scale, Math.max(MEDICARE_AGE, scale.now), scale.horizon)} />}
    </Row>
  );
}

/** Help at home or a nursing home late in life. */
function LongTermCareRow({ edit, scale }: RowProps) {
  const { s, save, preview } = edit;
  const care = s.ltc ?? DEFAULT_CARE;
  const plan = (patch: Partial<LTCConfig>) => ({ ...s, ltc: { ...care, ...patch } });
  const earliest = Math.max(s.retirement_age, scale.now);
  const last = care.onset_age + care.duration_years - 1;
  if (!care.enabled) {
    const from = Math.min(Math.max(care.onset_age, earliest), scale.horizon);
    const cost = care.annual_cost || CARE_PRICES[0].cost;
    return <Missing scale={scale} name="Long-term care" from={from} to={Math.min(from + care.duration_years - 1, scale.horizon)}
      note={`About ${fmtMoney(cost)} a year`}
      onAdd={() => { save(plan({ enabled: true, onset_age: from, annual_cost: cost })); edit.setOpen("care"); }} />;
  }
  const startAt = (age: number) => Math.min(Math.max(age, earliest), last);
  const then = care.annual_cost * growthBy(s, care.extra_inflation, care.onset_age);
  return (
    <Row open={edit.open === "care"} name={<RowName id="care" edit={edit}>Long-term care</RowName>}
      amount={<NumberInput money label="Long-term care, a year at today's price" value={care.annual_cost} step={5000} min={0} onChange={(v) => save(plan({ annual_cost: v }))} />}
      detail={<>
        <div className="detail-name">
          <Field label="Typical prices today" info={A.ltc}>
            <select value={CARE_PRICES.some((c) => c.cost === care.annual_cost) ? care.annual_cost : ""}
              onChange={(e) => { if (e.target.value) save(plan({ annual_cost: Number(e.target.value) })); }}>
              <option value="">Your own figure</option>
              {CARE_PRICES.map((c) => <option key={c.label} value={c.cost}>{c.label}, {fmtMoney(c.cost)}</option>)}
            </select>
          </Field>
          <Field label="From age">
            <NumberInput className="is-age" lazy value={care.onset_age} step={1} min={earliest} max={scale.horizon} onChange={(v) => save(plan({ onset_age: Math.round(v) }))} />
          </Field>
          <Field label="For">
            <NumberInput lazy value={care.duration_years} step={1} min={1} max={30} suffix="years" onChange={(v) => save(plan({ duration_years: Math.round(v) }))} />
          </Field>
          <Field label="Rises faster than inflation by" info={A.cpiPlus}>
            <PercentInput value={care.extra_inflation} step={0.25} onChange={(v) => save(plan({ extra_inflation: v }))} />
          </Field>
          <button type="button" className="ghost danger" onClick={() => { edit.setOpen(null); save(plan({ enabled: false })); }}>Delete</button>
        </div>
      </>}>
      <Bar start={care.onset_age} end={last} color={colorOf("longTerm")} selected={edit.open === "care"} title={`Long-term care: ${fmtMoney(care.annual_cost)} a year at today's price`}
        onDrag={(edge, age) => preview(edge === "end" ? plan({ duration_years: Math.max(1, age - care.onset_age + 1) })
          : plan({ onset_age: startAt(age), duration_years: last - startAt(age) + 1 }))}
        onMove={(age) => preview(plan({ onset_age: Math.min(Math.max(age, earliest), scale.horizon) }))}
        onDone={edit.commit} onClick={() => edit.setOpen(edit.open === "care" ? null : "care")} />
      {then > care.annual_cost * 1.05 && care.onset_age <= scale.horizon && (
        <Beside scale={scale} age={care.onset_age} pastAge>{fmtShort(Number(then.toPrecision(3)))} a year by then</Beside>
      )}
    </Row>
  );
}
