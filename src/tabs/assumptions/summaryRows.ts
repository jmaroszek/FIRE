// Every number the plan stands on, grouped by the tab where it is changed.

import { fmtMoney, fmtPct } from "../../format";
import { currentSpending } from "../../stage";
import type { Tab } from "../../store";
import type { Scenario, SimulateResult } from "../../types";
import { sourceOf } from "./returns";

export interface SummaryRow { label: string; value: string; view?: string }
export interface SummaryGroup { title: string; tab: Tab; rows: SummaryRow[] }

const several = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SOURCE = { history: "Real History", shifted: "History, Own Averages", own: "Own Averages" } as const;

export function summaryOf(s: Scenario, result: SimulateResult | null): SummaryGroup[] {
  const total = (items: { balance: number }[] | undefined) => (items ?? []).reduce((sum, x) => sum + x.balance, 0);
  const { conversion_rule: rule, social_security: ss, spending_strategy: spend, market } = s;
  const partner = s.partner?.enabled ? s.partner : null;
  const three = (o: { stocks: number; bonds: number; cash: number }, digits: number) =>
    [o.stocks, o.bonds, o.cash].map((v) => fmtPct(v, digits)).join(" / ");
  const benefit = (mode: string | undefined, entered: number, estimate: number | undefined) =>
    `${mode === "estimated" ? (estimate == null ? "…" : fmtMoney(estimate)) : fmtMoney(entered)} A Month`;
  const ownMixes = Object.values(s.pool_allocations ?? {}).some(Boolean) || (s.pool_allocation_schedule ?? []).length > 0;
  const laterMixes = (s.allocation_schedule ?? []).length;
  const source = sourceOf(s);
  const home = s.housing?.enabled ? s.housing : null;
  const rows = (...all: (SummaryRow | false | null)[]) => all.filter((r): r is SummaryRow => Boolean(r));

  return [
    { title: "You", tab: "assumptions", rows: rows(
      { label: "Born", value: String(s.profile.birth_year), view: "you" },
      { label: "Retire At", value: String(s.retirement_age), view: "you" },
      { label: "Plan Until", value: String(s.profile.horizon_age), view: "you" },
      partner && { label: "Partner Born", value: String(partner.birth_year), view: "partner" },
      { label: "Taxes Filed", value: partner ? "Jointly" : "Single", view: "you" },
      { label: "State Income Tax", value: fmtPct(s.profile.state_tax_rate), view: "you" },
      { label: "Success To Aim For", value: fmtPct(s.sim.success_threshold, 0), view: "you" },
      s.sim.legacy_target > 0 && { label: "Leave Behind", value: fmtMoney(s.sim.legacy_target), view: "you" },
    ) },
    { title: "Markets", tab: "assumptions", rows: rows(
      { label: "Returns", value: SOURCE[source], view: "market" },
      // history brings its own returns, so the entered ones would mislead
      source !== "history" && { label: "Stocks / Bonds After Inflation", view: "market",
        value: `${fmtPct(market.stocks.real_cagr)} / ${fmtPct(market.bonds.real_cagr)}` },
      { label: "Cash After Inflation", value: fmtPct(market.cash.real_cagr), view: "market" },
      { label: source === "own" ? "Inflation" : "Inflation For Raises", value: fmtPct(s.inflation.mean), view: "market" },
      { label: "Fund Fees", value: fmtPct(market.expense_ratio, 2), view: "market" },
      { label: "Futures Tried", value: s.sim.n_paths.toLocaleString("en-US"), view: "advanced" },
    ) },
    { title: "Cash Flow", tab: "cashflow", rows: rows(
      { label: "Salary", value: fmtMoney(s.income.gross_salary), view: "timeline" },
      partner && partner.income.gross_salary > 0 && { label: "Partner's Salary", value: fmtMoney(partner.income.gross_salary), view: "timeline" },
      { label: "Other Income", value: (s.income_streams ?? []).length ? several(s.income_streams.length, "Source") : "None", view: "timeline" },
      { label: "Living Costs This Year", value: fmtMoney(currentSpending(s)), view: "timeline" },
      { label: "Spending Rule", view: "spending", value: spend.kind === "constant_dollar" ? "Follow My Plan"
        : `Percent Of Savings, ${spend.rate_mode === "vpw" ? "Rising" : "Fixed"}` },
      { label: "Social Security At 67", view: "social", value: benefit(ss.benefit_mode, ss.monthly_at_fra, result?.ss_estimated_monthly_at_fra) },
      { label: "Claimed At", value: String(ss.claiming_age), view: "social" },
      (s.children ?? []).length > 0 && { label: "Children", value: String(s.children!.length), view: "timeline" },
      (s.relocations ?? []).length > 0 && { label: "Moves", value: String(s.relocations!.length), view: "timeline" },
    ) },
    { title: "Accounts", tab: "accounts", rows: rows(
      { label: "Savings", value: fmtMoney(total(s.accounts)), view: "balances" },
      { label: "Loans", value: fmtMoney(total(s.liabilities)), view: "balances" },
      { label: "Stocks / Bonds / Cash", value: three(s.allocation, 0), view: "investments" },
      laterMixes > 0 && { label: "Later Changes To The Mix", value: String(laterMixes), view: "investments" },
      ownMixes && { label: "Some Accounts", value: "Have Their Own Mix", view: "investments" },
      { label: "Roth Conversions", view: "conversions", value: rule.kind === "none" ? "None"
        : rule.kind === "fixed" ? `${fmtMoney(rule.annual_amount ?? 0)} A Year`
        : rule.bracket_top === "custom" ? `Up To ${fmtMoney(rule.custom_top ?? 0)}`
        : rule.bracket_top === "std_deduction" ? "The Untaxed Amount" : `Fill The ${rule.bracket_top}% Bracket` },
    ) },
    { title: "Healthcare", tab: "healthcare", rows: rows(
      { label: "Insurance Subsidy", value: s.aca.enabled ? "On" : "Off" },
      { label: "Medicare Surcharge", value: s.irmaa.enabled ? "On" : "Off" },
      { label: "Medical Paid From HSA", value: fmtPct(s.hsa.utilization, 0) },
      { label: "Long-Term Care", value: s.ltc?.enabled ? `${fmtMoney(s.ltc.annual_cost)} A Year` : "None" },
    ) },
    { title: "Housing", tab: "housing", rows: rows(
      { label: "Home", value: !home ? "None In The Plan" : fmtMoney(home.home_price), view: "home" },
      home && !home.owned && { label: "Bought At", value: String(home.purchase_age), view: "home" },
      home && home.sale_age != null && { label: "Sold At", value: String(home.sale_age), view: "home" },
    ) },
  ];
}
