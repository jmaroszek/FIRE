import { Choice, PageHead, Section, Switch, useView } from "../components/ui";
import { A } from "../assumptions";
import { amortize } from "../housing";
import { useStore } from "../store";
import { DEFAULT_HOUSING } from "../types";
import type { HousingConfig, Scenario } from "../types";
import Home from "./housing/Home";
import Loans from "./housing/Loans";
import RentOrBuy from "./housing/RentOrBuy";
import { loanTerms } from "./housing/terms";
import "./housing/housing.css";

const VIEWS = [
  { id: "home" as const, label: "Your Home" },
  { id: "loans" as const, label: "Compare Loans" },
  { id: "rent" as const, label: "Rent Or Buy" },
];

export default function Housing() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <HousingOf scenario={scenario} />;
}

function HousingOf({ scenario: s }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const h = s.housing ?? DEFAULT_HOUSING;
  const now = s.sim.start_year - s.profile.birth_year;
  const up = (patch: Partial<HousingConfig>) => setScenario({ ...s, housing: { ...h, ...patch } });
  // a home you own already has its loan, and the choice to buy is behind you
  const views = h.owned ? VIEWS.slice(0, 1) : VIEWS;
  const view = useView("housing", views);
  if (!h.enabled) {
    return (
      <div className="stack">
        <PageHead title="Housing" />
        <Section title="Is There A Home In Your Plan?" info={A.housing}>
          <div className="home-start">
            <button type="button" onClick={() => up({ enabled: true, owned: false, purchase_age: Math.max(h.purchase_age, now) })}>
              <strong>I Plan To Buy</strong><span>Pick an age and a price.</span>
            </button>
            <button type="button" onClick={() => up({ enabled: true, owned: true, purchase_age: now,
              owned_balance: h.owned_balance ?? 0, owned_payment: h.owned_payment ?? 0 })}>
              <strong>I Own One</strong><span>Enter its value and what you owe.</span>
            </button>
          </div>
          <p className="hint">Renting? Leave this empty and keep the rent in your living costs.</p>
        </Section>
      </div>
    );
  }
  const own = () => {
    // today's loan is unknown, so start from what the purchase settings imply
    const loan = amortize(loanTerms(h));
    up({ owned: true, purchase_age: now, owned_balance: h.owned_balance || Math.round(loan.loan),
      owned_payment: h.owned_payment || Math.round(loan.monthly * 12) });
  };
  return (
    <div className="stack">
      <PageHead title="Housing" views={views} view={view}>
        <span className="home-head">
          <Choice label="Whether you own it" value={h.owned ? "owned" : "buy"}
            options={[{ value: "buy", label: "Plan To Buy" }, { value: "owned", label: "Own It" }]}
            onChange={(v) => { if (v === "buy") up({ owned: false, purchase_age: Math.max(h.purchase_age, now) }); else if (!h.owned) own(); }} />
          <Switch label="In The Plan" checked onChange={(enabled) => up({ enabled })} />
        </span>
      </PageHead>
      {view === "home" && <Home scenario={s} h={h} />}
      {view === "loans" && <Loans scenario={s} h={h} />}
      {view === "rent" && <RentOrBuy scenario={s} h={h} />}
    </div>
  );
}
