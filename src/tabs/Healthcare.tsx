import { PageHead, useView } from "../components/ui";
import { useStore } from "../store";
import type { Scenario } from "../types";
import Insurance from "./healthcare/Insurance";
import MedicalCosts from "./healthcare/MedicalCosts";

const VIEWS = [{ id: "costs" as const, label: "Costs" }, { id: "insurance" as const, label: "Insurance" }];

export default function Healthcare() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <HealthcareOf scenario={scenario} />;
}

function HealthcareOf({ scenario }: { scenario: Scenario }) {
  const view = useView("healthcare", VIEWS);
  return (
    <div className="stack">
      <PageHead title="Healthcare" views={VIEWS} view={view} />
      {view === "costs" ? <MedicalCosts scenario={scenario} /> : <Insurance scenario={scenario} />}
    </div>
  );
}
