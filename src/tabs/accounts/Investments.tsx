import { useState } from "react";
import { A } from "../../assumptions";
import { HistogramChart, WealthFlowsChart } from "../../components/charts";
import { MixEditor, mixLabel, type Mix } from "../../components/MixEditor";
import { SettingPhases, addSegment } from "../../components/SettingPhases";
import { Collapsible, Figures, Section, Switch, Working, fmtAbout, fmtPct } from "../../components/ui";
import { POOL_LABELS } from "../../labels";
import { median, percentile } from "../../math";
import { currentSpending, invested } from "../../stage";
import { useStore } from "../../store";
import { lifeOf } from "../../timeline";
import type { PoolAllocations, Scenario } from "../../types";

const INVESTED = ["taxable", "trad", "roth", "hsa"] as const;

export default function Investments({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  const assets = invested(s);
  const ending = result ? result.fan.real.p50[result.fan.real.p50.length - 1] : 0;
  const fall = result ? median(result.max_drawdown) : 0;
  return (
    <>
      <Figures items={[
        { label: `Typical Balance At ${s.profile.horizon_age}`, value: result ? fmtAbout(ending) : "…", sub: "in today's dollars" },
        // measured against almost nothing, a multiple says nothing
        ...(assets > currentSpending(s) ? [{ label: "Growth", value: result ? `${(ending / assets).toFixed(1)}×` : "…", sub: "what you have now" }] : []),
        { label: "Worst Fall To Expect", value: result ? fmtPct(fall, 0) : "…", sub: `${fmtAbout(fall * assets)} of what you have now`, info: A.drawdown },
      ]} />
      <OverallMix scenario={s} />
      <AccountMixes scenario={s} />
      <Section title="Balance By Kind Of Account" info="The middle outcome, in today's dollars.">
        {result ? <WealthFlowsChart result={result} axisMode={axisMode} /> : <Working />}
      </Section>
      <Collapsible title="How Deep Falls Could Go" info={A.drawdown}>
        {result ? <>
          <Figures items={([["Typical", 50], ["1 In 4", 75], ["1 In 10", 90], ["1 In 20", 95]] as const).map(([label, p]) => {
            const drop = percentile(result.max_drawdown, p);
            return { label, value: `−${fmtPct(drop, 0)}`, sub: `−${fmtAbout(drop * assets)} today` };
          })} />
          <HistogramChart values={result.max_drawdown} unit="percent" color="rgba(210,153,34,0.55)" title="" xTitle="Deepest fall, after inflation" />
        </> : <Working />}
      </Collapsible>
    </>
  );
}

function OverallMix({ scenario: s }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const [chosen, setChosen] = useState(-1);
  const segments = s.allocation_schedule ?? [];
  const selected = Math.min(chosen, segments.length - 1);
  const mixAt = (i: number): Mix => (i < 0 ? s.allocation : segments[i].allocation);
  const setMix = (mix: Mix) => setScenario(selected < 0 ? { ...s, allocation: mix }
    : { ...s, allocation_schedule: segments.map((x, i) => (i === selected ? { ...x, allocation: mix } : x)) });
  return (
    <Section title="Investment Mix"
      info="Used for every account that has no mix of its own. It can change at an age, for example to hold more bonds when you retire. Selling brokerage holdings to change the mix is taxed."
      actions={<button type="button" className="ghost add" onClick={() => {
        const made = addSegment(segments, lifeOf(s), true, (start_age, before) => ({ start_age, allocation: { ...(before?.allocation ?? s.allocation) } }));
        if (made) { setScenario({ ...s, allocation_schedule: made.segments }); setChosen(made.at); }
      }}>+ Change At An Age</button>}>
      <SettingPhases scenario={s} segments={segments} selected={selected} onSelect={setChosen} tie
        onChange={(allocation_schedule) => setScenario({ ...s, allocation_schedule })} sub={(i) => mixLabel(mixAt(i))} />
      <MixEditor mix={mixAt(selected)} onChange={setMix} />
    </Section>
  );
}

function AccountMixes({ scenario: s }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const [chosen, setChosen] = useState(-1);
  const segments = s.pool_allocation_schedule ?? [];
  const selected = Math.min(chosen, segments.length - 1);
  const base = s.pool_allocations ?? {};
  const pools = selected < 0 ? base : segments[selected].pools;
  const setPools = (next: PoolAllocations) => setScenario(selected < 0 ? { ...s, pool_allocations: next }
    : { ...s, pool_allocation_schedule: segments.map((x, i) => (i === selected ? { ...x, pools: next } : x)) });
  const used = segments.length > 0 || INVESTED.some((p) => base[p]);
  return (
    <Collapsible title="Different Mix For Some Accounts" defaultOpen={used}
      info="For example bonds in the brokerage account, for the years before 59½, and stocks in the Roth. A change at an age replaces all four at once."
      actions={<button type="button" className="ghost add" onClick={() => {
        const made = addSegment(segments, lifeOf(s), true, (start_age, before) => ({ start_age, pools: { ...(before?.pools ?? base) } }));
        if (made) { setScenario({ ...s, pool_allocation_schedule: made.segments }); setChosen(made.at); }
      }}>+ Change At An Age</button>}>
      <SettingPhases scenario={s} segments={segments} selected={selected} onSelect={setChosen} tie
        onChange={(pool_allocation_schedule) => setScenario({ ...s, pool_allocation_schedule })} />
      <div className="account-mixes">
        {INVESTED.map((pool) => (
          <div key={pool}>
            <Switch label={`${POOL_LABELS[pool]} Has Its Own Mix`} checked={pools[pool] != null}
              onChange={(own) => setPools({ ...pools, [pool]: own ? { ...s.allocation } : null })} />
            {pools[pool] && <MixEditor mix={pools[pool]!} onChange={(mix) => setPools({ ...pools, [pool]: mix })} />}
          </div>
        ))}
      </div>
    </Collapsible>
  );
}
