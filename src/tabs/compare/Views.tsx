// One question at a time about the plans: the answer in a sentence, then the picture behind it.

import React from "react";
import { A } from "../../assumptions";
import {
  CompareEnjoymentChart, CompareLastingChart, CompareReachChart, CompareWhenChart, CompareWorthChart, enjoyedSpending,
} from "../../components/charts";
import { Choice, InfoTip, Working, fmtAbout, fmtPct, useView } from "../../components/ui";
import { fmtShort } from "../../format";
import { percentile } from "../../math";
import { isRetired } from "../../stage";
import { useStore, type CompareSlot } from "../../store";
import { reachableDraw } from "./derive";
import { bridgeLine, enjoyedLine, lastingLine, poorLine, whenLine, worthLine } from "./insights";
import { useSwatch } from "./useSwatch";

type View = "when" | "worth" | "lasting" | "left" | "reach" | "enjoy";

/** The middle half and the middle eight in ten of what each plan ends with. */
function EndRanges({ slots, focus }: { slots: CompareSlot[]; focus: string | null }) {
  const swatch = useSwatch();
  const rows = slots.map((slot) => {
    const ends = slot.result.ending_balance.real;
    return { slot, at: [10, 25, 50, 75, 90].map((p) => Math.max(0, percentile(ends, p))) };
  });
  const top = Math.max(1, ...rows.map((r) => r.at[4]));
  const place = (v: number) => `${(v / top) * 100}%`;
  const about = (v: number) => fmtShort(Number(v.toPrecision(3)));
  return (
    <div className="ends" role="table" aria-label="Savings left at the end">
      <div className="end-row is-head" role="row">
        <span role="columnheader">Plan</span><span role="columnheader" className="end-poor">1 In 10 Below</span>
        <span role="columnheader" className="end-key">Half of all futures fall in the solid part</span>
        <span role="columnheader">Typical</span><span role="columnheader">1 In 10 Above</span>
      </div>
      {rows.map(({ slot, at }) => (
        <div key={slot.id} role="row" className={`end-row${focus && focus !== slot.id ? " is-back" : ""}`}
          style={{ "--plan": swatch(slot.color) } as React.CSSProperties}>
          <span role="cell" className="end-name">{slot.name}</span>
          <span role="cell" className="end-poor">{about(at[0])}</span>
          <span role="cell" className="end-track" aria-hidden="true">
            <i style={{ left: place(at[0]), width: place(at[4] - at[0]) }} />
            <i className="is-half" style={{ left: place(at[1]), width: place(at[3] - at[1]) }} />
            <b style={{ left: place(at[2]) }} />
          </span>
          <span role="cell" className="end-typical">{about(at[2])}</span>
          <span role="cell">{about(at[4])}</span>
        </div>
      ))}
    </div>
  );
}

function ReachTable({ slots, focus }: { slots: CompareSlot[]; focus: string | null }) {
  const swatch = useSwatch();
  return (
    <div className="table-scroll"><table className="table is-figures compare-table">
      <colgroup><col /><col /><col /><col /></colgroup>
      <thead><tr><th>Plan</th><th>Needed Before 59½</th><th>Reachable When You Retire</th><th>Used In The First Year</th></tr></thead>
      <tbody>
        {slots.map((slot) => {
          const b = slot.result.bridge;
          return (
            <tr key={slot.id} className={focus && focus !== slot.id ? "is-back" : ""}>
              <td><span className="plan-dot" style={{ background: swatch(slot.color) }} />{slot.name}</td>
              {b?.has_bridge ? <>
                <td>{fmtAbout(b.bridge_funding_total_real)}</td>
                <td>{fmtAbout(b.at_retirement?.accessible_real)}</td>
                <td>{fmtPct(reachableDraw(slot), 0)}</td>
              </> : <td colSpan={3} className="detail-word">Retires after 59½</td>}
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );
}

export function Views({ slots, focus }: { slots: CompareSlot[]; focus: string | null }) {
  const axisMode = useStore((s) => s.axisMode);
  const some = (test: (s: CompareSlot) => unknown) => slots.some(test);
  const options: { id: View; label: string }[] = [
    ...(some((s) => !isRetired(s.scenario)) ? [{ id: "when" as const, label: "When You Could Retire" }] : []),
    { id: "worth", label: "Net Worth" },
    { id: "lasting", label: "Will It Last" },
    { id: "left", label: "What Is Left" },
    ...(some((s) => s.result.bridge?.has_bridge) ? [{ id: "reach" as const, label: "Before 59½" }] : []),
    ...(some((s) => enjoyedSpending(s).some((v) => v > 0)) ? [{ id: "enjoy" as const, label: "Enjoyment" }] : []),
  ];
  const view = useView("compare", options);
  const chart = { slots, axisMode, focusId: focus };
  const working = slots.filter((s) => !isRetired(s.scenario));
  const swept = working.filter((s) => s.sweep);
  const VIEWS: Record<View, { say: () => string; info: string; body: () => React.ReactNode }> = {
    when: {
      say: () => whenLine(swept), info: "How likely each plan is to work for every age you might retire at. The dot is the first age that meets the target.",
      body: () => (swept.length ? <CompareWhenChart {...chart} slots={swept} /> : <Working />),
    },
    worth: { say: () => worthLine(slots), info: "What you own less what you owe, in a typical future and in today's dollars. The dot is when you retire.",
      body: () => <CompareWorthChart {...chart} /> },
    lasting: { say: () => lastingLine(slots), info: A.survival, body: () => <CompareLastingChart {...chart} /> },
    left: { say: () => poorLine(slots), info: "Savings at the end of the plan, in today's dollars. Luck with markets makes the range wide.",
      body: () => <EndRanges slots={slots} focus={focus} /> },
    reach: { say: () => bridgeLine(slots), info: A.bridgeConfidence,
      body: () => <><CompareReachChart {...chart} /><ReachTable slots={slots} focus={focus} /></> },
    enjoy: { say: () => enjoyedLine(slots, (s) => enjoyedSpending(s).reduce((a, b) => a + b, 0)), info: A.fulfillment,
      body: () => <CompareEnjoymentChart {...chart} /> },
  };
  const { say, info, body } = VIEWS[view];
  return (
    <section className="card compare-views" aria-label="Charts">
      <Choice label="What to compare" value={view} options={options.map((o) => ({ value: o.id, label: o.label }))}
        onChange={(id) => useStore.setState((s) => ({ views: { ...s.views, compare: id } }))} />
      <p className="compare-says">{say()}<InfoTip text={info} /></p>
      {body()}
    </section>
  );
}
