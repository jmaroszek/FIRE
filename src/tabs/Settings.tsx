import { useId } from "react";
import { useShallow } from "zustand/react/shallow";
import { Choice, InfoTip, PageHead } from "../components/ui";
import { useStore } from "../store";
import { useTheme, type ThemeChoice } from "../theme";
import {
  nextTaxMaintenanceLabel, shouldShowTaxMaintenanceReminder, taxMaintenanceCycleYear,
} from "../taxMaintenance";
import "./settings.css";

const COLORS: { value: ThemeChoice; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "Match Computer" },
];

/** What it is and where it stands on the left, the control on the right. */
function Setting(props: {
  name: React.ReactNode; status?: React.ReactNode; info?: string; children: React.ReactNode;
}) {
  return (
    <div className="setting">
      <div>
        <div className="setting-name">{props.name}{props.info && <InfoTip text={props.info} />}</div>
        {props.status && <p className="hint">{props.status}</p>}
      </div>
      {props.children}
    </div>
  );
}

function TaxReminder() {
  const { newest, on, doneYear, turn, showAgain } = useStore(useShallow((s) => ({
    newest: s.taxBaseYear,
    on: s.taxReminderEnabled,
    doneYear: s.taxReminderDismissedYear,
    turn: s.setTaxReminderEnabled,
    showAgain: s.resetTaxReminderDismissal,
  })));
  const id = useId();
  const now = new Date();
  const year = taxMaintenanceCycleYear(now);
  const due = newest !== null && newest <= year;

  const tables = newest === null ? "" : due ? `The ${year + 1} tables are not in the app yet.` : `Up to date through ${newest}.`;
  let reminder: React.ReactNode = null;
  if (on && shouldShowTaxMaintenanceReminder(now, on, doneYear, newest)) {
    reminder = "Reminding you until you mark it done.";
  } else if (on && due && doneYear === year) {
    reminder = <>Hidden until {nextTaxMaintenanceLabel(now, newest)}. <button type="button" className="link-action" onClick={showAgain}>Show It Again</button></>;
  } else if (on) {
    reminder = `Next reminder: ${nextTaxMaintenanceLabel(now, newest)}.`;
  }

  return (
    <Setting name={<label htmlFor={id}>Remind Me To Update Tax Tables</label>} status={<>{tables} {reminder}</>}
      info="New federal tax brackets and contribution limits come out each fall and have to be added to the app. It never changes them by itself.">
      <input id={id} type="checkbox" checked={on} onChange={(e) => turn(e.target.checked)} />
    </Setting>
  );
}

export default function Settings() {
  const { choice, choose } = useTheme();
  return (
    <div className="stack">
      <PageHead title="Settings" />
      <section className="card settings">
        <Setting name="Colors">
          <Choice label="Colors" value={choice} options={COLORS} onChange={choose} />
        </Setting>
        <TaxReminder />
      </section>
    </div>
  );
}
