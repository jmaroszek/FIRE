import { PageHead, useView } from "../components/ui";
import { isRetired } from "../stage";
import { useStore } from "../store";
import type { Scenario } from "../types";
import Balances from "./accounts/Balances";
import Conversions from "./accounts/Conversions";
import History from "./accounts/History";
import Investments from "./accounts/Investments";
import Saving from "./accounts/Saving";
import Withdrawals from "./accounts/Withdrawals";

type View = "balances" | "saving" | "investments" | "withdrawals" | "conversions" | "history";

export default function Accounts() {
  const scenario = useStore((s) => s.scenario);
  return scenario && <AccountsOf scenario={scenario} />;
}

function AccountsOf({ scenario }: { scenario: Scenario }) {
  const views: { id: View; label: string }[] = [
    { id: "balances", label: "Balances" },
    ...(isRetired(scenario) ? [] : [{ id: "saving" as const, label: "Saving" }]),
    { id: "investments", label: "Investments" },
    { id: "withdrawals", label: "Withdrawals" },
    { id: "conversions", label: "Roth Conversions" },
    { id: "history", label: "History" },
  ];
  const view = useView("accounts", views);
  return (
    <div className="stack">
      <PageHead title="Accounts" views={views} view={view} />
      {view === "balances" && <Balances scenario={scenario} />}
      {view === "saving" && <Saving scenario={scenario} />}
      {view === "investments" && <Investments scenario={scenario} />}
      {view === "withdrawals" && <Withdrawals scenario={scenario} />}
      {view === "conversions" && <Conversions scenario={scenario} />}
      {view === "history" && <History scenario={scenario} />}
    </div>
  );
}
