import { useStore } from "../../store";
import type { Scenario } from "../../types";
import { summaryOf } from "./summaryRows";
import { Section } from "../../components/ui";
import "./assumptions.css";

/** The whole plan on one page. Each line opens the place where it is changed. */
export default function Summary({ scenario }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const setTab = useStore((st) => st.setTab);
  return (
    <div className="as-summary">
      {summaryOf(scenario, result).map((group) => (
        <Section key={group.title} title={group.title}>
          <div className="as-lines">
            {group.rows.map((row) => (
              <button key={row.label} type="button" className="as-line as-link" title={`Change ${row.label}`} onClick={() => setTab(group.tab, row.view)}>
                <span className="as-line-label">{row.label}</span>
                <span className="as-line-value">{row.value}</span>
              </button>
            ))}
          </div>
        </Section>
      ))}
    </div>
  );
}
