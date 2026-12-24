// One decision tried every way on the same markets: which is best, and by how much.

import { useShallow } from "zustand/react/shallow";
import { choiceKey } from "../analyses";
import { useStore } from "../store";
import type { ChoiceOption, Question, Scenario } from "../types";
import { useFresh } from "./useFresh";
import Icon from "./Icon";
import { InfoTip, Section, Working, fmtAbout, fmtPct } from "./ui";
import "../styles/choice.css";

const TITLES: Record<Question, string> = {
  claiming: "Which age is best?", saving: "Roth or traditional?", converting: "How much is best?",
};

/** What the best option gains over the plan, in one sentence. */
function gain(best: ChoiceOption, now: ChoiceOption): string {
  const safer = best.outlasts_you - now.outlasts_you;
  const more = best.left_behind - now.left_behind;
  // enough digits that the two shares do not read the same
  const digits = fmtPct(best.outlasts_you, 0) === fmtPct(now.outlasts_you, 0) ? 1 : 0;
  const parts = [
    ...(safer >= 0.005 ? [`the money outlasts you in ${fmtPct(best.outlasts_you, digits)} of futures instead of ${fmtPct(now.outlasts_you, digits)}`] : []),
    ...(Math.abs(more) >= 1000 ? [`about ${fmtAbout(Math.abs(more))} ${more > 0 ? "more" : "less"} is left behind`] : []),
  ];
  const text = parts.join(", and ");
  return text && `${text[0].toUpperCase()}${text.slice(1)}.`;
}

export function BestChoice({ scenario: s, question }: { scenario: Scenario; question: Question }) {
  const { raw, computed, run, setScenario } = useStore(useShallow((st) => ({
    raw: st.choice, computed: st.choiceComputedKey, run: st.runChoice, setScenario: st.setScenario,
  })));
  const result = useFresh(choiceKey(s, question), computed, raw, () => run(question));
  if (result && !result.options.length) return null;
  const now = result?.options.find((o) => o.current);
  const best = result?.best != null ? result.options[result.best] : null;
  const use = (o: ChoiceOption) => setScenario({ ...o.scenario, name: s.name });
  const death = result?.first_death;
  return (
    <Section title={question === "claiming" && s.partner?.enabled ? "Which ages are best?" : TITLES[question]}
      info="Each option is tried on the same futures as your plan. The best one leaves the most, after tax, among those about as safe as the safest."
      actions={best && result!.matters && <button type="button" className="primary" onClick={() => use(best)}>Use it</button>}>
      {!result || !now || !best ? <Working /> : <>
        {result.matters
          ? <p className="choice-answer"><strong>{best.label}.</strong> <span>{gain(best, now)}</span></p>
          : <p className="choice-answer"><strong>What you have is fine.</strong> <span>No other option is clearly better.</span></p>}
        {death && <p className="hint">Waiting matters most to whoever lives longer, so this assumes {death.who === "you" ? "you die" : "your partner dies"} at {death.age}.</p>}
        <details className="choice-all">
          <summary>{result.options.length === 2 ? "Compare both" : `Compare all ${result.options.length}`}<span className="chev"><Icon name="chevron-right" size={12} /></span></summary>
          <div className="table-scroll"><table className="table fit is-figures">
            <thead><tr><th>Option</th><th>Money outlasts you</th>
              <th>Left behind<InfoTip text="The middle outcome in today's dollars, after the tax still owed on it, weighed by the ages you might die at." /></th>
              <th>Tax over your life<InfoTip text="Less tax does not always leave more. Tax paid early also gives up its growth, and Left behind counts that." /></th><th /></tr></thead>
            <tbody>
              {result.options.map((o) => (
                <tr key={o.id} className={o === best && result.matters ? "is-best" : ""}>
                  <td>{o.label}</td><td>{fmtPct(o.outlasts_you, 0)}</td><td>{fmtAbout(o.left_behind)}</td><td>{fmtAbout(o.lifetime_tax)}</td>
                  <td>{o.current ? <span className="detail-word">Your plan</span>
                    : <button type="button" onClick={() => use(o)} aria-label={`Use: ${o.label}`}>Use</button>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </details>
      </>}
    </Section>
  );
}
