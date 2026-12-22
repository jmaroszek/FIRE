import React from "react";
import { DEFAULT_PARTNER, partnerAge, partnerDates } from "../partner";
import { useStore } from "../store";
import type { Partner } from "../types";
import { Field, NumberInput, PercentInput, Section, fmtMoney } from "./ui";

/** Everything about a spouse in one place: pay, Social Security, and the years after the first death. */
export default function PartnerCard() {
  const s = useStore((st) => st.scenario);
  const result = useStore((st) => st.result);
  const setScenario = useStore((st) => st.setScenario);
  if (!s) return null;
  const p = s.partner ?? DEFAULT_PARTNER;
  const up = (patch: Partial<Partner>) => setScenario({ ...s, partner: { ...p, ...patch } });
  const upSS = (patch: Partial<Partner["social_security"]>) =>
    up({ social_security: { ...p.social_security, ...patch } });
  const age = partnerAge({ ...s, partner: p });
  const dates = partnerDates(s);
  const estimated = p.social_security.benefit_mode === "estimated";
  const claimed = age >= p.social_security.claiming_age;

  return (
    <Section title="Partner"
      info="Adds a spouse who files taxes with you: joint brackets, a second paycheck and Social Security benefit, and Medicare at each of your ages. Balances are shared. Retirement account rules, such as 59½ and required withdrawals, follow your own age.">
      <div className="fields">
        <Field label="Plan With A Spouse">
          <input type="checkbox" checked={p.enabled} onChange={(e) => up({ enabled: e.target.checked,
            // start from someone your own age, not from a stranger's birth year
            ...(e.target.checked && s.partner?.birth_year === DEFAULT_PARTNER.birth_year ? { birth_year: s.profile.birth_year } : {}) })} />
        </Field>
        {p.enabled && (
          <Field label="Partner's Birth Year">
            <NumberInput value={p.birth_year} step={1} ungrouped onChange={(birth_year) => up({ birth_year })} />
          </Field>
        )}
      </div>
      {!p.enabled ? (
        <p className="hint">Off, the plan is for one person who files taxes as single.</p>
      ) : (
        <>
          <h4>Work</h4>
          <div className="fields">
            <Field label="Partner's Salary">
              <NumberInput value={p.income.gross_salary} step={1000} min={0}
                onChange={(gross_salary) => up({ income: { ...p.income, gross_salary } })} />
            </Field>
            {p.income.gross_salary > 0 && (
              <>
                <Field label="Annual Raise" info="Before inflation is taken out, as on a review letter.">
                  <PercentInput value={p.income.real_growth} step={0.25}
                    onChange={(real_growth) => up({ income: { ...p.income, real_growth, growth_mode: "nominal" } })} />
                </Field>
                <Field label="Employer Match">
                  <PercentInput value={p.income.employer_match_pct} step={0.5} min={0}
                    onChange={(employer_match_pct) => up({ income: { ...p.income, employer_match_pct } })} />
                </Field>
                <Field label="Stops Work">
                  <select value={p.retirement_age == null ? "same" : "own"}
                    onChange={(e) => up({ retirement_age: e.target.value === "same" ? null
                      : Math.max(s.retirement_age - (dates?.offset ?? 0), age + 1) })}>
                    <option value="same">The Same Year As You</option>
                    <option value="own">At Their Own Age</option>
                  </select>
                </Field>
                {p.retirement_age != null && (
                  <Field label="Partner's Retirement Age">
                    <NumberInput value={p.retirement_age} step={1} min={18} max={90}
                      onChange={(retirement_age) => up({ retirement_age })} />
                  </Field>
                )}
              </>
            )}
          </div>

          <h4>Social Security</h4>
          <div className="fields">
            <Field label="Benefit From">
              <select value={estimated ? "estimated" : "manual"}
                onChange={(e) => upSS({ benefit_mode: e.target.value as "estimated" | "manual" })}>
                <option value="manual">Their ssa.gov Statement</option>
                <option value="estimated">Estimate From Their Pay</option>
              </select>
            </Field>
            {estimated ? (
              <>
                <Field label="Started Working At Age">
                  <NumberInput value={p.social_security.work_start_age ?? 22} step={1} min={14} max={age}
                    onChange={(work_start_age) => upSS({ work_start_age })} />
                </Field>
                <Field label="Average Pay Before Now">
                  <NumberInput value={p.social_security.prior_avg_earnings ?? 0} step={5000} min={0}
                    onChange={(prior_avg_earnings) => upSS({ prior_avg_earnings })} />
                </Field>
              </>
            ) : (
              <Field label="Monthly Benefit At 67 (Today's $)"
                info={claimed && p.social_security.claiming_age !== 67
                  ? "What the benefit would have been at 67. The claiming age sets how much of it is paid." : undefined}>
                <NumberInput value={p.social_security.monthly_at_fra} step={100} min={0}
                  onChange={(monthly_at_fra) => upSS({ monthly_at_fra })} />
              </Field>
            )}
            <Field label="Claiming Age (62–70)">
              <NumberInput value={p.social_security.claiming_age} step={1} min={62} max={70}
                onChange={(claiming_age) => upSS({ claiming_age })} />
            </Field>
          </div>
          <p className="hint">
            {estimated && result && `Their own benefit comes to about ${fmtMoney(result.partner_ss_estimated_monthly_at_fra ?? 0)} a month at 67. `}
            Once you have both claimed, the lower earner is paid at least half of the other's full benefit.
          </p>

          <h4>After The First Death</h4>
          <div className="fields">
            <Field label="Plan For"
              info="The survivor files as single, so the same income is taxed at higher rates, and one of the two Social Security benefits stops. Leaving this out makes most plans look safer than they are.">
              <select value={p.first_death} onChange={(e) => up({ first_death: e.target.value as Partner["first_death"] })}>
                <option value="none">Both Living Throughout</option>
                <option value="you">You Dying First</option>
                <option value="partner">Your Partner Dying First</option>
              </select>
            </Field>
            {p.first_death !== "none" && (
              <>
                <Field label={p.first_death === "you" ? "Your Age Then" : "Partner's Age Then"}>
                  <NumberInput value={p.first_death_age} step={1} min={p.first_death === "you" ? s.sim.start_year - s.profile.birth_year : age} max={110}
                    onChange={(first_death_age) => up({ first_death_age })} />
                </Field>
                <Field label="Survivor's Spending"
                  info="Share of your joint living costs that one person still needs. Medical costs fall by half. Home costs and loan payments stay as they are.">
                  <PercentInput value={p.survivor_spending} step={5} min={0} max={100}
                    onChange={(survivor_spending) => up({ survivor_spending })} />
                </Field>
              </>
            )}
          </div>
        </>
      )}
    </Section>
  );
}
