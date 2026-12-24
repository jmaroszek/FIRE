import { useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { A } from "../../assumptions";
import { Field, NumberInput, PercentInput, Section, Switch } from "../../components/ui";
import { useDraft } from "../../components/useDraft";
import { useFresh } from "../../components/useFresh";
import { fmtChance, fmtRate } from "../../format";
import { withPartner } from "../../partner";
import { isRetired, startAge } from "../../stage";
import { horizonsKey, useStore } from "../../store";
import { retireAt } from "../../timeline";
import type { Scenario } from "../../types";
import { verdictTone } from "../../verdict";
import LifeLine from "./LifeLine";
import { Grip } from "./parts";
import { oddsByAge } from "./returns";

export default function You({ scenario }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const setTab = useStore((st) => st.setTab);
  const { plan: s, preview, commit } = useDraft(scenario);
  const profile = (patch: Partial<Scenario["profile"]>) => setScenario({ ...s, profile: { ...s.profile, ...patch } });
  const couple = s.partner?.enabled ?? false;
  return (
    <>
      <Section title="Your life">
        <LifeLine plan={s} preview={preview} commit={commit} />
        <div className="fields">
          <Field label="Birth year">
            <NumberInput className="is-year" lazy ungrouped value={s.profile.birth_year} step={1} min={1920} max={s.sim.start_year - 14} onChange={(v) => profile({ birth_year: Math.round(v) })} />
          </Field>
          <Field label={isRetired(s) ? "Retired at" : "Retire at"} info="The year your salary stops. If you have already retired, the age you stopped.">
            <NumberInput className="is-age" lazy value={s.retirement_age} step={1} min={18} max={s.profile.horizon_age} onChange={(v) => setScenario(retireAt(s, Math.round(v)))} />
          </Field>
          <Field label={couple ? "Plan until your age" : "Plan until"}>
            <NumberInput className="is-age" lazy value={s.profile.horizon_age} step={1} min={50} max={105} onChange={(v) => profile({ horizon_age: Math.round(v) })} />
          </Field>
          <Field label="State income tax" info="One flat rate, for where you expect to live.">
            <PercentInput value={s.profile.state_tax_rate} step={0.5} min={0} onChange={(v) => profile({ state_tax_rate: v })} />
          </Field>
          <span className="pair">
            <Switch label="Plan with a spouse" checked={couple} onChange={(on) => setScenario(withPartner(s, on))}
              info="Joint taxes, two paychecks, two Social Security benefits, and two lives." />
            {couple && <button type="button" className="link-action" onClick={() => setTab("assumptions", "partner")}>About them</button>}
          </span>
        </div>
      </Section>
      <div className="columns as-even">
        <Success scenario={scenario} />
        <HowLong scenario={scenario} />
      </div>
    </>
  );
}

/** The share of futures that has to work, against the share that does. */
function Success({ scenario }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const result = useStore((st) => st.result);
  const { plan: s, preview, commit } = useDraft(scenario);
  const sim = (patch: Partial<Scenario["sim"]>): Scenario => ({ ...s, sim: { ...s.sim, ...patch } });
  const target = Math.round(s.sim.success_threshold * 100);
  const last = useRef<number | null>(null);
  if (result) last.current = result.success_ci.rate;
  const rate = last.current;
  return (
    <Section title="What counts as success">
      <div className={`as-meter${rate == null ? "" : ` tone-${verdictTone(rate, s.sim.success_threshold)}`}${result ? "" : " is-updating"}`}>
        <span className="as-meter-now"><strong>{rate == null ? "…" : fmtRate(rate)}</strong> of futures work out</span>
        <div className="as-meter-track" data-scale>
          <span className="as-meter-fill" style={{ width: `${(rate ?? 0) * 100}%` }} />
          <Grip value={target} min={50} max={100} from={0} to={100} label="Success rate to aim for" text={`${target}%`}
            onMove={(v) => preview(sim({ success_threshold: v / 100 }))} onDone={commit} />
        </div>
      </div>
      <div className="fields">
        <Field label="Aim for" info="A retirement age works when at least this share of possible futures never runs out of money.">
          <PercentInput value={s.sim.success_threshold} step={1} min={0} max={100} onChange={(v) => setScenario(sim({ success_threshold: v }))} />
        </Field>
        <Field label="Leave behind at least" info={A.legacy}>
          <NumberInput money value={s.sim.legacy_target} step={10000} min={0} onChange={(v) => setScenario(sim({ legacy_target: v }))} />
        </Field>
      </div>
    </Section>
  );
}

const USUAL_AGES = [85, 90, 95, 100];

/** The success rate if the money had to last to other ages. Picking one plans until then. */
function HowLong({ scenario: s }: { scenario: Scenario }) {
  const { raw, computed, run, result } = useStore(useShallow((st) => ({
    raw: st.horizons, computed: st.horizonsComputedKey, run: st.runHorizons, result: st.result,
  })));
  const setScenario = useStore((st) => st.setScenario);
  const found = useFresh(horizonsKey(s), computed, raw, run);
  const plan = s.profile.horizon_age;
  const fresh = found?.cutoffs.length && result ? oddsByAge(found, plan, result.success_ci.rate) : null;
  // the last answer stays, dimmed, while the next one is worked out
  const last = useRef<Map<number, number> | null>(null);
  if (fresh) last.current = fresh;
  const odds = fresh ?? last.current;
  const now = startAge(s);
  const ages = [...new Set([...USUAL_AGES, plan])].filter((age) => age > now).sort((a, b) => a - b);
  return (
    <Section title="How long should the money last?" info="The chance that your plan works to each age. Pick one you would be comfortable outliving.">
      <div className={`as-ages${fresh ? "" : " is-updating"}`} role="group" aria-label="Plan until age">
        {ages.map((age) => {
          const chance = odds?.get(age);
          return (
            <button key={age} type="button" className={[age === plan ? "is-on" : "", chance == null ? "" : `tone-${verdictTone(chance, s.sim.success_threshold)}`].join(" ").trim()} aria-pressed={age === plan}
              onClick={() => setScenario({ ...s, profile: { ...s.profile, horizon_age: age } })}>
              <span className="as-age">{age}</span>
              <span className="as-age-bar"><span style={{ height: `${(chance ?? 0) * 100}%` }} /></span>
              <span className="as-age-odds">{chance == null ? "…" : fmtChance(chance)}</span>
            </button>
          );
        })}
      </div>
    </Section>
  );
}
