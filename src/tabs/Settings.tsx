import { useShallow } from "zustand/react/shallow";
import { NameInput, PageHead, Section, Switch } from "../components/ui";
import { MoveButtons, moved } from "../components/MoveButtons";
import { useStore } from "../store";
import {
  FIRST_TAX_MAINTENANCE_YEAR,
  nextTaxMaintenanceLabel,
  taxMaintenanceCycleYear,
} from "../taxMaintenance";

export default function Settings() {
  const {
    scenario, categories, setCategories, taxBaseYear,
    taxReminderEnabled, taxReminderDismissedYear,
    setTaxReminderEnabled, resetTaxReminderDismissal,
  } = useStore(useShallow((s) => ({
    scenario: s.scenario, categories: s.categories, setCategories: s.setCategories,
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

  const change = (i: number, patch: Partial<(typeof categories)[number]>) =>
    setCategories(categories.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const add = () => {
    let slug = "new-category";
    for (let n = 2; categories.some((c) => c.slug === slug); n++) slug = `new-category-${n}`;
    setCategories([...categories, { slug, name: "New Category", essential: false }]);
  };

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
      <Section title="Spending Categories"
        info="Used when you record a year's spending under Accounts, History. Renaming one keeps what you already recorded."
        actions={<button type="button" onClick={add}>+ Category</button>}>
        <table className="table fit">
          <tbody>
            {categories.map((c, i) => (
              <tr key={c.slug}>
                <td><NameInput label="Category name" value={c.name} onChange={(name) => change(i, { name })} /></td>
                <td><Switch label="Essential" checked={c.essential} onChange={(essential) => change(i, { essential })} /></td>
                <td><MoveButtons at={i} count={categories.length} onMove={(dir) => setCategories(moved(categories, i, dir))} /></td>
                <td><button type="button" className="ghost icon" aria-label={`Remove ${c.name}`} title="Remove. Recorded years keep it."
                  onClick={() => setCategories(categories.filter((_, j) => j !== i))}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </div>
  );
}
