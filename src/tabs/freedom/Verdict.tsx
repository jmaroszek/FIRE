import { useShallow } from "zustand/react/shallow";
import { A } from "../../assumptions";
import { LastingChart } from "../../components/charts";
import { Figures, InfoTip, Section, Working, fmtAbout, fmtMoney, fmtPct } from "../../components/ui";
import { useFresh } from "../../components/useFresh";
import { PENALTY_FREE_AGE } from "../../constants";
import { fmtChance, fmtRate } from "../../format";
import { isRetired } from "../../stage";
import { freedomKey, maxSpendKey, surfaceKey, sweepKey, useStore } from "../../store";
import { retireAt } from "../../timeline";
import type { FreedomResult, Scenario } from "../../types";
import { affordableSpending, verdictTone, waysForward, type Way } from "../../verdict";
import AgeCurve from "./AgeCurve";
import { spendTimes } from "./explore";

export default function Verdict({ scenario: s }: { scenario: Scenario }) {
  const st = useStore(useShallow((x) => ({
    result: x.result, axisMode: x.axisMode, setScenario: x.setScenario,
    sweep: x.sweep, sweepKey: x.sweepComputedKey, runSweep: x.runSweep,
    surface: x.surface, surfaceKey: x.surfaceComputedKey, runSurface: x.runSurface,
    maxspend: x.maxspend, maxspendKey: x.maxspendComputedKey, runMaxSpend: x.runMaxSpend,
    freedom: x.freedom, freedomKey: x.freedomComputedKey, runFreedom: x.runFreedom,
  })));
  const { result } = st;
  const retired = isRetired(s);
  const now = s.sim.start_year - s.profile.birth_year;
  // someone already retired has no retirement age to choose, only what to spend
  const sweep = useFresh(retired ? null : sweepKey(s), st.sweepKey, st.sweep, st.runSweep);
  const surface = useFresh(retired ? null : surfaceKey(s), st.surfaceKey, st.surface, st.runSurface);
  const maxspend = useFresh(retired ? maxSpendKey(s) : null, st.maxspendKey, st.maxspend, st.runMaxSpend);
  const freedom = useFresh(freedomKey(s), st.freedomKey, st.freedom, st.runFreedom);
  const target = s.sim.success_threshold;
  const earliest = sweep?.years_to_fi != null ? now + sweep.years_to_fi : null;
  const label = (age: number) => (st.axisMode === "age" ? age : age + s.profile.birth_year);
  const rate = result?.success_ci.rate;
  const works = rate != null && rate >= target;
  const waiting = retired ? !maxspend : !sweep || !surface;
  const ways = rate == null || waiting ? [] : waysForward({
    rate, threshold: target, retirementAge: s.retirement_age, earliestAge: sweep ? earliest : undefined,
    spending: retired ? maxspend && { scale: maxspend.retirement_max_scale, capped: maxspend.retirement_capped }
      : surface && affordableSpending(surface, s.retirement_age),
  });
  const take = (way: Way) => st.setScenario(way.kind === "age" ? retireAt(s, way.age) : spendTimes(s, way.scale));
  const name = (way: Way) => (way.kind === "age" ? `Retire ${st.axisMode === "age" ? "at" : "in"} ${label(way.age)}`
    : `Spend ${Math.round(Math.abs(way.scale - 1) * 100)}% ${way.scale > 1 ? "more" : "less"}`);

  return (
    <>
      {rate != null ? (
        <div className={`fr-verdict tone-${verdictTone(rate, target)}`}>
          <p className="fr-headline" role="status">
            {retired ? "Your" : `Retiring ${st.axisMode === "age" ? "at" : "in"} ${label(s.retirement_age)}, your`} plan works in{" "}
            <strong>{fmtRate(rate)}</strong> of simulated futures.
          </p>
          <div className="fr-ways">
            {waiting ? <span>Working out what would change that…</span>
              : ways.length > 0 ? <>
                <span>{works ? `Still above your ${fmtPct(target, 0)} target if you` : `To reach your ${fmtPct(target, 0)} target`}</span>
                {ways.map((way, i) => (
                  <span key={way.kind} className="fr-way">
                    {i > 0 && <span>or</span>}
                    <button type="button" onClick={() => take(way)}
                      title={way.kind === "spend" ? "Changes every living cost by the same share, now and later" : undefined}>{name(way)}</button>
                  </span>
                ))}
              </>
              : <span>{works ? `That meets your ${fmtPct(target, 0)} target${retired ? "" : ", and no earlier age does"}.`
                : earliest == null && !retired ? `No age up to 70 reaches your ${fmtPct(target, 0)} target.` : `Your target is ${fmtPct(target, 0)}.`}</span>}
          </div>
        </div>
      ) : <Working />}
      {retired ? result && (
        <Section title="Will the money outlast you?" info={A.lasting}>
          <LastingChart result={result} axisMode={st.axisMode} />
        </Section>
      ) : (
        <Section title="Success at each retirement age" info={A.sweep}>
          {sweep ? <AgeCurve sweep={sweep} plan={s.retirement_age} earliest={earliest} min={now + 1} label={label}
            onPick={(age) => st.setScenario(retireAt(s, age))} /> : <Working />}
        </Section>
      )}
      <div className="fr-pair">
        <Section title="How close you are" actions={freedom && <span className="fr-aside">{fmtMoney(freedom.current_total)} saved today</span>}>
          {freedom ? <Goals freedom={freedom} scenario={s} retired={retired} now={now} /> : <Working />}
        </Section>
        {result && <Section title="How sure is this?" info={A.successRate}>
          <Figures items={[
            { label: "Likely range", value: `${fmtPct(result.success_ci.lo, 0)} – ${fmtPct(result.success_ci.hi, 0)}`, sub: `from ${result.success_ci.n_paths.toLocaleString()} futures`, info: A.successCi },
            ...(result.longevity ? [{ label: "Money outlasts you", value: fmtChance(result.longevity.money_outlasts_you),
              sub: `${fmtChance(result.longevity.alive_at_horizon)} chance of reaching ${s.profile.horizon_age}`, info: A.longevity }] : []),
          ]} />
        </Section>}
      </div>
    </>
  );
}

/** What you have saved, against each amount that would change what you can do. */
function Goals({ freedom, scenario: s, retired, now }: { freedom: FreedomResult; scenario: Scenario; retired: boolean; now: number }) {
  const { coast } = freedom;
  const goals = [
    ...(!retired && coast ? [{ name: `Coast to ${s.sim.coast_target_age}`, sub: "stop saving now, and still get there",
      amount: coast.coast_number, share: coast.progress, info: A.coast }] : []),
    { name: "FIRE number", sub: `25 times ${fmtMoney(freedom.annual_retirement_expenses)} a year`,
      amount: freedom.fire_number_simple as number | null, share: freedom.fire_progress_simple, info: A.fireSimple },
    { name: retired ? "From your simulation" : "Stop work today", sub: `for ${fmtPct(freedom.success_threshold, 0)} success`,
      amount: freedom.fire_number_mc, share: freedom.fire_progress_mc,
      info: A.fireMc + (!retired && now < PENALTY_FREE_AGE
        ? " It can be far above your FIRE number when much of your savings is locked until 59½." : "") },
  ];
  return (
    <ul className="fr-goals">
      {goals.map((g) => {
        const reached = (g.share ?? 0) >= 1;
        return (
          <li key={g.name}>
            <span className="fr-goal-name">{g.name}<InfoTip text={g.info} /><small>{g.sub}</small></span>
            <span className="fr-goal-amount">{g.amount == null ? "Out of reach" : fmtAbout(g.amount)}</span>
            <span className={reached ? "fr-meter is-full" : "fr-meter"} aria-hidden="true">
              <i style={{ width: `${Math.min(Math.max(g.share ?? 0, 0), 1) * 100}%` }} />
            </span>
            <span className={reached ? "fr-goal-share is-full" : "fr-goal-share"}>{g.share == null ? "–" : reached ? "Reached" : fmtChance(g.share)}</span>
          </li>
        );
      })}
    </ul>
  );
}
