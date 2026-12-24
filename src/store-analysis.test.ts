import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  freedomKey,
  ladderSavingsKey,
  maxSpendKey,
  resultInputKey,
  sensitivityKey,
  stressKey,
  surfaceKey,
  sweepKey,
  taxRegimeKey,
  bridgeCrashKey,
  leversKey,
  clearUndoHistory,
  useStore,
} from "./store";
import { choiceKey } from "./analyses";
import type { Scenario, SimulateResult, SweepResult } from "./types";

const scenario = (overrides: Partial<Scenario> = {}): Scenario => ({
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
  ...overrides,
});

const result = (): SimulateResult => ({
  success_rate: 0.91,
  ages: [30],
  years: [2026],
  scenario_name: "Baseline",
  fan: { nominal: { p50: [100000] }, real: { p50: [100000] } },
  bridge: { has_bridge: false, bridge_start_age: 0, bridge_end_age: 0, bridge_years: 0, total_paths: 500 },
} as unknown as SimulateResult);

const sweepResult = (): SweepResult => ({
  sweep: { "50": 0.91 },
  threshold: 0.9,
  years_to_fi: 20,
});

function resetStore() {
  useStore.setState({
    tab: "freedom",
    scenario: null,
    savedAs: "Saved",
    dirty: false,
    result: null,
    resultKey: null,
    simulating: false,
    simError: null,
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
    snapshots: [],
    compareRuns: [],
    compare: [],
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  resetStore();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("analysis freshness keys", () => {
  it("invalidates only analyses whose relevant input key changed", () => {
    const base = scenario();
    useStore.setState({
      scenario: base,
      result: result(),
      resultKey: resultInputKey(base, []),
      sweep: sweepResult(),
      sweepComputedKey: sweepKey(base),
      surface: { ages: [], spending_scales: [], matrix: [], threshold: 0.9 },
      surfaceComputedKey: surfaceKey(base),
      freedom: { current_total: 1 } as any,
      freedomComputedKey: freedomKey(base),
    });

    useStore.getState().setScenario({ ...base, retirement_age: 55 });
    expect(useStore.getState().sweep).not.toBeNull();
    expect(useStore.getState().surface).not.toBeNull();
    expect(useStore.getState().freedom).toBeNull();
    expect(useStore.getState().result).toBeNull();

    const shifted = useStore.getState().scenario!;
    useStore.setState({
      sweep: sweepResult(),
      sweepComputedKey: sweepKey(shifted),
      surface: { ages: [], spending_scales: [], matrix: [], threshold: 0.9 },
      surfaceComputedKey: surfaceKey(shifted),
    });

    useStore.getState().setScenario({
      ...shifted,
      allocation: { ...shifted.allocation, stocks: 0.7, bonds: 0.25 },
    });
    expect(useStore.getState().sweep).toBeNull();
    expect(useStore.getState().surface).toBeNull();
  });
});

describe("analysis async guards", () => {
  it("drops a late sweep response when the scenario key has been superseded", async () => {
    let resolveSweep: ((value: Response) => void) | undefined;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path === "/simulate/sweep") {
        return await new Promise<Response>((resolve) => { resolveSweep = resolve; });
      }
      if (path === "/simulate") return Response.json(result());
      return Response.json({ saved: true });
    }));

    const base = scenario();
    const next = scenario({ allocation: { stocks: 0.6, bonds: 0.35, cash: 0.05 } });
    useStore.setState({ scenario: base, savedAs: "Saved", snapshots: [] });
    const pending = useStore.getState().runSweep();
    expect(useStore.getState().sweepLoading).toBe(true);

    // the request goes out after a short settling pause
    await vi.waitFor(() => expect(resolveSweep).toBeDefined());
    useStore.getState().setScenario(next);
    resolveSweep!(Response.json(sweepResult()));
    await pending;

    expect(useStore.getState().scenario?.allocation.stocks).toBe(0.6);
    expect(useStore.getState().sweep).toBeNull();
    expect(useStore.getState().sweepComputedKey).toBeNull();
  });
});

describe("undo/redo", () => {
  // The coalescing window reads Date.now(), so the tests drive a fake clock
  // directly instead of relying on which globals useFakeTimers covers.
  let now = 0;
  const tick = (ms: number) => { now += ms; };

  beforeEach(() => {
    clearUndoHistory();
    now = 0;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path === "/simulate") return Response.json(result());
      return Response.json({ saved: true });
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearUndoHistory();
  });

  it("steps edits back and forward, with bursts coalesced", () => {
    const base = scenario();
    useStore.setState({ scenario: base, savedAs: "Saved" });

    tick(1000);
    useStore.getState().setScenario({ ...base, retirement_age: 55 });
    // a rapid burst (typing digits) coalesces into the same undo step
    useStore.getState().setScenario({ ...useStore.getState().scenario!, retirement_age: 57 });
    tick(1000);
    useStore.getState().setScenario({ ...useStore.getState().scenario!, retirement_age: 60 });

    useStore.getState().undo();
    expect(useStore.getState().scenario?.retirement_age).toBe(57);
    useStore.getState().undo();
    expect(useStore.getState().scenario?.retirement_age).toBe(50); // whole burst undone
    useStore.getState().undo(); // stack empty: no-op
    expect(useStore.getState().scenario?.retirement_age).toBe(50);

    useStore.getState().redo();
    expect(useStore.getState().scenario?.retirement_age).toBe(57);
    useStore.getState().redo();
    expect(useStore.getState().scenario?.retirement_age).toBe(60);
  });

  it("a fresh edit clears the redo branch", () => {
    const base = scenario();
    useStore.setState({ scenario: base, savedAs: "Saved" });
    tick(1000);
    useStore.getState().setScenario({ ...base, retirement_age: 55 });
    useStore.getState().undo();
    tick(1000);
    useStore.getState().setScenario({ ...useStore.getState().scenario!, retirement_age: 48 });
    useStore.getState().redo(); // dead branch: no-op
    expect(useStore.getState().scenario?.retirement_age).toBe(48);
  });

  it("tracks canUndo/canRedo for the top-bar buttons", () => {
    const base = scenario();
    useStore.setState({ scenario: base, savedAs: "Saved", canUndo: false, canRedo: false });
    expect(useStore.getState().canUndo).toBe(false);
    expect(useStore.getState().canRedo).toBe(false);

    tick(1000);
    useStore.getState().setScenario({ ...base, retirement_age: 55 });
    expect(useStore.getState().canUndo).toBe(true);
    expect(useStore.getState().canRedo).toBe(false);

    useStore.getState().undo();
    expect(useStore.getState().canUndo).toBe(false);
    expect(useStore.getState().canRedo).toBe(true);

    useStore.getState().redo();
    expect(useStore.getState().canUndo).toBe(true);
    expect(useStore.getState().canRedo).toBe(false);
  });
});

describe("scenario load invalidation", () => {
  it("clears every on-demand analysis bundle and computed key on load", async () => {
    const base = scenario();
    const loaded = scenario({ name: "Loaded", allocation: { stocks: 0.5, bonds: 0.45, cash: 0.05 } });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path === "/scenarios/Loaded") return Response.json(loaded);
      if (path === "/simulate") return Response.json(result());
      return Response.json({ saved: true });
    }));

    useStore.setState({
      scenario: base,
      result: result(),
      resultKey: resultInputKey(base, []),
      sweep: sweepResult(),
      sweepComputedKey: sweepKey(base),
      freedom: { current_total: 1 } as any,
      freedomComputedKey: freedomKey(base),
      maxspend: { max_scale: 1 } as any,
      maxspendComputedKey: maxSpendKey(base),
      surface: { ages: [], spending_scales: [], matrix: [], threshold: 0.9 },
      surfaceComputedKey: surfaceKey(base),
      sensitivity: { base_success: 0.9, entries: [], delta: 0.1 },
      sensitivityComputedKey: sensitivityKey(base),
      stress: { base_success: 0.9 } as any,
      stressComputedKey: stressKey(base, 40, 1),
      stressComputedParams: { shockAge: 40, duration: 1 },
      taxregime: { base_success: 0.9 } as any,
      taxregimeComputedKey: taxRegimeKey(base, { sunsetAge: 60 }),
      taxregimeComputedParams: { sunsetAge: 60 },
      laddersavings: { saved_real: 1000 } as any,
      laddersavingsComputedKey: ladderSavingsKey(base),
      bridgecrash: { has_bridge: true } as any,
      bridgecrashComputedKey: bridgeCrashKey(base, 0.35, 2),
      bridgecrashComputedParams: { drop: 0.35, years: 2 },
    });

    await useStore.getState().load("Loaded");

    expect(useStore.getState().scenario?.name).toBe("Loaded");
    expect(useStore.getState().result).toBeNull();
    expect(useStore.getState().resultKey).toBeNull();
    expect(useStore.getState().sweep).toBeNull();
    expect(useStore.getState().sweepComputedKey).toBeNull();
    expect(useStore.getState().freedom).toBeNull();
    expect(useStore.getState().freedomComputedKey).toBeNull();
    expect(useStore.getState().maxspend).toBeNull();
    expect(useStore.getState().surface).toBeNull();
    expect(useStore.getState().sensitivity).toBeNull();
    expect(useStore.getState().stress).toBeNull();
    expect(useStore.getState().stressComputedParams).toBeNull();
    expect(useStore.getState().taxregime).toBeNull();
    expect(useStore.getState().taxregimeComputedParams).toBeNull();
    expect(useStore.getState().laddersavings).toBeNull();
    expect(useStore.getState().bridgecrash).toBeNull();
    expect(useStore.getState().bridgecrashComputedParams).toBeNull();
  });
});

describe("unsaved edits to a named plan", () => {
  let files: Record<string, Scenario>;

  beforeEach(() => {
    const kept: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => kept[k] ?? null,
      setItem: (k: string, v: string) => { kept[k] = v; },
      removeItem: (k: string) => { delete kept[k]; },
      key: () => null, length: 0,
    });
    files = { A: scenario({ name: "A" }), B: scenario({ name: "B", retirement_age: 60 }) };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (path === "/simulate") return Response.json(result());
      if (path === "/scenarios") return Response.json(Object.keys(files).map((name) => ({ name })));
      if (path === "/workspace" && !init?.method) return new Response("{}", { status: 404 });
      if (path === "/defaults") return Response.json(scenario({ name: "Example" }));
      const name = decodeURIComponent(path.split("/")[2] ?? "").replace(/[^A-Za-z0-9 _-]/g, "");
      if (init?.method === "PUT" && name) {
        files[name] = { ...JSON.parse(String(init.body)), name };
        return Response.json({ saved: name });
      }
      if (init?.method === "DELETE") delete files[name];
      return Response.json(files[name] ?? { saved: true });
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  const store = () => useStore.getState();
  const edit = (age: number) => store().setScenario({ ...store().scenario!, retirement_age: age });

  it("survive a switch to another plan and back", async () => {
    await store().load("A");
    edit(47);
    await store().load("B");
    expect([store().scenario?.retirement_age, store().dirty]).toEqual([60, false]);
    await store().load("A");
    expect([store().scenario?.retirement_age, store().dirty]).toEqual([47, true]);
    expect(files.A.retirement_age).toBe(50); // not written until Save
  });

  it("go away when saved or discarded", async () => {
    await store().load("A");
    edit(47);
    await store().discardChanges();
    expect([store().scenario?.retirement_age, store().dirty]).toEqual([50, false]);
    edit(48);
    await store().saveAs("A");
    await store().load("B");
    await store().load("A");
    expect([store().scenario?.retirement_age, store().dirty]).toEqual([48, false]);
  });

  it("move with Save As, leaving the original as last saved", async () => {
    await store().load("A");
    edit(47);
    await store().saveAs("A2");
    await store().load("A");
    expect([store().scenario?.retirement_age, store().dirty]).toEqual([50, false]);
    expect(files.A2.retirement_age).toBe(47);
  });

  it("deleting the open plan returns to the workspace", async () => {
    await store().load("A");
    await store().remove("A");
    expect([store().savedAs, store().scenario?.name]).toEqual(["", "Example"]);
  });

  it("a plan is open under the name it was stored as", async () => {
    await store().load("A");
    await store().saveAs("A (copy)");
    expect([store().savedAs, store().scenario?.name]).toEqual(["A copy", "A copy"]);
    expect(store().savedScenarios).toContain(store().savedAs);
    await store().createPlan("Age 45, frugal", scenario());
    expect(store().savedAs).toBe("Age 45 frugal");
  });

  it("the guided setup saves a new plan and leaves the others alone", async () => {
    await store().load("A");
    store().openSetup();
    await store().finishSetup(scenario({ retirement_age: 58 }), "Fresh");
    expect([store().savedAs, store().scenario?.name, store().setup]).toEqual(["Fresh", "Fresh", null]);
    expect(store().scenario?.retirement_age).toBe(58);
    expect(files.A.name).toBe("A");
  });

  it("the first setup fills the workspace and cannot be undone into the example", async () => {
    await store().finishSetup(scenario({ retirement_age: 58 }), null);
    expect([store().savedAs, store().scenario?.name, store().canUndo]).toEqual(["", "My Plan", false]);
  });
});

describe("suggested plans", () => {
  // Trying one replaces the whole plan, so an answer from before an edit must not count as fresh.
  const claiming = "claiming";
  const stream = (id: string) => ({ id, section_id: "a", name: "Needs", annual: 1, inflates: true,
    extra_inflation: 0, is_medical: false, essential: true });
  const before = scenario({
    expense_sections: [{ id: "a", name: "Basics", collapsed: false }], expense_streams: [stream("one")],
  });
  const edits: Record<string, Partial<Scenario>> = {
    "a phase of life": { life_phases: [{ name: "Travel", start_age: 50 }] },
    "a section's name": { expense_sections: [{ id: "a", name: "Home", collapsed: false }] },
    "which cost is which": { expense_streams: [stream("two")] },
  };

  it.each(Object.keys(edits))("are worked out again after an edit to %s", (what) => {
    const after = { ...before, ...edits[what] };
    expect(leversKey(after)).not.toBe(leversKey(before));
    expect(choiceKey(after, claiming)).not.toBe(choiceKey(before, claiming));
  });

  it("are kept when a section is folded or the plan is renamed", () => {
    const after = { ...before, name: "Other", expense_sections: [{ id: "a", name: "Basics", collapsed: true }] };
    expect(leversKey(after)).toBe(leversKey(before));
    expect(choiceKey(after, claiming)).toBe(choiceKey(before, claiming));
  });
});
