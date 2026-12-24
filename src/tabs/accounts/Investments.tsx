import Icon from "../../components/Icon";
import { useState, type ReactNode } from "react";
import { A } from "../../assumptions";
import { HistogramChart, WealthFlowsChart } from "../../components/charts";
import { MixEditor, mixLabel, type Mix } from "../../components/MixEditor";
import { SettingPhases, addSegment } from "../../components/SettingPhases";
import { Collapsible, Figures, Section, Working, fmtAbout, fmtPct } from "../../components/ui";
import { POOL_LABELS } from "../../labels";
import { median, percentile } from "../../math";
import { invested } from "../../stage";
import { useStore } from "../../store";
import { lifeOf } from "../../timeline";
import type { PoolAllocations, Scenario } from "../../types";
import { PoolDot } from "./pools";

const INVESTED = ["taxable", "trad", "roth", "hsa"] as const;

export default function Investments({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  const assets = invested(s);
  const fall = result ? median(result.max_drawdown) : 0;
  const growth = result?.median_real_return;
  return (
    <>
      <div className="split">
        <OverallMix scenario={s}>
          <Figures items={[
            { label: "Typical growth", value: growth != null ? fmtPct(growth) : "…", sub: "a year, after inflation" },
            { label: "Worst fall to expect", value: result ? `−${fmtPct(fall, 0)}` : "…",
              sub: assets > 0 ? `−${fmtAbout(fall * assets)} on what you have now` : undefined, info: A.drawdown },
          ]} />
        </OverallMix>
        <Section title="Balance by kind of account" info="The middle outcome of each kind on its own, in today's dollars, so the sum can differ a little from your typical net worth.">
          {result ? <WealthFlowsChart result={result} axisMode={axisMode} birthYear={s.profile.birth_year} retirementAge={s.retirement_age} /> : <Working />}
        </Section>
      </div>
      <AccountMixes scenario={s} />
      <Collapsible title="How deep falls could go" info={A.drawdown}>
        {result ? <div className="split is-even">
          <Figures items={([["Typical", 50], ["1 in 4", 75], ["1 in 10", 90], ["1 in 20", 95]] as const).map(([label, p]) => {
            const drop = percentile(result.max_drawdown, p);
            return { label, value: `−${fmtPct(drop, 0)}`, sub: `−${fmtAbout(drop * assets)} today` };
          })} />
          <HistogramChart values={result.max_drawdown} unit="percent" title="" xTitle="Deepest fall, after inflation" />
        </div> : <Working />}
      </Collapsible>
    </>
  );
}

function OverallMix({ scenario: s, children }: { scenario: Scenario; children: ReactNode }) {
  const setScenario = useStore((st) => st.setScenario);
  const [chosen, setChosen] = useState(-1);
  const segments = s.allocation_schedule ?? [];
  const selected = Math.min(chosen, segments.length - 1);
  const mixAt = (i: number): Mix => (i < 0 ? s.allocation : segments[i].allocation);
  const setMix = (mix: Mix) => setScenario(selected < 0 ? { ...s, allocation: mix }
    : { ...s, allocation_schedule: segments.map((x, i) => (i === selected ? { ...x, allocation: mix } : x)) });
  const add = () => {
    const made = addSegment(segments, lifeOf(s), true, (start_age, before) => ({ start_age, allocation: { ...(before?.allocation ?? s.allocation) } }));
    if (made) { setScenario({ ...s, allocation_schedule: made.segments }); setChosen(made.at); }
  };
  return (
    <Section title="Investment mix"
      info="Used for every account that has no mix of its own. It can change at an age, for example to hold more bonds when you retire. Selling brokerage holdings to change the mix is taxed.">
      <SettingPhases scenario={s} segments={segments} selected={selected} onSelect={setChosen} tie
        onChange={(allocation_schedule) => setScenario({ ...s, allocation_schedule })} sub={(i) => mixLabel(mixAt(i))} />
      <MixEditor mix={mixAt(selected)} onChange={setMix} />
      <div className="row-actions"><button type="button" className="ghost add" onClick={add}><Icon name="plus" />Change at an age</button></div>
      {children}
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
  const add = () => {
    const made = addSegment(segments, lifeOf(s), true, (start_age, before) => ({ start_age, pools: { ...(before?.pools ?? base) } }));
    if (made) { setScenario({ ...s, pool_allocation_schedule: made.segments }); setChosen(made.at); }
  };
  return (
    <Collapsible title="A different mix for some accounts" defaultOpen={used}
      info="For example bonds in the brokerage account, for the years before 59½, and stocks in the Roth. A change at an age replaces all four at once.">
      <SettingPhases scenario={s} segments={segments} selected={selected} onSelect={setChosen} tie
        onChange={(pool_allocation_schedule) => setScenario({ ...s, pool_allocation_schedule })} />
      <div className="account-mixes">
        {INVESTED.map((pool) => (
          <div key={pool} className="own-mix">
            <label className="own-mix-name"><PoolDot pool={pool} /><span>{POOL_LABELS[pool]}</span>
              {!pools[pool] && <span className="detail-word">Same mix as the rest</span>}
              <input type="checkbox" aria-label={`${POOL_LABELS[pool]} has its own mix`} checked={pools[pool] != null}
                onChange={(e) => setPools({ ...pools, [pool]: e.target.checked ? { ...s.allocation } : null })} /></label>
            {pools[pool] && <MixEditor mix={pools[pool]!} onChange={(mix) => setPools({ ...pools, [pool]: mix })} />}
          </div>
        ))}
      </div>
      {used && <div className="row-actions"><button type="button" className="ghost add" onClick={add}><Icon name="plus" />Change at an age</button></div>}
    </Collapsible>
  );
}
