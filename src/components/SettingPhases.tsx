import { useRef, useState } from "react";
import { useStore } from "../store";
import { lifeOf, moveSegment, newSegmentAge, phasesOf, type Life, type Segment } from "../timeline";
import type { Scenario } from "../types";
import { Axis, PhaseBar, Row, Timeline } from "./Timeline";
import { NumberInput } from "./ui";

/** Add a setting that takes over at an age. `create` gets the setting in force until then. */
export function addSegment<T extends Segment>(segments: T[], life: Life, tie: boolean,
                                              create: (age: number, before: T | undefined) => T): { segments: T[]; at: number } | null {
  const age = newSegmentAge(segments, life);
  if (age == null) return null;
  const made = { ...create(age, segments.filter((s) => s.start_age < age).pop()),
    ...(tie ? { starts_at_retirement: age === life.retire } : {}) };
  const next = [...segments, made].sort((a, b) => a.start_age - b.start_age);
  return { segments: next, at: next.indexOf(made) };
}

/** Which stretch of life a setting is being changed for: the first setting, then each one
 *  that takes over from an age. -1 is the first. Hidden while there is only one. */
export function SettingPhases<T extends Segment>(props: {
  scenario: Scenario; segments: T[]; selected: number; onSelect: (i: number) => void;
  onChange: (segments: T[]) => void; sub?: (i: number) => string;
  /** The setting can follow the retirement age. */
  tie: boolean;
  /** The last age this setting matters. */
  until?: number;
}) {
  const axisMode = useStore((s) => s.axisMode);
  const [draft, setDraft] = useState<T[] | null>(null);
  const latest = useRef<T[] | null>(null);
  if (!props.segments.length) return null;
  const life = { ...lifeOf(props.scenario), ...(props.until ? { horizon: props.until } : {}) };
  const segments = draft ?? props.segments;
  const starts = [life.now, ...segments.map((s) => s.start_age)];
  const scale = {
    ...life, phases: phasesOf(props.scenario).filter((p) => p.start <= life.horizon && p.kind !== "own"),
    label: (age: number) => String(axisMode === "age" ? age : props.scenario.profile.birth_year + age),
  };
  const move = (i: number, age: number) => {
    latest.current = moveSegment(props.segments, i, age, life, props.tie);
    setDraft(latest.current);
  };
  const done = () => {
    if (latest.current) props.onChange(latest.current);
    latest.current = null;
    setDraft(null);
  };
  const chosen = segments[props.selected];
  return (
    <div className="setting-phases">
      <Timeline scale={scale} className="is-plain">
        <Row name={null} className="tl-phases">
          <PhaseBar selected={String(props.selected)} onSelect={(k) => props.onSelect(Number(k))}
            onMove={(k, age) => move(Number(k), age)} onDone={done}
            phases={starts.map((start, i) => ({
              key: String(i - 1), start, end: (starts[i + 1] ?? life.horizon + 1) - 1, kind: "setting",
              name: i === 0 ? "Now" : `From ${scale.label(start)}`, sub: props.sub?.(i - 1),
            }))} />
        </Row>
        <Row name={null} className="tl-axis"><Axis /></Row>
      </Timeline>
      <div className="detail-part">
        <span className="detail-word">{chosen ? "Used from age" : `Used until age ${starts[1] - 1}`}</span>
        {chosen && <>
          <NumberInput className="is-age" lazy label="Starts at age" value={chosen.start_age} step={1} min={life.now + 1} max={life.horizon}
            onChange={(v) => { move(props.selected, Math.round(v)); done(); }} />
          {chosen.starts_at_retirement && <span className="detail-word">follows your retirement age</span>}
          <button type="button" className="ghost danger" onClick={() => {
            props.onChange(props.segments.filter((_, i) => i !== props.selected));
            props.onSelect(props.selected - 1);
          }}>Delete</button>
        </>}
      </div>
    </div>
  );
}
