import { PageHead, useView } from "../components/ui";
import { useStore } from "../store";
import type { Scenario } from "../types";
import Advanced from "./assumptions/Advanced";
import Markets from "./assumptions/Markets";
import Partner from "./assumptions/Partner";
import Summary from "./assumptions/Summary";
import You from "./assumptions/You";

const VIEWS = [
  { id: "you" as const, label: "You" },
  { id: "partner" as const, label: "Partner" },
  { id: "market" as const, label: "Markets" },
  { id: "advanced" as const, label: "Advanced" },
  { id: "summary" as const, label: "Summary" },
];
const ALONE = VIEWS.filter((v) => v.id !== "partner");

export default function Assumptions() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <AssumptionsOf scenario={scenario} />;
}

function AssumptionsOf({ scenario }: { scenario: Scenario }) {
  // the switch on You brings the partner's view in
  const views = scenario.partner?.enabled ? VIEWS : ALONE;
  const view = useView("assumptions", views);
  return (
    <div className="stack">
      <PageHead title="Assumptions" views={views} view={view} />
      {view === "you" && <You scenario={scenario} />}
      {view === "partner" && <Partner scenario={scenario} />}
      {view === "market" && <Markets scenario={scenario} />}
      {view === "advanced" && <Advanced scenario={scenario} />}
      {view === "summary" && <Summary scenario={scenario} />}
    </div>
  );
}
