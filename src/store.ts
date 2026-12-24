import { create } from "zustand";
import {
  cancelAnalysisRequests, clearAnalysisState, clearStaleAnalyses, createAnalysisRunner, sweepKey,
  type AnalysisState, type TaxRise,
} from "./analyses";
import { ApiError, INSTALLED, api } from "./api";
import { COMPARE_PALETTE, compareColor } from "./constants";
import { clearCache, getCached, setCacheSchemaVersion } from "./simCache";
import {
  readTaxReminderDismissedYear,
  readTaxReminderEnabled,
  writeTaxReminderDismissedYear,
  writeTaxReminderEnabled,
} from "./taxMaintenance";
import { normalizeExpenseOrganization, scenarioForEngine } from "./expenseSections";
import { followRetirement } from "./timeline";
import type {
  CompareRunCreate, CompareRunPatch, Question, SavedCompareRun, Scenario, SimulateResult, Snapshot, SweepResult,
} from "./types";
import { DEFAULT_HOUSING } from "./types";

export * from "./analyses";

export type Tab =
  | "overview" | "assumptions" | "cashflow" | "accounts" | "housing" | "healthcare"
  | "taxes" | "freedom" | "compare" | "settings";

/** Every living expense is subject to inflation — the per-stream Inflates / CPI+
 * controls were removed from the UI, so we enforce the invariant here at the single
 * chokepoint where any scenario enters state (fresh, loaded, or edited). This keeps
 * old saved scenarios and engine requests consistent without surfacing the fields.
 * (Medical streams keep their own CPI+ control, so they're left untouched.) */
export function normalizeScenario(s: Scenario): Scenario {
  const organized = followRetirement(normalizeExpenseOrganization(s));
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
export function withRecordedEarnings(s: Scenario, snapshots: Snapshot[]): Scenario {
  if (s.social_security?.benefit_mode !== "estimated") return s;
  const nowYear = new Date().getFullYear();
  const infl = s.inflation.mean;
  // the plan holds the pay of the years it was rolled past; a record of what was paid wins
  const recorded: Record<number, number> = { ...s.social_security.recorded_earnings };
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

interface AppState extends AnalysisState {
  tab: Tab;
  /** The view last open on each tab. */
  views: Partial<Record<Tab, string>>;
  scenario: Scenario | null;
  /** name the scenario was last saved under, "" = never saved */
  savedAs: string;
  dirty: boolean;
  result: SimulateResult | null;
  resultKey: string | null;
  simulating: boolean;
  /** Why the plan on screen could not be calculated. */
  simError: string | null;
  /** The engine stopped answering. The store keeps trying until it is back. */
  engineLost: boolean;
  /** Why the latest edits are not on disk. They are kept in memory and retried. */
  saveError: string | null;
  /** Other problems to tell the user about, until dismissed. */
  notices: string[];
  savedScenarios: string[];
  compareRuns: SavedCompareRun[];
  compare: CompareSlot[];
  snapshots: Snapshot[];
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

  /** Open a tab, and one of its views if named. */
  setTab: (t: Tab, view?: string) => void;
  setSidebarCollapsed: (v: boolean) => void;
  setTaxReminderEnabled: (v: boolean) => void;
  dismissTaxReminder: (year: number) => void;
  resetTaxReminderDismissal: () => void;
  init: () => Promise<void>;
  /** Tell the user that something they asked for failed. */
  reportFailure: (error: unknown) => void;
  dismissNotice: (notice: string) => void;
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
  flushWorkspace: (sync?: boolean) => Promise<void>;
  runSweep: () => Promise<void>;
  runFreedom: () => Promise<void>;
  runHorizons: () => Promise<void>;
  runMaxSpend: () => Promise<void>;
  runSurface: () => Promise<void>;
  runSensitivity: () => Promise<void>;
  runLevers: () => Promise<void>;
  runStress: (shockAge: number, duration: number) => Promise<void>;
  runTaxRegime: (rise: TaxRise) => Promise<void>;
  runLadderSavings: () => Promise<void>;
  runChoice: (question: Question) => Promise<void>;
  runProtection: () => Promise<void>;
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
  /** Work out a plan that is not open and add it to the comparison, or bring back the run
   *  that already holds exactly this plan. Gives false when it was there all along. */
  addToCompare: (plan: Scenario, name: string, source: string) => Promise<boolean>;
  /** Add another saved plan to the comparison, with any unsaved edits to it. */
  addPlanToCompare: (name: string) => Promise<boolean>;
  /** Work out a run again, for one saved by an older version of the app. */
  refreshCompareRun: (id: string) => Promise<void>;
  activateCompareRun: (id: string) => Promise<void>;
  deactivateCompareRun: (id: string) => Promise<void>;
  updateCompareRun: (id: string, patch: CompareRunPatch) => Promise<void>;
  deleteCompareRun: (id: string) => Promise<void>;
  restoreCompareRun: (id: string) => Promise<void>;
  removeFromCompare: (id: string) => Promise<void>;
  renameInCompare: (id: string, name: string) => Promise<void>;
  clearCompare: () => Promise<void>;
  refreshSnapshots: () => Promise<void>;
  addSnapshot: (snap: Snapshot) => Promise<void>;
  deleteSnapshot: (date: string) => Promise<void>;
  setAxisMode: (m: "age" | "year") => void;
}

let simTimer: ReturnType<typeof setTimeout> | null = null;
let simSeq = 0;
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

// Whether charts and timelines count in ages or calendar years, kept on this device.
const AXIS_KEY = "fire:axisMode";
const readAxisMode = (): "age" | "year" => {
  try { return localStorage.getItem(AXIS_KEY) === "year" ? "year" : "age"; } catch { return "age"; }
};

// Unsaved edits to named plans, by plan name. The workspace autosaves to the engine;
// a named plan changes only on Save, so its edits wait here through a plan switch
// or an app restart.
const DRAFTS_KEY = "fire:drafts";
const readDrafts = (): Record<string, Scenario> => {
  try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "{}") ?? {}; } catch { return {}; }
};
/** Returns false when the draft could not be kept. */
const writeDraft = (name: string, draft: Scenario | null): boolean => {
  if (typeof localStorage === "undefined") return true;
  const drafts = readDrafts();
  if (draft) drafts[name] = draft; else delete drafts[name];
  const write = () => localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  try {
    write();
  } catch {
    // Storage is full, almost always of cached results, which can be computed again.
    try { clearCache(); write(); } catch { return false; }
  }
  return true;
};

/** There is no such plan, or its file cannot be opened. Any other failure says nothing
 *  about the file, so showing another plan in its place could later overwrite a good one. */
const cannotBeOpened = (error: unknown) =>
  error instanceof ApiError && (error.status === 404 || error.status === 409);

const orNull = async <T>(request: Promise<T>): Promise<T | null> => {
  try {
    return await request;
  } catch (error) {
    if (cannotBeOpened(error)) return null;
    throw error;
  }
};

/** The workspace scratchpad, or the example plan when there is none to open. */
const loadWorkspace = async (): Promise<Scenario> =>
  (await orNull(api.getWorkspace())) ?? api.defaults();

/** Where the user last was: that named plan, else the Workspace, else any plan that opens. */
async function openFirstPlan(names: string[], last: string, onNewInstall: () => void) {
  const named = async (name: string) => {
    const scenario = await orNull(api.loadScenario(name));
    return scenario && { scenario, savedAs: name };
  };
  const lastPlan = names.includes(last) ? await named(last) : null;
  if (lastPlan) return lastPlan;
  let isNew = names.length === 0;
  try {
    return { scenario: await api.getWorkspace(), savedAs: "" };
  } catch (error) {
    if (!cannotBeOpened(error)) throw error;
    isNew &&= (error as ApiError).status === 404;
  }
  for (const name of names) {
    const plan = await named(name);
    if (plan) return plan;
  }
  if (isNew) onNewInstall();
  return { scenario: await api.defaults(), savedAs: "" };
}

const RETRY_MS = 3000;
/** A calculation that loses the engine this often, this quickly, is not tried again. */
const MAX_LOSSES = 3;
const LOSS_WINDOW_MS = 120_000;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const resultInput = (s: Scenario, snapshots: Snapshot[]) =>
  scenarioForEngine(withRecordedEarnings(s, snapshots));

export const resultInputKey = (s: Scenario, snapshots: Snapshot[] = []) =>
  JSON.stringify(resultInput(s, snapshots));

/** Whether two plans would give the same results. Their names do not matter. */
export const samePlan = (a: Scenario, b: Scenario): boolean =>
  JSON.stringify(scenarioForEngine({ ...a, name: "" })) === JSON.stringify(scenarioForEngine({ ...b, name: "" }));

const normalizeCompareRun = (run: SavedCompareRun): SavedCompareRun => ({
  ...run,
  scenario: normalizeScenario(run.scenario),
  description: run.description ?? "",
  color: compareColor(run.color),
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
  sweepPending: !run.sweep && filling.has(run.id),
  mcNumber: run.mcNumber,
  mcPending: run.mcNumber == null && filling.has(run.id),
});

/** Runs whose retirement-age curve or FIRE number is being worked out. */
const filling = new Set<string>();

const activeCompareSlots = (runs: SavedCompareRun[]): CompareSlot[] =>
  runs.filter((r) => r.active).map(compareSlotFromRun);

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
  Object.assign(patch, clearStaleAnalyses(state, scenario));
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
  const fillCompareRun = async ({ id, scenario, sweep, mcNumber }: SavedCompareRun) => {
    if (filling.has(id) || (sweep && mcNumber != null)) return;
    filling.add(id);
    setCompareRuns(get().compareRuns);
    const save = async (patch: Promise<Parameters<typeof api.patchCompareRun>[1]>) =>
      replaceCompareRun(await api.patchCompareRun(id, await patch));
    await Promise.allSettled([
      mcNumber == null && save(api.freedomForRun(scenario).then((f) => ({ mcNumber: f.fire_number_mc }))),
      !sweep && save(api.sweepForRun(scenario).then((computed) => ({ sweep: computed }))),
    ]);
    filling.delete(id);
    setCompareRuns(get().compareRuns);
  };

  const createRun = async (run: Omit<CompareRunCreate, "color" | "active" | "mcNumber">): Promise<SavedCompareRun> => {
    let unique = run.name;
    let n = 2;
    while (get().compareRuns.some((r) => r.name === unique)) unique = `${run.name} (${n++})`;
    const created = normalizeCompareRun(await api.createCompareRun({
      ...run, name: unique, color: "", active: false, mcNumber: null,
    }));
    setCompareRuns([...get().compareRuns, created]);
    return created;
  };

  const activationColor = (id: string): string => {
    const runs = get().compareRuns;
    const run = runs.find((r) => r.id === id);
    const used = new Set(runs.filter((r) => r.active && r.id !== id).map((r) => r.color));
    if (run?.color && !used.has(run.color)) return run.color;
    return COMPARE_PALETTE.find((c) => !used.has(c)) ?? COMPARE_PALETTE[runs.length % COMPARE_PALETTE.length];
  };

  // ---- when the engine stops answering
  // What to run again once it is back, by kind, so that each runs once.
  const afterReturn = new Map<string, () => void>();
  const waitForEngine = async () => {
    if (get().engineLost) return;
    set({ engineLost: true });
    for (;;) {
      try { await api.health(); break; } catch { await pause(RETRY_MS / 2); }
    }
    set({ engineLost: false });
    const again = [...afterReturn.values()];
    afterReturn.clear();
    again.forEach((run) => run());
  };
  // When each kind of calculation last lost the engine, to notice one that brings it down.
  const losses = new Map<string, number[]>();
  const repeatedlyLost = (kind: string): boolean => {
    const recent = (losses.get(kind) ?? []).filter((t) => Date.now() - t < LOSS_WINDOW_MS);
    losses.set(kind, [...recent, Date.now()]);
    return recent.length + 1 >= MAX_LOSSES;
  };
  /** A calculation failed: show why, or run it again when a lost engine returns. */
  const calculationFailed = (kind: string, error: unknown, retry: () => void) => {
    if (!(error instanceof ApiError && error.unreachable)) {
      set({ simError: messageOf(error) });
      return;
    }
    if (repeatedlyLost(kind)) {
      losses.delete(kind);
      set({ simError: "The calculation engine stopped every time it tried. Fewer trials, on "
        + "Assumptions, may help." });
    } else afterReturn.set(kind, retry);
    void waitForEngine();
  };

  // ---- saving the workspace
  // One save at a time, so an older one can never land on top of a newer one.
  let saving: Promise<void> = Promise.resolve();
  const savePending = (): Promise<void> => {
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = null;
    saving = saving.then(async () => {
      const s = pendingWorkspace;
      if (!s) return;
      try {
        await api.saveWorkspace(s);
        if (pendingWorkspace === s) pendingWorkspace = null;
        if (get().saveError) set({ saveError: null });
      } catch (error) {
        set({ saveError: messageOf(error) });
        if (error instanceof ApiError && error.unreachable) void waitForEngine();
        autosaveTimer ??= setTimeout(savePending, RETRY_MS);
      }
    });
    return saving;
  };
  const saveWorkspaceSoon = (s: Scenario, delayMs = 500) => {
    pendingWorkspace = s;
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(savePending, delayMs);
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
        losses.delete("simulate");
        const current = get().scenario;
        if (seq === simSeq && current && resultInputKey(current, get().snapshots) === key) {
          set({ result, resultKey: key, simError: null });
        }
      } catch (e) {
        const current = get().scenario;
        if (seq === simSeq && current && resultInputKey(current, get().snapshots) === key) {
          calculationFailed("simulate", e, scheduleSimulate);
        }
      } finally {
        if (seq === simSeq) set({ simulating: false });
      }
    }, 250);
  };

  const runAnalysis = createAnalysisRunner(get, set, calculationFailed);

  // Mirror the module-level history stacks into reactive flags so the top-bar
  // undo/redo buttons enable/disable. Called after any stack mutation.
  const refreshHistoryFlags = () =>
    set({ canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 });

  return {
    tab: "overview",
    views: {},
    setup: null,
    scenario: null,
    savedAs: "",
    dirty: false,
    result: null,
    resultKey: null,
    simulating: false,
    simError: null,
    engineLost: false,
    saveError: null,
    notices: [],
    ...clearAnalysisState(),
    savedScenarios: [],
    compareRuns: [],
    compare: [],
    snapshots: [],
    canUndo: false,
    canRedo: false,
    axisMode: readAxisMode(),
    sidebarCollapsed: false,
    engineUp: null,
    schemaVersion: 0,
    resultCacheVersion: 0,
    datasetStartYear: null,
    datasetEndYear: null,
    taxBaseYear: null,
    taxReminderEnabled: readTaxReminderEnabled(),
    taxReminderDismissedYear: readTaxReminderDismissedYear(),

    reportFailure: (error) => {
      if (error instanceof DOMException && error.name === "AbortError") return; // superseded
      if (error instanceof ApiError && error.unreachable) void waitForEngine();
      const notice = messageOf(error);
      if (!get().notices.includes(notice)) set({ notices: [...get().notices, notice] });
    },
    dismissNotice: (notice) => set({ notices: get().notices.filter((n) => n !== notice) }),

    setTab: (tab, view) => {
      globalThis.scrollTo?.(0, 0);
      set(view ? { tab, views: { ...get().views, [tab]: view } } : { tab });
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
      // The bundled engine takes a few seconds to start, and longer when a virus scanner
      // looks at it first, so keep asking for a while before declaring it down.
      const attempts = INSTALLED ? 60 : 15;
      let up = false;
      let schemaVersion = 0;
      let resultCacheVersion = 0;
      let datasetStartYear: number | null = null;
      let datasetEndYear: number | null = null;
      let taxBaseYear: number | null = null;
      for (let i = 0; i < attempts && !up; i++) {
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
          await pause(700);
        }
      }
      set({ engineUp: up, schemaVersion, resultCacheVersion,
            datasetStartYear, datasetEndYear, taxBaseYear });
      if (!up) return;
      const [names, snapshots, compareRuns] = await Promise.all([
        api.listScenarios().then((l) => l.map((x) => x.name)).catch((): string[] => []),
        api.snapshots().catch(() => []),
        api.compareRuns().catch((): SavedCompareRun[] => []),
      ]);
      // Reopen wherever the user last was: a named profile if it still exists,
      // otherwise the Workspace scratchpad (the persistent autosaved baseline).
      const last = readLastProfile();
      let opened: { scenario: Scenario; savedAs: string };
      try {
        opened = await openFirstPlan(names, last, () => set({ setup: "first" }));
      } catch {
        // Not a missing or unreadable plan. Opening another one in its place could save
        // over it at the next edit.
        set({ engineUp: false });
        return;
      }
      const { savedAs } = opened;
      const draft = (savedAs && readDrafts()[savedAs]) || null;
      api.fileProblems().then((found) => found.length && set({ notices: found })).catch(() => {});
      const scenario = normalizeScenario(draft ?? opened.scenario);
      // Paint the projection plots immediately from the last run, if this exact
      // profile was simulated before — no spinner, no waiting on the engine. The
      // scheduleSimulate() below revalidates against the same cache (a hit, so a
      // no-op repaint); it only recomputes when the inputs actually changed.
      const key = resultInputKey(scenario, snapshots);
      const cachedResult = getCached<SimulateResult>("simulate", resultInput(scenario, snapshots));
      const normalizedRuns = compareRuns.map(normalizeCompareRun);
      set({ savedScenarios: names, snapshots,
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
        const kept = writeDraft(savedAs, scenario);
        const saveError = kept ? null : "This computer has no room left for the draft. Use Save to keep it.";
        if (saveError !== get().saveError) set({ saveError });
        return;
      }
      saveWorkspaceSoon(scenario);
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

    flushWorkspace: async (sync = false) => {
      if (!pendingWorkspace) return;
      if (sync) api.saveWorkspaceSync(pendingWorkspace);
      else await savePending();
    },

    runSweep: () => runAnalysis("sweep", null),
    runFreedom: () => runAnalysis("freedom", null),
    runHorizons: () => runAnalysis("horizons", null),
    runMaxSpend: () => runAnalysis("maxspend", null),
    runSurface: () => runAnalysis("surface", null),
    runSensitivity: () => runAnalysis("sensitivity", null),
    runLevers: () => runAnalysis("levers", null),
    runStress: (shockAge, duration) => runAnalysis("stress", { shockAge, duration }),
    runTaxRegime: (rise) => runAnalysis("taxregime", rise),
    runLadderSavings: () => runAnalysis("laddersavings", null),
    runChoice: (question) => runAnalysis("choice", { question }),
    runProtection: () => runAnalysis("protection", null),
    runBridgeCrash: (drop, years) => runAnalysis("bridgecrash", { drop, years }),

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
      await get().flushWorkspace();
      // an edit still waiting to be saved is newer than the file
      const saved = name === "" ? pendingWorkspace ?? await loadWorkspace() : await api.loadScenario(name);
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
      if (setup === "first" && scenario) saveWorkspaceSoon(scenario, 0);
    },

    finishSetup: async (plan, name) => {
      if (name) await get().createPlan(name, plan);
      else {
        writeLastProfile("");
        set({ savedAs: "" });
        get().setScenario({ ...plan, name: "My plan" });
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
      const created = await createRun({
        name: name.trim() || snapshot.name || "Saved run",
        description,
        scenario: snapshot,
        result: structuredClone(result),
        sweep: freshSweep ? structuredClone(freshSweep) : null,
        source_scenario_name: savedAs || snapshot.name,
      });
      void fillCompareRun(created);
      return created;
    },

    addToCompare: async (plan, name, source) => {
      const { compareRuns, schemaVersion, resultCacheVersion, snapshots } = get();
      const scenario = normalizeScenario(structuredClone({ ...plan, name: source }));
      const kept = compareRuns.find((r) => r.scenario_schema_version === schemaVersion
        && r.result_cache_version === resultCacheVersion && samePlan(r.scenario, scenario));
      const run = kept ?? await createRun({
        name, description: "", scenario, sweep: null, source_scenario_name: source,
        result: await api.simulate(withRecordedEarnings(scenario, snapshots)),
      });
      if (run.active) return false;
      await get().activateCompareRun(run.id);
      return true;
    },

    addPlanToCompare: async (name) => {
      const plan = readDrafts()[name] ?? await api.loadScenario(name);
      return get().addToCompare(plan, name, name);
    },

    refreshCompareRun: async (id) => {
      const run = get().compareRuns.find((r) => r.id === id);
      if (!run) return;
      const result = await api.simulate(withRecordedEarnings(run.scenario, get().snapshots));
      const patched = await api.patchCompareRun(id, { scenario: run.scenario, result, sweep: null, mcNumber: null });
      replaceCompareRun(patched);
      void fillCompareRun(normalizeCompareRun(patched));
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
      saveWorkspaceSoon(scenario, 0);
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

    addSnapshot: async (snap) => {
      await api.addSnapshot(snap);
      await get().refreshSnapshots();
    },

    deleteSnapshot: async (date) => {
      await api.deleteSnapshot(date);
      await get().refreshSnapshots();
    },

    setAxisMode: (axisMode) => {
      try { localStorage.setItem(AXIS_KEY, axisMode); } catch { /* kept for this visit only */ }
      set({ axisMode });
    },
  };
});
