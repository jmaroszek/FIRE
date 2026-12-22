import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { SeriesChart } from "../../components/charts";
import { Field, InfoTip, NumberInput, Section, fmtMoney } from "../../components/ui";
import { POOL_LABELS } from "../../labels";
import { useStore } from "../../store";
import type { Scenario, Snapshot } from "../../types";
import { POOLS, poolBalances } from "./pools";

type Draft = Required<Pick<Snapshot, "balances" | "spending" | "liabilities">>;

const sum = (o: Record<string, number> | undefined) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);

export default function History({ scenario: s }: { scenario: Scenario }) {
  const { snapshots, categories, addSnapshot, deleteSnapshot } = useStore(useShallow((st) => ({
    snapshots: st.snapshots, categories: st.categories, addSnapshot: st.addSnapshot, deleteSnapshot: st.deleteSnapshot,
  })));
  const [draft, setDraft] = useState<Draft | null>(null);
  const loans = s.liabilities ?? [];
  const amount = (part: keyof Draft, key: string, label: string) => (
    <Field key={key} label={label}>
      <NumberInput money value={draft![part][key] ?? 0} step={500} min={0}
        onChange={(v) => setDraft({ ...draft!, [part]: { ...draft![part], [key]: v } })} />
    </Field>
  );
  return (
    <>
      {snapshots.length >= 2 && (
        <Section title="Net Worth You Recorded">
          <SeriesChart x={snapshots.map((sn) => new Date(sn.date).getFullYear())} axisMode="year" yFormat="money" title=""
            series={[{ name: "Recorded Net Worth", color: "#58a6ff", fill: true,
              values: snapshots.map((sn) => sum(sn.balances) - sum(sn.liabilities)) }]} />
        </Section>
      )}
      <Section title="Yearly Records" info="Record your balances and spending about once a year to see how you are really doing against the plan."
        actions={!draft && <button type="button" onClick={() => setDraft({
          balances: poolBalances(s.accounts),
          spending: { ...snapshots[snapshots.length - 1]?.spending },
          liabilities: Object.fromEntries(loans.map((l) => [l.name, l.balance])),
        })}>Record Today</button>}>
        {draft && (
          <div className="record">
            <h4>Balances</h4>
            <div className="fields">{POOLS.map((p) => amount("balances", p, POOL_LABELS[p]))}</div>
            {loans.length > 0 && <><h4>Loans</h4><div className="fields">{loans.map((l) => amount("liabilities", l.name, l.name))}</div></>}
            <h4>Spending In A Year<InfoTip text="Leave out income tax and loan payments, which are followed elsewhere." /></h4>
            <div className="fields">{categories.map((c) => amount("spending", c.slug, c.name))}</div>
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
          <table className="table fit is-figures">
            <thead><tr><th>Date</th><th>Accounts</th><th>Loans</th><th>Spending A Year</th><th /></tr></thead>
            <tbody>
              {[...snapshots].reverse().map((sn) => (
                <tr key={sn.date}>
                  <td>{sn.date}</td><td>{fmtMoney(sum(sn.balances))}</td>
                  <td>{sum(sn.liabilities) > 0 ? fmtMoney(sum(sn.liabilities)) : "–"}</td>
                  <td>{sum(sn.spending) > 0 ? fmtMoney(sum(sn.spending)) : "–"}</td>
                  <td><button type="button" className="ghost icon" aria-label={`Delete the record of ${sn.date}`} title="Delete"
                    onClick={() => deleteSnapshot(sn.date)}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : !draft && <p className="hint">Nothing recorded yet.</p>}
      </Section>
    </>
  );
}
