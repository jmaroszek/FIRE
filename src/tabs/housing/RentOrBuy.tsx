import { useState } from "react";
import { A } from "../../assumptions";
import { SeriesChart } from "../../components/charts";
import { Field, Figures, NumberInput, Section, fmtAbout, fmtPct } from "../../components/ui";
import { rentVsBuy } from "../../housing";
import { useStore } from "../../store";
import type { HousingConfig, Scenario } from "../../types";

export default function RentOrBuy({ scenario: s, h }: { scenario: Scenario; h: HousingConfig }) {
  const result = useStore((st) => st.result);
  const axisMode = useStore((st) => st.axisMode);
  const [rent, setRent] = useState(1500);
  const { allocation: mix, market } = s;
  // The plan's own typical return, which is right in every market mode. The entered averages
  // stand in only until the first result.
  const investReturnReal = result?.median_real_return
    ?? (mix.stocks * market.stocks.real_cagr + mix.bonds * market.bonds.real_cagr + mix.cash * market.cash.real_cagr);
  // Until the sale, or the length of the loan. Over a whole life, market growth would swamp the choice.
  const years = Math.max(1, Math.min(h.sale_age != null ? h.sale_age - h.purchase_age : h.loan_term_years,
    s.profile.horizon_age - h.purchase_age));
  const r = rentVsBuy({
    price: h.home_price, downPct: h.down_payment_pct, closingPct: h.closing_costs_pct, rate: h.mortgage_rate,
    termYears: h.loan_term_years, propertyTaxRate: h.property_tax_rate, insuranceAnnual: h.insurance_annual,
    maintenancePct: h.maintenance_pct, appreciationReal: h.appreciation_real, inflation: s.inflation.mean,
    investReturnReal, monthlyRent: rent, sellingCostsPct: h.selling_costs_pct, years,
  });
  const ahead = r.buyWealthReal[years] - r.rentWealthReal[years];
  return (
    <Section title="Rent Or Buy" info={A.housingRentVsBuy}>
      <div className="fields">
        <Field label="Rent For A Similar Place">
          <NumberInput money value={rent} step={100} min={0} suffix="a month" className="is-wide" onChange={setRent} />
        </Field>
      </div>
      <Figures items={[
        { label: "Better After", value: r.breakEvenYear != null ? `${r.breakEvenYear} years` : "Never",
          sub: r.breakEvenYear != null ? `buying wins from age ${h.purchase_age + r.breakEvenYear}` : "renting stays ahead" },
        { label: `After ${years} Years`, value: `${ahead >= 0 ? "Buying" : "Renting"} +${fmtAbout(Math.abs(ahead))}`, sub: "in today's dollars" },
        { label: "Return On Savings", value: fmtPct(investReturnReal), sub: "after inflation, as in your plan" },
      ]} />
      <SeriesChart axisMode={axisMode} yFormat="money" title=""
        x={r.buyWealthReal.map((_, i) => (axisMode === "age" ? 0 : s.profile.birth_year) + h.purchase_age + i)}
        series={[
          { name: "Buy", values: r.buyWealthReal, color: "var(--series-1)" },
          { name: "Rent And Invest", values: r.rentWealthReal, color: "var(--series-2)" },
        ]} />
    </Section>
  );
}
