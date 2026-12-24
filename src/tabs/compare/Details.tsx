// Every figure behind the comparison, with the ones that match folded away.

import React, { useMemo, useState } from "react";
import { InfoTip, Section } from "../../components/ui";
import type { CompareSlot } from "../../store";
import { detailRows, differs } from "./derive";
import { useSwatch } from "./useSwatch";

export function Details({ slots }: { slots: CompareSlot[] }) {
  const [all, setAll] = useState(false);
  const swatch = useSwatch();
  const groups = useMemo(() => detailRows(slots), [slots]);
  const same = groups.flatMap((g) => g.rows).filter((r) => !differs(r)).length;
  const shown = groups.map((g) => ({ ...g, rows: all ? g.rows : g.rows.filter(differs) })).filter((g) => g.rows.length);
  return (
    <Section title="What Is Different" actions={same > 0 && (
      <button type="button" className="ghost" aria-pressed={all} onClick={() => setAll(!all)}>
        {all ? "Hide What Matches" : `Show ${same} That Match`}
      </button>)}>
      <div className="table-scroll"><table className="table is-figures compare-table">
        <colgroup><col />{slots.map((s) => <col key={s.id} />)}</colgroup>
        <thead><tr>
          <th aria-label="Figure" />
          {slots.map((s) => <th key={s.id} scope="col"><span className="plan-dot" style={{ background: swatch(s.color) }} />{s.name}</th>)}
        </tr></thead>
        <tbody>
          {shown.map((g) => (
            <React.Fragment key={g.title}>
              <tr className="compare-group"><th scope="colgroup" colSpan={slots.length + 1}>{g.title}</th></tr>
              {g.rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}{r.info && <InfoTip text={r.info} />}</th>
                  {r.values.map((v, i) => <td key={slots[i].id}>{v}</td>)}
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      </table></div>
    </Section>
  );
}
