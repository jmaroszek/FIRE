import { useState } from "react";
import { A } from "../../assumptions";
import { AccessibilityChart, WithdrawalsChart } from "../../components/charts";
import { Choice, Group, NumberInput, PercentInput, Row, Section, Working } from "../../components/ui";
import { PENALTY_FREE_AGE, PENALTY_FREE_AGE_LABEL } from "../../constants";
import { SOURCE_LABELS } from "../../labels";
import { useStore } from "../../store";
import type { Scenario, WithdrawalSource } from "../../types";
import { OrderedList } from "./OrderedList";
import { PoolDot, poolOf } from "./pools";

const EARLY: WithdrawalSource[] = ["cash", "taxable", "roth_basis", "roth_matured_conversions"];
const LATE: WithdrawalSource[] = ["cash", "taxable", "trad", "hsa", "roth_matured_conversions", "roth_basis", "roth_earnings"];

/** The ways to say how far to fill a tax bracket. */
export const BRACKETS = [
  { value: "std_deduction", label: "No tax at all" }, { value: "10", label: "10% bracket" },
  { value: "12", label: "12% bracket" }, { value: "22", label: "22% bracket" },
] as const;

export default function Withdrawals({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  const setScenario = useStore((st) => st.setScenario);
  const policy = s.withdrawal_policy;
  const set = (patch: Partial<Scenario["withdrawal_policy"]>) => setScenario({ ...s, withdrawal_policy: { ...policy, ...patch } });
  const setHsa = (patch: Partial<Scenario["hsa"]>) => setScenario({ ...s, hsa: { ...s.hsa, ...patch } });
  const now = s.sim.start_year - s.profile.birth_year;
  const start = Math.max(s.retirement_age, now);
  const late = now >= PENALTY_FREE_AGE;
  // open on the order that is used first
  const [era, setEra] = useState<"order" | "late_order">(start < PENALTY_FREE_AGE ? "order" : "late_order");
  const which = late ? "late_order" : era;
  const list = which === "order" ? (policy.order ?? EARLY).filter((x) => EARLY.includes(x)) : policy.late_order ?? LATE;
  const chart = { axisMode, birthYear: s.profile.birth_year, retirementAge: start };

  return (
    <>
      <div className="split">
        <Section title="What is spent first" info={A.policy}
          actions={!late && <Choice label="Which years this order is for" value={era} onChange={setEra}
            options={[{ value: "order", label: `Before ${PENALTY_FREE_AGE_LABEL}` }, { value: "late_order", label: `From ${PENALTY_FREE_AGE_LABEL}` }]} />}>
          <OrderedList items={list} name={(x) => SOURCE_LABELS[x]} onChange={(next) => set({ [which]: next })}>
            {(source) => <>
              <PoolDot pool={poolOf(source)} />
              <span className="order-name">{SOURCE_LABELS[source]}</span>
            </>}
          </OrderedList>
          <div className="settings">
            <Row press label="Cash never spent" info="Withdrawals never take cash below this amount.">
              <NumberInput money value={policy.cash_buffer} step={1000} min={0} onChange={(v) => set({ cash_buffer: v })} />
            </Row>
          </div>
        </Section>
        <Section title="Taken out each year" info={A.withdrawals}>
          {result ? <WithdrawalsChart result={result} {...chart} at={which === "order" ? start : Math.max(PENALTY_FREE_AGE, start)} /> : <Working />}
        </Section>
      </div>
      <div className="split is-even">
        <Group title="Rules">
            <Row press label={`Taxes from ${PENALTY_FREE_AGE_LABEL}`}
              info="Follow the order uses up traditional money before Roth. Fill a bracket takes from traditional only up to a tax bracket each year, then from Roth. Roth conversions use whatever room is left in it.">
              <select value={policy.mode ?? "priority"} onChange={(e) => set({ mode: e.target.value as typeof policy.mode })}>
                <option value="priority">Follow the order</option>
                <option value="bracket_filled">Fill a bracket</option>
              </select>
            </Row>
            {policy.mode === "bracket_filled" && <Row press label="Fill up to">
              <select value={policy.bracket_top ?? "12"} onChange={(e) => set({ bracket_top: e.target.value as typeof policy.bracket_top })}>
                {BRACKETS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                <option value="custom">An income</option>
              </select>
            </Row>}
            {policy.mode === "bracket_filled" && policy.bracket_top === "custom" && <Row press label="Taxable income">
              <NumberInput money value={policy.custom_top ?? 0} step={1000} min={0} onChange={(v) => set({ custom_top: v })} />
            </Row>}
            {!late && <Row press label={`Traditional before ${PENALTY_FREE_AGE_LABEL}`} info={A.earlyAccess}>
              <select value={policy.early_access ?? "none"} onChange={(e) => set({ early_access: e.target.value as typeof policy.early_access })}>
                <option value="none">Leave it alone</option>
                <option value="rule_of_55">Rule of 55</option>
                <option value="sepp">72(t) payments</option>
              </select>
            </Row>}
            {!late && policy.early_access === "sepp" && <>
              <Row press label="Share making payments" info="The payment account cannot do Roth conversions, so the rest stays free for them.">
                <PercentInput value={policy.sepp_share ?? 0.5} step={5} min={0} max={100} onChange={(v) => set({ sepp_share: v })} />
              </Row>
              <Row press label="Payment rate" info="Used to size the level payment. The IRS allows up to 5%, or 120% of the federal mid-term rate if that is higher.">
                <PercentInput value={policy.sepp_rate ?? 0.05} step={0.5} min={0} max={10} onChange={(v) => set({ sepp_rate: v })} />
              </Row>
            </>}
            {!late && <Row press label="Pay the penalty if nothing is left" info="Takes traditional money early, with the 10% penalty, rather than miss a year. Needing it in retirement still counts as a failure.">
              <input type="checkbox" checked={policy.allow_early_trad_with_penalty} onChange={(e) => set({ allow_early_trad_with_penalty: e.target.checked })} /></Row>}
          </Group>
        <Group title="HSA" info={A.hsa}>
            <Row press label="Coverage">
              <select value={s.hsa.coverage} onChange={(e) => setHsa({ coverage: e.target.value as Scenario["hsa"]["coverage"] })}>
                <option value="self_only">Just me</option>
                <option value="family">Family</option>
              </select>
            </Row>
            <Row press label="Medical costs paid from it" info="The rest is paid out of pocket, so the HSA can grow.">
              <PercentInput value={s.hsa.utilization} step={5} min={0} max={100} onChange={(v) => setHsa({ utilization: v })} />
            </Row>
            <Row press label="Kept in cash" info={A.hsaBuffer}>
              <NumberInput money value={s.hsa.cash_buffer} step={500} min={0} onChange={(v) => setHsa({ cash_buffer: v })} />
            </Row>
          </Group>
      </div>
      {start < PENALTY_FREE_AGE && <Section title={`What you can reach before ${PENALTY_FREE_AGE_LABEL}`} info={A.accessibility}>
        {result ? <AccessibilityChart result={result} {...chart} /> : <Working />}
      </Section>}
    </>
  );
}
