import { A } from "../../assumptions";
import { HistoryChart, LastingChart, RuinAgeChart, SpendingDepthChart } from "../../components/charts";
import { Figures, Section, fmtAbout } from "../../components/ui";
import { fmtChance } from "../../format";
import { isRetired } from "../../stage";
import { useStore } from "../../store";
import type { Scenario, SimulateResult } from "../../types";
import { whenItFails } from "./explore";

export default function Risks({ scenario: s, result }: { scenario: Scenario; result: SimulateResult }) {
  const axisMode = useStore((st) => st.axisMode);
  const { failing_paths: broke, total_paths: total, median_total_shortfall_real: typical, p90_total_shortfall_real: worst } = result.failure_magnitude;
  const failed = result.age_at_ruin.counts.reduce((a, b) => a + b, 0);
  // these futures are paid for, but only by taking locked money early and paying for it
  const penalized = Math.max(failed - broke, 0);
  const when = whenItFails(result.age_at_ruin);
  const { history } = result;
  const inHistory = history != null && history.total > 0;
  const percent = s.spending_strategy.kind === "percent_portfolio";
  const flexible = percent || s.guardrails.enabled;
  const [floor, cap] = !percent ? [s.guardrails.floor_mult, s.guardrails.cap_mult]
    : s.spending_strategy.bounded ? [s.spending_strategy.floor_mult, s.spending_strategy.ceiling_mult] : [0, 0];
  return (
    <>
      <p className="fr-headline">
        {failed === 0 ? "The plan holds in every simulated future." : <>
          The plan falls short in <strong>{fmtChance(failed / total)}</strong> of futures
          {when ? when[0] === when[1] ? `, most often at ${when[0]}.` : `, most often between ${when[0]} and ${when[1]}.` : "."}
        </>}
      </p>
      <Figures items={[
        ...(broke > 0 ? [{ label: "Run out of money", value: fmtChance(broke / total), sub: `short by ${fmtAbout(typical)} in all, or ${fmtAbout(worst)} in the worst tenth`, info: A.failureSeverity }] : []),
        ...(penalized > 0 ? [{ label: "Pay an early penalty", value: fmtChance(penalized / total), sub: "enough money, but locked until 59½", info: A.penalized }] : []),
        ...(inHistory ? [{ label: "In real history", value: `${history.survived} of ${history.total}`, sub: "starting years would have worked", info: A.history }] : []),
      ]} />
      {!isRetired(s) && <Section title="Will the money outlast you?" info={A.lasting}>
        <LastingChart result={result} axisMode={axisMode} retirementAge={s.retirement_age} birthYear={s.profile.birth_year} />
      </Section>}
      <div className="columns">
        {failed > 0 && <Section title="When plans fall short" info={A.ruinAge}>
          <RuinAgeChart data={result.age_at_ruin} from={Math.max(s.retirement_age, result.ages[0])} to={s.profile.horizon_age}
            offset={axisMode === "age" ? 0 : s.profile.birth_year} />
        </Section>}
        {inHistory && <Section title="If you had retired in" info={A.history}><HistoryChart data={history} /></Section>}
      </div>
      {flexible && <Section title="How far flexible spending moves" info={A.spendingDepth}>
        <SpendingDepthChart result={result} axisMode={axisMode} retirementAge={s.retirement_age} floor={floor} cap={cap} birthYear={s.profile.birth_year} />
      </Section>}
    </>
  );
}
