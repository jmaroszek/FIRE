import { DEFAULT_PARTNER, partnerAge, partnerDates } from "../partner";
import { useStore } from "../store";
import type { Partner, Scenario } from "../types";
import { Choice, Field, NumberInput, PercentInput, Section, Switch, fmtMoney } from "./ui";

/** Everything about a spouse in one place: pay, Social Security, and the years after the first death. */
export default function PartnerCard({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const setScenario = useStore((st) => st.setScenario);
  const p = s.partner ?? DEFAULT_PARTNER;
  const up = (patch: Partial<Partner>) => setScenario({ ...s, partner: { ...p, ...patch } });
  const ss = p.social_security;
  const upSS = (patch: Partial<Partner["social_security"]>) => up({ social_security: { ...ss, ...patch } });
  const upPay = (patch: Partial<Partner["income"]>) => up({ income: { ...p.income, ...patch } });
  const age = partnerAge({ ...s, partner: p });
  const dates = partnerDates(s);
  const estimated = ss.benefit_mode === "estimated";
  const claimed = age >= ss.claiming_age;
  const ownAge = Math.max(s.retirement_age - (dates?.offset ?? 0), age + 1);

  return (
    <>
      <Section title="Your Partner"
        info="A spouse who files taxes with you. You spend from all accounts together. Rules such as 59½ and required withdrawals follow the age of each account's owner, set on Accounts.">
        <div className="fields">
          <Switch label="Plan With A Spouse" checked={p.enabled} onChange={(enabled) => up({ enabled,
            // start from someone your own age, not from a stranger's birth year
            ...(enabled && s.partner?.birth_year === DEFAULT_PARTNER.birth_year ? { birth_year: s.profile.birth_year } : {}) })} />
          {p.enabled && <Field label="Partner's Birth Year">
            <NumberInput className="is-year" lazy ungrouped value={p.birth_year} step={1} min={1920} max={s.sim.start_year - 14} onChange={(v) => up({ birth_year: Math.round(v) })} />
          </Field>}
        </div>
      </Section>
      {p.enabled && <>
        <Section title="Their Work">
          <div className="fields">
            <Field label="Salary"><NumberInput money value={p.income.gross_salary} step={1000} min={0} onChange={(v) => upPay({ gross_salary: v })} /></Field>
            {p.income.gross_salary > 0 && <>
              <Field label="Yearly Raise" info="Before inflation is taken out, as on a review letter.">
                <PercentInput value={p.income.real_growth} step={0.25} onChange={(v) => upPay({ real_growth: v, growth_mode: "nominal" })} />
              </Field>
              <Field label="Employer Match"><PercentInput value={p.income.employer_match_pct} step={0.5} min={0} onChange={(v) => upPay({ employer_match_pct: v })} /></Field>
              <Field label="Stops Work">
                <select value={p.retirement_age == null ? "same" : "own"} onChange={(e) => up({ retirement_age: e.target.value === "same" ? null : ownAge })}>
                  <option value="same">The Same Year As You</option>
                  <option value="own">At Their Own Age</option>
                </select>
              </Field>
              {p.retirement_age != null && <Field label="At Age">
                <NumberInput className="is-age" lazy value={p.retirement_age} step={1} min={18} max={90} onChange={(v) => up({ retirement_age: Math.round(v) })} />
              </Field>}
            </>}
          </div>
        </Section>
        <Section title="Their Social Security"
          info="Once you have both claimed, the lower earner is paid at least half of the other's full benefit."
          actions={<Choice label="Where their benefit comes from" value={estimated ? "estimated" : "manual"}
            options={[{ value: "manual", label: "From ssa.gov" }, { value: "estimated", label: "Estimate From Their Pay" }]}
            onChange={(benefit_mode) => upSS({ benefit_mode })} />}>
          <div className="fields">
            {estimated ? <>
              <Field label="Started Working At Age">
                <NumberInput className="is-age" lazy value={ss.work_start_age ?? 22} step={1} min={14} max={age} onChange={(v) => upSS({ work_start_age: Math.round(v) })} />
              </Field>
              <Field label="Average Pay Until Now">
                <NumberInput money value={ss.prior_avg_earnings ?? 0} step={5000} min={0} onChange={(v) => upSS({ prior_avg_earnings: v })} />
              </Field>
              <Field label="Monthly At 67"><output className="readout">{result ? fmtMoney(result.partner_ss_estimated_monthly_at_fra ?? 0) : "…"}</output></Field>
            </> : (
              <Field label="Monthly At 67" info={claimed && ss.claiming_age !== 67
                ? "What the benefit would have been at 67. The claiming age sets how much of it is paid." : undefined}>
                <NumberInput money value={ss.monthly_at_fra} step={100} min={0} onChange={(v) => upSS({ monthly_at_fra: v })} />
              </Field>
            )}
            <Field label="Claims At Age" info="From 62 to 70. Waiting raises it for life.">
              <NumberInput className="is-age" lazy value={ss.claiming_age} step={1} min={62} max={70} onChange={(v) => upSS({ claiming_age: Math.round(v) })} />
            </Field>
          </div>
        </Section>
        <Section title="After The First Death"
          info="The survivor files as single, so the same income is taxed more, and one of the two benefits stops. Leaving this out makes most plans look safer than they are.">
          <div className="fields">
            <Field label="Plan For">
              <select value={p.first_death} onChange={(e) => up({ first_death: e.target.value as Partner["first_death"] })}>
                <option value="none">Both Living Throughout</option>
                <option value="you">You Dying First</option>
                <option value="partner">Your Partner Dying First</option>
              </select>
            </Field>
            {p.first_death !== "none" && <>
              <Field label={p.first_death === "you" ? "Your Age Then" : "Partner's Age Then"}>
                <NumberInput className="is-age" lazy value={p.first_death_age} step={1} max={110}
                  min={p.first_death === "you" ? s.sim.start_year - s.profile.birth_year : age} onChange={(v) => up({ first_death_age: Math.round(v) })} />
              </Field>
              <Field label="One Person Spends" info="Share of your joint living costs. Medical costs fall by half. Home costs and loan payments stay as they are.">
                <PercentInput value={p.survivor_spending} step={5} min={0} max={100} onChange={(v) => up({ survivor_spending: v })} />
              </Field>
            </>}
          </div>
        </Section>
      </>}
    </>
  );
}
