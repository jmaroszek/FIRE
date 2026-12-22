import { A } from "../../assumptions";
import { HistoryChart, RuinAgeChart, SpendingDepthChart, SurvivalChart } from "../../components/charts";
import { Figures, Section, fmtAbout, fmtPct } from "../../components/ui";
import { useStore } from "../../store";
import type { Scenario, SimulateResult } from "../../types";

export default function Risks({ scenario: s, result }: { scenario: Scenario; result: SimulateResult }) {
  const axisMode = useStore((st) => st.axisMode);
  const { failing_paths: failing, total_paths: total, median_total_shortfall_real: typical, p90_total_shortfall_real: worst } = result.failure_magnitude;
  const { history } = result;
  const percent = s.spending_strategy.kind === "percent_portfolio";
  const flexible = percent || s.guardrails.enabled;
  const [floor, cap] = !percent ? [s.guardrails.floor_mult, s.guardrails.cap_mult]
    : s.spending_strategy.bounded ? [s.spending_strategy.floor_mult, s.spending_strategy.ceiling_mult] : [0, 0];
  return (
    <>
      <Figures items={[
        { label: "Run Out Of Money", value: failing > 0 ? fmtPct(failing / total, 0) : "None", sub: `${failing} of ${total} futures`, info: A.failureSeverity },
        ...(failing > 0 ? [{ label: "Typical Shortfall", value: fmtAbout(typical), sub: `worst tenth: ${fmtAbout(worst)}` }] : []),
        ...(history && history.total > 0 ? [{ label: "In Real History", value: `${history.survived} of ${history.total}`, sub: "starting years would have worked", info: A.history }] : []),
      ]} />
      <Section title="Share Of Futures Still Funded" info={A.survival}>
        <SurvivalChart result={result} axisMode={axisMode} retirementAge={s.retirement_age} threshold={s.sim.success_threshold} birthYear={s.profile.birth_year} />
      </Section>
      <div className="columns">
      {failing > 0 && <Section title="When The Money Runs Out" info={A.ruinAge}><RuinAgeChart data={result.age_at_ruin} /></Section>}
      {history && history.total > 0 && <Section title="If You Had Started In" info={A.history}><HistoryChart data={history} /></Section>}
      </div>
      {flexible && <Section title="How Far Flexible Spending Moves" info={A.spendingDepth}>
        <SpendingDepthChart result={result} axisMode={axisMode} retirementAge={s.retirement_age} floor={floor} cap={cap} birthYear={s.profile.birth_year} />
      </Section>}
    </>
  );
}
