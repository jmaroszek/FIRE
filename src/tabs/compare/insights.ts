// What each comparison shows, said in a sentence or two. Pure, so the wording is testable.

import { fmtAbout, fmtChance, fmtPct, fmtShort } from "../../format";
import { percentile } from "../../math";
import { isRetired, worthFan } from "../../stage";
import type { CompareSlot } from "../../store";
import { earliestAge } from "./derive";

/** Millions in short form, so that a sentence with several stays easy to read. */
const about = (v: number): string => (Math.abs(v) >= 1e6 ? fmtShort(Number(v.toPrecision(3))) : fmtAbout(v));

interface Item { name: string; value: number }

/** "a", "a and b", "a, b and c" */
const join = (parts: string[]): string =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

/** Named past this many plans, a sentence is a list to decode, so only the ends are given. */
const NAMED = 4;

/** "93% of futures with Fat FIRE, 92% with Barista FIRE and 88% with Demo", highest first. */
function ranked(items: Item[], show: (v: number) => string, unit = ""): string {
  const sorted = [...items].sort((a, b) => b.value - a.value);
  if (new Set(sorted.map((i) => show(i.value))).size === 1 && sorted.length > 1) {
    return `${show(sorted[0].value)}${unit} with ${sorted.length === 2 ? "both" : "all of them"}`;
  }
  const say = ({ name, value }: Item, i: number) => `${show(value)}${i === 0 ? unit : ""} with ${name}`;
  return sorted.length > NAMED
    ? `${say(sorted[0], 0)}, down to ${say(sorted[sorted.length - 1], 1)}`
    : join(sorted.map(say));
}

const ending = (values: number[]): number => values[values.length - 1] ?? 0;

const pick = (slots: CompareSlot[], value: (s: CompareSlot) => number): Item[] =>
  slots.map((s) => ({ name: s.name, value: value(s) }));

/** Who stops first and who is safest: the two things most comparisons come down to. */
export function headline(slots: CompareSlot[]): string | null {
  if (slots.length < 2) return null;
  const working = slots.filter((s) => !isRetired(s.scenario))
    .sort((a, b) => a.scenario.retirement_age - b.scenario.retirement_age);
  const [first, second] = working;
  const earlier = second && first.scenario.retirement_age < second.scenario.retirement_age ? first : null;
  const safe = [...slots].sort((a, b) => b.result.success_rate - a.result.success_rate);
  const rate = (s: CompareSlot) => fmtChance(s.result.success_rate);
  const spread = safe[0].result.success_rate - safe[safe.length - 1].result.success_rate;
  const start = earlier && `${earlier.name} retires first, at ${earlier.scenario.retirement_age}`;
  if (spread < 0.01) {
    const same = `${slots.length === 2 ? "both are" : "they are all"} about as safe`;
    return start ? `${start}, and ${same}.` : `${same[0].toUpperCase()}${same.slice(1)}.`;
  }
  // of two, one is safer; of more, one is safest
  const most = slots.length === 2 ? "safer" : "safest";
  const lead = safe[0].result.success_rate - safe[1].result.success_rate >= 0.005;
  if (!lead) return start ? `${start}. ${safe[0].name} and ${safe[1].name} are the safest, at ${rate(safe[0])}.`
    : `${safe[0].name} and ${safe[1].name} are the safest, at ${rate(safe[0])}.`;
  if (earlier === safe[0]) return `${start}, and is also the ${most}, at ${rate(safe[0])}.`;
  return `${start ? `${start}. ` : ""}${safe[0].name} is the ${most}, at ${rate(safe[0])}.`;
}

export function whenLine(slots: CompareSlot[]): string {
  const known = slots.map((s) => ({ name: s.name, age: earliestAge(s) }));
  const ages = known.filter((k): k is { name: string; age: number } => typeof k.age === "number")
    .sort((a, b) => a.age - b.age);
  const late = known.filter((k) => k.age === "late").map((k) => k.name);
  const same = ages.length > 1 && ages[0].age === ages[ages.length - 1].age;
  const reach = !ages.length ? ""
    : same ? `${join(ages.map((a) => a.name))} all meet the target from ${ages[0].age}.`.replace(ages.length === 2 ? " all " : "\0", " both ")
    : ages.length > NAMED ? `${ages[0].name} meets the target first, from ${ages[0].age}, and ${ages[ages.length - 1].name} last, from ${ages[ages.length - 1].age}.`
    : `${ages[0].name} meets the target from ${ages[0].age}${ages.length > 1 ? `, ${join(ages.slice(1).map((a) => `${a.name} from ${a.age}`))}` : ""}.`;
  return [reach, late.length ? `${join(late)} ${late.length > 1 ? "do" : "does"} not by 70.` : ""].filter(Boolean).join(" ");
}

export const lastingLine = (slots: CompareSlot[]): string =>
  `The money lasts to the end in ${ranked(pick(slots, (s) => ending(s.result.survival_curve)), fmtChance, " of futures")}.`;

export const worthLine = (slots: CompareSlot[]): string => {
  const items = pick(slots, (s) => ending(worthFan(s.result).p50));
  const values = items.map((i) => i.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return slots.length > 1 && low > 0 && high / low < 1.1
    ? `Typical futures end close together, with about ${about(low)} to ${about(high)}.`
    : `A typical future ends with about ${ranked(items, about)}.`;
};

export const poorLine = (slots: CompareSlot[]): string =>
  `One future in ten ends below ${ranked(pick(slots, (s) => percentile(s.result.ending_balance.real, 10)), about)}.`;

export function bridgeLine(slots: CompareSlot[]): string {
  const early = slots.filter((s) => s.result.bridge?.has_bridge);
  return `Money you can reach without a penalty lasts to 59½ in ${
    ranked(pick(early, (s) => 1 - (s.result.bridge.bridge_break_rate ?? 0)), (v) => fmtPct(v, 0), " of futures")}.`;
}

export const enjoyedLine = (slots: CompareSlot[], total: (s: CompareSlot) => number): string =>
  `Over a lifetime, spending you can enjoy adds up to about ${ranked(pick(slots, total), about)}.`;
