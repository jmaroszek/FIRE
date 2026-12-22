import type { LoanTerms } from "../../housing";
import type { HousingConfig } from "../../types";

export const loanTerms = (h: HousingConfig): LoanTerms => ({
  price: h.home_price, downPct: h.down_payment_pct, rate: h.mortgage_rate, termYears: h.loan_term_years,
  points: h.points, type: h.loan_type, armFixedYears: h.arm_fixed_years, armResetRate: h.arm_reset_rate,
});
