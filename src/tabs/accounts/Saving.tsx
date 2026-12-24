import Icon from "../../components/Icon";
import { useState } from "react";
import { A } from "../../assumptions";
import { ContributionsChart } from "../../components/charts";
import { BestChoice } from "../../components/BestChoice";
import { SettingPhases, addSegment } from "../../components/SettingPhases";
import { NumberInput, Section, Working } from "../../components/ui";
import { ACCOUNT_LABELS } from "../../labels";
import { useStore } from "../../store";
import { lifeOf } from "../../timeline";
import type { AccountType, Scenario, WaterfallSegment, WaterfallStep } from "../../types";
import { OrderedList } from "./OrderedList";
import { PoolDot, poolOf } from "./pools";

const overflow = (account: AccountType) => account === "taxable" || account === "cash";

function Steps({ steps, onChange }: { steps: WaterfallStep[]; onChange: (steps: WaterfallStep[]) => void }) {
  const change = (i: number, patch: Partial<WaterfallStep>) => onChange(steps.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <OrderedList items={steps} name={(w) => ACCOUNT_LABELS[w.account]} onChange={onChange}>
      {(w, i) => <>
        <PoolDot pool={poolOf(w.account)} />
        <span className="step-parts">
          <select aria-label="Account" value={w.account} onChange={(e) => {
            const account = e.target.value as AccountType;
            change(i, { account, kind: w.kind === "to_match" && !account.endsWith("401k") ? "max" : w.kind });
          }}>
            {Object.entries(ACCOUNT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="step-kind" aria-label="How much" value={w.kind} onChange={(e) => change(i, { kind: e.target.value as WaterfallStep["kind"] })}>
            {w.account.endsWith("401k") && <option value="to_match">Up to the match</option>}
            <option value="max">{overflow(w.account) ? "Everything left" : "Up to the limit"}</option>
            <option value="fixed">A set amount</option>
          </select>
          {w.kind === "fixed" && <NumberInput money label="Amount a year" value={w.amount ?? 0} step={500} min={0} onChange={(v) => change(i, { amount: v })} />}
        </span>
        <button type="button" className="ghost icon row-remove" aria-label={`Remove step ${i + 1}, ${ACCOUNT_LABELS[w.account]}`} title="Remove"
          onClick={() => onChange(steps.filter((_, j) => j !== i))}><Icon name="x-lg" size={14} /></button>
      </>}
    </OrderedList>
  );
}

export default function Saving({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  const setScenario = useStore((st) => st.setScenario);
  const [chosen, setChosen] = useState(-1);
  const segments = s.waterfall_schedule ?? [];
  const selected = Math.min(chosen, segments.length - 1);
  const steps = selected < 0 ? s.waterfall : segments[selected].steps;
  const setSegments = (waterfall_schedule: WaterfallSegment[]) => setScenario({ ...s, waterfall_schedule });
  const setSteps = (next: WaterfallStep[]) => (selected < 0 ? setScenario({ ...s, waterfall: next })
    : setSegments(segments.map((x, i) => (i === selected ? { ...x, steps: next } : x))));
  const life = lifeOf(s);
  const until = Math.max(s.retirement_age - 1, life.now + 1);
  const add = () => {
    const made = addSegment(segments, { ...life, horizon: until }, false,
      (start_age, before) => ({ start_age, steps: before?.steps ?? s.waterfall }));
    if (made) { setSegments(made.segments); setChosen(made.at); }
  };
  return (
    <>
      <div className="split">
        <Section title="Where savings go" info={A.waterfall}>
          <SettingPhases scenario={s} segments={segments} selected={selected} onSelect={setChosen} onChange={setSegments} tie={false} until={until} />
          {steps.length > 0 ? <Steps steps={steps} onChange={setSteps} /> : <p className="hint">Nothing is saved yet. Add the first account to fill.</p>}
          <div className="row-actions">
            <button type="button" className="ghost add" onClick={() => setSteps([...steps, { account: "taxable", kind: "max" }])}><Icon name="plus" />Step</button>
            <button type="button" className="ghost add" onClick={add}><Icon name="plus" />Change at an age</button>
          </div>
        </Section>
        <Section title="Saved each year" info={A.contributions}>
          {result ? <ContributionsChart result={result} axisMode={axisMode} birthYear={s.profile.birth_year} retirementAge={s.retirement_age}
            at={segments[selected]?.start_age ?? life.now} /> : <Working />}
        </Section>
      </div>
      <BestChoice scenario={s} question="saving" />
    </>
  );
}
