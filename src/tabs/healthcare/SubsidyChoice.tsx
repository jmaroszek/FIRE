import { useEffect, useState } from "react";
import { api } from "../../api";
import { Section, Working, fmtAbout, fmtMoney } from "../../components/ui";
import { fmtRate } from "../../format";
import { coverOf } from "../../healthcare";
import { resultInputKey, useStore, withRecordedEarnings } from "../../store";
import type { Scenario, SimulateResult } from "../../types";

const sum = (v: number[] | undefined) => (v ?? []).reduce((a, b) => a + b, 0);

/** Whether to hold Roth conversions back for the insurance subsidy: the plan tried both ways
 *  on the same futures. */
export default function SubsidyChoice({ scenario: s }: { scenario: Scenario }) {
  const rule = s.conversion_rule;
  const { from, last } = coverOf(s);
  const matters = s.aca.enabled && from <= last && rule.kind !== "none" && (s.aca.subsidy_rules ?? "current_law") === "current_law";
  return matters ? <Both scenario={s} /> : null;
}

function Both({ scenario: s }: { scenario: Scenario }) {
  const result = useStore((st) => st.result);
  const snapshots = useStore((st) => st.snapshots);
  const setScenario = useStore((st) => st.setScenario);
  const held = s.conversion_rule.protect_aca_subsidy ?? false;
  const other: Scenario = { ...s, conversion_rule: { ...s.conversion_rule, protect_aca_subsidy: !held } };
  const key = resultInputKey(other, snapshots);
  const [tried, setTried] = useState<{ key: string; result: SimulateResult | null } | null>(null);
  const ready = result != null;
  useEffect(() => {
    if (!ready) return;
    let wanted = true;
    api.simulate(withRecordedEarnings(other, snapshots)).then(
      (found) => { if (wanted) setTried({ key, result: found }); },
      () => { if (wanted) setTried({ key, result: null }); });
    return () => { wanted = false; };
    // `key` stands for everything the answer depends on
  }, [key, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const found = tried?.key === key ? tried.result : undefined;
  // the plan's own answer shows any trouble with the engine
  if (found === null) return null;
  const options = [
    { held: true, label: "Hold back for the subsidy", r: held ? result : found },
    { held: false, label: "Convert as planned", r: held ? found : result },
  ];
  const [hold, free] = options;
  const body = () => {
    if (!hold.r || !free.r) return <Working />;
    const safer = hold.r.success_rate - free.r.success_rate;
    const help = sum(hold.r.healthcare.subsidy_real) - sum(free.r.healthcare.subsidy_real);
    const tax = hold.r.lifetime_tax.median_real - free.r.lifetime_tax.median_real;
    const near = Math.abs(safer) < 0.005;
    return <>
      <p className="choice-answer">
        <strong>{near ? "Either way is fine." : safer > 0 ? "Yes." : "No."}</strong>{" "}
        <span>{near ? `The plan is about as safe. Holding back brings ${fmtAbout(Math.max(help, 0))} in help and ${
            Math.abs(tax) < 1000 ? "the same tax" : `${fmtAbout(Math.abs(tax))} ${tax > 0 ? "more" : "less"} tax`}.`
          : safer > 0 ? "Holding Roth conversions under the income limit makes the plan safer."
          : "The help is worth less than the conversions you would give up."}</span>
      </p>
      <div className="table-scroll"><table className="table fit is-figures">
        <thead><tr><th>Roth conversions</th><th>Success</th><th>Subsidy</th><th>Tax over your life</th><th /></tr></thead>
        <tbody>{options.map((o) => (
          <tr key={o.label} className={!near && o.held === safer > 0 ? "is-best" : ""}>
            <td>{o.label}</td><td>{fmtRate(o.r!.success_rate)}</td>
            <td>{fmtMoney(Number(sum(o.r!.healthcare.subsidy_real).toPrecision(3)))}</td><td>{fmtAbout(o.r!.lifetime_tax.median_real)}</td>
            <td>{o.held === held ? <span className="detail-word">Your plan</span>
              : <button type="button" aria-label={`Use: ${o.label}`} onClick={() => setScenario(other)}>Use</button>}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </>;
  };
  // no help to be had either way, so there is nothing to choose
  if (hold.r && free.r && sum(hold.r.healthcare.subsidy_real) < 1 && sum(free.r.healthcare.subsidy_real) < 1) return null;
  return (
    <Section title="Is the insurance subsidy worth chasing?"
      info="Help with your own insurance ends completely above an income limit, and Roth conversions count as income. Both ways are tried on the same futures.">
      {body()}
    </Section>
  );
}
