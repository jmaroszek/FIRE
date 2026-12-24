// TypeScript mirror of engine/fire_engine/scenario.py (SCHEMA_VERSION 12)

export type AccountType =
  | "taxable" | "trad_401k" | "trad_ira" | "roth_ira" | "roth_401k" | "hsa" | "cash";

export interface Account {
  type: AccountType;
  balance: number;
  /** Whose it is, for traditional and Roth in a couple: age rules follow the owner. */
  owner?: "you" | "partner";
  cost_basis?: number | null;
  roth_contribution_basis?: number;
  roth_conversions?: Record<string, number>;
}

export interface Allocation { stocks: number; bonds: number; cash: number }
export interface AssetParams { real_cagr: number; vol: number }

/** An age-keyed override of the base allocation — a glidepath segment. Applies
 *  from start_age until the next segment (mirrors WaterfallSegment). */
export interface AllocationSegment {
  start_age: number;
  starts_at_retirement?: boolean;
  allocation: Allocation;
}

/** Asset location: optional per-pool mixes overriding the global allocation.
 *  A pool left null/absent follows the global allocation (base + glidepath +
 *  allocation events). Rebalancing inside trad/roth/hsa is free; shifting the
 *  taxable pool's mix realizes capital gains on the turnover in the engine. */
export interface PoolAllocations {
  taxable?: Allocation | null;
  trad?: Allocation | null;
  roth?: Allocation | null;
  hsa?: Allocation | null;
}

/** An age-keyed override of pool_allocations. Each segment's `pools` replaces
 *  the base WHOLESALE from its start_age — a pool set to null in the active
 *  segment follows the global allocation even if an earlier segment overrode it. */
export interface PoolAllocationSegment {
  start_age: number;
  starts_at_retirement?: boolean;
  pools: PoolAllocations;
}

export interface MarketModel {
  mode: "bootstrap" | "parametric";
  stocks: AssetParams;
  bonds: AssetParams;
  cash: AssetParams;
  bootstrap_mean_block: number;
  bootstrap_mean_shift: boolean;
  dividend_yield: number;
  /** Interest paid by bonds in the brokerage, taxed as ordinary income each year. */
  bond_yield?: number;
  /** Weighted fund expense ratio (e.g. 0.0005 = 0.05%); drags the invested return. */
  expense_ratio: number;
}

export interface InflationModel {
  mean: number; persistence: number; sigma: number; initial: number;
}

export interface Income {
  gross_salary: number;
  real_growth: number;
  growth_mode: "nominal" | "real";
  employer_match_pct: number;
  /** Annual bonus on the primary salary line (today's $); compounds at the same
   *  raise, stops at retirement, counts as own FICA/SS wages. */
  bonus?: number;
  /** Per-path lognormal year-to-year variability of the bonus (0 = steady). */
  bonus_vol?: number;
}

/** A secondary income source layered on the primary salary (side hustle, rental,
 *  spouse). No employer match; active over [start_age, end_age]; optional vol. */
export interface IncomeStream {
  name: string;
  annual: number;
  start_age?: number | null;
  end_age?: number | null;
  /** Tied to retirement: that bound moves with the retirement age. */
  starts_at_retirement?: boolean;
  ends_at_retirement?: boolean;
  real_growth: number;
  growth_mode: "nominal" | "real";
  vol: number;
  /** Own FICA/SE-taxed wages — counts toward the Social Security record. */
  ss_covered?: boolean;
}

export interface ExpenseStream {
  /** Stable UI identity. Names are display text and may be duplicated. */
  id?: string | null;
  /** Optional visual grouping only; has no effect on engine math. */
  section_id?: string | null;
  name: string;
  annual: number;
  start_age?: number | null;
  end_age?: number | null;
  /** Tied to retirement: that bound moves with the retirement age. */
  starts_at_retirement?: boolean;
  ends_at_retirement?: boolean;
  inflates: boolean;
  extra_inflation: number;
  is_medical: boolean;
  essential: boolean;
}

export interface ExpenseSection {
  id: string;
  name: string;
  collapsed: boolean;
}

/** A named stretch of life on the timeline. It changes no math. */
export interface LifePhase {
  name: string;
  start_age: number;
}

/** A child, born or planned. Costs are in today's dollars and end by themselves. */
export interface Child {
  name: string;
  birth_year: number;
  /** Each year through 17. */
  annual_cost: number;
  /** On top of that, through 4. */
  childcare_annual: number;
  /** Your share of a year of college, from the year they turn 18. */
  college_annual: number;
  college_years: number;
}

/** A 529 plan, shared by all children. It pays for college and nothing else. */
export interface CollegeSavings {
  balance: number;
  /** What was put in; null = the whole balance. */
  contributed?: number | null;
  annual_contribution: number;
}

/** A move that holds from an age until the next one. */
export interface Relocation {
  name: string;
  start_age: number;
  starts_at_retirement?: boolean;
  /** Null keeps what applied before the move. */
  state_tax_rate?: number | null;
  state_taxes_ss?: boolean | null;
  /** Everyday costs there against where you live today: -0.15 is 15% cheaper. */
  spending_change: number;
}

export interface Liability {
  name: string;
  balance: number;
  interest_rate: number;
  annual_payment: number;
  /** Future loan: begins amortizing at this age; null = present-day debt. */
  start_age?: number | null;
}

export interface GuardrailRule {
  enabled: boolean;
  band: number;
  cut: number;
  boost: number;
  floor_mult: number;
  cap_mult: number;
}

export interface SpendingStrategy {
  kind: "constant_dollar" | "percent_portfolio";
  rate_mode: "fixed" | "vpw";
  rate: number;
  vpw_real_return: number;
  bounded: boolean;
  floor_mult: number;
  ceiling_mult: number;
  smoothing: number;
}

export interface WaterfallStep {
  account: AccountType;
  kind: "to_match" | "max" | "fixed";
  amount?: number | null;
}

/** An age-keyed override of the base waterfall (e.g. divert to taxable while
 *  saving for a house). Applies from start_age until the next segment. */
export interface WaterfallSegment {
  start_age: number;
  steps: WaterfallStep[];
}

export type WithdrawalSource =
  | "cash" | "taxable" | "roth_basis" | "roth_matured_conversions"
  | "trad" | "hsa" | "roth_earnings";

export interface WithdrawalPolicy {
  order: WithdrawalSource[]; // before 59½
  late_order: WithdrawalSource[]; // 59½ and after
  cash_buffer: number;
  allow_early_trad_with_penalty: boolean;
  /** Penalty-free ways into traditional money before 59½. */
  early_access?: "none" | "rule_of_55" | "sepp";
  sepp_share?: number;
  sepp_rate?: number;
  /** Tax-aware decumulation (59½+). "priority" = strict order (trad draw
   * uncapped). "bracket_filled" = cap the traditional spending draw at
   * `bracket_top`, spilling the overflow to Roth. */
  mode?: "priority" | "bracket_filled";
  bracket_top?: "std_deduction" | "10" | "12" | "22" | "custom";
  custom_top?: number;
}

export interface ConversionRule {
  kind: "none" | "fixed" | "fill_bracket";
  annual_amount: number;
  bracket_top: "std_deduction" | "10" | "12" | "22" | "custom";
  custom_top?: number;
  start_age?: number | null;
  end_age?: number | null;
  /** Hold conversions under the ACA subsidy cliff while on marketplace coverage. */
  protect_aca_subsidy?: boolean;
}

export interface SocialSecurity {
  monthly_at_fra: number; claiming_age: number; haircut: number;
  /** "manual" = use monthly_at_fra (ssa.gov figure); "estimated" = derive it
   * from the plan's covered-earnings history. */
  benefit_mode?: "manual" | "estimated";
  work_start_age?: number | null;   // first year of covered earnings (estimated)
  prior_avg_earnings?: number;       // today's $, flat fill before plan start
  recorded_earnings?: Record<number, number>;  // age -> today's $ (from snapshots)
}

export interface HSARule {
  utilization: number;
  coverage: "self_only" | "family";
  cash_buffer: number;
}

export interface ACAConfig {
  enabled: boolean;
  benchmark_annual: number;
  actual_annual: number;
  /** 0 = start when retired; otherwise delay ACA marketplace coverage until this age. */
  coverage_start_age: number;
  coverage_end_age: number;
  /** current_law = 400%-FPL cliff; enhanced = the expired 2021-2025 schedule. */
  subsidy_rules?: "current_law" | "enhanced";
  /** 0 = the published guideline for the plan's start year. */
  fpl_base_single: number;
}

export interface IRMAABracket { magi_threshold: number; annual_surcharge: number }

export interface IRMAAConfig {
  enabled: boolean;
  start_age: number;
  /** Empty = the published tiers for the plan's start year. */
  brackets: IRMAABracket[];
}

/** Long-term / end-of-life care provision: a late-life essential, HSA-eligible
 *  medical expense over [onset_age, onset_age + duration_years). Off by default. */
export interface LTCConfig {
  enabled: boolean;
  onset_age: number;
  annual_cost: number;
  duration_years: number;
  extra_inflation: number;
}

/** Primary residence (today's $ unless noted). One config from which the engine
 *  derives the mortgage, carrying costs, and an appreciating home asset. The home
 *  equity rides a separate "net worth including home" line and stays out of the
 *  withdrawal / FIRE-success math. Off by default. Mirrors engine HousingConfig. */
export interface HousingConfig {
  enabled: boolean;
  // A home already owned: home_price is what it is worth today
  owned?: boolean;
  /** Mortgage still owed today, and its yearly principal and interest. */
  owned_balance?: number;
  owned_payment?: number;
  /** What was paid for it, for the tax on a sale. Null = today's value. */
  owned_purchase_price?: number | null;
  // Purchase
  purchase_age: number;
  home_price: number;
  down_payment_pct: number;
  closing_costs_pct: number;
  /** Account the up-front cash comes from; null = use the withdrawal policy. */
  down_payment_account: AccountType | null;
  // Mortgage
  loan_term_years: number;
  loan_type: "fixed" | "arm";
  mortgage_rate: number;
  points: number;
  arm_fixed_years: number;
  arm_reset_rate: number;
  // Carrying costs
  property_tax_rate: number;
  insurance_annual: number;
  maintenance_pct: number;
  appreciation_real: number;
  pmi_rate: number;
  // Sale / downsize
  sale_age?: number | null;
  selling_costs_pct: number;
  cap_gains_exclusion: number;
  cap_gains_rate: number;
  sale_proceeds_account: AccountType;
  // Taxes
  itemize_deductions: boolean;
}

/** The default HousingConfig (mirror of engine defaults: WI/Madison seed, off). */
export const DEFAULT_HOUSING: HousingConfig = {
  enabled: false,
  owned: false,
  owned_balance: 0,
  owned_payment: 0,
  owned_purchase_price: null,
  purchase_age: 30,
  home_price: 350000,
  down_payment_pct: 0.20,
  closing_costs_pct: 0.03,
  down_payment_account: "taxable",
  loan_term_years: 30,
  loan_type: "fixed",
  mortgage_rate: 0.065,
  points: 0,
  arm_fixed_years: 5,
  arm_reset_rate: 0.075,
  property_tax_rate: 0.017,
  insurance_annual: 1673,
  maintenance_pct: 0.01,
  appreciation_real: 0,
  pmi_rate: 0.0075,
  sale_age: null,
  selling_costs_pct: 0.06,
  cap_gains_exclusion: 250000,
  cap_gains_rate: 0.15,
  sale_proceeds_account: "taxable",
  itemize_deductions: true,
};

export type EventKind = "one_time_flow" | "recurring_flow" | "regime_change" | "crash";

export interface RegimeOverrides {
  gross_salary?: number | null;
  salary_real_growth?: number | null;
  allocation?: Allocation | null;
  employer_match_pct?: number | null;
}

export interface FireEvent {
  kind: EventKind;
  name: string;
  year?: number | null;
  age?: number | null;
  amount: number;
  account?: AccountType | null;
  /** recurring_flow: repeat every N years from age/year through end_age. */
  interval_years?: number;
  end_age?: number | null;
  stock_return?: number | null;
  bond_return?: number | null;
  overrides?: RegimeOverrides | null;
}

export interface Profile {
  birth_year: number; horizon_age: number; state_tax_rate: number;
  /** Most states exempt Social Security benefits; true for the few that tax them. */
  state_taxes_ss?: boolean;
  /** Death rates used to weigh failures by the odds of living that long. */
  life_table?: "average" | "male" | "female";
}

export interface SimSettings {
  n_paths: number; seed: number; start_year: number;
  success_threshold: number; coast_target_age: number;
  /** Die-with-zero bequest floor (today's $); a path succeeds only if it ends
   *  with at least this much real net worth. 0 = pure die-with-zero. */
  legacy_target: number;
}

/** A spouse who files jointly. Balances are shared; pay, Social Security and Medicare
 *  follow each person's own age. */
export interface Partner {
  enabled: boolean;
  birth_year: number;
  income: Income;
  /** Their own age; null = stops work the same year you do. */
  retirement_age: number | null;
  /** `haircut` is unused: yours covers both. */
  social_security: SocialSecurity;
  first_death: "none" | "you" | "partner";
  /** That person's own age in their last year. */
  first_death_age: number;
  /** Share of the joint living costs one survivor still needs. */
  survivor_spending: number;
  life_table: "average" | "male" | "female";
}

export interface Scenario {
  schema_version: number;
  name: string;
  profile: Profile;
  accounts: Account[];
  allocation: Allocation;
  /** Age-keyed overrides of `allocation` (a glidepath); empty/absent = the base
   *  allocation every year. */
  allocation_schedule?: AllocationSegment[];
  /** Asset location: per-pool mixes overriding the global allocation. All
   *  null/absent = every pool follows the global allocation (back-compatible). */
  pool_allocations?: PoolAllocations;
  /** Age-keyed wholesale overrides of `pool_allocations`; empty = base always. */
  pool_allocation_schedule?: PoolAllocationSegment[];
  market: MarketModel;
  inflation: InflationModel;
  income: Income;
  /** Secondary income beyond the primary salary; empty = single-salary. */
  income_streams: IncomeStream[];
  retirement_age: number;
  expense_streams: ExpenseStream[];
  /** Manual visual groups for expense_streams. Sections do not imply ages. */
  expense_sections: ExpenseSection[];
  /** Phases besides work and retirement; null/absent = the app's default. */
  life_phases?: LifePhase[] | null;
  /** HSA-eligible out-of-pocket medical spending, kept out of the expense table.
   *  Always essential medical; drives HSA utilization. */
  medical_streams: ExpenseStream[];
  liabilities: Liability[];
  waterfall: WaterfallStep[];
  /** Age-keyed overrides of `waterfall`; empty = the base waterfall every year. */
  waterfall_schedule: WaterfallSegment[];
  withdrawal_policy: WithdrawalPolicy;
  conversion_rule: ConversionRule;
  social_security: SocialSecurity;
  hsa: HSARule;
  guardrails: GuardrailRule;
  spending_strategy: SpendingStrategy;
  aca: ACAConfig;
  irmaa: IRMAAConfig;
  /** Long-term / end-of-life care provision; absent = treated as disabled. */
  ltc?: LTCConfig;
  /** Primary residence; absent = treated as disabled (default config). */
  housing?: HousingConfig;
  partner?: Partner;
  children?: Child[];
  college_savings?: CollegeSavings;
  relocations?: Relocation[];
  events: FireEvent[];
  sim: SimSettings;
}

// ---- API results

export type FanSeries = Record<string, number[]>; // p5..p95 -> series

export interface BridgeAnalysis {
  has_bridge: boolean;
  bridge_start_age: number;
  bridge_end_age: number;
  bridge_years: number;
  total_paths: number;
  // present only when has_bridge:
  bridge_fail_rate?: number;
  longevity_fail_rate?: number;
  bridge_break_rate?: number;
  early_penalty_rate?: number;
  early_penalty_paths?: number;
  median_penalty_real?: number;
  coverage_p5?: number;
  coverage_p25?: number;
  coverage_p50?: number;
  runway_p5?: number;
  runway_p50?: number;
  resources_p50_real?: number;
  need_p50_real?: number;
  // bridge funding plan: liquid pile needed before a retirement-start conversion seasons
  bridge_funding_years?: number;
  bridge_funding_total_real?: number;
  bridge_funding_tax_real?: number;
  bridge_funding_by_source?: { cash: number; taxable: number; roth_basis: number };
  min_accessible_real?: number[];
  at_retirement?: {
    accessible_real: number;
    locked_real: number;
    pct_accessible: number;
  };
}

export interface SimulateResult {
  success_rate: number;
  fan: { nominal: FanSeries; real: FanSeries };
  pool_medians_real: Record<string, number[]>;
  survival_curve: number[];
  accessibility_real: Record<string, number[]>;
  accessibility_fan: FanSeries;
  bridge: BridgeAnalysis;
  /** Expected real annual policy withdrawals by source; means are used so
   * substitutable accounts remain additive across Monte Carlo paths. RMDs are
   * intentionally excluded and reported in the Taxes tab. */
  withdrawals_real: Record<string, number[]>;
  ladder_schedule: {
    year: number; age: number; amount_real: number; matures: number;
    trad_remaining_real: number; marginal_rate: number;
    effective_rate: number; conversion_tax_real: number; accessible_left_real: number;
  }[];
  rmd_schedule: {
    year: number; age: number; amount_real: number;
    trad_remaining_real: number; marginal_rate: number;
  }[];
  taxes_median_real: number[];
  expenses_median_real: number[];
  spending_mult_median: number[];
  spending_mult_fan: FanSeries;
  /** Realized total spending in real $ over time, percentile fan (p10/p25/p50).
   * Drives the in-tile Spending Strategy preview: median line + downside band. */
  expenses_fan_real: FanSeries;
  investing_real: Record<string, number[]>;
  liability_balance: number[];
  /** Housing overlay (today's $), present & non-empty only when housing enabled.
   *  home_value − home_mortgage = home_equity; net_worth_incl_home adds the home
   *  value to the financial net-worth fan (the FIRE math itself is unchanged). */
  home_value_real?: number[];
  home_mortgage_real?: number[];
  home_equity_real?: number[];
  net_worth_incl_home?: FanSeries;
  /** The plan's typical real portfolio CAGR (median path), mode-agnostic — used by
   *  rent-vs-buy so Bootstrap mode reflects the dataset's real return, not inputs. */
  median_real_return?: number;
  /** Working years in which some futures need a penalized early withdrawal. */
  working_squeeze?: {
    share: number; first_age: number; last_age: number; median_penalty_real: number;
  } | null;
  // outcome-distribution & robustness views
  ending_balance: { nominal: number[]; real: number[] };
  spending_distribution: { total_real: number[]; years_in_cut: number[] };
  age_at_ruin: {
    ages: number[]; counts: number[]; success_paths: number; total_paths: number;
  };
  longevity?: {
    /** Chance of being alive at each simulated age, given alive today. */
    alive: number[]; alive_at_horizon: number; money_outlasts_you: number;
  };
  /** The plan run through each stretch of actual market history. */
  history?: {
    retirement_years: number[]; ending_real: number[]; failed_age: (number | null)[];
    survived: number; total: number;
  };
  max_drawdown: number[];
  sequence_scatter: {
    first_window_return: number[]; ending_real: number[];
    survived: boolean[]; window: number; start_age: number;
  };
  success_ci: { rate: number; lo: number; hi: number; n_paths: number };
  /** The college fund by year, and the typical share of college it pays for. */
  college?: { fund_real: number[]; covered: number } | null;
  healthcare: { net_cost_real?: number[]; subsidy_real?: number[] };
  // lifetime tax / income / inflation surfacing (ride every /simulate)
  ss_income_median_real: number[];
  wages_median_real: number[];
  /** PIA (monthly at FRA, today's $) estimated from the plan's covered earnings. */
  ss_estimated_monthly_at_fra: number;
  partner_ss_estimated_monthly_at_fra?: number;
  rmds_median_real: number[];
  marginal_rate_median: number[];
  effective_rate_median: number[];
  port_return_fan: FanSeries;
  inflation_fan: FanSeries;
  lifetime_tax: { median_real: number; as_pct_of_spending: number; effective_rate: number };
  failure_magnitude: {
    failing_paths: number; total_paths: number;
    median_total_shortfall_real: number; p90_total_shortfall_real: number;
    median_years_short: number;
  };
  ages: number[];
  years: number[];
  scenario_name: string;
}

export interface SweepResult {
  sweep: Record<string, number>;
  threshold: number;
  years_to_fi: number | null;
  // die-with-zero companion: median (+ p25/p75) real ending estate per retire age
  estate_p25?: Record<string, number>;
  estate_p50?: Record<string, number>;
  estate_p75?: Record<string, number>;
  horizon_age?: number;
}

/** What stocks, bonds and prices did in each year on record. Returns are after inflation. */
export interface MarketHistory {
  years: number[]; stock_real: number[]; bond_real: number[]; inflation: number[];
}

/** Success probability at several horizon cutoffs — how much work the
 *  fixed-horizon choice is doing (assumption #19 made visible). */
export interface HorizonsResult {
  cutoffs: number[];
  success: Record<string, number>; // cutoff age -> success rate
  horizon_age: number;
}

export interface FreedomResult {
  current_total: number;
  fire_number_simple: number;
  fire_progress_simple: number | null;
  fire_number_mc: number | null;
  fire_progress_mc: number | null;
  success_threshold: number;
  coast: {
    coast_number: number | null;
    progress: number | null;
    fire_number_at_target: number | null;
    assumed_real_return: number;
    years_to_target: number;
  };
  annual_retirement_expenses: number;
}

export interface MaxSpendResult {
  max_scale: number;
  // whole-plan variant, expressed against current working-age living expenses
  working_base_living_annual?: number;
  working_max_living_annual?: number;
  working_base_total_annual?: number;
  working_max_total_annual?: number;
  base_living_annual: number;
  max_living_annual: number;
  base_total_annual?: number;
  // retirement-only variant: flexes only retirement-and-later living expenses
  retirement_max_scale: number;
  retirement_max_living_annual: number;
  retirement_max_total_annual?: number;
  retirement_capped: boolean;
  threshold: number;
  capped: boolean;
}

export interface SurfaceResult {
  ages: number[];
  spending_scales: number[];
  matrix: number[][]; // rows = spending_scales, cols = ages
  threshold: number;
}

export interface TornadoEntry {
  param: string;
  low_label: string; low_success: number;
  high_label: string; high_success: number;
  base_success: number;
}

export interface SensitivityResult {
  base_success: number;
  entries: TornadoEntry[];
  delta: number;
}

/** One decision the person could make, and what it does to the plan. */
export interface LeverMove {
  id: string;
  label: string;
  success: number;
  delta: number;
  /** Null when no age through 70 works, or when already retired. */
  earliest_age: number | null;
  /** The whole plan with this move made. */
  scenario: Scenario;
}

export interface LeversResult {
  base_success: number;
  base_earliest_age: number | null;
  /** The date is held back by money locked until 59½, not by too little of it. */
  locked_savings: boolean;
  /** Null while the moves are still being tried. */
  moves: LeverMove[] | null;
}

export interface StressResult {
  base_success: number;
  stressed_success: number;
  delta: number;
  shock_age: number;
  duration: number;
}

/** Earliest retirement age clearing the success threshold, baseline vs under the
 *  income shock. null = no age through 70 clears it. */
export interface StressEarliestResult {
  base_earliest_age: number | null;
  stressed_earliest_age: number | null;
  shock_age: number;
  duration: number;
  threshold: number;
  horizon_age: number;
}

export interface BridgeCrashResult {
  has_bridge: boolean;
  drop: number;
  years: number;
  retirement_age: number;
  base_success: number;
  stressed_success: number;
  success_delta: number;
  base_bridge_break_rate: number;
  stressed_bridge_break_rate: number;
  base_early_penalty_rate: number;
  stressed_early_penalty_rate: number;
}

export interface TaxRegimeResult {
  base_success: number;
  stressed_success: number;
  delta: number;
  base_lifetime_tax_real: number;
  stressed_lifetime_tax_real: number;
  /** The middle outcome of each year, one per simulated age. */
  base_by_year_real: number[];
  stressed_by_year_real: number[];
  sunset_age: number;
  bracket_rate_mult: number;
  std_deduction_mult: number;
}

export interface LadderSavingsResult {
  with_ladder_real: number;
  without_ladder_real: number;
  saved_real: number;
  /** The middle outcome of each year, one per simulated age. */
  with_by_year_real: number[];
  without_by_year_real: number[];
}

export type Question = "claiming" | "saving" | "converting";

/** One version of a decision, tried on the same markets as the others. */
export interface ChoiceOption {
  id: string;
  label: string;
  current: boolean;
  success: number;
  outlasts_you: number;
  left_behind: number;
  lifetime_tax: number;
  /** The whole plan with this option chosen. */
  scenario: Scenario;
}

export interface ChoiceResult {
  question: Question;
  /** Empty when the question does not apply to the plan. */
  options: ChoiceOption[];
  best: number | null;
  /** False when the plan's own choice is about as good as the best. */
  matters: boolean;
  /** The death the comparison had to assume for a couple whose plan has none. */
  first_death: { who: "you" | "partner"; age: number } | null;
}

export interface ProtectionResult {
  base_success: number;
  target: number;
  /** The plan fails too often for "keep it as safe as it is" to mean anything. */
  plan_too_weak: boolean;
  people: {
    who: "you" | "partner";
    pay: number;
    /** Null when nobody depends on this pay. `cover` is null when no amount is enough. */
    life: { cover: number | null; success_without: number | null } | null;
    work: { income: number | null; success_without: number } | null;
  }[];
}

export interface Snapshot {
  date: string;
  balances: Record<string, number>;
  /** annual spending by slug (one total since 1.1), nominal $ at the snapshot date */
  spending?: Record<string, number>;
  /** Social-Security-covered earnings that year, nominal $ at the snapshot date. */
  earnings?: number;
  /** outstanding loan balances by liability name */
  liabilities?: Record<string, number>;
  note?: string;
}

export interface SavedCompareRun {
  id: string;
  name: string;
  description: string;
  color: string;
  active: boolean;
  created_at: string;
  updated_at: string;
  scenario: Scenario;
  result: SimulateResult;
  sweep: SweepResult | null;
  mcNumber: number | null;
  scenario_schema_version: number;
  result_cache_version: number;
  sim_n_paths: number;
  seed: number;
  source_scenario_name: string;
}

export interface CompareRunCreate {
  name: string;
  description: string;
  color?: string;
  active?: boolean;
  scenario: Scenario;
  result: SimulateResult;
  sweep?: SweepResult | null;
  mcNumber?: number | null;
  source_scenario_name?: string;
}

export interface CompareRunPatch {
  name?: string;
  description?: string;
  color?: string;
  active?: boolean;
  scenario?: Scenario;
  result?: SimulateResult;
  sweep?: SweepResult | null;
  mcNumber?: number | null;
  source_scenario_name?: string;
}
