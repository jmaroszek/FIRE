import "../../styles/choice.css";
import { useShallow } from "zustand/react/shallow";
import { protectionKey } from "../../analyses";
import { useFresh } from "../../components/useFresh";
import { Figures, Section, Working, fmtMoney, fmtPct } from "../../components/ui";
import { useStore } from "../../store";
import type { ProtectionResult, Scenario } from "../../types";

type Person = ProtectionResult["people"][number];

const cover = (amount: number | null) => (amount == null ? "No amount is enough" : amount === 0 ? "None needed" : fmtMoney(amount));
const without = (success: number | null) => (success == null ? "To raise your children" : `${fmtPct(success, 0)} success without it`);

function figures({ life, work }: Person) {
  return [
    ...(life ? [{ label: "Life insurance", value: cover(life.cover), sub: without(life.success_without),
      info: "Paid out once, at a death this year. Count any cover from work toward it." }] : []),
    ...(work ? [{ label: "Yearly income if unable to work", value: cover(work.income), sub: without(work.success_without),
      info: "Paid every year until the planned retirement. Count disability cover from work toward it." }] : []),
  ];
}

/** The insurance that would keep the plan at its target if a paycheck ended for good. */
export default function Protection({ scenario: s }: { scenario: Scenario }) {
  const { raw, computed, run } = useStore(useShallow((st) => ({
    raw: st.protection, computed: st.protectionComputedKey, run: st.runProtection,
  })));
  const result = useFresh(protectionKey(s), computed, raw, run);
  const people = (result?.people ?? []).filter((p) => p.life || p.work);
  if (result && !people.length && !result.plan_too_weak) return null;
  return (
    <Section title="If it stopped for good" info={`The cover that keeps your plan at ${fmtPct(result?.target ?? s.sim.success_threshold, 0)} success after a death or an illness that ends work.`}>
      {!result ? <Working /> : <>
        {people.map((p) => (
          <div key={p.who} className="protect">
            {people.length > 1 && <h4>{p.who === "you" ? "Your pay" : "Your partner's pay"}</h4>}
            <Figures items={figures(p)} />
          </div>
        ))}
        {result.plan_too_weak && <p className="hint">Your plan works in {fmtPct(result.base_success, 0)} of futures. Get it above half first, and this will show the cover that keeps it there.</p>}
      </>}
    </Section>
  );
}
