import { useShallow } from "zustand/react/shallow";
import { PageHead, Section, Switch } from "../components/ui";
import { useStore } from "../store";
import {
  FIRST_TAX_MAINTENANCE_YEAR,
  nextTaxMaintenanceLabel,
  taxMaintenanceCycleYear,
} from "../taxMaintenance";

export default function Settings() {
  const {
    scenario, taxBaseYear,
    taxReminderEnabled, taxReminderDismissedYear,
    setTaxReminderEnabled, resetTaxReminderDismissal,
  } = useStore(useShallow((s) => ({
    scenario: s.scenario,
    taxBaseYear: s.taxBaseYear,
    taxReminderEnabled: s.taxReminderEnabled,
    taxReminderDismissedYear: s.taxReminderDismissedYear,
    setTaxReminderEnabled: s.setTaxReminderEnabled,
    resetTaxReminderDismissal: s.resetTaxReminderDismissal,
  })));
  if (!scenario) return null;
  const now = new Date();
  const cycleYear = taxMaintenanceCycleYear(now);
  const tablesCurrent = taxBaseYear != null && taxBaseYear > cycleYear;
  const hasActiveCycle = !tablesCurrent && cycleYear >= FIRST_TAX_MAINTENANCE_YEAR
    && taxReminderDismissedYear !== cycleYear;
  const reminderStatus = hasActiveCycle
    ? `This year's reminder is showing until you mark it done.`
    : `Next one: ${nextTaxMaintenanceLabel(now)}.`;

  return (
    <div className="stack">
      <PageHead title="Settings" />
      <Section title="Tax Tables" info="Once a year, new federal tax brackets and contribution limits need to be added to the app. It never changes them by itself.">
        <Switch label="Remind Me Each November" checked={taxReminderEnabled} onChange={setTaxReminderEnabled} />
        <p className="hint">
          {reminderStatus}{tablesCurrent && ` Tax tables are current through ${taxBaseYear}.`}{" "}
          {taxReminderDismissedYear && <button type="button" className="link-action" onClick={resetTaxReminderDismissal}>Show this year's again</button>}
        </p>
      </Section>
    </div>
  );
}
