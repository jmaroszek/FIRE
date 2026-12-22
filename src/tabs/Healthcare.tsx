import { PageHead } from "../components/ui";
import { useStore } from "../store";
import Insurance from "./healthcare/Insurance";
import MedicalCosts from "./healthcare/MedicalCosts";

export default function Healthcare() {
  const scenario = useStore((s) => s.scenario);
  return scenario && (
    <div className="stack">
      <PageHead title="Healthcare" />
      <MedicalCosts scenario={scenario} />
      <Insurance scenario={scenario} />
    </div>
  );
}
