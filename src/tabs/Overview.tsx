import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Choice, Figures, InfoTip, Working } from "../components/ui";
import { milestones } from "../milestones";
import { foundations, isRetired, ownedHome, stageOf, startAge, worthFan, type Stage } from "../stage";
import { leversKey, maxSpendKey, useStore } from "../store";
import { retireAt } from "../timeline";
import type { Scenario, SimulateResult, Snapshot } from "../types";
import { verdictTone } from "../verdict";
import { WORKING, answerFor, figuresFor, type Answer } from "./overview/answer";
import { Basics } from "./overview/Basics";
import { MoneyChart } from "./overview/MoneyChart";
import { Moves } from "./overview/Moves";
import "../styles/overview.css";

const MAX_RETIREMENT_AGE = 70;
/** With retirement nearer than this, the whole plan shows the working years well enough. */
const LONG_CAREER = 8;

type Span = "career" | "whole";

/** A change made here that can still be put back with one press. */
interface Tried { by: "age" | "move"; note: string; from: Scenario; to: Scenario; before: number[] | null }

/** What was recorded in earlier years, as net worth at an age. A home is not recorded, so
 *  for a home owner these would not compare with the line. */
function recordedWorth(s: Scenario, snapshots: Snapshot[]) {
  if (ownedHome(s)) return [];
  const sum = (part?: Record<string, number>) => Object.values(part ?? {}).reduce((a, b) => a + b, 0);
  return snapshots.map((sn) => {
    const date = new Date(sn.date);
    return { age: date.getFullYear() + date.getMonth() / 12 - s.profile.birth_year, worth: sum(sn.balances) - sum(sn.liabilities) };
  });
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

  const [span, setSpan] = useState<Span>("whole");
  const [tried, setTried] = useState<Tried | null>(null);
  // While a change is worked out, the last answer and chart for this plan stay, dimmed.
  const lastAnswer = useRef<{ plan: string; stage: Stage; answer: Answer } | null>(null);
  const lastRun = useRef<{ s: Scenario; result: SimulateResult } | null>(null);
  if (scenario && result) lastRun.current = { s: scenario, result };
  const run = lastRun.current?.s.name === scenario?.name ? lastRun.current : null;
  const upcoming = useMemo(() => (run ? milestones(run.s, run.result) : []), [run]);

  if (!scenario || !stage) return null;
  const s = scenario;
  const levers = leversFresh ? st.levers : null;
  const spend = spendFresh ? st.maxspend : null;
  const next = answerFor(stage, s, result, levers, spend);
  const settled = result != null && next.headline !== WORKING;
  if (settled) lastAnswer.current = { plan: s.name, stage, answer: next };
  const answer = lastAnswer.current?.plan === s.name && lastAnswer.current.stage === stage ? lastAnswer.current.answer : next;
  const updating = answer !== next ? " is-updating" : "";
  const tone = result ? `tone-${verdictTone(result.success_ci.rate, s.sim.success_threshold)}` : "";

  const basics = foundations(s, result);
  const showBasics = basics.length > 0 && (stage === "starting" || (stage === "building" && basics.some((b) => !b.ok)));

  const change = (by: Tried["by"], next: Scenario, note: string) => {
    const from = s;
    st.setScenario({ ...next, name: s.name });
    // the store tidies a plan as it takes it, so keep the one it holds
    setTried({ by, note, from, to: useStore.getState().scenario!, before: run && worthFan(run.result).p50 });
  };
  const retire = (age: number) => change("age", retireAt(s, age), `Retirement moved from ${s.retirement_age} to ${age}.`);
  const undoable = tried?.to === s ? tried : null;
  const triedNote = undoable && (
    <p className="tried" role="status">
      <span>{undoable.note}</span>
      <button type="button" className="link-action" onClick={() => { st.setScenario(undoable.from); setTried(null); }}>Undo</button>
    </p>
  );

  const now = startAge(s);
  const planned = isRetired(s) ? null : s.retirement_age;
  const longCareer = planned != null && planned - now >= LONG_CAREER;
  const end = run ? now + run.result.fan.real.p50.length - 1 : now;
  const inYears = st.axisMode === "year";
  const recorded = recordedWorth(s, st.snapshots);

  return (
    <div className="stack overview">
      <div className="overview-top">
        <header className={`answer ${tone}`}>
          <h1>{answer.question}</h1>
          <p className={`answer-headline${updating}`} role="status" aria-busy={!settled}>{answer.headline}</p>
          <p className={`answer-detail${updating}`}>{answer.detail}</p>
          {(answer.better != null || undoable?.by === "age") && (
            <div className="answer-next">
              {answer.better != null && (
                <button type="button" disabled={!settled} onClick={() => retire(answer.better!)}>Plan for {answer.better}</button>
              )}
              {undoable?.by === "age" && triedNote}
            </div>
          )}
        </header>
        {run && <div className={result ? "" : "is-updating"}><Figures items={figuresFor(stageOf(run.s), run.s, run.result)} /></div>}
      </div>

      <section className="overview-money" aria-label="Your money over time">
        <div className="money-head">
          <h2>Your money over time
            <InfoTip text={`Net worth in today's dollars${s.housing?.enabled ? ", with your home less its mortgage" : ""}. The line is the middle of all simulated futures. Half of them land in the darker band and nine in ten in the lighter one.${
              planned != null ? " Drag the retirement line to try another age." : ""}`} />
          </h2>
          <ul className="money-key">
            <li className="is-typical">Typical</li>
            <li className="is-half">Half of futures</li>
            <li className="is-wide">9 in 10</li>
            {undoable?.before && <li className="is-before">Before your change</li>}
            {recorded.length > 0 && <li className="is-recorded">Recorded</li>}
          </ul>
          {longCareer && (
            <Choice<Span> label="Years shown" value={span} onChange={setSpan}
              options={[{ value: "career", label: "Until you retire" }, { value: "whole", label: "Whole plan" }]} />
          )}
        </div>
        {run ? (
          <div className={result ? "" : "is-updating"}>
            <MoneyChart fan={worthFan(run.result)} now={now} until={longCareer && span === "career" ? planned + 2 : end}
              label={(age) => String(inYears ? s.profile.birth_year + age : age)}
              fullLabel={(age) => (age > s.profile.horizon_age ? `The end of age ${s.profile.horizon_age}` : inYears ? `${s.profile.birth_year + age}, age ${age}` : `Age ${age}, ${s.profile.birth_year + age}`)}
              retireAt={planned} retireRange={[now + 1, Math.max(MAX_RETIREMENT_AGE, s.retirement_age)]}
              onRetireAt={retire}
              milestones={upcoming} before={undoable?.before} recorded={recorded} />
          </div>
        ) : <Working />}
      </section>

      <div className="overview-next">
        {showBasics && <Basics items={basics} onOpen={(tab, view) => st.setTab(tab, view)} />}
        <Moves s={s} levers={levers} spend={spend} tried={undoable?.by === "move" && triedNote}
          onTry={(move, effect) => change("move", move.scenario, `Now in your plan: ${move.label} (${effect}).`)} />
      </div>
    </div>
  );
}
