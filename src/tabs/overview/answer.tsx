// The question that matters at each stage, its answer, and the figures behind it.

import type React from "react";
import { fmtMoney, fmtPct } from "../../components/ui";
import { fmtChance, fmtShort } from "../../format";
import { partnerDates, partnerWorksLonger } from "../../partner";
import {
  currentSpending, firstYearDraw, invested, netWorth, owed, ownedHome, savedAt, shortBeforeRetiring, startAge, type Stage,
} from "../../stage";
import type { LeversResult, MaxSpendResult, Scenario, SimulateResult } from "../../types";
import { verdictTone } from "../../verdict";

/** Rounded the way a person would say it. */
export const about = (v: number, unit = 100) => fmtMoney(Math.round(v / unit) * unit);

/** "over 99%" at the start of a line. */
const leading = (text: string) => text[0].toUpperCase() + text.slice(1);

export const WORKING = "Working it out…";

export interface Answer {
  question: string;
  headline: React.ReactNode;
  detail: React.ReactNode;
  /** An age that meets the target and is not the one planned. */
  better?: number;
}

/** The one question that matters at this stage, answered. */
export function answerFor(stage: Stage, s: Scenario, result: SimulateResult | null,
                   standing: LeversResult | null, spend: MaxSpendResult | null): Answer {
  const target = fmtPct(s.sim.success_threshold, 0);
  const rate = result?.success_ci.rate;
  const works = rate != null && <>works in <strong className="is-verdict">{fmtChance(rate)}</strong> of simulated futures</>;

  if (stage === "retired") {
    const safe = spend?.retirement_max_total_annual;
    const planned = spend?.base_total_annual ?? currentSpending(s);
    return {
      question: "How much can you safely spend?",
      headline: safe == null ? WORKING
        : <>{spend?.retirement_capped ? "At least" : "About"} <strong>{about(safe)}</strong> a year</>,
      detail: rate == null ? "" : <>You plan to spend {about(planned)}, which {works}. Your target is {target}.</>,
    };
  }
  const short = result && shortBeforeRetiring(s, result);
  if (short) {
    return {
      question: "When could you retire?",
      headline: <strong className="is-verdict">First, spend less than you earn</strong>,
      detail: `At age ${short.age} you spend about ${about(short.gap)} more than you bring home, and your savings run out. `
        + "Once pay covers spending, the plan can start to grow.",
    };
  }
  const plan = rate != null && <>Your plan to retire at {s.retirement_age} {works}. Your target is {target}.</>;
  const earliest = standing?.base_earliest_age ?? null;
  if (stage === "near") {
    const years = s.retirement_age - startAge(s);
    const sooner = earliest != null && earliest < s.retirement_age;
    const tone = rate == null ? null : verdictTone(rate, s.sim.success_threshold);
    return {
      question: `Are you ready to retire in ${years} ${years === 1 ? "year" : "years"}?`,
      headline: tone == null ? WORKING
        : <strong className="is-verdict">{tone === "good" ? "Yes, you are on track" : tone === "close" ? "Nearly" : "Not yet"}</strong>,
      detail: <>{plan}{sooner && ` You could retire as early as ${earliest} and still meet it.`}
        {!sooner && earliest != null && earliest > s.retirement_age && ` Retiring at ${earliest} would meet it.`}</>,
      better: earliest != null && earliest !== s.retirement_age ? earliest : undefined,
    };
  }
  return {
    question: "When could you retire?",
    headline: standing == null ? WORKING
      : earliest == null ? <strong>Not by 70 on this path</strong>
      : <>As early as <strong>{earliest}</strong></>,
    detail: <>{plan}{standing?.locked_savings && " What holds you back is money locked in retirement accounts until 59½."}
      {partnerWorksLonger(s) && ` Your partner keeps working until you are ${partnerDates(s)!.retires}.`}</>,
    better: earliest != null && earliest !== s.retirement_age ? earliest : undefined,
  };
}

interface Figure { label: string; value: string; sub?: string; info?: string }

export function figuresFor(stage: Stage, s: Scenario, result: SimulateResult): Figure[] {
  const now = startAge(s);
  const debts = owed(s);
  const home = ownedHome(s);
  const { total, equity } = netWorth(s);
  const worth: Figure = {
    label: "Net worth", value: fmtMoney(total),
    sub: debts > 0 || home
      ? [`${fmtShort(invested(s))} saved`, home && `${fmtShort(equity!)} in your home`, debts > 0 && `${fmtShort(debts)} owed`]
          .filter(Boolean).join(", ")
      : "All in your accounts",
  };
  // a couple's benefit is complete once both have claimed
  const claim = Math.max(s.social_security.claiming_age, partnerDates(s)?.claims ?? 0, now);
  const benefit = result.ss_income_median_real[claim - now] ?? 0;
  const benefitFigure: Figure = {
    label: "Social Security", value: benefit > 0 ? `${about(benefit)}/yr` : "None",
    sub: benefit > 0 ? (claim > now ? `${s.partner?.enabled ? "For both of you, from your" : "From"} age ${claim}` : "Already claimed") : "Add it under Cash flow",
  };

  if (stage === "starting" || stage === "building") {
    const saved = Object.values(result.investing_real).reduce((sum, v) => sum + (v[0] ?? 0), 0);
    const pay = (result.wages_median_real[0] ?? 0) - (result.taxes_median_real[0] ?? 0);
    const atRetirement = savedAt(result, s.retirement_age - now);
    return [
      worth,
      { label: "Saved this year", value: fmtMoney(Math.round(saved / 100) * 100),
        sub: pay > 0 ? `${fmtPct(saved / pay, 0)} of take-home pay` : undefined, info: "With any employer match." },
      { label: `Saved by age ${s.retirement_age}`, value: about(atRetirement, 10_000),
        sub: "In a typical future", info: "What your accounts hold when you retire, in today's dollars. Your home is left out." },
    ];
  }
  const draw = firstYearDraw(s, result);
  const outlasts = result.longevity?.money_outlasts_you;
  return [
    worth,
    { label: stage === "retired" ? "You draw this year" : "First-year draw",
      value: fmtPct(draw.rate),
      sub: draw.saved > 0 ? `${about(draw.amount)} of ${about(draw.saved, 10_000)}` : undefined },
    benefitFigure,
    ...(outlasts != null ? [{ label: "Money outlasts you", value: leading(fmtChance(outlasts)),
      sub: "However long you live", info: "The chance that your money lasts longer than you do, weighing how long people live." }] : []),
  ];
}

