import { useRef, useState } from "react";
import { useStore } from "../store";
import type { Scenario } from "../types";

/** The plan while something is being dragged. `preview` changes only what is on screen;
 *  `commit` saves the last preview as one edit, so a drag is one undo and one simulation. */
export function useDraft(scenario: Scenario) {
  const setScenario = useStore((s) => s.setScenario);
  const [draft, setDraft] = useState<Scenario | null>(null);
  const latest = useRef<Scenario | null>(null);
  const preview = (next: Scenario) => { latest.current = next; setDraft(next); };
  const commit = () => {
    if (latest.current) setScenario(latest.current);
    latest.current = null;
    setDraft(null);
  };
  return { plan: draft ?? scenario, preview, commit };
}
