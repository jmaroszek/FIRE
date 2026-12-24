import { InfoTip, PercentInput, Section, fmtMoney } from "../../components/ui";
import { amortize, laterPayment, type LoanTerms } from "../../housing";
import { useStore } from "../../store";
import type { HousingConfig, Scenario } from "../../types";
import { useKept } from "./parts";
import { loanTerms } from "./terms";

/** What a point usually takes off the rate. */
const POINT = 0.0025;

interface Option { id: string; name: string; years: number; points: number; type: "fixed" | "arm" }

const OPTIONS: Option[] = [
  { id: "30", name: "30 years", years: 30, points: 0, type: "fixed" },
  { id: "20", name: "20 years", years: 20, points: 0, type: "fixed" },
  { id: "15", name: "15 years", years: 15, points: 0, type: "fixed" },
  { id: "point", name: "30 years, 1 point", years: 30, points: 1, type: "fixed" },
  { id: "arm", name: "Adjustable", years: 30, points: 0, type: "arm" },
];

const isPlan = (o: Option, h: HousingConfig) =>
  o.years === h.loan_term_years && o.points === h.points && o.type === h.loan_type;

/** How far an amount is from the plan's: "$574 more". */
const against = (v: number) => (Math.abs(v) < 1 ? "the same" : `${fmtMoney(Math.abs(v))} ${v > 0 ? "more" : "less"}`);

/** The loan in the plan beside the usual alternatives, for the same price and down payment. */
export default function Loans({ scenario: s, h }: { scenario: Scenario; h: HousingConfig }) {
  const setScenario = useStore((st) => st.setScenario);
  const [typed = {}, keep] = useKept<Record<string, number>>(`${s.name}:quotes`);
  const up = (patch: Partial<HousingConfig>) => setScenario({ ...s, housing: { ...h, ...patch } });
  const options = OPTIONS.some((o) => isPlan(o, h)) ? OPTIONS
    : [{ id: "own", name: `${h.loan_term_years} years${h.loan_type === "arm" ? ", adjustable" : ""}${h.points > 0 ? `, ${h.points} points` : ""}`,
      years: h.loan_term_years, points: h.points, type: h.loan_type }, ...OPTIONS];
  // the plan's rate, before any points were paid to lower it
  const quoted = h.mortgage_rate + h.points * POINT;
  const rateOf = (o: Option) => (isPlan(o, h) ? h.mortgage_rate : typed[o.id] ?? Math.max(quoted - o.points * POINT, 0));
  // Changing the plan's own rate, or taking another loan, must not move the other quotes.
  const hold = () => keep({ ...typed, ...Object.fromEntries(options.map((o) => [o.id, rateOf(o)])) });

  const rows = options.map((option) => {
    const terms: LoanTerms = { ...loanTerms(h), rate: rateOf(option), termYears: option.years, points: option.points, type: option.type };
    const loan = amortize(terms);
    return { option, loan, later: laterPayment(terms), cost: loan.totalInterest + (loan.loan * option.points) / 100 };
  });
  const now = rows.find((r) => isPlan(r.option, h))!;
  const most = Math.max(...rows.map((r) => r.loan.loan + r.cost), 1);

  if (now.loan.loan <= 0) {
    return <Section title="No loan to compare"><p className="hint">You put down the full price, so there is no mortgage.</p></Section>;
  }
  return (
    <Section title={`Ways to borrow ${fmtMoney(now.loan.loan)}`}
      info="Every loan starts at your plan's rate. A point is assumed to lower it by a quarter of a percent. Shorter loans often have a lower rate, so type the rates you are offered.">
      <div className="loans" role="table" aria-label="Loans">
        <div className="loan is-head" role="row">
          <span role="columnheader">Loan</span><span role="columnheader">Rate</span><span role="columnheader">Monthly</span>
          <span role="columnheader">Cost of borrowing<InfoTip text="All the interest, and any points. The bar is everything you pay back: the loan itself, then what borrowing it costs." /></span>
          <span role="columnheader" aria-label="Choose" />
        </div>
        {rows.map(({ option: o, loan, later, cost }) => {
          const current = o === now.option;
          return (
            <div key={o.id} className={`loan${current ? " is-on" : ""}`} role="row">
              <span className="loan-name" role="cell"><strong>{o.name}</strong>
                {o.type === "arm" && <span>first rate for {h.arm_fixed_years} years</span>}</span>
              <span role="cell"><PercentInput label={`Rate for ${o.name}`} value={rateOf(o)} step={0.125} min={0}
                onChange={(rate) => { if (current) { hold(); up({ mortgage_rate: rate }); } else keep({ ...typed, [o.id]: rate }); }} /></span>
              <span className="loan-amount" role="cell"><strong>{fmtMoney(loan.monthly)}</strong>
                <span>{later != null ? `then ${fmtMoney(later)}` : current ? "" : against(loan.monthly - now.loan.monthly)}</span></span>
              <span className="loan-cost" role="cell">
                <span className="loan-bar" aria-hidden="true" style={{ width: `${((loan.loan + cost) / most) * 100}%` }}>
                  <span style={{ flexGrow: loan.loan }} /><span className="is-cost" style={{ flexGrow: cost }} />
                </span>
                <span className="loan-amount"><strong>{fmtMoney(cost)}</strong><span>{current ? "" : against(cost - now.cost)}</span></span>
              </span>
              <span className="loan-use" role="cell">{current ? <span>In your plan</span>
                : <button type="button" aria-label={`Use: ${o.name}`} onClick={() => {
                    hold();
                    up({ mortgage_rate: rateOf(o), loan_term_years: o.years, points: o.points, loan_type: o.type });
                  }}>Use</button>}</span>
            </div>
          );
        })}
      </div>
    </Section>
  );
}
