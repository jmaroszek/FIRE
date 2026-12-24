import type {
  BridgeCrashResult, ChoiceResult, ProtectionResult, Question, CompareRunCreate, CompareRunPatch, FreedomResult,
  HorizonsResult, LadderSavingsResult, LeversResult, MarketHistory, MaxSpendResult, SavedCompareRun, Scenario,
  SensitivityResult, SimulateResult, Snapshot, StressEarliestResult, StressResult,
  SurfaceResult, SweepResult, TaxRegimeResult,
} from "./types";
import { getCached, putCached } from "./simCache";
import { scenarioForEngine } from "./expenseSections";
import { cancelLatest, latest } from "./latest";

// Tauri injects the sidecar port on `window`; fall back to the dev default.
// Guard `window` so this module is importable outside the browser (e.g. tests).
const FIRE_PORT = typeof window !== "undefined" ? (window as any).__FIRE_PORT__ : undefined;
const BASE = `http://127.0.0.1:${FIRE_PORT ?? 8765}`;

/** True in the installed app, where the shell starts the engine and restarts it if it stops. */
export const INSTALLED = FIRE_PORT != null;

/** A request the engine answered with an error, or (status 0) did not answer at all. The
 *  message is written for the user. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
  get unreachable(): boolean { return this.status === 0; }
}

/** FastAPI sends `{detail: "text"}`, or a list of problems for a malformed request. */
function errorText(status: number, body: string): string {
  try {
    const { detail } = JSON.parse(body);
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      return detail.slice(0, 3).map((d) => `${(d.loc ?? []).slice(1).join(" › ")}: ${d.msg}`).join("; ");
    }
  } catch { /* not JSON */ }
  return `The engine had an internal error (${status}).`;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`${BASE}${path}`, {
      headers: { "Content-Type": "application/json" },
      ...init,
    });
  } catch (error) {
    if (init?.signal?.aborted) throw error; // we cancelled it ourselves
    throw new ApiError(0, "The calculation engine is not responding.");
  }
  if (!resp.ok) throw new ApiError(resp.status, errorText(resp.status, await resp.text()));
  return resp.json();
}

// The engine is seeded, so each analysis below is a pure function of its request
// body — wrap them so a repeat call (e.g. reopening an unchanged profile) is
// served from localStorage instead of recomputing the Monte Carlo. `body` is the
// exact JSON sent to the server, so it doubles as the cache key. Storage-backed
// endpoints (workspace/scenarios/snapshots) are intentionally NOT
// cached — they mutate.
async function cachedPost<T>(tag: string, path: string, body: unknown,
                             signal?: AbortSignal): Promise<T> {
  const hit = getCached<T>(tag, body);
  if (hit !== null) return hit;
  const value = await req<T>(path, { method: "POST", body: JSON.stringify(body), signal });
  putCached(tag, body, value);
  return value;
}

// The slow analyses follow whatever is on screen: a new request of the same kind
// cancels the previous one, here and in the engine.
async function newestPost<T>(tag: string, path: string, body: unknown): Promise<T> {
  const hit = getCached<T>(tag, body);
  if (hit !== null) {
    cancelLatest(tag);
    return hit;
  }
  return latest(tag, (signal) => cachedPost<T>(tag, path, body, signal));
}

/** Enough futures to rank the moves; more would only make the Overview slower. */
export const movePaths = (s: Scenario) => Math.min(s.sim?.n_paths ?? 2000, 2000);

export const api = {
  health: () => req<{
    ok: boolean; schema_version: number; result_cache_version?: number;
    dataset_version?: number;
    dataset_start_year?: number; dataset_end_year?: number; tax_base_year?: number;
  }>("/health"),
  /** Every year of the market history behind the simulations, after inflation. */
  marketHistory: () => req<MarketHistory>("/market-history"),
  defaults: () => req<Scenario>("/defaults"),
  /** A plan with nothing filled in, starting this year. */
  blank: () => req<Scenario>("/blank"),
  simulate: (scenario: Scenario) =>
    cachedPost<SimulateResult>("simulate", "/simulate", scenarioForEngine(scenario)),
  // Success-probability analyses default to the scenario's own path count so they
  // sample the SAME seeded paths as the main /simulate run — every success number
  // on the Freedom tab then agrees exactly (no 800-vs-2000 sampling-noise gaps).
  sweep: (scenario: Scenario, nPaths = scenario.sim.n_paths) =>
    newestPost<SweepResult>("sweep", "/simulate/sweep",
      { scenario: scenarioForEngine(scenario), n_paths: nPaths }),
  // For a run being saved: independent of what is on screen, so nothing cancels it.
  sweepForRun: (scenario: Scenario) =>
    cachedPost<SweepResult>("sweep", "/simulate/sweep",
      { scenario: scenarioForEngine(scenario), n_paths: scenario.sim.n_paths }),
  freedomForRun: (scenario: Scenario) =>
    cachedPost<FreedomResult>("freedom", "/simulate/freedom",
      { scenario: scenarioForEngine(scenario), n_paths: 800 }),
  horizons: (scenario: Scenario, nPaths = 1000) =>
    newestPost<HorizonsResult>("horizons", "/simulate/horizons",
      { scenario: scenarioForEngine(scenario), n_paths: nPaths }),
  freedom: (scenario: Scenario, nPaths = 800) =>
    newestPost<FreedomResult>("freedom", "/simulate/freedom",
      { scenario: scenarioForEngine(scenario), n_paths: nPaths }),
  maxSpend: (scenario: Scenario, nPaths = 1000) =>
    newestPost<MaxSpendResult>("max-spend", "/simulate/max-spend",
      { scenario: scenarioForEngine(scenario), n_paths: nPaths }),
  surface: (scenario: Scenario, nPaths = scenario.sim.n_paths) =>
    newestPost<SurfaceResult>("surface", "/simulate/surface",
      { scenario: scenarioForEngine(scenario), n_paths: nPaths }),
  sensitivity: (scenario: Scenario, nPaths = scenario.sim.n_paths) =>
    newestPost<SensitivityResult>("sensitivity", "/simulate/sensitivity",
      { scenario: scenarioForEngine(scenario), n_paths: nPaths }),
  /** Sent as is, so that each move comes back as a plan with its sections and ids kept. */
  standing: (scenario: Scenario, nPaths = movePaths(scenario)) =>
    newestPost<Omit<LeversResult, "moves">>("standing", "/simulate/standing", { scenario, n_paths: nPaths }),
  levers: (scenario: Scenario, base: Omit<LeversResult, "moves">, nPaths = movePaths(scenario)) =>
    newestPost<LeversResult>("levers", "/simulate/levers", { scenario, base, n_paths: nPaths }),
  stress: (scenario: Scenario, shockAge: number, duration = 1, nPaths = scenario.sim.n_paths) =>
    newestPost<StressResult>("stress", "/simulate/stress",
      { scenario: scenarioForEngine(scenario), shock_age: shockAge, duration, n_paths: nPaths }),
  stressEarliest: (scenario: Scenario, shockAge: number, duration = 1, nPaths = 800) =>
    newestPost<StressEarliestResult>("stress-earliest", "/simulate/stress-earliest",
      { scenario: scenarioForEngine(scenario), shock_age: shockAge, duration, n_paths: nPaths }),
  ladderSavings: (scenario: Scenario, nPaths = 1000) =>
    newestPost<LadderSavingsResult>("ladder-savings", "/simulate/ladder-savings",
      { scenario: scenarioForEngine(scenario), n_paths: nPaths }),
  bridgeCrash: (scenario: Scenario, drop = 0.3, years = 2, nPaths = scenario.sim.n_paths) =>
    newestPost<BridgeCrashResult>("bridge-crash", "/simulate/bridge-crash",
      { scenario: scenarioForEngine(scenario), drop, years, n_paths: nPaths }),
  taxRegime: (scenario: Scenario, sunsetAge: number,
              bracketRateMult = 1.15, stdDeductionMult = 0.5, nPaths = scenario.sim.n_paths) =>
    newestPost<TaxRegimeResult>("tax-regime", "/simulate/tax-regime", {
      scenario: scenarioForEngine(scenario), sunset_age: sunsetAge, bracket_rate_mult: bracketRateMult,
      std_deduction_mult: stdDeductionMult, n_paths: nPaths,
    }),
  /** Sent as is, so that each option comes back as a plan with its sections and ids kept. */
  choice: (scenario: Scenario, question: Question, nPaths = 1000) =>
    newestPost<ChoiceResult>("choice", "/simulate/choice", { scenario, question, n_paths: nPaths }),
  protection: (scenario: Scenario, nPaths = 500) =>
    newestPost<ProtectionResult>("protection", "/simulate/protection",
      { scenario: scenarioForEngine(scenario), n_paths: nPaths }),
  /** Data files the engine could not open, each described in a sentence. */
  fileProblems: () => req<string[]>("/file-problems"),
  getWorkspace: () => req<Scenario>("/workspace"),
  saveWorkspace: (scenario: Scenario) =>
    req<{ saved: boolean }>("/workspace", { method: "PUT", body: JSON.stringify(scenario) }),
  // Best-effort save that survives a page teardown (tab close, dev hot-reload).
  // `keepalive` lets the PUT outlive the document; fire-and-forget, no await.
  saveWorkspaceSync: (scenario: Scenario) => {
    try {
      void fetch(`${BASE}/workspace`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(scenario),
        keepalive: true,
      });
    } catch {
      /* nothing else we can do during teardown */
    }
  },
  listScenarios: () => req<{ name: string }[]>("/scenarios"),
  loadScenario: (name: string) => req<Scenario>(`/scenarios/${encodeURIComponent(name)}`),
  saveScenario: (name: string, scenario: Scenario) =>
    req<{ saved: string }>(`/scenarios/${encodeURIComponent(name)}`, {
      method: "PUT",
      body: JSON.stringify(scenario),
    }),
  deleteScenario: (name: string) =>
    req<{ deleted: string }>(`/scenarios/${encodeURIComponent(name)}`, { method: "DELETE" }),
  compareRuns: () => req<SavedCompareRun[]>("/compare-runs"),
  createCompareRun: (run: CompareRunCreate) =>
    req<SavedCompareRun>("/compare-runs", { method: "POST", body: JSON.stringify(run) }),
  patchCompareRun: (id: string, patch: CompareRunPatch) =>
    req<SavedCompareRun>(`/compare-runs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteCompareRun: (id: string) =>
    req<{ deleted: string }>(`/compare-runs/${encodeURIComponent(id)}`, { method: "DELETE" }),
  snapshots: () => req<Snapshot[]>("/snapshots"),
  addSnapshot: (snap: Snapshot) =>
    req<{ count: number }>("/snapshots", { method: "POST", body: JSON.stringify(snap) }),
  deleteSnapshot: (date: string) =>
    req<{ count: number }>(`/snapshots/${date}`, { method: "DELETE" }),
};
