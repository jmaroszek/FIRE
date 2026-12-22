import { PageHead, Section, Switch, useView } from "../components/ui";
import { A } from "../assumptions";
import { useStore } from "../store";
import { DEFAULT_HOUSING } from "../types";
import type { HousingConfig, Scenario } from "../types";
import Equity from "./housing/Equity";
import Home from "./housing/Home";
import Loans from "./housing/Loans";
import RentOrBuy from "./housing/RentOrBuy";

type View = "home" | "equity" | "loans" | "rent";

export default function Housing() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <HousingOf scenario={scenario} />;
}

function HousingOf({ scenario: s }: { scenario: Scenario }) {
  const setScenario = useStore((st) => st.setScenario);
  const h = s.housing ?? DEFAULT_HOUSING;
  const up = (patch: Partial<HousingConfig>) => setScenario({ ...s, housing: { ...h, ...patch } });
  const views: { id: View; label: string }[] = [
    { id: "home", label: "Your Home" },
    { id: "equity", label: "Equity" },
    ...(h.owned ? [] : [{ id: "loans" as const, label: "Compare Loans" }, { id: "rent" as const, label: "Rent Or Buy" }]),
  ];
  const view = useView("housing", views);
  if (!h.enabled) {
    return (
      <div className="stack">
        <PageHead title="Housing" />
        <Section title="No Home In This Plan" info={A.housing}>
          <div className="empty">
            <p className="hint">Add one you own or plan to buy. The mortgage, upkeep and property tax then come out of the plan by themselves.</p>
            <span className="pair">
              <button type="button" className="primary" onClick={() => up({ enabled: true, owned: false })}>I Plan To Buy</button>
              <button type="button" onClick={() => up({ enabled: true, owned: true, purchase_age: s.sim.start_year - s.profile.birth_year,
                owned_balance: h.owned_balance ?? 0, owned_payment: h.owned_payment ?? 0 })}>I Own One</button>
            </span>
          </div>
        </Section>
      </div>
    );
  }
  return (
    <div className="stack">
      <PageHead title="Housing" views={views} view={view}>
        <Switch label="In The Plan" checked onChange={(enabled) => up({ enabled })} />
      </PageHead>
      {view === "home" && <Home scenario={s} h={h} />}
      {view === "equity" && <Equity scenario={s} h={h} />}
      {view === "loans" && <Loans h={h} />}
      {view === "rent" && <RentOrBuy scenario={s} h={h} />}
    </div>
  );
}
