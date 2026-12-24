import { Group, NumberInput, PercentInput, Row } from "../../components/ui";
import { useStore } from "../../store";
import type { Profile, Scenario } from "../../types";

type LifeTable = NonNullable<Profile["life_table"]>;

function LifeTableSelect({ value, onChange }: { value: LifeTable; onChange: (v: LifeTable) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as LifeTable)}>
      <option value="average">Average</option>
      <option value="female">Female</option>
      <option value="male">Male</option>
    </select>
  );
}

export default function Advanced({ scenario: s }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const sim = (patch: Partial<Scenario["sim"]>) => setScenario({ ...s, sim: { ...s.sim, ...patch } });
  const profile = (patch: Partial<Scenario["profile"]>) => setScenario({ ...s, profile: { ...s.profile, ...patch } });
  const market = (patch: Partial<Scenario["market"]>) => setScenario({ ...s, market: { ...s.market, ...patch } });
  const partner = s.partner?.enabled ? s.partner : null;
  return (
    <>
      <p className="hint">Most plans never need these.</p>
      <div className="columns is-tight as-even">
        <Group title="Simulation">
            <Row press label="Futures to try" info="More gives steadier numbers and takes longer.">
              <NumberInput lazy value={s.sim.n_paths} step={500} min={100} max={20000} onChange={(v) => sim({ n_paths: Math.round(v) })} />
            </Row>
            <Row press label="Random seed" info="The same seed always draws the same futures, so two plans can be compared fairly.">
              <NumberInput lazy ungrouped value={s.sim.seed} step={1} min={0} onChange={(v) => sim({ seed: Math.round(v) })} />
            </Row>
            {s.market.mode === "parametric" && <Row press label="Inflation persistence" info="How much of one year's inflation carries into the next, from 0 to 0.95.">
              <NumberInput className="is-age" value={s.inflation.persistence} step={0.05} min={0} max={0.95}
                onChange={(v) => setScenario({ ...s, inflation: { ...s.inflation, persistence: v } })} />
            </Row>}
        </Group>
        <Group title="Age and lifespan">
            <Row press label="Coast until age" info="The age your savings would have to carry you from, if you stopped adding to them today.">
              <NumberInput className="is-age" lazy value={s.sim.coast_target_age} step={1} min={18} max={s.profile.horizon_age} onChange={(v) => sim({ coast_target_age: Math.round(v) })} />
            </Row>
            <Row press label={partner ? "Your life expectancy" : "Life expectancy"}
              info="Used for how likely you are to outlive the money. The success rate always runs to the end of your plan.">
              <LifeTableSelect value={s.profile.life_table ?? "average"} onChange={(life_table) => profile({ life_table })} />
            </Row>
            {partner && <Row press label="Your partner's">
              <LifeTableSelect value={partner.life_table} onChange={(life_table) => setScenario({ ...s, partner: { ...partner, life_table } })} />
            </Row>}
        </Group>
        <Group title="Taxes on investments">
            <Row press label="Stock dividends" info="Paid by stocks in your brokerage account and taxed each year. Part of the stock return, not extra.">
              <PercentInput value={s.market.dividend_yield} step={0.1} min={0} onChange={(v) => market({ dividend_yield: v })} />
            </Row>
            <Row press label="Bond interest" info="Paid by bonds in your brokerage account and taxed as income each year. Part of the bond return, not extra. This is why bonds usually belong in a traditional account.">
              <PercentInput value={s.market.bond_yield ?? 0.04} step={0.1} min={0} onChange={(v) => market({ bond_yield: v })} />
            </Row>
            <Row press label="State taxes Social Security" info="Most states do not.">
              <input type="checkbox" checked={s.profile.state_taxes_ss ?? false} onChange={(e) => profile({ state_taxes_ss: e.target.checked })} />
            </Row>
        </Group>
      </div>
    </>
  );
}
