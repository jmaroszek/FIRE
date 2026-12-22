import { InfoTip, Section, fmtMoney, fmtPct } from "../../components/ui";
import { amortize, type LoanTerms } from "../../housing";
import type { HousingConfig } from "../../types";
import { loanTerms } from "./terms";

/** The loan in the plan beside the usual alternatives, for the same price and down payment. */
export default function Loans({ h }: { h: HousingConfig }) {
  const terms = loanTerms(h);
  const other = (label: string, t: Partial<LoanTerms>) => ({ label, loan: amortize({ ...terms, type: "fixed", points: 0, termYears: 30, ...t }) });
  const rows = [
    { label: "In Your Plan", loan: amortize(terms) },
    other("30 Years, Fixed", {}),
    other("15 Years, Fixed", { termYears: 15 }),
    other("30 Years, 1 Point", { points: 1, rate: Math.max(h.mortgage_rate - 0.0025, 0) }),
    other(`5 Years Fixed, Then ${fmtPct(h.arm_reset_rate)}`, { type: "arm", armFixedYears: 5 }),
  ];
  return (
    <Section title="Same Home, Different Loans" info="All at your plan's rate. A point is assumed to lower it by a quarter of a percent.">
      <div className="table-scroll"><table className="table fit is-figures">
        <thead><tr><th>Loan</th><th>Monthly</th><th>Interest In All</th>
          <th>Equity After 10 Years<InfoTip text="Down payment and principal paid, without any growth in the home's value." /></th><th>Paid Off After</th></tr></thead>
        <tbody>
          {rows.map(({ label, loan }, i) => {
            const then = loan.schedule[Math.min(10, loan.schedule.length - 1)];
            return (
              <tr key={label} className={i === 0 ? "is-current" : undefined}>
                <td>{label}</td><td>{fmtMoney(loan.monthly)}</td><td>{fmtMoney(loan.totalInterest)}</td>
                <td>{fmtMoney(terms.price - then.balance)}</td><td>{loan.payoffYear} years</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </Section>
  );
}
