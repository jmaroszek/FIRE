import type { ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { Choice, Group, PageHead, Row } from "../components/ui";
import { useStore } from "../store";
import { useTheme, type ThemeChoice } from "../theme";
import {
  nextTaxMaintenanceLabel, shouldShowTaxMaintenanceReminder, taxMaintenanceCycleYear,
} from "../taxMaintenance";
import "../styles/settings.css";

const COLORS: { value: ThemeChoice; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "Match computer" },
];

function Appearance() {
  const { choice, choose } = useTheme();
  const { axisMode, setAxisMode } = useStore(useShallow((s) => ({ axisMode: s.axisMode, setAxisMode: s.setAxisMode })));
  return (
    <Group title="Appearance">
      <Row label="Colors">
        <Choice label="Colors" value={choice} options={COLORS} onChange={choose} />
      </Row>
      <Row label="Show charts by">
        <Choice label="Show charts by" value={axisMode} onChange={setAxisMode}
          options={[{ value: "age", label: "Age" }, { value: "year", label: "Calendar year" }]} />
      </Row>
    </Group>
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
  const now = new Date();
  const year = taxMaintenanceCycleYear(now);
  const due = newest !== null && newest <= year;

  const tables = newest === null ? "" : due ? `The ${year + 1} tables are not in the app yet.` : `Up to date through ${newest}.`;
  let reminder: ReactNode = null;
  if (on && shouldShowTaxMaintenanceReminder(now, on, doneYear, newest)) {
    reminder = "Reminding you until you mark it done.";
  } else if (on && due && doneYear === year) {
    reminder = <>Hidden until {nextTaxMaintenanceLabel(now, newest)}. <button type="button" className="link-action" onClick={showAgain}>Show it again</button></>;
  } else if (on) {
    reminder = `Next reminder: ${nextTaxMaintenanceLabel(now, newest)}.`;
  }

  return (
    <Group title="Tax tables" info="New federal tax brackets and contribution limits come out each fall and have to be added to the app. It never changes them by itself.">
      <Row press label="Remind me each November" sub={<>{tables} {reminder}</>}>
        <input type="checkbox" checked={on} onChange={(e) => turn(e.target.checked)} />
      </Row>
    </Group>
  );
}

export default function Settings() {
  return (
    <div className="stack settings">
      <PageHead title="Settings" />
      <Appearance />
      <TaxReminder />
    </div>
  );
}
