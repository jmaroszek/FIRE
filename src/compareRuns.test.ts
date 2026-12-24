import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { COMPARE_PALETTE } from "./constants";
import { resultInputKey, useStore } from "./store";
import type { SavedCompareRun, Scenario, SimulateResult } from "./types";

const scenario = (): Scenario => ({
  schema_version: 10,
  name: "Baseline",
  profile: { birth_year: 1996, horizon_age: 95, state_tax_rate: 0.05 },
  accounts: [{ type: "taxable", balance: 100000 }],
  allocation: { stocks: 0.8, bonds: 0.15, cash: 0.05 },
  allocation_schedule: [],
  pool_allocations: {},
  pool_allocation_schedule: [],
  market: {
    mode: "parametric",
    stocks: { real_cagr: 0.05, vol: 0.16 },
    bonds: { real_cagr: 0.01, vol: 0.06 },
    cash: { real_cagr: 0, vol: 0.01 },
    bootstrap_mean_block: 5,
    bootstrap_mean_shift: false,
    dividend_yield: 0.015,
    expense_ratio: 0.0005,
  },
  inflation: { mean: 0.025, persistence: 0.4, sigma: 0.01, initial: 0.025 },
  income: { gross_salary: 100000, real_growth: 0.01, growth_mode: "real", employer_match_pct: 0.04 },
  income_streams: [],
  retirement_age: 50,
  expense_streams: [],
  expense_sections: [],
  medical_streams: [],
  liabilities: [],
  waterfall: [],
  waterfall_schedule: [],
  withdrawal_policy: {
    order: ["cash", "taxable"],
    late_order: ["cash", "taxable", "trad"],
    cash_buffer: 10000,
    allow_early_trad_with_penalty: false,
  },
  conversion_rule: { kind: "none", annual_amount: 0, bracket_top: "12" },
  social_security: { monthly_at_fra: 0, claiming_age: 67, haircut: 1, benefit_mode: "manual" },
  hsa: { utilization: 0, coverage: "self_only", cash_buffer: 0 },
  guardrails: { enabled: false, band: 0.2, cut: 0.1, boost: 0.1, floor_mult: 0.8, cap_mult: 1.2 },
  spending_strategy: {
    kind: "constant_dollar",
    rate_mode: "fixed",
    rate: 0.04,
    vpw_real_return: 0.03,
    bounded: false,
    floor_mult: 0.8,
    ceiling_mult: 1.2,
    smoothing: 0,
  },
  aca: { enabled: false, benchmark_annual: 0, actual_annual: 0, coverage_start_age: 0, coverage_end_age: 65, fpl_base_single: 15060 },
  irmaa: { enabled: false, start_age: 65, brackets: [] },
  ltc: { enabled: false, onset_age: 85, annual_cost: 0, duration_years: 0, extra_inflation: 0 },
  housing: { enabled: false } as Scenario["housing"],
  events: [],
  sim: { n_paths: 500, seed: 42, start_year: 2026, success_threshold: 0.9, coast_target_age: 60, legacy_target: 0 },
});

const result = (): SimulateResult => ({
  success_rate: 0.91,
  ages: [30],
  years: [2026],
  scenario_name: "Baseline",
  fan: { nominal: { p50: [100000] }, real: { p50: [100000] } },
  bridge: { has_bridge: false, bridge_start_age: 0, bridge_end_age: 0, bridge_years: 0, total_paths: 500 },
} as unknown as SimulateResult);

const run = (overrides: Partial<SavedCompareRun> = {}): SavedCompareRun => {
  const sc = scenario();
  return {
    id: "run-1",
    name: "Locked",
    description: "Longer-run baseline.",
    color: "",
    active: false,
    created_at: "2026-07-02T12:00:00+00:00",
    updated_at: "2026-07-02T12:00:00+00:00",
    scenario: sc,
    result: result(),
    sweep: null,
    mcNumber: null,
    scenario_schema_version: 10,
    result_cache_version: 2,
    sim_n_paths: sc.sim.n_paths,
    seed: sc.sim.seed,
    source_scenario_name: "Workspace",
    ...overrides,
  };
};

function resetStore() {
  useStore.setState({
    scenario: null,
    savedAs: "",
    dirty: false,
    result: null,
    resultKey: null,
    simulating: false,
    sweep: null,
    sweepComputedKey: null,
    sweepLoading: false,
    freedom: null,
    freedomComputedKey: null,
    freedomLoading: false,
    maxspend: null,
    maxspendComputedKey: null,
    maxspendLoading: false,
    surface: null,
    surfaceComputedKey: null,
    surfaceLoading: false,
    sensitivity: null,
    sensitivityComputedKey: null,
    sensitivityLoading: false,
    stress: null,
    stressComputedKey: null,
    stressComputedParams: null,
    stressLoading: false,
    taxregime: null,
    taxregimeComputedKey: null,
    taxregimeComputedParams: null,
    taxregimeLoading: false,
    laddersavings: null,
    laddersavingsComputedKey: null,
    laddersavingsLoading: false,
    bridgecrash: null,
    bridgecrashComputedKey: null,
    bridgecrashComputedParams: null,
    bridgecrashLoading: false,
    compareRuns: [],
    compare: [],
    snapshots: [],
    schemaVersion: 10,
    resultCacheVersion: 2,
  });
}

function mockFetch() {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (path === "/compare-runs" && init?.method === "POST") {
      const sc = body.scenario as Scenario;
      return Response.json(run({
        id: "run-created",
        name: body.name,
        description: body.description,
        active: false,
        scenario: sc,
        result: body.result,
        sweep: body.sweep,
        sim_n_paths: sc.sim.n_paths,
        seed: sc.sim.seed,
        source_scenario_name: body.source_scenario_name,
      }));
    }
    if (path.startsWith("/compare-runs/") && init?.method === "PATCH") {
      return Response.json(run({ id: path.split("/").pop()!, ...body }));
    }
    if (path.startsWith("/compare-runs/") && init?.method === "DELETE") {
      return Response.json({ deleted: path.split("/").pop()! });
    }
    if (path === "/simulate/freedom") return Response.json({ fire_number_mc: 1234567 });
    if (path === "/simulate/sweep") return Response.json({ sweep: { "50": 0.91 }, threshold: 0.9, years_to_fi: 20 });
    if (path === "/workspace") return Response.json({ saved: true });
    if (path === "/simulate") return Response.json(result());
    return new Response("not found", { status: 404 });
  }));
}

beforeEach(() => {
  resetStore();
  mockFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("saved compare runs", () => {
  it("only allows saving a fresh current result", () => {
    const sc = scenario();
    useStore.setState({ scenario: sc, result: result(), snapshots: [], resultKey: null, simulating: false });
    expect(useStore.getState().canSaveCurrentRun()).toBe(false);
    useStore.setState({ resultKey: resultInputKey(sc, []) });
    expect(useStore.getState().canSaveCurrentRun()).toBe(true);
    useStore.setState({ simulating: true });
    expect(useStore.getState().canSaveCurrentRun()).toBe(false);
  });

  it("saves new runs as inactive library items", async () => {
    const sc = scenario();
    useStore.setState({
      scenario: sc,
      result: result(),
      resultKey: resultInputKey(sc, []),
      snapshots: [],
      simulating: false,
    });
    const saved = await useStore.getState().saveCurrentRun("Locked", "Decision notes");
    expect(saved?.active).toBe(false);
    expect(useStore.getState().compareRuns[0].description).toBe("Decision notes");
    expect(useStore.getState().compare).toHaveLength(0);
  });

  it("activates and deactivates saved runs without deleting them", async () => {
    useStore.setState({ compareRuns: [run()], compare: [] });
    await useStore.getState().activateCompareRun("run-1");
    expect(useStore.getState().compareRuns[0].active).toBe(true);
    expect(useStore.getState().compareRuns[0].color).toBe(COMPARE_PALETTE[0]);
    expect(useStore.getState().compare).toHaveLength(1);
    await useStore.getState().removeFromCompare("run-1");
    expect(useStore.getState().compareRuns[0].active).toBe(false);
    expect(useStore.getState().compareRuns).toHaveLength(1);
    expect(useStore.getState().compare).toHaveLength(0);
  });

  it("adds a plan without opening it, and only once", async () => {
    useStore.setState({ scenario: { ...scenario(), name: "Open", retirement_age: 60 }, compareRuns: [], compare: [], snapshots: [],
      schemaVersion: 10, resultCacheVersion: 2 });
    expect(await useStore.getState().addToCompare(scenario(), "Retire at 50", "Baseline")).toBe(true);
    expect(useStore.getState().compare).toHaveLength(1);
    expect(useStore.getState().scenario?.name).toBe("Open");
    expect(await useStore.getState().addToCompare({ ...scenario(), name: "Another name" }, "Again", "Baseline")).toBe(false);
    expect(useStore.getState().compareRuns).toHaveLength(1);
  });

  it("restores matching-version run inputs and result into Workspace state", async () => {
    vi.useFakeTimers();
    const saved = run({ active: true });
    useStore.setState({ compareRuns: [saved], compare: [], schemaVersion: 10, resultCacheVersion: 2 });
    await useStore.getState().restoreCompareRun("run-1");
    expect(useStore.getState().scenario?.name).toBe("Baseline");
    expect(useStore.getState().savedAs).toBe("");
    expect(useStore.getState().dirty).toBe(true);
    expect(useStore.getState().result?.success_rate).toBe(0.91);
    expect(useStore.getState().resultKey).toBe(resultInputKey(saved.scenario, []));
    vi.clearAllTimers();
  });
});
