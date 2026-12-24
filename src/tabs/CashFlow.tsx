import { useState } from "react";
import { Figures, PageHead, fmtMoney, fmtPct, useView } from "../components/ui";
import { benefitsOf, moneyByYear, occurrences } from "../planShape";
import { currentLoans, currentSpending, invested, isRetired } from "../stage";
import { partnerDates } from "../partner";
import { activeIn } from "../timeline";
import { useStore } from "../store";
import type { Scenario } from "../types";
import PayStops from "./cashflow/PayStops";
import Protection from "./cashflow/Protection";
import RetirementSpending from "./cashflow/RetirementSpending";
import SocialSecurity from "./cashflow/SocialSecurity";
import TimelineView from "./cashflow/TimelineView";
import "../styles/cashflow.css";

type View = "timeline" | "social" | "spending" | "stress";

export default function CashFlow() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <CashFlowOf scenario={scenario} />;
}

function CashFlowOf({ scenario }: { scenario: Scenario }) {
  const views: { id: View; label: string }[] = [
    { id: "timeline", label: "Timeline" },
    { id: "social", label: "Social Security" },
    { id: "spending", label: "Retirement Spending" },
    ...(isRetired(scenario) ? [] : [{ id: "stress" as const, label: "If Pay Stops" }]),
  ];
  const view = useView("cashflow", views);
  return (
    <div className="stack">
      <PageHead title="Cash Flow" views={views} view={view} />
      {view === "timeline" && <>
        <ThisYear scenario={scenario} />
        <TimelineView scenario={scenario} />
      </>}
      {view === "social" && <SocialSecurity scenario={scenario} />}
      {view === "spending" && <RetirementSpending scenario={scenario} />}
      {view === "stress" && <><PayStops scenario={scenario} /><Protection scenario={scenario} /></>}
    </div>
  );
}

/** What this year's spending holds besides living and medical costs. */
function beyondLiving(s: Scenario): string {
  const parts = [...(s.housing?.enabled && s.housing.owned ? ["your home"] : []), ...(currentLoans(s).length ? ["loans"] : [])];
  const events = s.events.some((e) => e.amount > 0 && occurrences(s, e).includes(s.sim.start_year - s.profile.birth_year));
  return [...parts, ...(events ? ["one-time costs"] : [])].join(" and ") || "other costs";
}

/** What comes in, goes out and gets saved this year. */
function ThisYear({ scenario: s }: { scenario: Scenario }) {
  const latest = useStore((st) => st.result);
  // The last figures stay, dimmed, while an edit is worked out, so nothing below them jumps.
  const [result, setResult] = useState(latest);
  if (latest && latest !== result) setResult(latest);
  const updating = latest ? "" : "is-updating";
  const now = s.sim.start_year - s.profile.birth_year;
  const spouse = s.partner?.enabled && partnerDates(s)!.retires > now ? s.partner.income : null;
  const other = (spouse ? spouse.gross_salary + (spouse.bonus ?? 0) : 0)
    + (s.income_streams ?? []).reduce((a, i) => a + (activeIn(i, now) ? i.annual : 0), 0);
  const spending = moneyByYear(s, benefitsOf(s, result)).spending[0];
  const beyond = spending - currentSpending(s);
  const spent = { label: "Spending", value: fmtMoney(spending),
    sub: beyond >= 1 ? `with ${fmtMoney(beyond)} for ${beyondLiving(s)}` : undefined };
  if (isRetired(s)) {
    const income = other + (result?.ss_income_median_real[0] ?? 0);
    const drawn = Math.max(0, spending - income);
    const savings = invested(s);
    return <div className={updating}><Figures items={[
      { label: "Income This Year", value: fmtMoney(income) },
      spent,
      { label: "Drawn From Savings", value: fmtMoney(drawn), sub: savings > 0 ? `${fmtPct(drawn / savings)} of ${fmtMoney(savings)}, before tax` : undefined,
        info: "Around 4% is a common starting point for a 30-year retirement. A shorter one can support more." },
    ]} /></div>;
  }
  const income = s.income.gross_salary + (s.income.bonus ?? 0) + other;
  const saved = result ? Object.values(result.investing_real ?? {}).reduce((sum, arr) => sum + (arr?.[0] ?? 0), 0) : null;
  const takeHome = Math.max(0, income - (result?.taxes_median_real?.[0] ?? 0));
  const match = result?.investing_real?.match?.[0] ?? 0;
  return <div className={updating}><Figures items={[
    { label: "Income This Year", value: fmtMoney(income) },
    { label: "Take-Home", value: result ? fmtMoney(takeHome) : "…" },
    spent,
    { label: "Saved", value: saved == null ? "…" : fmtMoney(saved),
      sub: saved != null && takeHome > 0 ? `${fmtPct(saved / takeHome, 0)} of take-home${match >= 1 ? `, with ${fmtMoney(match)} of match` : ""}` : undefined },
  ]} /></div>;
}
