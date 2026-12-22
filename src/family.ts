// Children and the college fund: the defaults, and what a child costs at each of your ages.

import { activeIn } from "./timeline";
import type { Child, CollegeSavings, Relocation, Scenario } from "./types";

export const ADULT_AGE = 18;
export const CHILDCARE_END_AGE = 5;

export const NO_COLLEGE_SAVINGS: CollegeSavings = { balance: 0, contributed: null, annual_contribution: 0 };

/** A child to start editing from: due next year, with typical middle-income costs. */
export function newChild(s: Scenario): Child {
  const taken = new Set((s.children ?? []).map((c) => c.name));
  let name = "Child";
  for (let n = 2; taken.has(name); n++) name = `Child ${n}`;
  return { name, birth_year: s.sim.start_year + 1, annual_cost: 12_000, childcare_annual: 12_000, college_annual: 25_000, college_years: 4 };
}

export interface ChildAges {
  /** Your ages, first and last year, while they live at home and while they study. */
  home: [number, number];
  /** Null without college costs. */
  college: [number, number] | null;
}

export function childAges(s: Scenario, c: Child): ChildAges {
  const birth = c.birth_year - s.profile.birth_year;
  const grown = birth + ADULT_AGE;
  return { home: [birth, grown - 1],
    college: c.college_annual > 0 && c.college_years > 0 ? [grown, grown + c.college_years - 1] : null };
}

/** What the children cost in the year you are `age`. */
export function childCostsAt(s: Scenario, age: number): number {
  const year = s.profile.birth_year + age;
  return (s.children ?? []).reduce((sum, c) => {
    const theirs = year - c.birth_year;
    if (theirs < 0) return sum;
    if (theirs < ADULT_AGE) return sum + c.annual_cost + (theirs < CHILDCARE_END_AGE ? c.childcare_annual : 0);
    return sum + (theirs < ADULT_AGE + c.college_years ? c.college_annual : 0);
  }, 0);
}

/** Your age in the last year the college fund is paid into, or null when no college is ahead. */
export function collegeSavingUntil(s: Scenario): number | null {
  const now = s.sim.start_year - s.profile.birth_year;
  const starts = (s.children ?? []).flatMap((c) => {
    const { college } = childAges(s, c);
    return college && college[1] >= now ? [college[0]] : [];
  });
  return starts.length ? Math.min(Math.max(...starts), s.retirement_age) - 1 : null;
}

/** Everyday prices where you live at `age`, against where you live today. */
export function priceLevelAt(relocations: Relocation[] | undefined, age: number): number {
  const latest = (relocations ?? []).filter((m) => activeIn({ start_age: m.start_age }, age))
    .sort((a, b) => a.start_age - b.start_age).pop();
  return 1 + (latest?.spending_change ?? 0);
}
