import { partnerDates } from "../../partner";
import { startAge } from "../../stage";
import { useStore } from "../../store";
import { retireAt } from "../../timeline";
import type { Scenario } from "../../types";
import { Grip } from "./parts";

const LAST_AGE = 105;

/** Each person's life from today: the years of work, the years after, and where the plan
 *  ends. The grips change the plan. */
export default function LifeLine({ plan: s, preview, commit }: {
  plan: Scenario; preview: (next: Scenario) => void; commit: () => void;
}) {
  const axisMode = useStore((st) => st.axisMode);
  const now = startAge(s);
  const horizon = s.profile.horizon_age;
  const to = Math.max(LAST_AGE, horizon);
  const at = (age: number) => ((age - now) / (to - now)) * 100;
  const dates = partnerDates(s);
  const p = s.partner;
  const dies = dates ? p!.first_death : "none";
  // every position is your age; a partner's own age is written with their offset
  const written = (age: number, offset = 0) => String(axisMode === "year" ? s.profile.birth_year + age : age - offset);
  const movePlanEnd = (age: number) => preview({ ...s, profile: { ...s.profile, horizon_age: age } });
  // the end of the plan belongs to whoever lives to see it
  const planEnd = (offset = 0) => (
    <Grip className="is-end" value={horizon} min={Math.max(now + 1, 50)} max={LAST_AGE} from={now} to={to}
      label="Plan until age" text={written(horizon, offset)} onMove={movePlanEnd} onDone={commit} />
  );
  const moveDeath = (own: number) => preview({ ...s, partner: { ...p!, first_death_age: own } });

  const yourEnd = dies === "you" ? Math.min(p!.first_death_age, horizon) : horizon;
  const stops = Math.min(Math.max(s.retirement_age, now), yourEnd);
  const people = [
    <Person key="you" name={dates ? "You" : null} now={now} stops={stops} end={yourEnd} at={at}>
      {stops > now && <Grip value={stops} min={now + 1} max={horizon} from={now} to={to} label="Retirement age" text={written(stops)}
        onMove={(age) => preview(retireAt(s, age))} onDone={commit} />}
      {dies === "you"
        ? <Grip className="is-end" value={yourEnd} min={now} max={horizon} from={now} to={to} label="Your age at death" text={written(yourEnd)}
            onMove={moveDeath} onDone={commit} />
        : planEnd()}
    </Person>,
  ];
  if (dates) {
    const { offset } = dates;
    const end = dies === "partner" ? Math.min(p!.first_death_age + offset, horizon) : horizon;
    const working = p!.income.gross_salary > 0;
    const last = working ? Math.min(Math.max(dates.retires, now), end) : now;
    people.push(
      <Person key="partner" name="Partner" now={now} stops={last} end={end} at={at} rest={working ? undefined : "No salary"}>
        {last > now && p!.retirement_age != null && <Grip value={last} min={now + 1} max={horizon} from={now} to={to}
          label="Partner stops work" text={written(last, offset)}
          onMove={(age) => preview({ ...s, partner: { ...p!, retirement_age: age - offset } })} onDone={commit} />}
        {dies === "partner" && <Grip className="is-end" value={end} min={now} max={horizon} from={now} to={to}
          label="Partner's age at death" text={written(end, offset)} onMove={(age) => moveDeath(age - offset)} onDone={commit} />}
        {dies === "you" && planEnd(offset)}
      </Person>);
  }

  const ticks = [];
  for (let age = Math.ceil((now + 3) / 10) * 10; age < to; age += 10) ticks.push(age);
  return (
    <div className={dates ? "as-life is-couple" : "as-life"}>
      {people}
      <div className="as-life-axis" aria-hidden="true">
        <span className="as-life-tick is-now" style={{ left: 0 }}>Today</span>
        {ticks.map((age) => <span key={age} className="as-life-tick" style={{ left: `${at(age)}%` }}>{written(age)}</span>)}
      </div>
    </div>
  );
}

const years = (n: number) => `${n} ${n === 1 ? "year" : "years"}`;

function Person(props: {
  name: string | null; now: number; stops: number; end: number; at: (age: number) => number; children: React.ReactNode;
  /** What the years without work are called, when they are not retirement. */
  rest?: string;
}) {
  const { now, stops, end, at } = props;
  const parts = [
    { kind: "work", from: now, until: stops, text: `${years(stops - now)} of work` },
    { kind: "retired", from: stops, until: end, text: props.rest ?? `${years(end - stops)} retired` },
  ].filter((part) => part.until > part.from);
  return (
    <>
      {props.name && <span className="as-life-name">{props.name}</span>}
      <div className="as-life-track" data-scale>
        {parts.map((part) => (
          <span key={part.kind} className={`as-life-part is-${part.kind}`} style={{ left: `${at(part.from)}%`, width: `${at(part.until) - at(part.from)}%` }}>
            <span>{part.text}</span>
          </span>
        ))}
        {props.children}
      </div>
    </>
  );
}
