import { Field, Group, NumberInput, PercentInput, Row, Section, fmtMoney } from "../../components/ui";
import { useDraft } from "../../components/useDraft";
import { DEFAULT_PARTNER, partnerAge, partnerDates, withPartner } from "../../partner";
import { startAge } from "../../stage";
import { useStore } from "../../store";
import type { Partner as Spouse, Scenario } from "../../types";
import LifeLine from "./LifeLine";

/** Everything about a spouse in one place: pay, Social Security, and the years after the first death. */
export default function Partner({ scenario }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const setScenario = useStore((st) => st.setScenario);
  const { plan: s, preview, commit } = useDraft(scenario);
  const p = s.partner ?? DEFAULT_PARTNER;
  const up = (patch: Partial<Spouse>) => setScenario({ ...s, partner: { ...p, ...patch } });
  const ss = p.social_security;
  const upSS = (patch: Partial<Spouse["social_security"]>) => up({ social_security: { ...ss, ...patch } });
  const upPay = (patch: Partial<Spouse["income"]>) => up({ income: { ...p.income, ...patch } });
  const age = partnerAge(s);
  const estimated = ss.benefit_mode === "estimated";
  const claimed = age >= ss.claiming_age;
  const works = p.income.gross_salary > 0;
  const ownAge = Math.max(s.retirement_age - (partnerDates(s)?.offset ?? 0), age + 1);

  return (
    <>
      <Section title="Your partner"
        info="A spouse who files taxes with you. You spend from all accounts together. Rules such as 59½ and required withdrawals follow the age of each account's owner, set on Accounts."
        actions={<button type="button" className="ghost" onClick={() => setScenario(withPartner(s, false))}>Plan for one</button>}>
        <LifeLine plan={s} preview={preview} commit={commit} />
        <div className="fields">
          <Field label="Their birth year">
            <NumberInput className="is-year" lazy ungrouped value={p.birth_year} step={1} min={1920} max={s.sim.start_year - 14} onChange={(v) => up({ birth_year: Math.round(v) })} />
          </Field>
          {works && <Field label="Stops work">
            <select value={p.retirement_age == null ? "same" : "own"} onChange={(e) => up({ retirement_age: e.target.value === "same" ? null : ownAge })}>
              <option value="same">The same year as you</option>
              <option value="own">At their own age</option>
            </select>
          </Field>}
          {works && p.retirement_age != null && <Field label="At age">
            <NumberInput className="is-age" lazy value={p.retirement_age} step={1} min={18} max={90} onChange={(v) => up({ retirement_age: Math.round(v) })} />
          </Field>}
        </div>
      </Section>
      <div className="columns is-tight as-even">
        <Group title="Their pay">
            <Row press label="Salary"><NumberInput money value={p.income.gross_salary} step={1000} min={0} onChange={(v) => upPay({ gross_salary: v })} /></Row>
            {works && <>
              <Row press label="Yearly raise" info="Before inflation is taken out, as on a review letter.">
                <PercentInput value={p.income.real_growth} step={0.25} onChange={(v) => upPay({ real_growth: v, growth_mode: "nominal" })} />
              </Row>
              <Row press label="Employer match" info="The share of their pay that the employer adds to a 401(k).">
                <PercentInput value={p.income.employer_match_pct} step={0.5} min={0} onChange={(v) => upPay({ employer_match_pct: v })} />
              </Row>
            </>}
        </Group>
        <Group title="Their Social Security" info="Once you have both claimed, the lower earner is paid at least half of the other's full benefit.">
            <Row press label="Benefit">
              <select value={estimated ? "estimated" : "manual"} onChange={(e) => upSS({ benefit_mode: e.target.value as "manual" | "estimated" })}>
                <option value="manual">From ssa.gov</option>
                <option value="estimated">Estimate from pay</option>
              </select>
            </Row>
            {estimated && <>
              <Row press label="Started working at">
                <NumberInput className="is-age" lazy value={ss.work_start_age ?? 22} step={1} min={14} max={age} onChange={(v) => upSS({ work_start_age: Math.round(v) })} />
              </Row>
              <Row press label="Average pay until now">
                <NumberInput money value={ss.prior_avg_earnings ?? 0} step={5000} min={0} onChange={(v) => upSS({ prior_avg_earnings: v })} />
              </Row>
            </>}
            <Row press label="Claims at" info="From 62 to 70. Waiting raises it for life.">
              <NumberInput className="is-age" lazy value={ss.claiming_age} step={1} min={62} max={70} onChange={(v) => upSS({ claiming_age: Math.round(v) })} />
            </Row>
            <Row press label="Monthly at 67" info={!estimated && claimed && ss.claiming_age !== 67
              ? "What the benefit would have been at 67. The claiming age sets how much of it is paid." : undefined}>
              {estimated
                ? <output className="as-readout">{result ? fmtMoney(result.partner_ss_estimated_monthly_at_fra ?? 0) : "…"}</output>
                : <NumberInput money value={ss.monthly_at_fra} step={100} min={0} onChange={(v) => upSS({ monthly_at_fra: v })} />}
            </Row>
        </Group>
        <Group title="After the first death"
          info="The survivor files as single, so the same income is taxed more, and one of the two benefits stops. Leaving this out makes most plans look safer than they are.">
            <Row press label="Plan for">
              <select value={p.first_death} onChange={(e) => up({ first_death: e.target.value as Spouse["first_death"] })}>
                <option value="none">Both living</option>
                <option value="you">You dying first</option>
                <option value="partner">Them dying first</option>
              </select>
            </Row>
            {p.first_death !== "none" && <>
              <Row press label={p.first_death === "you" ? "Your last age" : "Their last age"}>
                <NumberInput className="is-age" lazy value={p.first_death_age} step={1} max={110}
                  min={p.first_death === "you" ? startAge(s) : age} onChange={(v) => up({ first_death_age: Math.round(v) })} />
              </Row>
              <Row press label="One person spends" info="Share of your joint living costs. Medical costs fall by half. Home costs and loan payments stay as they are.">
                <PercentInput value={p.survivor_spending} step={5} min={0} max={100} onChange={(v) => up({ survivor_spending: v })} />
              </Row>
            </>}
        </Group>
      </div>
    </>
  );
}
