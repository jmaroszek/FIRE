import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { RecordedSpendingChart, SeriesChart } from "../../components/charts";
import { Field, NumberInput, Section, fmtMoney } from "../../components/ui";
import { expenseTotalAt } from "../../expenseSections";
import { POOL_LABELS } from "../../labels";
import { useStore } from "../../store";
import type { Scenario, Snapshot } from "../../types";
import { POOLS, poolBalances } from "./pools";

/** Spending is recorded as one total. Older records split it by category, and are summed. */
const TOTAL = "total";
type Draft = Required<Pick<Snapshot, "balances" | "spending" | "liabilities">>;

const sum = (o: Record<string, number> | undefined) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);

export default function History({ scenario: s }: { scenario: Scenario }) {
  const { snapshots, addSnapshot, deleteSnapshot } = useStore(useShallow((st) => ({
    snapshots: st.snapshots, addSnapshot: st.addSnapshot, deleteSnapshot: st.deleteSnapshot,
  })));
  const [draft, setDraft] = useState<Draft | null>(null);
  const loans = s.liabilities ?? [];
  const planned = expenseTotalAt(s.expense_streams, s.sim.start_year - s.profile.birth_year);
  const yearOf = (sn: Snapshot) => new Date(sn.date).getFullYear();
  const spent = snapshots.filter((sn) => sum(sn.spending) > 0);
  const amount = (part: "balances" | "liabilities", key: string, label: string) => (
    <Field key={key} label={label}>
      <NumberInput money value={draft![part][key] ?? 0} step={500} min={0}
        onChange={(v) => setDraft({ ...draft!, [part]: { ...draft![part], [key]: v } })} />
    </Field>
  );
  const net = snapshots.map((sn) => sum(sn.balances) - sum(sn.liabilities));
  return (
    <>
      <Section title="Yearly Records" info="Once a year is enough. From the second record on, charts show how your net worth and spending move."
        actions={!draft && <button type="button" className="ghost add" onClick={() => setDraft({
          balances: poolBalances(s.accounts),
          spending: { [TOTAL]: Math.round(sum(snapshots[snapshots.length - 1]?.spending) || planned) },
          liabilities: Object.fromEntries(loans.map((l) => [l.name, l.balance])),
        })}>+ Record Today</button>}>
        {draft && (
          <div className="record">
            <h4>Balances</h4>
            <div className="fields">{POOLS.map((p) => amount("balances", p, POOL_LABELS[p]))}</div>
            {loans.length > 0 && <><h4>Loans</h4><div className="fields">{loans.map((l) => amount("liabilities", l.name, l.name))}</div></>}
            <h4>Living Costs</h4>
            <div className="fields">
              <Field label="Spent In The Last Year" info="Leave out income tax and loan payments, which are followed elsewhere.">
                <NumberInput money value={draft.spending[TOTAL]} step={1000} min={0} onChange={(v) => setDraft({ ...draft, spending: { [TOTAL]: v } })} />
              </Field>
            </div>
            <div className="detail-actions">
              <button type="button" className="primary" onClick={async () => {
                await addSnapshot({ date: new Date().toISOString().slice(0, 10), ...draft });
                setDraft(null);
              }}>Save</button>
              <button type="button" className="ghost" onClick={() => setDraft(null)}>Cancel</button>
            </div>
          </div>
        )}
        {snapshots.length > 0 ? (
          <div className="table-scroll"><table className="table fit is-figures">
            <thead><tr><th>Date</th><th>Accounts</th><th>Loans</th><th>Net Worth</th><th>Spent That Year</th><th /></tr></thead>
            <tbody>
              {[...snapshots].reverse().map((sn) => (
                <tr key={sn.date}>
                  <td>{sn.date}</td><td>{fmtMoney(sum(sn.balances))}</td>
                  <td>{sum(sn.liabilities) > 0 ? fmtMoney(sum(sn.liabilities)) : "–"}</td>
                  <td>{fmtMoney(sum(sn.balances) - sum(sn.liabilities))}</td>
                  <td>{sum(sn.spending) > 0 ? fmtMoney(sum(sn.spending)) : "–"}</td>
                  <td><button type="button" className="ghost icon" aria-label={`Delete the record of ${sn.date}`} title="Delete"
                    onClick={() => deleteSnapshot(sn.date)}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : !draft && <p className="hint">Save today's balances once a year to see how you are really doing.</p>}
      </Section>
      {snapshots.length >= 2 && <div className={spent.length >= 2 ? "split is-even" : undefined}>
        <Section title="Net Worth You Recorded">
          <SeriesChart x={snapshots.map(yearOf)} axisMode="year" yFormat="money" title=""
            series={[{ name: "Recorded Net Worth", color: "#58a6ff", fill: true, values: net }]} />
        </Section>
        {spent.length >= 2 && <Section title="Spending You Recorded" info="In today's dollars. Bars climbing past the line mean you live on more than you planned for.">
          <RecordedSpendingChart years={spent.map(yearOf)} planned={planned}
            spending={spent.map((sn) => sum(sn.spending) * (1 + s.inflation.mean) ** (s.sim.start_year - yearOf(sn)))} />
        </Section>}
      </div>}
    </>
  );
}
