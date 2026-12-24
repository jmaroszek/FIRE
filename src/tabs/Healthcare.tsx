import { useMemo, useRef } from "react";
import { PageHead } from "../components/ui";
import { useDraft } from "../components/useDraft";
import { healthByYear } from "../healthcare";
import { useStore } from "../store";
import type { Scenario } from "../types";
import HealthTimeline from "./healthcare/HealthTimeline";
import SubsidyChoice from "./healthcare/SubsidyChoice";
import "./healthcare/healthcare.css";

export default function Healthcare() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <Costs key={scenario.name} scenario={scenario} />;
}

function Costs({ scenario }: { scenario: Scenario }) {
  const result = useStore((s) => s.result);
  const draft = useDraft(scenario);
  // While a change is worked out, the last answer stays on screen, dimmed.
  const last = useRef(result?.healthcare ?? null);
  if (result) last.current = result.healthcare;
  const found = last.current;
  const years = useMemo(() => healthByYear(draft.plan, found), [draft.plan, found]);
  return (
    <div className={result ? "stack healthcare" : "stack healthcare is-updating"}>
      <PageHead title="Healthcare" />
      <HealthTimeline draft={draft} years={years} />
      <SubsidyChoice scenario={scenario} />
    </div>
  );
}
