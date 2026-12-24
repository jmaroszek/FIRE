import { useState } from "react";
import { A } from "../../assumptions";
import { AccessibilityChart, WithdrawalsChart } from "../../components/charts";
import { Choice, NumberInput, PercentInput, Section, Working } from "../../components/ui";
import { PENALTY_FREE_AGE, PENALTY_FREE_AGE_LABEL } from "../../constants";
import { SOURCE_LABELS } from "../../labels";
import { useStore } from "../../store";
import type { Scenario, WithdrawalSource } from "../../types";
import { OrderedList } from "./OrderedList";
import { PoolDot, poolOf } from "./pools";
import { Setting, SettingSwitch, Settings } from "./Settings";

const EARLY: WithdrawalSource[] = ["cash", "taxable", "roth_basis", "roth_matured_conversions"];
const LATE: WithdrawalSource[] = ["cash", "taxable", "trad", "hsa", "roth_matured_conversions", "roth_basis", "roth_earnings"];

/** The ways to say how far to fill a tax bracket. */
export const BRACKETS = [
  { value: "std_deduction", label: "No Tax At All" }, { value: "10", label: "10% Bracket" },
  { value: "12", label: "12% Bracket" }, { value: "22", label: "22% Bracket" },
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
        <Section title="What Is Spent First" info={A.policy}
          actions={!late && <Choice label="Which years this order is for" value={era} onChange={setEra}
            options={[{ value: "order", label: `Before ${PENALTY_FREE_AGE_LABEL}` }, { value: "late_order", label: `From ${PENALTY_FREE_AGE_LABEL}` }]} />}>
          <OrderedList items={list} name={(x) => SOURCE_LABELS[x]} onChange={(next) => set({ [which]: next })}>
            {(source) => <>
              <PoolDot pool={poolOf(source)} />
              <span className="order-name">{SOURCE_LABELS[source]}</span>
            </>}
          </OrderedList>
          <Settings>
            <Setting label="Cash Never Spent" info="Withdrawals never take cash below this amount.">
              <NumberInput money value={policy.cash_buffer} step={1000} min={0} onChange={(v) => set({ cash_buffer: v })} />
            </Setting>
          </Settings>
        </Section>
        <Section title="Taken Out Each Year" info={A.withdrawals}>
          {result ? <WithdrawalsChart result={result} {...chart} at={which === "order" ? start : Math.max(PENALTY_FREE_AGE, start)} /> : <Working />}
        </Section>
      </div>
      <div className="split is-even">
        <Section title="Rules">
          <Settings>
            <Setting label={`Taxes From ${PENALTY_FREE_AGE_LABEL}`}
              info="Follow The Order uses up traditional money before Roth. Fill A Bracket takes from traditional only up to a tax bracket each year, then from Roth. Roth conversions use whatever room is left in it.">
              <select value={policy.mode ?? "priority"} onChange={(e) => set({ mode: e.target.value as typeof policy.mode })}>
                <option value="priority">Follow The Order</option>
                <option value="bracket_filled">Fill A Bracket</option>
              </select>
            </Setting>
            {policy.mode === "bracket_filled" && <Setting label="Fill Up To">
              <select value={policy.bracket_top ?? "12"} onChange={(e) => set({ bracket_top: e.target.value as typeof policy.bracket_top })}>
                {BRACKETS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                <option value="custom">An Income</option>
              </select>
            </Setting>}
            {policy.mode === "bracket_filled" && policy.bracket_top === "custom" && <Setting label="Taxable Income">
              <NumberInput money value={policy.custom_top ?? 0} step={1000} min={0} onChange={(v) => set({ custom_top: v })} />
            </Setting>}
            {!late && <Setting label={`Traditional Before ${PENALTY_FREE_AGE_LABEL}`} info={A.earlyAccess}>
              <select value={policy.early_access ?? "none"} onChange={(e) => set({ early_access: e.target.value as typeof policy.early_access })}>
                <option value="none">Leave It Alone</option>
                <option value="rule_of_55">Rule Of 55</option>
                <option value="sepp">72(t) Payments</option>
              </select>
            </Setting>}
            {!late && policy.early_access === "sepp" && <>
              <Setting label="Share Making Payments" info="The payment account cannot do Roth conversions, so the rest stays free for them.">
                <PercentInput value={policy.sepp_share ?? 0.5} step={5} min={0} max={100} onChange={(v) => set({ sepp_share: v })} />
              </Setting>
              <Setting label="Payment Rate" info="Used to size the level payment. The IRS allows up to 5%, or 120% of the federal mid-term rate if that is higher.">
                <PercentInput value={policy.sepp_rate ?? 0.05} step={0.5} min={0} max={10} onChange={(v) => set({ sepp_rate: v })} />
              </Setting>
            </>}
            {!late && <SettingSwitch label="Pay The Penalty If Nothing Is Left" checked={policy.allow_early_trad_with_penalty}
              onChange={(v) => set({ allow_early_trad_with_penalty: v })}
              info="Takes traditional money early, with the 10% penalty, rather than miss a year. Needing it in retirement still counts as a failure." />}
          </Settings>
        </Section>
        <Section title="HSA" info={A.hsa}>
          <Settings>
            <Setting label="Coverage">
              <select value={s.hsa.coverage} onChange={(e) => setHsa({ coverage: e.target.value as Scenario["hsa"]["coverage"] })}>
                <option value="self_only">Just Me</option>
                <option value="family">Family</option>
              </select>
            </Setting>
            <Setting label="Medical Costs Paid From It" info="The rest is paid out of pocket, so the HSA can grow.">
              <PercentInput value={s.hsa.utilization} step={5} min={0} max={100} onChange={(v) => setHsa({ utilization: v })} />
            </Setting>
            <Setting label="Kept In Cash" info={A.hsaBuffer}>
              <NumberInput money value={s.hsa.cash_buffer} step={500} min={0} onChange={(v) => setHsa({ cash_buffer: v })} />
            </Setting>
          </Settings>
        </Section>
      </div>
      {start < PENALTY_FREE_AGE && <Section title={`What You Can Reach Before ${PENALTY_FREE_AGE_LABEL}`} info={A.accessibility}>
        {result ? <AccessibilityChart result={result} {...chart} /> : <Working />}
      </Section>}
    </>
  );
}
