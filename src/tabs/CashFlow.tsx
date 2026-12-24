import { PageHead, useView } from "../components/ui";
import { isRetired } from "../stage";
import { useStore } from "../store";
import type { Scenario } from "../types";
import PayStops from "./cashflow/PayStops";
import Protection from "./cashflow/Protection";
import RetirementSpending from "./cashflow/RetirementSpending";
import SocialSecurity from "./cashflow/SocialSecurity";
import TimelineView from "./cashflow/TimelineView";
import "./cashflow/cashflow.css";

type View = "timeline" | "social" | "spending" | "stress";

export default function CashFlow() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <CashFlowOf scenario={scenario} />;
}

function CashFlowOf({ scenario }: { scenario: Scenario }) {
  const views: { id: View; label: string }[] = [
    { id: "timeline", label: "Timeline" },
    { id: "social", label: "Social Security" },
    { id: "spending", label: "Retirement Spending" },
    ...(isRetired(scenario) ? [] : [{ id: "stress" as const, label: "If Pay Stops" }]),
  ];
  const view = useView("cashflow", views);
  return (
    <div className="stack cashflow">
      <PageHead title="Cash Flow" views={views} view={view} />
      {view === "timeline" && <TimelineView scenario={scenario} />}
      {view === "social" && <SocialSecurity scenario={scenario} />}
      {view === "spending" && <RetirementSpending scenario={scenario} />}
      {view === "stress" && <div className="columns"><PayStops scenario={scenario} /><Protection scenario={scenario} /></div>}
    </div>
  );
}
