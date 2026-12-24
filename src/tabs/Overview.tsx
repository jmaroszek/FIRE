import React, { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { FanChart } from "../components/charts";
import { Figures, Section, Working, fmtMoney, fmtPct } from "../components/ui";
import { fmtChance } from "../format";
import { milestones, type Milestone } from "../milestones";
import { partnerDates, partnerWorksLonger } from "../partner";
import {
  currentSpending, firstYearDraw, foundations, invested, netWorth, owed, ownedHome, savedAt, shortBeforeRetiring, stageOf, startAge,
  worthFan, type Stage,
} from "../stage";
import { leversKey, maxSpendKey, useStore } from "../store";
import type { LeverMove, LeversResult, MaxSpendResult, Scenario, SimulateResult } from "../types";
import { verdictTone } from "../verdict";
import "../styles/overview.css";

const STAGE_LABELS: Record<Stage, string> = {
  starting: "Starting Out", building: "Building Wealth", near: "Close To Retiring", retired: "Retired",
};
const MOVES_SHOWN = 6;

/** Rounded the way a person would say it. */
const about = (v: number, unit = 100) => fmtMoney(Math.round(v / unit) * unit);

const WORKING = "Working it out…";

interface Answer { question: string; headline: React.ReactNode; detail: string }

/** The one question that matters at this stage, answered. */
function answerFor(stage: Stage, s: Scenario, result: SimulateResult | null,
                   standing: LeversResult | null, spend: MaxSpendResult | null): Answer {
  const target = fmtPct(s.sim.success_threshold, 0);
  const rate = result?.success_ci.rate;
  const works = rate == null ? "" : `works in ${fmtChance(rate)} of simulated futures`;

  if (stage === "retired") {
    const safe = spend?.retirement_max_total_annual;
    const planned = spend?.base_total_annual ?? currentSpending(s);
    return {
      question: "How much can you safely spend?",
      headline: safe == null ? WORKING
        : <>{spend?.retirement_capped ? "At least" : "About"} <strong>{about(safe)}</strong> a year</>,
      detail: rate == null ? "" : `You plan to spend ${about(planned)}. That ${works}, and your target is ${target}.`,
    };
  }
  const short = result && shortBeforeRetiring(s, result);
  if (short) {
    return {
      question: "When could you retire?",
      headline: <strong>First, spend less than you earn</strong>,
      detail: `At age ${short.age} you spend about ${about(short.gap)} more than you bring home, and your savings run out. `
        + "Once pay covers spending, the plan can start to grow.",
    };
  }
  const plan = rate == null ? "" : `Your plan to retire at ${s.retirement_age} ${works}. Your target is ${target}.`;
  if (stage === "near") {
    const years = s.retirement_age - startAge(s);
    const sooner = standing?.base_earliest_age;
    const tone = rate == null ? null : verdictTone(rate, s.sim.success_threshold);
    return {
      question: `Are you ready to retire in ${years} ${years === 1 ? "year" : "years"}?`,
      headline: tone == null ? WORKING
        : <strong>{tone === "good" ? "Yes, you are on track" : tone === "close" ? "Nearly" : "Not yet"}</strong>,
      detail: plan + (sooner != null && sooner < s.retirement_age ? ` You could retire as early as ${sooner} and still meet it.` : ""),
    };
  }
  const earliest = standing?.base_earliest_age ?? null;
  const locked = standing?.locked_savings
    ? " Your savings could carry you sooner, but too much of them is locked in retirement accounts until 59½." : "";
  return {
    question: "When could you retire?",
    headline: standing == null ? WORKING
      : earliest == null ? <strong>Not by 70 on this path</strong>
      : <>As early as <strong>{earliest}</strong></>,
    detail: plan + locked + (partnerWorksLonger(s)
      ? ` Your partner keeps working until you are ${partnerDates(s)!.retires}.` : ""),
  };
}

interface Figure { label: string; value: string; sub?: string }

function figuresFor(stage: Stage, s: Scenario, result: SimulateResult): Figure[] {
  const now = startAge(s);
  const debts = owed(s);
  const home = ownedHome(s);
  const { total, equity } = netWorth(s);
  const worth: Figure = {
    label: "Net Worth", value: fmtMoney(total),
    sub: debts > 0 || home
      ? [`${fmtMoney(invested(s))} saved`, home && `${fmtMoney(equity!)} in your home`, debts > 0 && `${fmtMoney(debts)} owed`]
          .filter(Boolean).join(", ")
      : "Everything in your accounts",
  };
  // a couple's benefit is complete once both have claimed
  const claim = Math.max(s.social_security.claiming_age, partnerDates(s)?.claims ?? 0, now);
  const benefit = result.ss_income_median_real[claim - now] ?? 0;
  const benefitFigure: Figure = {
    label: "Social Security", value: benefit > 0 ? `${about(benefit)}/yr` : "None",
    sub: benefit > 0 ? (claim > now ? `${s.partner?.enabled ? "For both of you, from your" : "From"} age ${claim}` : "Already claimed") : "Add it under Cash Flow",
  };

  if (stage === "starting" || stage === "building") {
    const saved = Object.values(result.investing_real).reduce((sum, v) => sum + (v[0] ?? 0), 0);
    const pay = (result.wages_median_real[0] ?? 0) - (result.taxes_median_real[0] ?? 0);
    const atRetirement = savedAt(result, s.retirement_age - now);
    return [
      worth,
      { label: "Saved This Year", value: fmtMoney(Math.round(saved / 100) * 100),
        sub: pay > 0 ? `${fmtPct(saved / pay, 0)} of take-home pay, with any employer match` : undefined },
      { label: `Saved By Age ${s.retirement_age}`, value: about(atRetirement, 10_000),
        sub: "In a typical future, today's dollars" },
    ];
  }
  const draw = firstYearDraw(s, result);
  const outlasts = result.longevity?.money_outlasts_you;
  return [
    worth,
    { label: stage === "retired" ? "You Draw This Year" : "First-Year Draw",
      value: fmtPct(draw.rate),
      sub: draw.saved > 0 ? `${about(draw.amount)} of ${about(draw.saved, 10_000)}` : undefined },
    benefitFigure,
    ...(outlasts != null ? [{ label: "Money Outlasts You", value: fmtChance(outlasts),
      sub: "Weighing how long people live" }] : []),
  ];
}

/** A family's plan can have 16 of these. The next few are what a reader acts on. */
const MILESTONES_SHOWN = 8;

function Milestones({ items, birthYear }: { items: Milestone[]; birthYear: number }) {
  const [all, setAll] = useState(false);
  // hiding one or two is not worth a button
  const long = items.length > MILESTONES_SHOWN + 2;
  const shown = long && !all ? items.filter((m, i) => i < MILESTONES_SHOWN || m.major) : items;
  return (
    <>
    <ol className="milestones">
      {shown.map((m, i) => (
        <li key={`${i}-${m.age}-${m.label}`} className={m.major ? "is-major" : ""}>
          <span className="milestone-age">{m.age}</span>
          <span>
            <span className="milestone-label">{m.label}</span>
            <span className="milestone-detail">{birthYear + m.age}{m.detail ? ` · ${m.detail}` : ""}</span>
          </span>
        </li>
      ))}
    </ol>
    {long && (
      <button type="button" className="link-action" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? "Show Fewer" : `Show All ${items.length}`}
      </button>
    )}
    </>
  );
}

/** "2 years sooner" when a move changes the date, else the change in success rate. */
function effectOf(move: LeverMove, base: LeversResult): { text: string; good: boolean } | null {
  if (move.earliest_age != null && base.base_earliest_age != null && move.earliest_age !== base.base_earliest_age) {
    const years = base.base_earliest_age - move.earliest_age;
    const n = Math.abs(years);
    return { text: `${n} ${n === 1 ? "year" : "years"} ${years > 0 ? "sooner" : "later"}`, good: years > 0 };
  }
  if (move.earliest_age != null && base.base_earliest_age == null) {
    return { text: `Retire at ${move.earliest_age}`, good: true };
  }
  const points = move.delta * 100;
  if (Math.abs(points) < 0.5) return null;
  return { text: `${points > 0 ? "+" : "−"}${Math.abs(points).toFixed(0)} ${Math.abs(points) < 1.5 ? "point" : "points"}`, good: points > 0 };
}

/** What to say when no single move helps. It depends on whether the plan already works. */
function noMoves(s: Scenario, levers: LeversResult, spend: MaxSpendResult | null): string {
  if (levers.base_success >= s.sim.success_threshold) {
    return "Your plan meets its target, and none of the usual moves changes it much.";
  }
  const safe = spend?.retirement_max_total_annual;
  if (s.retirement_age <= startAge(s) && safe != null) {
    return `No single small move is enough. You plan to spend ${about(spend?.base_total_annual ?? currentSpending(s))} a year, and about ${about(safe)} is safe.`;
  }
  return "No single small move is enough. This plan needs a larger change to what you spend or earn, or several moves together.";
}

function Moves({ s, levers, spend, onTry }: {
  s: Scenario; levers: LeversResult; spend: MaxSpendResult | null; onTry: (m: LeverMove) => void;
}) {
  // Someone retired whose plan works does not need to be told to spend less.
  const comfortable = s.retirement_age <= startAge(s) && levers.base_success >= s.sim.success_threshold;
  const planned = spend?.base_total_annual ?? currentSpending(s);
  const spare = (spend?.retirement_max_total_annual ?? 0) - planned;
  if (comfortable && spare > planned * 0.05) {
    return (
      <p className="hint">
        Your plan has room to spare. You could spend about {about(spare)} more a year,
        or leave more behind, and still meet your target.
      </p>
    );
  }
  const moves = (levers.moves ?? []).filter((move) => !(comfortable && move.id === "spend_less")).map((move) => ({ move, effect: effectOf(move, levers) }))
    .filter(({ effect }) => effect?.good).slice(0, MOVES_SHOWN);
  if (!moves.length) {
    return <p className="hint">{noMoves(s, levers, spend)}</p>;
  }
  return (
    <>
    <ul className="moves">
      {moves.map(({ move, effect }) => (
        <li key={move.id}>
          <span className="move-label">{move.label}</span>
          <span className="move-effect">{effect!.text}</span>
          <button onClick={() => onTry(move)} aria-label={`Try it: ${move.label}`}>Try It</button>
        </li>
      ))}
    </ul>
    <p className="hint">Try It changes your plan. Undo puts it back.</p>
    </>
  );
}

export default function Overview() {
  const st = useStore(useShallow((s) => ({
    scenario: s.scenario, result: s.result, axisMode: s.axisMode, snapshots: s.snapshots,
    maxspend: s.maxspend, maxspendComputedKey: s.maxspendComputedKey, runMaxSpend: s.runMaxSpend,
    levers: s.levers, leversComputedKey: s.leversComputedKey, runLevers: s.runLevers,
    setScenario: s.setScenario, setTab: s.setTab,
  })));
  const { scenario, result, runMaxSpend, runLevers } = st;
  const stage = scenario ? stageOf(scenario) : null;
  const spendFresh = scenario != null && st.maxspendComputedKey === maxSpendKey(scenario);
  const leversFresh = scenario != null && st.leversComputedKey === leversKey(scenario);

  useEffect(() => { if (stage === "retired" && !spendFresh) void runMaxSpend(); },
    [scenario, stage, spendFresh, runMaxSpend]);
  useEffect(() => { if (scenario && !leversFresh) void runLevers(); },
    [scenario, leversFresh, runLevers]);
  const last = useRef<{ plan: string; stage: Stage; headline: React.ReactNode } | null>(null);
  const upcoming = useMemo(() => (scenario && result ? milestones(scenario, result) : []), [scenario, result]);

  if (!scenario || !stage) return null;
  const s = scenario;
  const levers = leversFresh ? st.levers : null;
  const spend = spendFresh ? st.maxspend : null;
  const answer = answerFor(stage, s, result, levers, spend);
  // While a change is worked out, keep the last answer on screen, dimmed.
  const settled = answer.headline !== WORKING;
  if (settled) last.current = { plan: s.name, stage, headline: answer.headline };
  const previous = !settled && last.current?.plan === s.name && last.current.stage === stage ? last.current.headline : null;
  const tone = result ? `tone-${verdictTone(result.success_ci.rate, s.sim.success_threshold)}` : "";
  const basics = foundations(s, result);
  const showBasics = basics.length > 0 && (stage === "starting" || (stage === "building" && basics.some((b) => !b.ok)));
  const worth = result && { ...result, fan: { ...result.fan, real: worthFan(result) } };
  const axisAge = (age: number) => (st.axisMode === "age" ? age : s.profile.birth_year + age);

  return (
    <div className="stack overview">
      <header className={`answer ${tone}`}>
        <span className="answer-stage">{STAGE_LABELS[stage]}</span>
        <h1>{answer.question}</h1>
        <p className={`answer-headline${previous ? " is-updating" : ""}`} role="status" aria-busy={!settled}>
          {previous ?? answer.headline}
        </p>
        <p className="answer-detail">{answer.detail}</p>
      </header>

      {result && (
        <Figures items={figuresFor(stage, s, result)} />
      )}

      <div className="overview-body">
      <div className="stack">
        <Section title="Your Money Over Time"
          info={`The line is the middle of all simulated futures. Half of them land in the darker band and nine in ten in the lighter one.${
            s.housing?.enabled ? " Includes your home, less its mortgage." : ""}`}>
          {worth ? (
            <FanChart result={worth} axisMode={st.axisMode} display="real" height={340} compact
              retirementMarker={stage === "retired" ? null : axisAge(s.retirement_age)}
              snapshots={st.snapshots} startYear={s.sim.start_year} birthYear={s.profile.birth_year} />
          ) : <Working />}
        </Section>
        {showBasics && (
          <Section title="Get The Basics Right First">
            <ul className="basics">
              {basics.map((b) => (
                <li key={b.id} className={b.ok ? "is-ok" : "is-todo"}>
                  <span className="basic-mark" aria-label={b.ok ? "Done" : "To do"}>{b.ok ? "✓" : "!"}</span>
                  <span><strong>{b.title}</strong><span className="milestone-detail">{b.detail}</span></span>
                </li>
              ))}
            </ul>
          </Section>
        )}
        <Section title="What Would Help Most"
          info="Each move is tried on its own against the same simulated futures. Years are how much sooner you could retire and still meet your target. Points are the change in your success rate.">
          {levers?.moves
            ? <Moves s={s} levers={levers} spend={spend} onTry={(m) => st.setScenario({ ...m.scenario, name: s.name })} />
            : <Working>Trying a few changes to your plan…</Working>}
        </Section>
      </div>
        <Section title="Milestones" className="overview-milestones">
          <Milestones items={upcoming} birthYear={s.profile.birth_year} />
        </Section>
      </div>
    </div>
  );
}
