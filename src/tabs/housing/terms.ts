import { amortize, laterPayment, type LoanTerms, type RentVsBuyInput } from "../../housing";
import type { HousingConfig, Scenario } from "../../types";

export const loanTerms = (h: HousingConfig): LoanTerms => ({
  price: h.home_price, downPct: h.down_payment_pct, rate: h.mortgage_rate, termYears: h.loan_term_years,
  points: h.points, type: h.loan_type, armFixedYears: h.arm_fixed_years, armResetRate: h.arm_reset_rate,
});

export interface MonthlyCosts { mortgage: number; tax: number; repairs: number; insurance: number; pmi: number; total: number }

/** What the home costs in its first months, in today's dollars. */
export function monthlyCosts(h: HousingConfig): MonthlyCosts {
  const loan = amortize(loanTerms(h));
  const owes = h.owned ? (h.owned_balance ?? 0) > 0 : loan.loan > 0;
  const c = {
    mortgage: !owes ? 0 : h.owned ? (h.owned_payment ?? 0) / 12 : loan.monthly,
    tax: (h.home_price * h.property_tax_rate) / 12,
    repairs: (h.home_price * h.maintenance_pct) / 12,
    insurance: h.insurance_annual / 12,
    pmi: !h.owned && h.down_payment_pct < 0.2 ? (loan.loan * h.pmi_rate) / 12 : 0,
  };
  return { ...c, total: c.mortgage + c.tax + c.repairs + c.insurance + c.pmi };
}

/** An adjustable loan's payment after the first rate ends, or null. */
export const paymentLater = (h: HousingConfig): number | null => (h.owned ? null : laterPayment(loanTerms(h)));

/** The plan's home against renting. Only the rent and the years to compare are missing. */
export const rentOrBuyTerms = (s: Scenario, h: HousingConfig, investReturnReal: number): Omit<RentVsBuyInput, "monthlyRent" | "years"> => ({
  price: h.home_price, downPct: h.down_payment_pct, closingPct: h.closing_costs_pct, rate: h.mortgage_rate,
  termYears: h.loan_term_years, propertyTaxRate: h.property_tax_rate, insuranceAnnual: h.insurance_annual,
  maintenancePct: h.maintenance_pct, appreciationReal: h.appreciation_real, inflation: s.inflation.mean,
  investReturnReal, sellingCostsPct: h.selling_costs_pct, points: h.points, pmiRate: h.pmi_rate,
  arm: h.loan_type === "arm" ? { fixedYears: h.arm_fixed_years, rate: h.arm_reset_rate } : undefined,
});
