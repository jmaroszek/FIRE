import { Group } from "../../components/ui";
import { useStore } from "../../store";
import type { Scenario } from "../../types";
import { summaryOf } from "./summaryRows";
import "./assumptions.css";

/** The whole plan on one page. Each line opens the place where it is changed. */
export default function Summary({ scenario }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const setTab = useStore((st) => st.setTab);
  return (
    <div className="as-summary">
      {summaryOf(scenario, result).map((group) => (
        <Group key={group.title} title={group.title}>
          {group.rows.map((row) => (
            <button key={row.label} type="button" className="row as-link" title="Change it" onClick={() => setTab(group.tab, row.view)}>
              <span className="row-words">{row.label}</span>
              <span className="row-end">{row.value}</span>
            </button>
          ))}
        </Group>
      ))}
    </div>
  );
}
