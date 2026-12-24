import { PageHead, Working, useView } from "../components/ui";
import { isRetired } from "../stage";
import { useStore } from "../store";
import type { Scenario } from "../types";
import Bridge from "./freedom/Bridge";
import Matters from "./freedom/Matters";
import Risks from "./freedom/Risks";
import Room from "./freedom/Room";
import Verdict from "./freedom/Verdict";
import "../styles/freedom.css";

type View = "verdict" | "matters" | "risks" | "bridge" | "room";

export default function Freedom() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <FreedomOf scenario={scenario} />;
}

function FreedomOf({ scenario }: { scenario: Scenario }) {
  const result = useStore((s) => s.result);
  const retired = isRetired(scenario);
  const chosen = useStore((s) => s.views.freedom);
  const views: { id: View; label: string }[] = [
    { id: "verdict", label: retired ? "Will it last?" : "When can I retire?" },
    { id: "matters", label: "What matters most" },
    { id: "risks", label: "What could go wrong" },
    // kept while a change is worked out, so the open view does not jump away
    ...(result?.bridge?.has_bridge || (!result && chosen === "bridge") ? [{ id: "bridge" as const, label: "Before 59½" }] : []),
    { id: "room", label: retired ? "Room to spend" : "Working too long?" },
  ];
  const view = useView("freedom", views);
  return (
    <div className="stack freedom">
      <PageHead title="Freedom" views={views} view={view} />
      {view === "verdict" && <Verdict scenario={scenario} />}
      {view === "matters" && <Matters scenario={scenario} />}
      {view === "risks" && (result ? <Risks scenario={scenario} result={result} /> : <Working />)}
      {view === "bridge" && (result?.bridge ? <Bridge scenario={scenario} result={result} bridge={result.bridge} /> : <Working />)}
      {view === "room" && (result ? <Room scenario={scenario} result={result} /> : <Working />)}
    </div>
  );
}
