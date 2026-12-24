import { A } from "../../assumptions";
import { BestChoice } from "../../components/BestChoice";
import { Choice, Field, Figures, NumberInput, Section, fmtAbout, fmtMoney } from "../../components/ui";
import { partnerDates } from "../../partner";
import { benefitsOf } from "../../planShape";
import { claimingShare } from "../../quickPlan";
import { useStore } from "../../store";
import type { Scenario } from "../../types";

const CLAIM_AGES = [62, 63, 64, 65, 66, 67, 68, 69, 70];

export default function SocialSecurity({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const setScenario = useStore((st) => st.setScenario);
  const ss = s.social_security;
  const up = (patch: Partial<Scenario["social_security"]>) => setScenario({ ...s, social_security: { ...ss, ...patch } });
  const now = s.sim.start_year - s.profile.birth_year;
  const estimated = ss.benefit_mode === "estimated";
  const pending = estimated && !result;
  const claimed = now >= ss.claiming_age;
  const atFull = estimated ? result?.ss_estimated_monthly_at_fra ?? 0 : ss.monthly_at_fra;
  const monthlyAt = (age: number) => atFull * claimingShare(age) * (ss.haircut ?? 1);
  const money = (v: number) => (pending ? "…" : fmtMoney(v));
  const monthly = monthlyAt(ss.claiming_age);
  const setTab = useStore((st) => st.setTab);
  const dates = partnerDates(s);
  const best = Math.max(monthlyAt(70), 1);

  const total = (age: number) => monthlyAt(age) * 12 * Math.max(0, s.profile.horizon_age - age + 1);
  return (
    <>
      <Figures items={[
        { label: claimed ? "A Month" : `A Month From ${ss.claiming_age}`, value: money(monthly) },
        { label: "A Year", value: money(monthly * 12) },
        ...(claimed ? [] : [{ label: `Total By ${s.profile.horizon_age}`, value: pending ? "…" : fmtAbout(total(ss.claiming_age)), info: "If you live to the end of your plan, in today's dollars." }]),
      ]} />
      {!claimed && (
        <Section title="When To Claim" info="Each year you wait past 62 raises the benefit for life. Pick an age, then watch the success rate at the top.">
          <div className="cf-claim" role="group" aria-label="Claiming age">
            {CLAIM_AGES.map((age) => (
              <button key={age} type="button" disabled={age < now} aria-pressed={age === ss.claiming_age}
                aria-label={`Claim at ${age} for ${money(monthlyAt(age))} a month`} onClick={() => up({ claiming_age: age })}>
                <span className="cf-claim-amount">{money(monthlyAt(age))}</span>
                <span className="cf-claim-bar" style={{ height: `${pending ? 60 : (monthlyAt(age) / best) * 150}px` }} />
                <span className="cf-claim-age">{age}</span>
              </button>
            ))}
          </div>
        </Section>
      )}
      <Section title="Your Benefit" info={A.ss}
        actions={<Choice label="Where the benefit comes from" value={ss.benefit_mode === "estimated" ? "estimated" : "manual"}
          options={[{ value: "manual", label: "From ssa.gov" }, { value: "estimated", label: "Estimate From My Pay" }]}
          onChange={(benefit_mode) => up({ benefit_mode })} />}>
        <div className="fields">
          {estimated ? <>
            <Field label="Started Working At Age" info="The first year you paid into Social Security. Years between then and today use the average beside it, unless a yearly record has the real figure.">
              <NumberInput className="is-age" value={ss.work_start_age ?? 22} step={1} min={14} max={now} onChange={(v) => up({ work_start_age: v })} />
            </Field>
            <Field label="Average Pay Until Now" info="A typical year since you started working, in today's dollars.">
              <NumberInput money value={ss.prior_avg_earnings ?? 0} step={5000} min={0} onChange={(v) => up({ prior_avg_earnings: v })} />
            </Field>
            <Field label="Monthly At 67" info="Averages your 35 best years, counting the years after you retire as zero. The figure on ssa.gov assumes you work until 67, so it is usually higher.">
              <output className="readout">{money(atFull)}</output>
            </Field>
          </> : (
            <Field label={claimed && ss.claiming_age === 67 ? "Your Monthly Benefit" : "Monthly At 67"}
              info={claimed && ss.claiming_age !== 67
                ? `What the benefit would have been at 67. Claimed at ${ss.claiming_age}, it pays ${fmtMoney(atFull * claimingShare(ss.claiming_age))} a month.`
                : "On your ssa.gov statement, at full retirement age."}>
              <NumberInput money value={ss.monthly_at_fra} step={100} min={0} onChange={(v) => up({ monthly_at_fra: v })} />
            </Field>
          )}
          <Field label="Benefits Paid In Future" info="The trust fund is projected to run short in the 2030s. Without a change in the law, benefits would be cut to roughly three quarters.">
            <select value={String(ss.haircut)} onChange={(e) => up({ haircut: parseFloat(e.target.value) })}>
              <option value="1">In Full</option>
              <option value="0.75">Cut To 75%</option>
              <option value="0.5">Cut To 50%</option>
              <option value="0.25">Cut To 25%</option>
              <option value="0">None At All</option>
            </select>
          </Field>
          {claimed && <Field label="Claimed At Age">
            <NumberInput className="is-age" lazy value={ss.claiming_age} step={1} min={62} max={70} onChange={(v) => up({ claiming_age: Math.round(v) })} />
          </Field>}
        </div>
      </Section>
      <BestChoice scenario={s} question="claiming" />
      {dates && (
        <Section title="Your Partner's Benefit" actions={<button type="button" onClick={() => setTab("assumptions", "partner")}>Change</button>}>
          <Figures items={[
            { label: `Monthly ${dates.claims <= now ? "Now" : `From Your Age ${dates.claims}`}`, value: result ? fmtMoney(benefitsOf(s, result).partner / 12) : "…",
              sub: `claimed at ${s.partner!.social_security.claiming_age}` },
          ]} />
        </Section>
      )}
    </>
  );
}
