import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { planFileName } from "./format";
import { rollForward, yearsBehind } from "./rollForward";
import { useStore, type Tab } from "./store";
import { placeOf, validateScenario } from "./validate";
import { ErrorBoundary } from "./ErrorBoundary";
import Overview from "./tabs/Overview";
import Assumptions from "./tabs/Assumptions";
import CashFlow from "./tabs/CashFlow";
import Accounts from "./tabs/Accounts";
import Housing from "./tabs/Housing";
import Healthcare from "./tabs/Healthcare";
import Taxes from "./tabs/Taxes";
import Freedom from "./tabs/Freedom";
import Compare from "./tabs/Compare";
import Settings from "./tabs/Settings";
import GuidedSetup from "./components/GuidedSetup";
import PlanStatus from "./components/PlanStatus";
import Problems from "./components/Problems";
import { INSTALLED } from "./api";
import { shouldShowTaxMaintenanceReminder, taxMaintenanceCycleYear } from "./taxMaintenance";

/** The answer first, then what goes into it, then the deeper tools. */
const NARROW = "(max-width: 1040px)";

const GROUPS: { label: string | null; tabs: { id: Tab; label: string }[] }[] = [
  { label: null, tabs: [{ id: "overview", label: "Overview" }] },
  { label: "Your Plan", tabs: [
    { id: "cashflow", label: "Cash Flow" },
    { id: "accounts", label: "Accounts" },
    { id: "housing", label: "Housing" },
    { id: "healthcare", label: "Healthcare" },
    { id: "taxes", label: "Taxes" },
    { id: "assumptions", label: "Assumptions" },
  ] },
  { label: "Decide", tabs: [
    { id: "freedom", label: "Freedom" },
    { id: "compare", label: "Compare" },
  ] },
];

/** The single, always-visible home for the age/year lens. Every chart reports in
 *  today's dollars, so there's no real/nominal control — see the Settings note. */
function DisplayControls() {
  const { axisMode, setAxisMode, scenario } = useStore(useShallow((s) => ({
    axisMode: s.axisMode, setAxisMode: s.setAxisMode, scenario: s.scenario,
  })));
  if (!scenario) return null;
  return (
    <span className="display-controls pair">
      <select value={axisMode} title="Chart axis: your age or the calendar year" aria-label="Chart axis" onChange={(e) => setAxisMode(e.target.value as "age" | "year")}>
        <option value="age">By Age</option>
        <option value="year">By Year</option>
      </select>
    </span>
  );
}

/** Undo / redo buttons for scenario edits — the pointer-driven twin of the
 *  Ctrl+Z / Ctrl+Shift+Z shortcuts. Disabled when the history stack is empty. */
function UndoRedoControls() {
  const { canUndo, canRedo, undo, redo } = useStore(useShallow((s) => ({
    canUndo: s.canUndo, canRedo: s.canRedo, undo: s.undo, redo: s.redo,
  })));
  return (
    <span className="undo-controls pair">
      <button className="ghost" disabled={!canUndo} onClick={undo}
        title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
      <button className="ghost" disabled={!canRedo} onClick={redo}
        title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
    </span>
  );
}

/** Slim scenario control: a switcher that shows the current name, a dirty dot,
 *  a Save button (prominent only when dirty), and Save As… / Delete in overflow. */
function ScenarioBar() {
  const {
    scenario, savedAs, dirty, savedScenarios, result, resultKey, simulating,
    saveAs, load, remove, openSetup, discardChanges, saveCurrentRun, canSaveCurrentRun,
  } = useStore(useShallow((s) => ({
    scenario: s.scenario, savedAs: s.savedAs, dirty: s.dirty, savedScenarios: s.savedScenarios,
    result: s.result, resultKey: s.resultKey, simulating: s.simulating,
    saveAs: s.saveAs, load: s.load, remove: s.remove,
    openSetup: s.openSetup, discardChanges: s.discardChanges,
    saveCurrentRun: s.saveCurrentRun, canSaveCurrentRun: s.canSaveCurrentRun,
  })));
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [savingRun, setSavingRun] = useState(false);
  const menuRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);
  const [runName, setRunName] = useState("");
  const [runDescription, setRunDescription] = useState("");
  const [runSaving, setRunSaving] = useState(false);
  if (!scenario) return null;

  const cancelNaming = () => { setNaming(false); setName(""); };
  const commit = () => {
    const chosen = planFileName(name);
    if (!chosen) return;
    const existing = savedScenarios.find((s) => s.toLowerCase() === chosen.toLowerCase());
    const taken = existing && existing !== savedAs;
    if (taken && !confirm(`Replace the saved plan "${existing}"?`)) return;
    void saveAs(chosen);
    cancelNaming();
  };
  const canSaveRun = Boolean(result && resultKey && !simulating && canSaveCurrentRun());
  const openSaveRun = () => {
    setRunName(`${scenario.name}${dirty ? " (edited)" : ""}`);
    setRunDescription("");
    setSavingRun(true);
    setMenuOpen(false);
  };
  const commitRun = async () => {
    if (!canSaveRun || runSaving) return;
    setRunSaving(true);
    try {
      await saveCurrentRun(runName, runDescription);
      setSavingRun(false);
      setRunName("");
      setRunDescription("");
    } finally {
      setRunSaving(false);
    }
  };

  if (naming) {
    return (
      <div className="scenario-bar">
        <input autoFocus value={name} placeholder="Plan Name"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") cancelNaming();
          }} />
        <button disabled={!name.trim()} onClick={commit}>Save</button>
        <button className="ghost" aria-label="Cancel" onClick={cancelNaming}>✕</button>
      </div>
    );
  }

  return (
    <>
      <div className="scenario-bar">
        <select className="scenario-switch" value={savedAs} title="Switch plan"
          onChange={(e) => { const v = e.target.value; if (v !== savedAs) void load(v); }}>
          <option value="">Unsaved Plan</option>
          {savedScenarios.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <span className={`status-dot ${dirty ? "is-dirty" : "is-clean"}`}
          title={dirty
            ? (savedAs
                ? "Changes since your last save under this name. They are kept as a draft until you Save or discard them."
                : "This plan has no name yet. It is kept on this computer. Save gives it a name.")
            : (savedAs
                ? "Saved. Nothing has changed since."
                : "Every change is kept as you make it.")} />

        <button className={dirty ? "" : "ghost"}
          onClick={() => (savedAs ? void saveAs(savedAs) : (setName(scenario.name), setNaming(true)))}>
          Save
        </button>
        <span className="overflow" ref={menuRef}>
          <button className="ghost" title="More" aria-label="More plan actions" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>⋯</button>
          {menuOpen && (
            <span className="overflow-menu">
              <button className="ghost" onClick={openSaveRun}>Save Run…</button>
              <button className="ghost" onClick={() => {
                setName(`${scenario.name} copy`); setNaming(true); setMenuOpen(false);
              }}>Save As…</button>
              <button className="ghost" title="Answer a few questions to start another plan. Your other plans stay as they are."
                onClick={() => { openSetup(); setMenuOpen(false); }}>New Plan…</button>
              {savedAs && dirty && (
                <button className="ghost" onClick={() => {
                  if (confirm(`Discard your unsaved changes to "${savedAs}"?`)) void discardChanges();
                  setMenuOpen(false);
                }}>Discard Changes</button>
              )}
              {savedAs && (
                <button className="ghost" onClick={() => {
                  if (confirm(`Delete the plan "${savedAs}"?`)) void remove(savedAs);
                  setMenuOpen(false);
                }}>Delete</button>
              )}
            </span>
          )}
        </span>
      </div>
      {savingRun && (
        <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Save Run">
          <div className="modal-card save-run-modal">
            <div className="modal-head">
              <h3>Save Run</h3>
              <button className="ghost" onClick={() => setSavingRun(false)}>✕</button>
            </div>
            <label className="field">
              <span className="field-label">Name</span>
              <input autoFocus value={runName} onChange={(e) => setRunName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && e.ctrlKey) void commitRun(); }} />
            </label>
            <label className="field">
              <span className="field-label">Description</span>
              <textarea rows={6} value={runDescription}
                onChange={(e) => setRunDescription(e.target.value)}
                placeholder="What are you trying out here?" />
            </label>
            <div className="run-summary">
              <span>Futures <strong>{scenario.sim.n_paths.toLocaleString()}</strong></span>
              <span>Seed <strong>{scenario.sim.seed}</strong></span>
              <span>Source <strong>{savedAs || "Unsaved Plan"}</strong></span>
            </div>
            {!canSaveRun && (
              <p className="hint">
                The results are still being worked out.
              </p>
            )}
            <div className="modal-actions">
              <button className="ghost" onClick={() => setSavingRun(false)}>Cancel</button>
              <button disabled={!canSaveRun || runSaving || !runName.trim()} onClick={() => void commitRun()}>
                {runSaving ? "Saving…" : "Save Run"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Inputs that would make the results meaningless, or are probably mistakes. Comes back
 *  whenever the set of issues changes, even after a dismiss. */
function ValidationBanner() {
  const scenario = useStore((s) => s.scenario);
  const setTab = useStore((s) => s.setTab);
  const issues = useMemo(() => (scenario ? validateScenario(scenario) : []), [scenario]);
  const sig = issues.map((i) => `${i.level}:${i.field}`).join("|");
  const [dismissed, setDismissed] = useState("");
  if (!issues.length || sig === dismissed) return null;
  const errors = issues.filter((i) => i.level === "error");
  return (
    <div className={`maintenance-banner${errors.length ? " problem-banner" : ""}`} role="alert">
      <div className="maintenance-copy">
        <div className="maintenance-title">{errors.length ? "The results can't be trusted yet" : "Worth a second look"}</div>
        <ul className="issue-list">
          {[...errors, ...issues.filter((i) => i.level === "warning")].map((i) => {
            const place = placeOf(i.field);
            return (
              <li key={`${i.level}:${i.field}`}>
                {i.message}{" "}
                {place && <button type="button" className="link-action" onClick={() => setTab(place.tab as Tab, place.view)}>Open {place.label}</button>}
              </li>
            );
          })}
        </ul>
      </div>
      <button className="ghost" aria-label="Dismiss" title="Hide until the inputs change" onClick={() => setDismissed(sig)}>✕</button>
    </div>
  );
}

function TaxMaintenanceBanner() {
  const {
    enabled, dismissedYear, dismissTaxReminder, setTab, taxBaseYear,
  } = useStore(useShallow((s) => ({
    enabled: s.taxReminderEnabled,
    dismissedYear: s.taxReminderDismissedYear,
    dismissTaxReminder: s.dismissTaxReminder,
    setTab: s.setTab,
    taxBaseYear: s.taxBaseYear,
  })));
  const now = useMemo(() => new Date(), []);
  if (!shouldShowTaxMaintenanceReminder(now, enabled, dismissedYear, taxBaseYear)) return null;

  const year = taxMaintenanceCycleYear(now);
  const taxYear = year + 1;
  return (
    <div className="maintenance-banner" role="status">
      <div className="maintenance-copy">
        <div className="maintenance-title">Annual tax-data refresh</div>
        <div className="maintenance-body">
          Update the engine for tax year {taxYear}: add a {taxYear} entry to
          <code>engine/fire_engine/data/tax_data.json</code> and
          <code>engine/fire_engine/data/limits.json</code> from IRS/SSA releases,
          adjust matching test expectations, then run
          <code>python -m pytest engine/tests server</code> and <code>npm test</code>.
        </div>
      </div>
      <div className="maintenance-actions">
        <button className="ghost" onClick={() => setTab("settings")}>Reminder Settings</button>
        <button onClick={() => dismissTaxReminder(year)}>Done for {year}</button>
      </div>
    </div>
  );
}

/** A plan started in an earlier year is still priced and aged as of that year. */
function StalePlanBanner() {
  const { scenario, setScenario, setTab } = useStore(useShallow((s) => ({
    scenario: s.scenario, setScenario: s.setScenario, setTab: s.setTab,
  })));
  const thisYear = new Date().getFullYear();
  if (!scenario || yearsBehind(scenario, thisYear) === 0) return null;
  const start = scenario.sim.start_year;
  return (
    <div className="maintenance-banner" role="status">
      <div className="maintenance-copy">
        <div className="maintenance-title">This plan starts in {start}</div>
        <div className="maintenance-body">
          Move it to {thisYear} to use your current age, {thisYear} dollars and the newest tax
          tables. Pay, spending and loans are carried forward at the plan's own growth rates. Then
          enter today's account balances yourself{scenario.college_savings ? ", and the college fund's on Cash Flow" : ""}.
        </div>
      </div>
      <div className="maintenance-actions">
        <button onClick={() => { setScenario(rollForward(scenario, thisYear)); setTab("accounts"); }}>
          Move To {thisYear}
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const setup = useStore((s) => s.setup);
  const firstRun = setup === "first";
  // the page behind an open setup takes no keys or clicks
  const behind = setup ? ({ inert: "" } as object) : {};
  const { tab, setTab, init, engineUp, sidebarCollapsed, setSidebarCollapsed } = useStore(useShallow((s) => ({
    tab: s.tab, setTab: s.setTab, init: s.init, engineUp: s.engineUp,
    sidebarCollapsed: s.sidebarCollapsed, setSidebarCollapsed: s.setSidebarCollapsed,
  })));

  useEffect(() => { void init(); }, [init]);

  // In a narrow window the navigation opens over the page and closes once you have chosen.
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches);
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => {
    const query = matchMedia(NARROW);
    const onChange = () => { setNarrow(query.matches); setNavOpen(false); };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setNavOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);
  const navHidden = narrow ? !navOpen : sidebarCollapsed;
  const go = (to: Tab) => { setTab(to); setNavOpen(false); };

  // Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) step the scenario through the edit
  // history. Skipped while a text field has focus, where the browser's own
  // input-level undo is the right behavior.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      const { undo, redo } = useStore.getState();
      if (key === "y" || (key === "z" && e.shiftKey)) redo();
      else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Drain any pending workspace edit before the document tears down — a tab
  // close, an app quit, or a dev hot-reload. Without this, the trailing edit
  // inside the autosave debounce window is silently lost. visibilitychange
  // (fires reliably when the page is hidden) uses a normal request; the
  // beforeunload backstop uses a keepalive request that outlives the page.
  useEffect(() => {
    const flush = useStore.getState().flushWorkspace;
    const onHide = () => { if (document.visibilityState === "hidden") void flush(false); };
    const onUnload = () => void flush(true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("pagehide", onUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("pagehide", onUnload);
    };
  }, []);

  if (engineUp === false) {
    return (
      <div className="offline">
        <h2>Engine Not Running</h2>
        {INSTALLED ? (
          <p>
            The part of FIRE that does the calculations did not start. Your plans are safe. If
            trying again does not help, restart the app. Details are in <code>engine.log</code> in
            the <code>fire-app</code> data folder.
          </p>
        ) : (
          <p>
            Start the Python sidecar first:
            <code>conda activate fire &amp;&amp; python server/main.py</code>
            then try again.
          </p>
        )}
        <button onClick={() => location.reload()}>Try Again</button>
      </div>
    );
  }

  return (
    <div className={navHidden ? "app collapsed" : "app"}>
      {narrow && navOpen && <div className="nav-scrim" onClick={() => setNavOpen(false)} />}
      <aside className="sidebar" {...behind}>
        <div className="sidebar-brand">FIRE</div>
        <nav className="sidebar-nav">
          {GROUPS.map((g) => (
            <div className="sidebar-group" key={g.label ?? "home"}>
              {g.label && <div className="sidebar-group-label">{g.label}</div>}
              {g.tabs.map((t) => (
                <button key={t.id} className={tab === t.id ? "navitem active" : "navitem"}
                  onClick={() => go(t.id)}>{t.label}</button>
              ))}
            </div>
          ))}
          <div className="sidebar-spacer" />
          <button className={`navitem navitem-gear${tab === "settings" ? " active" : ""}`}
            title="Settings" onClick={() => go("settings")}>
            <span className="gear-icon" aria-hidden="true">⚙</span> Settings
          </button>
        </nav>
      </aside>

      <div className="content" {...behind}>
        <div className="topbar">
          <button className="ghost sidebar-toggle"
            title={navHidden ? "Show navigation" : "Hide navigation"}
            onClick={() => (narrow ? setNavOpen(!navOpen) : setSidebarCollapsed(!sidebarCollapsed))}>☰</button>
          <UndoRedoControls />
          <DisplayControls />
          {!firstRun && <PlanStatus />}
          <ScenarioBar />
        </div>
        {!firstRun && <main>
          <Problems />
          <TaxMaintenanceBanner />
          <StalePlanBanner />
          <ValidationBanner />
          <ErrorBoundary key={tab}>
            {tab === "overview" && <Overview />}
            {tab === "assumptions" && <Assumptions />}
            {tab === "cashflow" && <CashFlow />}
            {tab === "accounts" && <Accounts />}
            {tab === "housing" && <Housing />}
            {tab === "healthcare" && <Healthcare />}
            {tab === "taxes" && <Taxes />}
            {tab === "freedom" && <Freedom />}
            {tab === "compare" && <Compare />}
            {tab === "settings" && <Settings />}
          </ErrorBoundary>
        </main>}
      </div>
      <GuidedSetup />
    </div>
  );
}
