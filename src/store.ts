import { create } from "zustand";
import { api, movePaths } from "./api";
import { COMPARE_PALETTE } from "./constants";
import { getCached, setCacheSchemaVersion } from "./simCache";
import {
  readTaxReminderDismissedYear,
  readTaxReminderEnabled,
  writeTaxReminderDismissedYear,
  writeTaxReminderEnabled,
} from "./taxMaintenance";
import { normalizeExpenseOrganization, scenarioForEngine } from "./expenseSections";
import type {
  BridgeCrashResult, Category, CompareRunPatch, FreedomResult, HorizonsResult,
  LadderSavingsResult, LeversResult, MaxSpendResult, SavedCompareRun, Scenario, SensitivityResult,
  SimulateResult, Snapshot, StressResult, SurfaceResult, SweepResult, TaxRegimeResult,
} from "./types";
import { DEFAULT_HOUSING } from "./types";

export type Tab =
  | "overview" | "assumptions" | "cashflow" | "accounts" | "housing" | "healthcare"
  | "taxes" | "freedom" | "compare" | "settings";

/** Every living expense is subject to inflation — the per-stream Inflates / CPI+
 * controls were removed from the UI, so we enforce the invariant here at the single
 * chokepoint where any scenario enters state (fresh, loaded, or edited). This keeps
 * old saved scenarios and engine requests consistent without surfacing the fields.
 * (Medical streams keep their own CPI+ control, so they're left untouched.) */
export function normalizeScenario(s: Scenario): Scenario {
  const organized = normalizeExpenseOrganization(s);
  const expensesOk = !organized.expense_streams?.some((e) => !e.inflates || e.extra_inflation);
  const housingOk = organized.housing != null;  // backfill so older saves load with a config
  const acaOk = organized.aca?.coverage_start_age != null;
  if (expensesOk && housingOk && acaOk) return organized;
  return {
    ...organized,
    expense_streams: expensesOk ? organized.expense_streams : organized.expense_streams.map((e) =>
      e.inflates && !e.extra_inflation ? e : { ...e, inflates: true, extra_inflation: 0 }),
    housing: organized.housing ?? DEFAULT_HOUSING,
    aca: acaOk ? organized.aca : { ...organized.aca, coverage_start_age: 0 },
  };
}

/** In estimated-SS mode, fold any snapshots that recorded covered earnings into
 * social_security.recorded_earnings (age -> today's $). Done at request time so
 * the stored scenario stays clean and the map can't go stale against snapshots.
 * Past nominal earnings are grown to today's dollars by the assumed mean inflation,
 * mirroring the Lifestyle Creep chart's deflation. */
function withRecordedEarnings(s: Scenario, snapshots: Snapshot[]): Scenario {
  if (s.social_security?.benefit_mode !== "estimated") return s;
  const nowYear = new Date().getFullYear();
  const infl = s.inflation.mean;
  const recorded: Record<number, number> = {};
  for (const snap of snapshots) {
    if (!snap.earnings || snap.earnings <= 0) continue;
    const snapYear = new Date(snap.date).getFullYear();
    const age = snapYear - s.profile.birth_year;
    recorded[age] = snap.earnings * Math.pow(1 + infl, nowYear - snapYear);
  }
  return { ...s, social_security: { ...s.social_security, recorded_earnings: recorded } };
}

export interface CompareSlot {
  /** Stable identity, independent of the display name, so renaming a pin can't
   *  break removal or the async sweep that resolves back into its slot. */
  id: string;
  name: string;
  /** Line color, bound at pin time and kept for the slot's life (see COMPARE_PALETTE). */
  color: string;
  description: string;
  active: boolean;
  created_at: string;
  updated_at: string;
  sim_n_paths: number;
  seed: number;
  source_scenario_name: string;
  scenario_schema_version: number;
  result_cache_version: number;
  scenario: Scenario;
  result: SimulateResult;
  sweep: SweepResult | null;
  sweepPending?: boolean;
  /** Monte Carlo FIRE number (portfolio needed to clear the success threshold);
   *  fetched from the freedom endpoint in the background after the slot is pinned. */
  mcNumber?: number | null;
  mcPending?: boolean;
}

type StressAnalysisParams = { shockAge: number; duration: number };
type TaxRegimeAnalysisParams = { sunsetAge: number };
type BridgeCrashAnalysisParams = { drop: number; years: number };

interface AppState {
  tab: Tab;
  scenario: Scenario | null;
  /** name the scenario was last saved under, "" = never saved */
  savedAs: string;
  dirty: boolean;
  result: SimulateResult | null;
  resultKey: string | null;
  simulating: boolean;
  simError: string | null;
  sweep: SweepResult | null;
  sweepComputedKey: string | null;
  sweeping: boolean;
  freedom: FreedomResult | null;
  freedomComputedKey: string | null;
  freedomLoading: boolean;
  horizons: HorizonsResult | null;
  horizonsComputedKey: string | null;
  horizonsLoading: boolean;
  maxspend: MaxSpendResult | null;
  maxspendComputedKey: string | null;
  maxspendLoading: boolean;
  surface: SurfaceResult | null;
  surfaceComputedKey: string | null;
  surfaceLoading: boolean;
  sensitivity: SensitivityResult | null;
  sensitivityComputedKey: string | null;
  sensitivityLoading: boolean;
  levers: LeversResult | null;
  leversComputedKey: string | null;
  leversLoading: boolean;
  stress: StressResult | null;
  stressComputedKey: string | null;
  stressComputedParams: StressAnalysisParams | null;
  stressLoading: boolean;
  taxregime: TaxRegimeResult | null;
  taxregimeComputedKey: string | null;
  taxregimeComputedParams: TaxRegimeAnalysisParams | null;
  taxregimeLoading: boolean;
  laddersavings: LadderSavingsResult | null;
  laddersavingsComputedKey: string | null;
  laddersavingsLoading: boolean;
  bridgecrash: BridgeCrashResult | null;
  bridgecrashComputedKey: string | null;
  bridgecrashComputedParams: BridgeCrashAnalysisParams | null;
  bridgecrashLoading: boolean;
  savedScenarios: string[];
  compareRuns: SavedCompareRun[];
  compare: CompareSlot[];
  snapshots: Snapshot[];
  categories: Category[];
  axisMode: "age" | "year";
  sidebarCollapsed: boolean;
  engineUp: boolean | null;
  schemaVersion: number;
  resultCacheVersion: number;
  /** Data provenance from /health: the bundled history's year range and the
   *  tax tables' base year — shown on Assumptions so trust is formed in-app. */
  datasetStartYear: number | null;
  datasetEndYear: number | null;
  taxBaseYear: number | null;
  taxReminderEnabled: boolean;
  taxReminderDismissedYear: number | null;

  setTab: (t: Tab) => void;
  setSidebarCollapsed: (v: boolean) => void;
  setTaxReminderEnabled: (v: boolean) => void;
  dismissTaxReminder: (year: number) => void;
  resetTaxReminderDismissal: () => void;
  init: () => Promise<void>;
  setScenario: (s: Scenario) => void;
  patchScenario: (patch: Partial<Scenario>) => void;
  /** Whether the edit history has anything to step back/forward to — drives the
   *  enabled state of the top-bar undo/redo buttons. */
  canUndo: boolean;
  canRedo: boolean;
  /** Step the scenario back/forward through the edit history (Ctrl+Z / Ctrl+Shift+Z).
   *  History is per-loaded-plan: switching profiles clears it. */
  undo: () => void;
  redo: () => void;
  /** Immediately write any pending workspace edit. Call on tab-hide / app-close.
   *  `sync` uses a keepalive request that survives a page teardown. */
  flushWorkspace: (sync?: boolean) => void;
  runSweep: () => Promise<void>;
  runFreedom: () => Promise<void>;
  runHorizons: () => Promise<void>;
  runMaxSpend: () => Promise<void>;
  runSurface: () => Promise<void>;
  runSensitivity: () => Promise<void>;
  runLevers: () => Promise<void>;
  runStress: (shockAge: number, duration: number) => Promise<void>;
  runTaxRegime: (sunsetAge: number) => Promise<void>;
  runLadderSavings: () => Promise<void>;
  runBridgeCrash: (drop: number, years: number) => Promise<void>;
  saveAs: (name: string) => Promise<void>;
  load: (name: string) => Promise<void>;
  /** The guided setup: on first launch, or for a new named plan. Null when closed. */
  setup: null | "first" | "new";
  openSetup: () => void;
  /** Leave the setup. On first launch that keeps the example plan. */
  closeSetup: () => void;
  /** Open the plan the setup built, saved under `name`, or as the Workspace when null. */
  finishSetup: (plan: Scenario, name: string | null) => Promise<void>;
  /** Save this plan under a new name and open it. */
  createPlan: (name: string, plan: Scenario) => Promise<void>;
  /** Drop the unsaved edits to the open plan and go back to its last save. */
  discardChanges: () => Promise<void>;
  remove: (name: string) => Promise<void>;
  canSaveCurrentRun: () => boolean;
  saveCurrentRun: (name: string, description: string) => Promise<SavedCompareRun | null>;
  activateCompareRun: (id: string) => Promise<void>;
  deactivateCompareRun: (id: string) => Promise<void>;
  updateCompareRun: (id: string, patch: CompareRunPatch) => Promise<void>;
  deleteCompareRun: (id: string) => Promise<void>;
  restoreCompareRun: (id: string) => Promise<void>;
  removeFromCompare: (id: string) => Promise<void>;
  renameInCompare: (id: string, name: string) => Promise<void>;
  clearCompare: () => Promise<void>;
  refreshSnapshots: () => Promise<void>;
  setCategories: (categories: Category[]) => void;
  addSnapshot: (snap: Snapshot) => Promise<void>;
  deleteSnapshot: (date: string) => Promise<void>;
  setAxisMode: (m: "age" | "year") => void;
}

let simTimer: ReturnType<typeof setTimeout> | null = null;
let simSeq = 0;
let sweepSeq = 0;
let freedomSeq = 0;
let horizonsSeq = 0;
let maxspendSeq = 0;
let surfaceSeq = 0;
let sensitivitySeq = 0;
let leversSeq = 0;
let stressSeq = 0;
let taxregimeSeq = 0;
let laddersavingsSeq = 0;
let bridgecrashSeq = 0;
let sweepPendingKey: string | null = null;
let freedomPendingKey: string | null = null;
let horizonsPendingKey: string | null = null;
let maxspendPendingKey: string | null = null;
let surfacePendingKey: string | null = null;
let sensitivityPendingKey: string | null = null;
let leversPendingKey: string | null = null;
let stressPendingKey: string | null = null;
let taxregimePendingKey: string | null = null;
let laddersavingsPendingKey: string | null = null;
let bridgecrashPendingKey: string | null = null;
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
// the scenario waiting to be autosaved to the workspace; set on every edit and
// cleared once written. flushWorkspace() drains it immediately (on tab-hide /
// app-close) so the trailing edit before a teardown is never lost.
let pendingWorkspace: Scenario | null = null;
// Undo/redo: whole-scenario snapshots (a scenario is ~10-20 KB, so a 50-deep
// ring is cheap). Edits within a short burst (typing a number digit by digit)
// coalesce into one undo step: the stack top already holds the pre-burst state.
// Loading a different profile clears both stacks — undo never crosses plans.
const UNDO_LIMIT = 50;
const UNDO_COALESCE_MS = 800;
let undoStack: Scenario[] = [];
let redoStack: Scenario[] = [];
let lastUndoPush = 0;
let restoringHistory = false;
/** Drop the whole undo/redo history (used on profile switches; tests reset with it). */
export const clearUndoHistory = (): void => {
  undoStack = [];
  redoStack = [];
  lastUndoPush = 0;
};
// remember which profile was last open so a reopen restores it (the empty
// string means the Workspace scratchpad). Guarded for non-browser test runs.
const LAST_PROFILE_KEY = "fire:lastProfile";
const readLastProfile = (): string => {
  try { return localStorage.getItem(LAST_PROFILE_KEY) ?? ""; } catch { return ""; }
};
const writeLastProfile = (name: string): void => {
  try { localStorage.setItem(LAST_PROFILE_KEY, name); } catch { /* ignore */ }
};

// Unsaved edits to named plans, by plan name. The workspace autosaves to the engine;
// a named plan changes only on Save, so its edits wait here through a plan switch
// or an app restart.
const DRAFTS_KEY = "fire:drafts";
const readDrafts = (): Record<string, Scenario> => {
  try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "{}") ?? {}; } catch { return {}; }
};
const writeDraft = (name: string, draft: Scenario | null): void => {
  try {
    const drafts = readDrafts();
    if (draft) drafts[name] = draft; else delete drafts[name];
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  } catch { /* storage unavailable: edits stay in memory */ }
};

/** The workspace scratchpad, or the example plan before anything was saved there. */
const loadWorkspace = (): Promise<Scenario> =>
  api.getWorkspace().catch(() => api.defaults());

const analysisKey = (body: unknown) => JSON.stringify(body);

const analysisScenario = (s: Scenario): Scenario => ({
  ...scenarioForEngine(s),
  name: "",
});

const scenarioIgnoringRetirementAge = (s: Scenario): Scenario => ({
  ...analysisScenario(s),
  retirement_age: 0,
});

// The sweep depends on the whole engine scenario except the planned retirement
// age, which only moves the selected point along the curve, not the curve itself.
export const sweepKey = (s: Scenario) => analysisKey({
  scenario: scenarioIgnoringRetirementAge(s),
  n_paths: s.sim?.n_paths ?? null,
});

export const freedomKey = (s: Scenario) => analysisKey({
  scenario: analysisScenario(s),
  n_paths: 800,
});

export const horizonsKey = (s: Scenario) => analysisKey({
  scenario: analysisScenario(s),
  n_paths: 1000,
});

export const maxSpendKey = (s: Scenario) => analysisKey({
  metric_version: 2,
  scenario: analysisScenario(s),
  n_paths: 1000,
});

// Like the sweep, the success-surface matrix sweeps candidate retirement ages;
// the currently planned retirement age only moves the marker drawn on top.
export const surfaceKey = (s: Scenario) => analysisKey({
  scenario: scenarioIgnoringRetirementAge(s),
  n_paths: s.sim?.n_paths ?? null,
});

export const sensitivityKey = (s: Scenario) => analysisKey({
  scenario: analysisScenario(s),
  n_paths: s.sim?.n_paths ?? null,
});

export const leversKey = (s: Scenario) => analysisKey({
  scenario: analysisScenario(s),
  n_paths: movePaths(s),
});

export const stressKey = (s: Scenario, shockAge: number, duration: number) => analysisKey({
  scenario: analysisScenario(s),
  shock_age: shockAge,
  duration,
  n_paths: s.sim?.n_paths ?? null,
});

export const taxRegimeKey = (s: Scenario, sunsetAge: number) => analysisKey({
  scenario: analysisScenario(s),
  sunset_age: sunsetAge,
  bracket_rate_mult: 1.15,
  std_deduction_mult: 0.5,
  n_paths: s.sim?.n_paths ?? null,
});

export const ladderSavingsKey = (s: Scenario) => analysisKey({
  scenario: analysisScenario(s),
  n_paths: 1000,
});

export const bridgeCrashKey = (s: Scenario, drop: number, years: number) => analysisKey({
  scenario: analysisScenario(s),
  drop,
  years,
  n_paths: s.sim?.n_paths ?? null,
});

const resultInput = (s: Scenario, snapshots: Snapshot[]) =>
  scenarioForEngine(withRecordedEarnings(s, snapshots));

export const resultInputKey = (s: Scenario, snapshots: Snapshot[] = []) =>
  JSON.stringify(resultInput(s, snapshots));

const normalizeCompareRun = (run: SavedCompareRun): SavedCompareRun => ({
  ...run,
  scenario: normalizeScenario(run.scenario),
  description: run.description ?? "",
  color: run.color ?? "",
  active: Boolean(run.active),
  sweep: run.sweep ?? null,
  mcNumber: run.mcNumber ?? null,
  source_scenario_name: run.source_scenario_name || run.scenario?.name || "",
  sim_n_paths: run.sim_n_paths ?? run.scenario?.sim?.n_paths ?? 0,
  seed: run.seed ?? run.scenario?.sim?.seed ?? 0,
});

const compareSlotFromRun = (run: SavedCompareRun): CompareSlot => ({
  id: run.id,
  name: run.name,
  color: run.color || COMPARE_PALETTE[0],
  description: run.description,
  active: run.active,
  created_at: run.created_at,
  updated_at: run.updated_at,
  sim_n_paths: run.sim_n_paths,
  seed: run.seed,
  source_scenario_name: run.source_scenario_name,
  scenario_schema_version: run.scenario_schema_version,
  result_cache_version: run.result_cache_version,
  scenario: run.scenario,
  result: run.result,
  sweep: run.sweep,
  sweepPending: false,
  mcNumber: run.mcNumber,
  mcPending: false,
});

const activeCompareSlots = (runs: SavedCompareRun[]): CompareSlot[] =>
  runs.filter((r) => r.active).map(compareSlotFromRun);

const clearAnalysisState = (): Partial<AppState> => ({
  sweep: null,
  sweepComputedKey: null,
  sweeping: false,
  freedom: null,
  freedomComputedKey: null,
  freedomLoading: false,
  horizons: null,
  horizonsComputedKey: null,
  horizonsLoading: false,
  maxspend: null,
  maxspendComputedKey: null,
  maxspendLoading: false,
  surface: null,
  surfaceComputedKey: null,
  surfaceLoading: false,
  sensitivity: null,
  sensitivityComputedKey: null,
  sensitivityLoading: false,
  levers: null,
  leversComputedKey: null,
  leversLoading: false,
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
});

const cancelAnalysisRequests = () => {
  sweepSeq++;
  freedomSeq++;
  horizonsSeq++;
  maxspendSeq++;
  surfaceSeq++;
  sensitivitySeq++;
  leversSeq++;
  stressSeq++;
  taxregimeSeq++;
  laddersavingsSeq++;
  bridgecrashSeq++;
  sweepPendingKey = null;
  freedomPendingKey = null;
  horizonsPendingKey = null;
  maxspendPendingKey = null;
  surfacePendingKey = null;
  sensitivityPendingKey = null;
  leversPendingKey = null;
  stressPendingKey = null;
  taxregimePendingKey = null;
  laddersavingsPendingKey = null;
  bridgecrashPendingKey = null;
};

const invalidateStaleInputs = (
  state: AppState,
  scenario: Scenario,
  snapshots: Snapshot[],
): Partial<AppState> => {
  const patch: Partial<AppState> = {};
  if (state.resultKey && state.resultKey !== resultInputKey(scenario, snapshots)) {
    patch.result = null;
    patch.resultKey = null;
  }
  if (state.sweepComputedKey && state.sweepComputedKey !== sweepKey(scenario)) {
    patch.sweep = null;
    patch.sweepComputedKey = null;
  }
  if (state.freedomComputedKey && state.freedomComputedKey !== freedomKey(scenario)) {
    patch.freedom = null;
    patch.freedomComputedKey = null;
  }
  if (state.horizonsComputedKey && state.horizonsComputedKey !== horizonsKey(scenario)) {
    patch.horizons = null;
    patch.horizonsComputedKey = null;
  }
  if (state.maxspendComputedKey && state.maxspendComputedKey !== maxSpendKey(scenario)) {
    patch.maxspend = null;
    patch.maxspendComputedKey = null;
  }
  if (state.surfaceComputedKey && state.surfaceComputedKey !== surfaceKey(scenario)) {
    patch.surface = null;
    patch.surfaceComputedKey = null;
  }
  if (state.sensitivityComputedKey && state.sensitivityComputedKey !== sensitivityKey(scenario)) {
    patch.sensitivity = null;
    patch.sensitivityComputedKey = null;
  }
  if (state.leversComputedKey && state.leversComputedKey !== leversKey(scenario)) {
    patch.levers = null;
    patch.leversComputedKey = null;
  }
  if (state.stressComputedKey && state.stressComputedParams) {
    const p = state.stressComputedParams;
    if (state.stressComputedKey !== stressKey(scenario, p.shockAge, p.duration)) {
      patch.stress = null;
      patch.stressComputedKey = null;
      patch.stressComputedParams = null;
    }
  }
  if (state.taxregimeComputedKey && state.taxregimeComputedParams) {
    const p = state.taxregimeComputedParams;
    if (state.taxregimeComputedKey !== taxRegimeKey(scenario, p.sunsetAge)) {
      patch.taxregime = null;
      patch.taxregimeComputedKey = null;
      patch.taxregimeComputedParams = null;
    }
  }
  if (state.laddersavingsComputedKey && state.laddersavingsComputedKey !== ladderSavingsKey(scenario)) {
    patch.laddersavings = null;
    patch.laddersavingsComputedKey = null;
  }
  if (state.bridgecrashComputedKey && state.bridgecrashComputedParams) {
    const p = state.bridgecrashComputedParams;
    if (state.bridgecrashComputedKey !== bridgeCrashKey(scenario, p.drop, p.years)) {
      patch.bridgecrash = null;
      patch.bridgecrashComputedKey = null;
      patch.bridgecrashComputedParams = null;
    }
  }
  return patch;
};

export const useStore = create<AppState>((set, get) => {
  const setCompareRuns = (runs: SavedCompareRun[]) => {
    const normalized = runs.map(normalizeCompareRun);
    set({ compareRuns: normalized, compare: activeCompareSlots(normalized) });
  };

  const replaceCompareRun = (run: SavedCompareRun) => {
    const runs = get().compareRuns.map((r) => (r.id === run.id ? normalizeCompareRun(run) : r));
    setCompareRuns(runs);
  };

  // The retirement-age curve and FIRE number are worked out after a run is saved. If the
  // app closed before they finished, opening the run in Compare picks them up again.
  const filling = new Set<string>();
  const fillCompareRun = async ({ id, scenario, sweep, mcNumber }: SavedCompareRun) => {
    if (filling.has(id) || (sweep && mcNumber != null)) return;
    filling.add(id);
    const save = async (patch: Promise<Parameters<typeof api.patchCompareRun>[1]>) =>
      replaceCompareRun(await api.patchCompareRun(id, await patch));
    await Promise.allSettled([
      mcNumber == null && save(api.freedomForRun(scenario).then((f) => ({ mcNumber: f.fire_number_mc }))),
      !sweep && save(api.sweepForRun(scenario).then((computed) => ({ sweep: computed }))),
    ]);
    filling.delete(id);
  };

  const activationColor = (id: string): string => {
    const runs = get().compareRuns;
    const run = runs.find((r) => r.id === id);
    const used = new Set(runs.filter((r) => r.active && r.id !== id).map((r) => r.color));
    if (run?.color && !used.has(run.color)) return run.color;
    return COMPARE_PALETTE.find((c) => !used.has(c)) ?? COMPARE_PALETTE[runs.length % COMPARE_PALETTE.length];
  };

  const scheduleSimulate = () => {
    const seq = ++simSeq;
    if (simTimer) clearTimeout(simTimer);
    simTimer = setTimeout(async () => {
      const scenario = get().scenario;
      if (!scenario) return;
      const snapshots = get().snapshots;
      const key = resultInputKey(scenario, snapshots);
      const requestScenario = withRecordedEarnings(scenario, snapshots);
      set({ simulating: true });
      try {
        const result = await api.simulate(requestScenario);
        const current = get().scenario;
        if (seq === simSeq && current && resultInputKey(current, get().snapshots) === key) {
          set({ result, resultKey: key, simError: null });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === simSeq && current && resultInputKey(current, get().snapshots) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === simSeq) set({ simulating: false });
      }
    }, 250);
  };

  // Mirror the module-level history stacks into reactive flags so the top-bar
  // undo/redo buttons enable/disable. Called after any stack mutation.
  const refreshHistoryFlags = () =>
    set({ canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 });

  return {
    tab: "overview",
    setup: null,
    scenario: null,
    savedAs: "",
    dirty: false,
    result: null,
    resultKey: null,
    simulating: false,
    simError: null,
    sweep: null,
    sweepComputedKey: null,
    sweeping: false,
    freedom: null,
    freedomComputedKey: null,
    freedomLoading: false,
    horizons: null,
    horizonsComputedKey: null,
    horizonsLoading: false,
    maxspend: null,
    maxspendComputedKey: null,
    maxspendLoading: false,
    surface: null,
    surfaceComputedKey: null,
    surfaceLoading: false,
    sensitivity: null,
    sensitivityComputedKey: null,
    sensitivityLoading: false,
    levers: null,
    leversComputedKey: null,
    leversLoading: false,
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
    savedScenarios: [],
    compareRuns: [],
    compare: [],
    snapshots: [],
    categories: [],
    canUndo: false,
    canRedo: false,
    axisMode: "age",
    sidebarCollapsed: false,
    engineUp: null,
    schemaVersion: 0,
    resultCacheVersion: 0,
    datasetStartYear: null,
    datasetEndYear: null,
    taxBaseYear: null,
    taxReminderEnabled: readTaxReminderEnabled(),
    taxReminderDismissedYear: readTaxReminderDismissedYear(),

    setTab: (tab) => {
      if (tab !== get().tab) globalThis.scrollTo?.(0, 0);
      set({ tab });
    },
    setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
    setTaxReminderEnabled: (taxReminderEnabled) => {
      writeTaxReminderEnabled(taxReminderEnabled);
      set({ taxReminderEnabled });
    },
    dismissTaxReminder: (year) => {
      writeTaxReminderDismissedYear(year);
      set({ taxReminderDismissedYear: year });
    },
    resetTaxReminderDismissal: () => {
      writeTaxReminderDismissedYear(null);
      set({ taxReminderDismissedYear: null });
    },

    init: async () => {
      // the bundled engine exe takes a few seconds to unpack on cold start —
      // poll before declaring it down
      let up = false;
      let schemaVersion = 0;
      let resultCacheVersion = 0;
      let datasetStartYear: number | null = null;
      let datasetEndYear: number | null = null;
      let taxBaseYear: number | null = null;
      for (let i = 0; i < 15 && !up; i++) {
        try {
          // Fold schema + result-cache + dataset versions into every result-cache
          // key so a schema bump, a result-math change, OR a historical-data
          // refresh can't serve stale cached numbers (see simCache.ts).
          const health = await api.health();
          schemaVersion = health.schema_version;
          resultCacheVersion = health.result_cache_version ?? 0;
          const datasetVersion = health.dataset_version ?? 0;
          datasetStartYear = health.dataset_start_year ?? null;
          datasetEndYear = health.dataset_end_year ?? null;
          taxBaseYear = health.tax_base_year ?? null;
          setCacheSchemaVersion(
            (schemaVersion * 1000 + resultCacheVersion) * 1000 + datasetVersion);
          up = true;
        } catch {
          await new Promise((r) => setTimeout(r, 700));
        }
      }
      set({ engineUp: up, schemaVersion, resultCacheVersion,
            datasetStartYear, datasetEndYear, taxBaseYear });
      if (!up) return;
      const [names, snapshots, categories, compareRuns] = await Promise.all([
        api.listScenarios().then((l) => l.map((x) => x.name)).catch((): string[] => []),
        api.snapshots().catch(() => []),
        api.categories().catch(() => []),
        api.compareRuns().catch((): SavedCompareRun[] => []),
      ]);
      // Reopen wherever the user last was: a named profile if it still exists,
      // otherwise the Workspace scratchpad (the persistent autosaved baseline).
      const last = readLastProfile();
      let scenario: Scenario;
      let savedAs = "";
      let draft: Scenario | null = null;
      try {
        if (last && names.includes(last)) {
          scenario = await api.loadScenario(last);
          savedAs = last;
          draft = readDrafts()[last] ?? null;
        } else {
          scenario = await api.getWorkspace();
        }
      } catch (e) {
        if (names.length === 0 && String(e).includes("404")) set({ setup: "first" });
        scenario = names.length > 0
          ? await api.loadScenario(names[0])
          : await api.defaults();
        savedAs = "";
      }
      scenario = normalizeScenario(draft ?? scenario);
      // Paint the projection plots immediately from the last run, if this exact
      // profile was simulated before — no spinner, no waiting on the engine. The
      // scheduleSimulate() below revalidates against the same cache (a hit, so a
      // no-op repaint); it only recomputes when the inputs actually changed.
      const key = resultInputKey(scenario, snapshots);
      const cachedResult = getCached<SimulateResult>("simulate", resultInput(scenario, snapshots));
      const normalizedRuns = compareRuns.map(normalizeCompareRun);
      set({ savedScenarios: names, snapshots, categories,
            compareRuns: normalizedRuns, compare: activeCompareSlots(normalizedRuns),
            scenario, savedAs, dirty: draft != null, result: cachedResult,
            resultKey: cachedResult ? key : null });
      scheduleSimulate();
      for (const run of normalizedRuns) if (run.active) void fillCompareRun(run);
    },

    setScenario: (scenario) => {
      scenario = normalizeScenario(scenario);
      // record history unless this edit IS an undo/redo replay; edits in a
      // rapid burst coalesce into the step already on top of the stack.
      if (!restoringHistory) {
        const prev = get().scenario;
        const now = Date.now();
        if (prev && now - lastUndoPush > UNDO_COALESCE_MS) {
          undoStack.push(prev);
          if (undoStack.length > UNDO_LIMIT) undoStack.shift();
        }
        lastUndoPush = now;
        redoStack = [];
      }
      refreshHistoryFlags();
      set((state) => ({
        scenario,
        dirty: true,
        ...invalidateStaleInputs(state, scenario, state.snapshots),
      }));
      scheduleSimulate();
      // Autosave only feeds the workspace scratchpad (savedAs === ""). Edits to a
      // named profile are kept as a draft until an explicit Save, so the scratchpad
      // is preserved and remains a place you can switch back to.
      const { savedAs } = get();
      if (savedAs !== "") {
        writeDraft(savedAs, scenario);
        return;
      }
      pendingWorkspace = scenario;
      if (autosaveTimer) clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(() => {
        autosaveTimer = null;
        const s = pendingWorkspace;
        pendingWorkspace = null;
        if (s) void api.saveWorkspace(s).catch(() => {});
      }, 500);
    },

    patchScenario: (patch) => {
      const s = get().scenario;
      if (!s) return;
      get().setScenario({ ...s, ...patch });
    },

    undo: () => {
      const current = get().scenario;
      const prev = undoStack.pop();
      if (!current || !prev) return;
      redoStack.push(current);
      lastUndoPush = 0; // the next real edit starts a fresh undo step
      restoringHistory = true;
      try { get().setScenario(prev); } finally { restoringHistory = false; }
    },

    redo: () => {
      const current = get().scenario;
      const next = redoStack.pop();
      if (!current || !next) return;
      undoStack.push(current);
      lastUndoPush = 0; // the next real edit starts a fresh undo step
      restoringHistory = true;
      try { get().setScenario(next); } finally { restoringHistory = false; }
    },

    flushWorkspace: (sync = false) => {
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        autosaveTimer = null;
      }
      const s = pendingWorkspace;
      pendingWorkspace = null;
      if (!s) return;
      if (sync) api.saveWorkspaceSync(s);
      else void api.saveWorkspace(s).catch(() => {});
    },

    runSweep: async () => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = sweepKey(scenario);
      if (sweepPendingKey === key) return;
      const seq = ++sweepSeq;
      sweepPendingKey = key;
      set((state) => ({
        sweeping: true,
        ...(state.sweepComputedKey === key ? {} : { sweep: null, sweepComputedKey: null }),
      }));
      try {
        const sweep = await api.sweep(scenario);
        const current = get().scenario;
        if (seq === sweepSeq && current && sweepKey(current) === key) {
          set({ sweep, sweepComputedKey: key, simError: null });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === sweepSeq && current && sweepKey(current) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === sweepSeq) {
          sweepPendingKey = null;
          set({ sweeping: false });
        }
      }
    },

    runFreedom: async () => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = freedomKey(scenario);
      if (freedomPendingKey === key) return;
      const seq = ++freedomSeq;
      freedomPendingKey = key;
      set((state) => ({
        freedomLoading: true,
        ...(state.freedomComputedKey === key ? {} : { freedom: null, freedomComputedKey: null }),
      }));
      try {
        const freedom = await api.freedom(scenario);
        const current = get().scenario;
        if (seq === freedomSeq && current && freedomKey(current) === key) {
          set({ freedom, freedomComputedKey: key, simError: null });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === freedomSeq && current && freedomKey(current) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === freedomSeq) {
          freedomPendingKey = null;
          set({ freedomLoading: false });
        }
      }
    },

    runHorizons: async () => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = horizonsKey(scenario);
      if (horizonsPendingKey === key) return;
      const seq = ++horizonsSeq;
      horizonsPendingKey = key;
      set((state) => ({
        horizonsLoading: true,
        ...(state.horizonsComputedKey === key ? {} : { horizons: null, horizonsComputedKey: null }),
      }));
      try {
        const horizons = await api.horizons(scenario);
        const current = get().scenario;
        if (seq === horizonsSeq && current && horizonsKey(current) === key) {
          set({ horizons, horizonsComputedKey: key, simError: null });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === horizonsSeq && current && horizonsKey(current) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === horizonsSeq) {
          horizonsPendingKey = null;
          set({ horizonsLoading: false });
        }
      }
    },

    runMaxSpend: async () => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = maxSpendKey(scenario);
      if (maxspendPendingKey === key) return;
      const seq = ++maxspendSeq;
      maxspendPendingKey = key;
      set((state) => ({
        maxspendLoading: true,
        ...(state.maxspendComputedKey === key ? {} : { maxspend: null, maxspendComputedKey: null }),
      }));
      try {
        const maxspend = await api.maxSpend(scenario);
        const current = get().scenario;
        if (seq === maxspendSeq && current && maxSpendKey(current) === key) {
          set({ maxspend, maxspendComputedKey: key, simError: null });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === maxspendSeq && current && maxSpendKey(current) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === maxspendSeq) {
          maxspendPendingKey = null;
          set({ maxspendLoading: false });
        }
      }
    },

    runSurface: async () => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = surfaceKey(scenario);
      if (surfacePendingKey === key) return;
      const seq = ++surfaceSeq;
      surfacePendingKey = key;
      set((state) => ({
        surfaceLoading: true,
        ...(state.surfaceComputedKey === key ? {} : { surface: null, surfaceComputedKey: null }),
      }));
      try {
        const surface = await api.surface(scenario);
        const current = get().scenario;
        if (seq === surfaceSeq && current && surfaceKey(current) === key) {
          set({ surface, surfaceComputedKey: key, simError: null });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === surfaceSeq && current && surfaceKey(current) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === surfaceSeq) {
          surfacePendingKey = null;
          set({ surfaceLoading: false });
        }
      }
    },

    runSensitivity: async () => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = sensitivityKey(scenario);
      if (sensitivityPendingKey === key) return;
      const seq = ++sensitivitySeq;
      sensitivityPendingKey = key;
      set((state) => ({
        sensitivityLoading: true,
        ...(state.sensitivityComputedKey === key ? {} : { sensitivity: null, sensitivityComputedKey: null }),
      }));
      try {
        const sensitivity = await api.sensitivity(scenario);
        const current = get().scenario;
        if (seq === sensitivitySeq && current && sensitivityKey(current) === key) {
          set({ sensitivity, sensitivityComputedKey: key, simError: null });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === sensitivitySeq && current && sensitivityKey(current) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === sensitivitySeq) {
          sensitivityPendingKey = null;
          set({ sensitivityLoading: false });
        }
      }
    },

    runLevers: async () => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = leversKey(scenario);
      if (leversPendingKey === key) return;
      const seq = ++leversSeq;
      leversPendingKey = key;
      set((state) => ({
        leversLoading: true,
        ...(state.leversComputedKey === key ? {} : { levers: null, leversComputedKey: null }),
      }));
      try {
        const stillWanted = () => {
          const current = get().scenario;
          return seq === leversSeq && current != null && leversKey(current) === key;
        };
        // Where the plan stands is the headline, so show it before trying the moves.
        const base = await api.standing(scenario);
        if (!stillWanted()) return;
        set({ levers: { ...base, moves: null }, leversComputedKey: key, simError: null });
        const levers = await api.levers(scenario, base);
        if (stillWanted()) set({ levers });
      } catch (e) {
        const current = get().scenario;
        if (seq === leversSeq && current && leversKey(current) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === leversSeq) {
          leversPendingKey = null;
          set({ leversLoading: false });
        }
      }
    },

    runStress: async (shockAge, duration) => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = stressKey(scenario, shockAge, duration);
      if (stressPendingKey === key) return;
      const seq = ++stressSeq;
      stressPendingKey = key;
      set((state) => ({
        stressLoading: true,
        ...(state.stressComputedKey === key ? {} : {
          stress: null,
          stressComputedKey: null,
          stressComputedParams: null,
        }),
      }));
      try {
        const stress = await api.stress(scenario, shockAge, duration);
        const current = get().scenario;
        if (seq === stressSeq && current && stressKey(current, shockAge, duration) === key) {
          set({
            stress,
            stressComputedKey: key,
            stressComputedParams: { shockAge, duration },
            simError: null,
          });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === stressSeq && current && stressKey(current, shockAge, duration) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === stressSeq) {
          stressPendingKey = null;
          set({ stressLoading: false });
        }
      }
    },

    runTaxRegime: async (sunsetAge) => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = taxRegimeKey(scenario, sunsetAge);
      if (taxregimePendingKey === key) return;
      const seq = ++taxregimeSeq;
      taxregimePendingKey = key;
      set((state) => ({
        taxregimeLoading: true,
        ...(state.taxregimeComputedKey === key ? {} : {
          taxregime: null,
          taxregimeComputedKey: null,
          taxregimeComputedParams: null,
        }),
      }));
      try {
        const taxregime = await api.taxRegime(scenario, sunsetAge);
        const current = get().scenario;
        if (seq === taxregimeSeq && current && taxRegimeKey(current, sunsetAge) === key) {
          set({
            taxregime,
            taxregimeComputedKey: key,
            taxregimeComputedParams: { sunsetAge },
            simError: null,
          });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === taxregimeSeq && current && taxRegimeKey(current, sunsetAge) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === taxregimeSeq) {
          taxregimePendingKey = null;
          set({ taxregimeLoading: false });
        }
      }
    },

    runLadderSavings: async () => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = ladderSavingsKey(scenario);
      if (laddersavingsPendingKey === key) return;
      const seq = ++laddersavingsSeq;
      laddersavingsPendingKey = key;
      set((state) => ({
        laddersavingsLoading: true,
        ...(state.laddersavingsComputedKey === key ? {} : {
          laddersavings: null,
          laddersavingsComputedKey: null,
        }),
      }));
      try {
        const laddersavings = await api.ladderSavings(scenario);
        const current = get().scenario;
        if (seq === laddersavingsSeq && current && ladderSavingsKey(current) === key) {
          set({ laddersavings, laddersavingsComputedKey: key, simError: null });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === laddersavingsSeq && current && ladderSavingsKey(current) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === laddersavingsSeq) {
          laddersavingsPendingKey = null;
          set({ laddersavingsLoading: false });
        }
      }
    },

    runBridgeCrash: async (drop, years) => {
      const scenario = get().scenario;
      if (!scenario) return;
      const key = bridgeCrashKey(scenario, drop, years);
      if (bridgecrashPendingKey === key) return;
      const seq = ++bridgecrashSeq;
      bridgecrashPendingKey = key;
      set((state) => ({
        bridgecrashLoading: true,
        ...(state.bridgecrashComputedKey === key ? {} : {
          bridgecrash: null,
          bridgecrashComputedKey: null,
          bridgecrashComputedParams: null,
        }),
      }));
      try {
        const bridgecrash = await api.bridgeCrash(scenario, drop, years);
        const current = get().scenario;
        if (seq === bridgecrashSeq && current && bridgeCrashKey(current, drop, years) === key) {
          set({
            bridgecrash,
            bridgecrashComputedKey: key,
            bridgecrashComputedParams: { drop, years },
            simError: null,
          });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === bridgecrashSeq && current && bridgeCrashKey(current, drop, years) === key) {
          set({ simError: String(e) });
        }
      } finally {
        if (seq === bridgecrashSeq) {
          bridgecrashPendingKey = null;
          set({ bridgecrashLoading: false });
        }
      }
    },

    saveAs: async (name) => {
      const scenario = get().scenario;
      if (!scenario) return;
      // the server drops characters that can't go in a file name
      const { saved } = await api.saveScenario(name, { ...scenario, name });
      const named = { ...scenario, name: saved };
      // Promote the current buffer to a named profile but leave the workspace
      // scratchpad untouched, so it stays available to switch back to.
      const names = (await api.listScenarios()).map((x) => x.name);
      // Saving under a new name keeps the edits there; the original goes back to
      // its own last save.
      writeDraft(get().savedAs, null);
      writeDraft(saved, null);
      set({ scenario: named, savedAs: saved, dirty: false, savedScenarios: names });
      writeLastProfile(saved);
    },

    load: async (name) => {
      // name === "" is the workspace scratchpad; a non-empty name is a saved
      // profile. Loading a named profile must NOT overwrite the workspace, so
      // the scratchpad survives and the user can switch back to it.
      get().flushWorkspace();
      const saved = name === "" ? await loadWorkspace() : await api.loadScenario(name);
      const draft = name === "" ? undefined : readDrafts()[name];
      const scenario = normalizeScenario(draft ?? saved);
      cancelAnalysisRequests();
      clearUndoHistory();
      set({
        ...clearAnalysisState(),
        scenario,
        savedAs: name,
        dirty: draft != null,
        result: null,
        resultKey: null,
        canUndo: false,
        canRedo: false,
      });
      writeLastProfile(name);
      scheduleSimulate();
    },

    remove: async (name) => {
      await api.deleteScenario(name);
      writeDraft(name, null);
      const names = (await api.listScenarios()).map((x) => x.name);
      set({ savedScenarios: names });
      if (get().savedAs === name) await get().load("");
    },

    openSetup: () => set({ setup: "new" }),

    closeSetup: () => {
      const { setup, scenario } = get();
      set({ setup: null });
      if (setup === "first" && scenario) void api.saveWorkspace(scenario).catch(() => {});
    },

    finishSetup: async (plan, name) => {
      if (name) await get().createPlan(name, plan);
      else {
        writeLastProfile("");
        set({ savedAs: "" });
        get().setScenario({ ...plan, name: "My Plan" });
        clearUndoHistory();
        refreshHistoryFlags();
      }
      // a plan just built has no earlier version to compare with
      set({ setup: null, tab: "overview", dirty: false });
    },

    createPlan: async (name, plan) => {
      const { saved } = await api.saveScenario(name, { ...plan, name });
      writeDraft(saved, null);
      set({ savedScenarios: (await api.listScenarios()).map((x) => x.name) });
      await get().load(saved);
    },

    discardChanges: async () => {
      const { savedAs } = get();
      if (savedAs === "") return;
      writeDraft(savedAs, null);
      await get().load(savedAs);
    },

    canSaveCurrentRun: () => {
      const { scenario, result, resultKey, simulating, snapshots } = get();
      return Boolean(scenario && result && !simulating && resultKey === resultInputKey(scenario, snapshots));
    },

    saveCurrentRun: async (name, description) => {
      const { scenario, result, sweep, sweepComputedKey, savedAs } = get();
      if (!scenario || !result || !get().canSaveCurrentRun()) return null;
      const freshSweep = sweep && sweepComputedKey === sweepKey(scenario) ? sweep : null;
      const snapshot = structuredClone(scenario);
      const base = name.trim() || snapshot.name || "Saved Run";
      let unique = base;
      let n = 2;
      while (get().compareRuns.some((r) => r.name === unique)) unique = `${base} (${n++})`;
      const created = normalizeCompareRun(await api.createCompareRun({
        name: unique,
        description,
        color: "",
        active: false,
        scenario: snapshot,
        result: structuredClone(result),
        sweep: freshSweep ? structuredClone(freshSweep) : null,
        mcNumber: null,
        source_scenario_name: savedAs || snapshot.name,
      }));
      setCompareRuns([...get().compareRuns, created]);

      void fillCompareRun(created);
      return created;
    },

    activateCompareRun: async (id) => {
      const color = activationColor(id);
      const patched = await api.patchCompareRun(id, { active: true, color });
      replaceCompareRun(patched);
      void fillCompareRun(patched);
    },

    deactivateCompareRun: async (id) => {
      const patched = await api.patchCompareRun(id, { active: false });
      replaceCompareRun(patched);
    },

    updateCompareRun: async (id, patch) => {
      const next = { ...patch };
      if (next.name != null) {
        const trimmed = next.name.trim();
        if (!trimmed) return;
        let unique = trimmed;
        let n = 2;
        while (get().compareRuns.some((r) => r.id !== id && r.name === unique)) unique = `${trimmed} (${n++})`;
        next.name = unique;
      }
      const patched = await api.patchCompareRun(id, next);
      replaceCompareRun(patched);
    },

    deleteCompareRun: async (id) => {
      await api.deleteCompareRun(id);
      setCompareRuns(get().compareRuns.filter((r) => r.id !== id));
    },

    restoreCompareRun: async (id) => {
      const run = get().compareRuns.find((r) => r.id === id);
      if (!run) return;
      const scenario = normalizeScenario(structuredClone(run.scenario));
      const versionsMatch = run.scenario_schema_version === get().schemaVersion
        && run.result_cache_version === get().resultCacheVersion;
      const key = resultInputKey(scenario, get().snapshots);
      cancelAnalysisRequests();
      clearUndoHistory();
      set({
        ...clearAnalysisState(),
        scenario,
        savedAs: "",
        dirty: true,
        result: versionsMatch ? run.result : null,
        resultKey: versionsMatch ? key : null,
        sweep: versionsMatch ? run.sweep : null,
        sweepComputedKey: versionsMatch && run.sweep ? sweepKey(scenario) : null,
        canUndo: false,
        canRedo: false,
      });
      writeLastProfile("");
      pendingWorkspace = scenario;
      void api.saveWorkspace(scenario).catch(() => {});
      scheduleSimulate();
    },

    removeFromCompare: async (id) => {
      await get().deactivateCompareRun(id);
    },

    renameInCompare: async (id, name) => {
      await get().updateCompareRun(id, { name });
    },

    clearCompare: async () => {
      const active = get().compareRuns.filter((r) => r.active);
      if (!active.length) return;
      const patched = await Promise.all(active.map((r) => api.patchCompareRun(r.id, { active: false })));
      const byId = new Map(patched.map((r) => [r.id, normalizeCompareRun(r)]));
      setCompareRuns(get().compareRuns.map((r) => byId.get(r.id) ?? r));
    },

    refreshSnapshots: async () => {
      const snapshots = await api.snapshots();
      const scenario = get().scenario;
      set((state) => ({
        snapshots,
        ...(scenario ? invalidateStaleInputs(state, scenario, snapshots) : {}),
      }));
      if (scenario) scheduleSimulate();
    },

    setCategories: (categories) => {
      set({ categories });
      void api.saveCategories(categories).catch(() => {});
    },

    addSnapshot: async (snap) => {
      await api.addSnapshot(snap);
      await get().refreshSnapshots();
    },

    deleteSnapshot: async (date) => {
      await api.deleteSnapshot(date);
      await get().refreshSnapshots();
    },

    setAxisMode: (axisMode) => set({ axisMode }),
  };
});
