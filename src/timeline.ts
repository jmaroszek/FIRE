// The life timeline: phases, and items that run over a range of ages. Pure, so the rules
// for dragging, splitting and tying a range to retirement are testable.

import { makeUiId } from "./expenseSections";
import type { ExpenseStream, LifePhase, Relocation, Scenario } from "./types";

/** Anything that runs from one age to another, both included. */
export interface Ranged {
  start_age?: number | null;
  end_age?: number | null;
  starts_at_retirement?: boolean;
  ends_at_retirement?: boolean;
}

/** The ages a timeline shows, and the retirement age that ranges can be tied to. */
export interface Life {
  now: number;
  horizon: number;
  retire: number;
}

export const lifeOf = (s: Scenario): Life => ({
  now: s.sim.start_year - s.profile.birth_year,
  horizon: s.profile.horizon_age,
  retire: s.retirement_age,
});

export const startOf = (r: Ranged, life: Life): number => r.start_age ?? life.now;
export const endOf = (r: Ranged, life: Life): number => r.end_age ?? life.horizon;
export const activeIn = (r: Ranged, age: number): boolean =>
  (r.start_age ?? -Infinity) <= age && age <= (r.end_age ?? Infinity);

// ---- ranges

const canTie = (life: Life) => life.retire > life.now && life.retire <= life.horizon;

/** Start at `age`. Today means no start age, and the retirement age ties it there. */
export function startAt<T extends Ranged>(r: T, age: number, life: Life): T {
  const start = clamp(age, life.now, endOf(r, life));
  return { ...r, start_age: start <= life.now ? null : start,
    starts_at_retirement: canTie(life) && start === life.retire };
}

/** Make `age` the last year. The end of the plan means no end age, and the year before
 *  retirement ties it there. */
export function endAt<T extends Ranged>(r: T, age: number, life: Life): T {
  const end = clamp(age, startOf(r, life), life.horizon);
  return { ...r, end_age: end >= life.horizon ? null : end,
    ends_at_retirement: canTie(life) && end === life.retire - 1 };
}

/** Move the whole range so that it starts at `age`, keeping its length. */
export function moveTo<T extends Ranged>(r: T, age: number, life: Life): T {
  const length = endOf(r, life) - startOf(r, life);
  const start = clamp(age, life.now, life.horizon - length);
  return endAt(startAt({ ...r, end_age: null }, start, life), start + length, life);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

function follow<T extends Ranged>(r: T, retire: number): T {
  const start = r.starts_at_retirement ? retire : r.start_age;
  const end = r.ends_at_retirement ? retire - 1 : r.end_age;
  return start === r.start_age && end === r.end_age ? r : { ...r, start_age: start, end_age: end };
}

const followAll = <T extends Ranged>(items: T[] | undefined, retire: number): T[] | undefined =>
  items?.some((r) => follow(r, retire) !== r) ? items.map((r) => follow(r, retire)) : items;

const inOrder = <T extends { start_age: number }>(items: T[] | undefined): T[] | undefined =>
  items?.some((r, i) => i > 0 && items[i - 1].start_age > r.start_age)
    ? [...items].sort((a, b) => a.start_age - b.start_age) : items;

/** Bring every range tied to retirement to the current retirement age. */
export function followRetirement(s: Scenario): Scenario {
  const age = s.retirement_age;
  const next = {
    expense_streams: followAll(s.expense_streams, age),
    medical_streams: followAll(s.medical_streams, age),
    income_streams: followAll(s.income_streams, age),
    allocation_schedule: inOrder(followAll(s.allocation_schedule, age)),
    pool_allocation_schedule: inOrder(followAll(s.pool_allocation_schedule, age)),
    relocations: followAll(s.relocations, age),
  };
  const same = (Object.keys(next) as (keyof typeof next)[]).every((k) => next[k] === s[k]);
  return same ? s : { ...s, ...next } as Scenario;
}

// ---- lanes: one cost whose amount changes with age is several streams with one name

export interface Lane<T> {
  name: string;
  /** Position in the list the lane came from, with the item, by starting age. */
  parts: { index: number; item: T }[];
}

/** Group items of the same name whose ranges never overlap into one row. */
export function lanesOf<T extends Ranged & { name: string }>(items: T[], life: Life): Lane<T>[] {
  const lanes: Lane<T>[] = [];
  items.forEach((item, index) => {
    const lane = lanes.find((l) => l.name === item.name && l.parts.every(({ item: other }) =>
      endOf(other, life) < startOf(item, life) || endOf(item, life) < startOf(other, life)));
    if (lane) lane.parts.push({ index, item });
    else lanes.push({ name: item.name, parts: [{ index, item }] });
  });
  for (const lane of lanes) lane.parts.sort((a, b) => startOf(a.item, life) - startOf(b.item, life));
  return lanes;
}

/** Drag one end of a part. A neighbour that touches it gives or takes the same years. */
export function dragPart<T extends Ranged>(items: T[], lane: Lane<T>, part: number,
                                           edge: "start" | "end", age: number, life: Life): T[] {
  const at = lane.parts[part];
  const other = lane.parts[edge === "start" ? part - 1 : part + 1];
  const touching = other && (edge === "start"
    ? endOf(other.item, life) + 1 === startOf(at.item, life)
    : endOf(at.item, life) + 1 === startOf(other.item, life));
  const next = [...items];
  if (edge === "start") {
    const floor = !other ? life.now : touching ? startOf(other.item, life) + 1 : endOf(other.item, life) + 1;
    const start = clamp(age, floor, endOf(at.item, life));
    next[at.index] = startAt(at.item, start, life);
    if (touching) next[other.index] = endAt(other.item, start - 1, life);
  } else {
    const ceiling = !other ? life.horizon : touching ? endOf(other.item, life) - 1 : startOf(other.item, life) - 1;
    const end = clamp(age, startOf(at.item, life), ceiling);
    next[at.index] = endAt(at.item, end, life);
    if (touching) next[other.index] = startAt(other.item, end + 1, life);
  }
  return next;
}

/** Set one end of a part exactly, tied to retirement or not. A touching neighbour follows. */
export function setPartEdge<T extends Ranged>(items: T[], lane: Lane<T>, part: number, edge: "start" | "end",
                                              to: Ranged, life: Life): T[] {
  const tie = Boolean(edge === "start" ? to.starts_at_retirement : to.ends_at_retirement);
  const age = edge === "start" ? to.start_age ?? life.now : to.end_age ?? life.horizon;
  const moved = dragPart(items, lane, part, edge, age, life);
  const at = lane.parts[part].index;
  const beside = lane.parts[edge === "start" ? part - 1 : part + 1]?.index;
  return moved.map((item, i) => {
    if (item === items[i]) return i !== at ? item : { ...item, [edge === "start" ? "starts_at_retirement" : "ends_at_retirement"]: tie };
    const starts = (i === at) === (edge === "start");
    return i === at || i === beside
      ? { ...item, [starts ? "starts_at_retirement" : "ends_at_retirement"]: tie } : item;
  });
}

/** Cut an item in two at `age`, so each side can have its own amount. */
export function splitItem<T extends Ranged>(items: T[], index: number, age: number, life: Life,
                                            copy: (item: T) => T = (item) => ({ ...item })): T[] {
  const item = items[index];
  if (age <= startOf(item, life) || age > endOf(item, life)) return items;
  return [
    ...items.slice(0, index),
    endAt(item, age - 1, life),
    startAt(copy(item), age, life),
    ...items.slice(index + 1),
  ];
}

export const copyStream = (all: ExpenseStream[]) => (stream: ExpenseStream): ExpenseStream =>
  ({ ...stream, id: makeUiId("expense", all.map((e) => e.id)) });

/** A good age to split at: retirement when it is inside, else the middle. */
export function splitAge(r: Ranged, life: Life): number | null {
  const start = startOf(r, life);
  const end = endOf(r, life);
  if (end <= start) return null;
  return life.retire > start && life.retire <= end ? life.retire : Math.ceil((start + end) / 2);
}

// ---- phases of life

const LATER_YEARS: LifePhase = { name: "Later years", start_age: 75 };

export interface Phase extends Life {
  name: string;
  start: number;
  end: number;
  kind: "work" | "retired" | "own";
  /** Position in life_phases, for the ones the user can rename and remove. */
  index: number | null;
}

export const ownPhases = (s: Scenario): LifePhase[] =>
  s.life_phases ?? [LATER_YEARS].filter((p) => p.start_age > s.retirement_age && p.start_age < s.profile.horizon_age);

/** The phases from today to the end of the plan, in order. */
export function phasesOf(s: Scenario): Phase[] {
  const life = lifeOf(s);
  const working = life.retire > life.now;
  const starts = [
    { name: working ? "Working" : "Retired", start: life.now, kind: working ? "work" as const : "retired" as const, index: null },
    ...(working && life.retire <= life.horizon
      ? [{ name: "Retired", start: life.retire, kind: "retired" as const, index: null }] : []),
    ...ownPhases(s).map((p, index) => ({ name: p.name, start: p.start_age, kind: "own" as const, index }))
      .filter((p) => p.start > life.now && p.start <= life.horizon && p.start !== life.retire),
  ].sort((a, b) => a.start - b.start);
  return starts.map((p, i) => ({ ...life, ...p, end: (starts[i + 1]?.start ?? life.horizon + 1) - 1 }));
}

/** Start an own phase at another age. Spending that began or ended on the old line moves too. */
export function movePhase(s: Scenario, index: number, age: number): Scenario {
  const phases = ownPhases(s);
  const from = phases[index].start_age;
  const life = lifeOf(s);
  const to = clamp(age, life.now + 1, life.horizon);
  if (to === from || to === life.retire) return s;
  const shift = (e: ExpenseStream): ExpenseStream => {
    if (!e.starts_at_retirement && e.start_age === from && to <= endOf(e, life)) return startAt(e, to, life);
    if (!e.ends_at_retirement && e.end_age === from - 1 && to - 1 >= startOf(e, life)) return endAt(e, to - 1, life);
    return e;
  };
  return {
    ...s,
    life_phases: phases.map((p, i) => (i === index ? { ...p, start_age: to } : p)),
    expense_streams: s.expense_streams.map(shift),
  };
}

/** Retire at another age. Phases that came after retirement stay after it, so a later
 *  retirement pushes them along. */
export function retireAt(s: Scenario, age: number): Scenario {
  const phases = ownPhases(s);
  const passed = phases.map((p, i) => ({ p, i })).filter(({ p }) => p.start_age > s.retirement_age && p.start_age <= age)
    .sort((a, b) => a.p.start_age - b.p.start_age);
  if (!passed.length) return { ...s, retirement_age: age };
  // the last one moves first, so that no two lines meet on the way
  return passed.reduceRight<Scenario>((next, { i }, k) => movePhase(next, i, age + 1 + k), { ...s, life_phases: phases, retirement_age: age });
}

/** Add a phase in the longest stretch that has none. */
export function addPhase(s: Scenario): Scenario {
  const longest = phasesOf(s).reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
  if (longest.end <= longest.start) return s;
  return { ...s, life_phases: [...ownPhases(s),
    { name: "New phase", start_age: Math.ceil((longest.start + longest.end) / 2) }] };
}

const totalAt = (streams: ExpenseStream[], age: number) =>
  streams.reduce((sum, e) => sum + (activeIn(e, age) ? e.annual : 0), 0);

/** Everyday prices where you live at `age`, against where you live today. */
export function priceLevelAt(relocations: Relocation[] | undefined, age: number): number {
  const latest = (relocations ?? []).filter((m) => activeIn({ start_age: m.start_age }, age))
    .sort((a, b) => a.start_age - b.start_age).pop();
  return 1 + (latest?.spending_change ?? 0);
}

/** Living costs a year, averaged over a stretch of ages, at the prices where you live then. */
export function averageSpending(s: Scenario, from: number, to: number): number {
  let sum = 0;
  for (let age = from; age <= to; age++) sum += totalAt(s.expense_streams, age) * priceLevelAt(s.relocations, age);
  return sum / Math.max(to - from + 1, 1);
}

/** Set what living costs come to in a stretch of ages, by scaling every cost in it. A cost
 *  that also runs outside the stretch is split at its edges. */
export function setSpending(s: Scenario, from: number, to: number, target: number): Scenario {
  const life = lifeOf(s);
  const now = averageSpending(s, from, to);
  if (now <= 0) {
    if (target <= 0) return s;
    const stream: ExpenseStream = { id: makeUiId("expense", s.expense_streams.map((e) => e.id)), name: "Living costs",
      annual: target, inflates: true, extra_inflation: 0, is_medical: false, essential: true,
      section_id: s.expense_sections?.[0]?.id ?? null };
    return { ...s, expense_streams: [...s.expense_streams, endAt(startAt(stream, from, life), to, life)] };
  }
  const scaled = scaleSpending(s, target / now, (e) => [Math.max(startOf(e, life), from), Math.min(endOf(e, life), to)]);
  // whole dollars rarely add up to the target, so the largest cost takes the difference
  const prices = averageSpending(s, from, to) / averageSpending({ ...s, relocations: [] }, from, to);
  const off = Math.round((target - averageSpending(scaled, from, to)) / prices);
  const largest = scaled.expense_streams.filter((e) => startOf(e, life) === from && endOf(e, life) === to)
    .sort((a, b) => b.annual - a.annual)[0];
  return off === 0 || !largest ? scaled : { ...scaled, expense_streams: scaled.expense_streams.map((e) =>
    (e === largest ? { ...e, annual: Math.max(e.annual + off, 0) } : e)) };
}

function scaleSpending(s: Scenario, factor: number, inside: (e: ExpenseStream) => [number, number]): Scenario {
  const life = lifeOf(s);
  const out: ExpenseStream[] = [];
  for (const stream of s.expense_streams) {
    const [lo, hi] = inside(stream);
    if (lo > hi) { out.push(stream); continue; }
    const [start, end] = [startOf(stream, life), endOf(stream, life)];
    const copy = copyStream([...s.expense_streams, ...out]);
    if (lo > start) out.push(endAt(stream, lo - 1, life));
    const middle = { ...(lo > start ? copy(stream) : stream), annual: Math.round(stream.annual * factor) };
    out.push(lo > start || hi < end ? endAt(startAt(middle, lo, life), hi, life) : middle);
    if (hi < end) out.push(startAt(copy(stream), hi + 1, life));
  }
  return { ...s, expense_streams: out };
}

/** Scale every cost in one section so that today's costs, or the first year's if none are
 *  active yet, come to `target`. */
export function setSectionTotal(s: Scenario, sectionId: string | null, now: number, target: number): Scenario {
  if (now <= 0) return s;
  return { ...s, expense_streams: s.expense_streams.map((e) =>
    ((e.section_id ?? null) === sectionId ? { ...e, annual: Math.round(e.annual * target / now) } : e)) };
}

// ---- phases of a setting: a base value, then others that take over from an age

export interface Segment { start_age: number; starts_at_retirement?: boolean }

/** Move the start of one segment, staying between its neighbours. */
export function moveSegment<T extends Segment>(segments: T[], index: number, age: number, life: Life, tie = true): T[] {
  const lo = (segments[index - 1]?.start_age ?? life.now) + 1;
  const hi = (segments[index + 1]?.start_age ?? life.horizon + 1) - 1;
  const start = clamp(age, lo, hi);
  return segments.map((seg, i) => (i !== index ? seg : {
    ...seg, start_age: start, ...(tie ? { starts_at_retirement: canTie(life) && start === life.retire } : {}),
  }));
}

/** Where a new segment should start: retirement if it is free, else the middle of the
 *  longest stretch. Null when there is no room. */
export function newSegmentAge(segments: Segment[], life: Life): number | null {
  const starts = segments.map((seg) => seg.start_age);
  if (canTie(life) && !starts.includes(life.retire)) return life.retire;
  const edges = [life.now, ...starts, life.horizon + 1].sort((a, b) => a - b);
  let best: number | null = null;
  let room = 1;
  for (let i = 1; i < edges.length; i++) {
    if (edges[i] - edges[i - 1] > room) {
      room = edges[i] - edges[i - 1];
      best = Math.floor((edges[i] + edges[i - 1]) / 2);
    }
  }
  return best;
}
