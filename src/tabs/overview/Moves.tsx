import type React from "react";
import { Section, Working } from "../../components/ui";
import { currentSpending, isRetired } from "../../stage";
import type { LeverMove, LeversResult, MaxSpendResult, Scenario } from "../../types";
import { about } from "./answer";
import { movesToShow } from "./tryMoves";

/** What to say when no single move is enough. */
function noMoves(s: Scenario, spend: MaxSpendResult | null): string {
  const safe = spend?.retirement_max_total_annual;
  if (isRetired(s) && safe != null) {
    return `No single small change is enough. You plan to spend ${about(spend?.base_total_annual ?? currentSpending(s))} a year, and about ${about(safe)} is safe.`;
  }
  return "No single small change is enough. This plan needs a larger change to what you spend or earn, or several together.";
}

/** The changes that help most, each one press away. Nothing at all when the plan meets
 *  its target and none of them matters. */
export function Moves({ s, levers, spend, tried, onTry }: {
  s: Scenario; levers: LeversResult | null; spend: MaxSpendResult | null;
  /** The note about the change just made. */
  tried: React.ReactNode;
  onTry: (move: LeverMove, effect: string) => void;
}) {
  const works = levers != null && levers.base_success >= s.sim.success_threshold;
  // someone retired whose plan works does not need to be told to spend less
  const shown = levers?.moves
    ? movesToShow(levers, s.sim.success_threshold).filter(({ move }) => !(works && isRetired(s) && move.id === "spend_less"))
    : null;
  if (shown && !shown.length && works && !tried) return null;
  return (
    <Section title="What would help most"
      info="Each change is tried on its own against the same simulated futures. You see how much sooner you could retire and still meet your target, or how the share of futures that work would change.">
      {tried}
      {!shown ? <Working>Trying a few changes to your plan…</Working>
        : shown.length ? (
          <ul className="move-list">
            {shown.map(({ move, effect }) => (
              <li key={move.id}>
                <button type="button" onClick={() => onTry(move, effect)}>
                  <span className="move-label">{move.label}</span>
                  <span className="move-effect">{effect}</span>
                  <span className="move-try">Try it</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="hint">{works ? "Your plan meets its target. No other small change matters much now." : noMoves(s, spend)}</p>}
    </Section>
  );
}
