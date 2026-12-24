// The slow analyses behind the Overview, Freedom, Cash Flow, Taxes and Accounts charts.
//
// They all follow the same rules: one request of each kind at a time, a repeat of the
// request already running is ignored, and an answer is dropped if the plan has moved on
// since. To add one, add its entry to ANALYSES, its fields to AnalysisState, and an action
// in store.ts.

import { api, movePaths } from "./api";
import { scenarioForEngine } from "./expenseSections";
import type {
  BridgeCrashResult, ChoiceResult, FreedomResult, HorizonsResult, LadderSavingsResult, LeversResult,
  MaxSpendResult, ProtectionResult, Question, Scenario, SensitivityResult, StressResult, SurfaceResult, SweepResult,
  TaxRegimeResult,
} from "./types";

interface Results {
  sweep: SweepResult;
  freedom: FreedomResult;
  horizons: HorizonsResult;
  maxspend: MaxSpendResult;
  surface: SurfaceResult;
  sensitivity: SensitivityResult;
  levers: LeversResult;
  stress: StressResult;
  taxregime: TaxRegimeResult;
  laddersavings: LadderSavingsResult;
  bridgecrash: BridgeCrashResult;
  choice: ChoiceResult;
  protection: ProtectionResult;
}

/** What an analysis needs besides the plan; null for most. */
interface Params {
  sweep: null;
  freedom: null;
  horizons: null;
  maxspend: null;
  surface: null;
  sensitivity: null;
  levers: null;
  stress: { shockAge: number; duration: number };
  taxregime: TaxRise;
  laddersavings: null;
  bridgecrash: { drop: number; years: number };
  choice: { question: Question };
  protection: null;
}

export type AnalysisName = keyof Results;

/** Four fields for each analysis, such as `stress`, `stressComputedKey` (what the result
 *  was computed from), `stressComputedParams` and `stressLoading`. */
export type AnalysisState =
  & { [N in AnalysisName]: Results[N] | null }
  & { [N in AnalysisName as `${N}ComputedKey`]: string | null }
  & { [N in AnalysisName as `${N}ComputedParams`]: Params[N] | null }
  & { [N in AnalysisName as `${N}Loading`]: boolean };

const analysisKey = (body: unknown) => JSON.stringify(body);

const analysisScenario = (s: Scenario): Scenario => ({
  ...scenarioForEngine(s),
  name: "",
});

/** For answers that hold whole plans to switch to. Such a plan is only current while its
 *  phases, sections and row order are too, or using it would undo edits to them. Folding
 *  a section is not worth a new answer. */
const wholePlan = (s: Scenario) => ({
  ...s,
  name: "",
  expense_sections: s.expense_sections?.map(({ collapsed: _collapsed, ...section }) => section),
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
  scenario: wholePlan(s),
  n_paths: movePaths(s),
});

export const stressKey = (s: Scenario, shockAge: number, duration: number) => analysisKey({
  scenario: analysisScenario(s),
  shock_age: shockAge,
  duration,
  n_paths: s.sim?.n_paths ?? null,
});

/** Higher taxes to test: from which age, by how much (0.15 is 15% higher rates), and whether
 *  the standard deduction is halved too. */
export interface TaxRise { sunsetAge: number; rateRise?: number; halveDeduction?: boolean }

const taxMultipliers = ({ rateRise = 0.15, halveDeduction = true }: TaxRise) =>
  [1 + rateRise, halveDeduction ? 0.5 : 1] as const;

export const taxRegimeKey = (s: Scenario, rise: TaxRise) => analysisKey({
  scenario: analysisScenario(s),
  sunset_age: rise.sunsetAge,
  multipliers: taxMultipliers(rise),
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

export const choiceKey = (s: Scenario, question: Question) => analysisKey({ scenario: wholePlan(s), question });

export const protectionKey = (s: Scenario) => analysisKey({ scenario: analysisScenario(s), protection: true });

interface Analysis<N extends AnalysisName> {
  /** Identifies everything the result depends on. */
  key: (s: Scenario, params: Params[N]) => string;
  /** `show` displays part of a result early; it returns false once nobody needs the rest. */
  run: (s: Scenario, params: Params[N], show: (part: Results[N]) => boolean)
    => Promise<Results[N] | null>;
}

const ANALYSES: { [N in AnalysisName]: Analysis<N> } = {
  sweep: { key: sweepKey, run: (s) => api.sweep(s) },
  freedom: { key: freedomKey, run: (s) => api.freedom(s) },
  horizons: { key: horizonsKey, run: (s) => api.horizons(s) },
  maxspend: { key: maxSpendKey, run: (s) => api.maxSpend(s) },
  surface: { key: surfaceKey, run: (s) => api.surface(s) },
  sensitivity: { key: sensitivityKey, run: (s) => api.sensitivity(s) },
  levers: {
    key: leversKey,
    run: async (s, _params, show) => {
      // Where the plan stands is the headline, so show it before trying the moves.
      const base = await api.standing(s);
      return show({ ...base, moves: null }) ? api.levers(s, base) : null;
    },
  },
  stress: {
    key: (s, p) => stressKey(s, p.shockAge, p.duration),
    run: (s, p) => api.stress(s, p.shockAge, p.duration),
  },
  taxregime: {
    key: taxRegimeKey,
    run: (s, p) => api.taxRegime(s, p.sunsetAge, ...taxMultipliers(p)),
  },
  laddersavings: { key: ladderSavingsKey, run: (s) => api.ladderSavings(s) },
  bridgecrash: {
    key: (s, p) => bridgeCrashKey(s, p.drop, p.years),
    run: (s, p) => api.bridgeCrash(s, p.drop, p.years),
  },
  choice: { key: (s, p) => choiceKey(s, p.question), run: (s, p) => api.choice(s, p.question) },
  protection: { key: protectionKey, run: (s) => api.protection(s) },
};

const NAMES = Object.keys(ANALYSES) as AnalysisName[];

const noResult = (name: AnalysisName) => ({
  [name]: null, [`${name}ComputedKey`]: null, [`${name}ComputedParams`]: null,
}) as Partial<AnalysisState>;

/** Every analysis empty and idle: a fresh start, or another plan was opened. */
export const clearAnalysisState = (): AnalysisState => Object.assign({},
  ...NAMES.map((name) => ({ ...noResult(name), [`${name}Loading`]: false })));

/** Empties the analyses whose result no longer matches the plan. */
export function clearStaleAnalyses(state: AnalysisState, scenario: Scenario): Partial<AnalysisState> {
  const stale = <N extends AnalysisName>(name: N) => {
    const computed = state[`${name}ComputedKey`] as string | null;
    const params = state[`${name}ComputedParams`] as Params[N];
    return computed != null && computed !== ANALYSES[name].key(scenario, params);
  };
  return Object.assign({}, ...NAMES.filter(stale).map(noResult));
}

const running = new Map<AnalysisName, { key: string }>();

/** Drop the answers to every request still running. */
export const cancelAnalysisRequests = (): void => running.clear();

type State = AnalysisState & { scenario: Scenario | null; simError: string | null };

/** The one action behind every `run…` in the store. */
export function createAnalysisRunner(
  get: () => State, set: (patch: Partial<State>) => void,
  onError: (name: AnalysisName, error: unknown, retry: () => void) => void,
) {
  const start = async <N extends AnalysisName>(name: N, params: Params[N]): Promise<void> => {
    const { scenario } = get();
    if (!scenario) return;
    const { key: keyOf, run } = ANALYSES[name];
    const key = keyOf(scenario, params);
    if (running.get(name)?.key === key) return;
    const request = { key };
    running.set(name, request);
    const wanted = () => {
      const now = get().scenario;
      return running.get(name) === request && now != null && keyOf(now, params) === key;
    };
    const show = (result: Results[N]): boolean => {
      if (!wanted()) return false;
      set({
        [name]: result, [`${name}ComputedKey`]: key, [`${name}ComputedParams`]: params, simError: null,
      } as Partial<State>);
      return true;
    };
    set({
      ...(get()[`${name}ComputedKey`] === key ? {} : noResult(name)),
      [`${name}Loading`]: true,
    } as Partial<State>);
    try {
      const result = await run(scenario, params, show);
      if (result) show(result);
    } catch (error) {
      if (wanted()) onError(name, error, () => void start(name, params));
    } finally {
      if (running.get(name) === request) {
        running.delete(name);
        set({ [`${name}Loading`]: false } as Partial<State>);
      }
    }
  };
  return start;
}
