import Icon from "../../components/Icon";
import { useState } from "react";
import { A } from "../../assumptions";
import { AccountFlowsChart } from "../../components/charts";
import { BestChoice } from "../../components/BestChoice";
import { SettingPhases, addSegment } from "../../components/SettingPhases";
import { NumberInput, Section, Working } from "../../components/ui";
import { ACCOUNT_LABELS } from "../../labels";
import { useStore } from "../../store";
import { lifeOf } from "../../timeline";
import type { AccountType, Scenario, WaterfallSegment, WaterfallStep } from "../../types";
import { MoveButtons, moved } from "../../components/MoveButtons";

const overflow = (account: AccountType) => account === "taxable" || account === "cash";

function Steps({ steps, onChange }: { steps: WaterfallStep[]; onChange: (steps: WaterfallStep[]) => void }) {
  const change = (i: number, patch: Partial<WaterfallStep>) => onChange(steps.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <ol className="steps">
      {steps.map((w, i) => (
        <li key={i}>
          <span className="step-number">{i + 1}</span>
          <select aria-label="Account" value={w.account} onChange={(e) => {
            const account = e.target.value as AccountType;
            change(i, { account, kind: w.kind === "to_match" && !account.endsWith("401k") ? "max" : w.kind });
          }}>
            {Object.entries(ACCOUNT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select aria-label="How much" value={w.kind} onChange={(e) => change(i, { kind: e.target.value as WaterfallStep["kind"] })}>
            {w.account.endsWith("401k") && <option value="to_match">Up To The Match</option>}
            <option value="max">{overflow(w.account) ? "Everything Left" : "Up To The Limit"}</option>
            <option value="fixed">A Set Amount</option>
          </select>
          {w.kind === "fixed" && <NumberInput money label="Amount a year" value={w.amount ?? 0} step={500} min={0} onChange={(v) => change(i, { amount: v })} />}
          <MoveButtons at={i} count={steps.length} onMove={(dir) => onChange(moved(steps, i, dir))} />
          <button type="button" className="ghost icon" aria-label="Remove this step" title="Remove"
            onClick={() => onChange(steps.filter((_, j) => j !== i))}><Icon name="x-lg" size={14} /></button>
        </li>
      ))}
    </ol>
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
  const until = Math.max(s.retirement_age - 1, lifeOf(s).now + 1);
  const add = () => {
    const made = addSegment(segments, { ...lifeOf(s), horizon: until }, false,
      (start_age, before) => ({ start_age, steps: before?.steps ?? s.waterfall }));
    if (made) { setSegments(made.segments); setChosen(made.at); }
  };
  return (
    <>
      <Section title="Where Savings Go" info={A.waterfall}
        actions={<button type="button" className="ghost add" onClick={add}>+ Change At An Age</button>}>
        <SettingPhases scenario={s} segments={segments} selected={selected} onSelect={setChosen} onChange={setSegments} tie={false} until={until} />
        <Steps steps={steps} onChange={setSteps} />
        <button type="button" onClick={() => setSteps([...steps, { account: "taxable", kind: "max" }])}>+ Step</button>
      </Section>
      <BestChoice scenario={s} question="saving" />
      <Section title="Money In And Out Of Each Account" info={A.accountFlows}>
        {result ? <AccountFlowsChart result={result} axisMode={axisMode} retirementAge={s.retirement_age} birthYear={s.profile.birth_year} /> : <Working />}
      </Section>
    </>
  );
}
